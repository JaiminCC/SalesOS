import { createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';
import { apiOrigin, e2eProcessEnv, loadRootEnv, repoRoot, webOrigin } from './env';

const { Client } = createRequire(resolve(repoRoot, 'packages/database/package.json'))('pg') as {
  Client: new (config: { connectionString: string }) => {
    connect(): Promise<void>;
    end(): Promise<void>;
    query<T>(text: string, values?: unknown[]): Promise<{ rows: T[] }>;
  };
};

const password = 'browser-session-pass';
const env = e2eProcessEnv(loadRootEnv());
const oidcSecret = 'local-oidc-browser-secret';
const subject = 'local-browser-subject';

test('enrolls MFA, blocks the session until the challenge, and revokes it', async ({ page }) => {
  test.setTimeout(120_000);
  const stamp = Date.now().toString();
  const email = `mfa-${stamp}@example.com`;
  const name = `MFA ${stamp}`;
  await registerAndSignIn(page, email, name, `MFA Org ${stamp}`);
  await page.getByRole('button', { name: 'Security Center' }).click();
  await page.getByRole('button', { name: 'mfa' }).click();
  await page.getByRole('button', { name: 'Start MFA enrollment' }).click();
  const setupKey = (await page.locator('code').first().innerText()).trim();
  const secret = Buffer.from(setupKey, 'base64url');
  await page.getByLabel('Authenticator code').fill(totpCode(secret, Date.now() - 30_000));
  await page.getByRole('button', { name: 'Confirm MFA' }).click();
  const recoveryCode = (await page.locator('li').first().innerText()).trim();
  expect(recoveryCode.length).toBeGreaterThan(8);

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await signIn(page, email);
  await expect(page.getByRole('heading', { name: 'Two-factor verification' })).toBeVisible();
  expect(await sessionCookie(page)).toBe('');
  await page.getByLabel('Authenticator code').fill(totpCode(secret) === '000000' ? '111111' : '000000');
  await page.getByRole('button', { name: 'Verify and continue' }).click();
  await expect(page.getByText('That authenticator code was not accepted')).toBeVisible();

  await page.getByRole('button', { name: 'Use a recovery code' }).click();
  await page.getByLabel('Recovery code').fill(recoveryCode);
  await page.getByRole('button', { name: 'Verify and continue' }).click();
  await expect(page.getByText(name)).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await signIn(page, email);
  await page.getByRole('button', { name: 'Use a recovery code' }).click();
  await page.getByLabel('Recovery code').fill(recoveryCode);
  await page.getByRole('button', { name: 'Verify and continue' }).click();
  await expect(page.getByText('That recovery code was not accepted')).toBeVisible();

  await page.getByRole('button', { name: 'Use authenticator instead' }).click();
  await page.getByLabel('Authenticator code').fill(totpCode(secret));
  await page.getByRole('button', { name: 'Verify and continue' }).click();
  await expect(page.getByText(name)).toBeVisible();
  await page.goto('/workspace/security');
  await page.getByRole('button', { name: 'sessions' }).click();
  await page.locator('li').filter({ hasText: 'current' }).getByRole('button', { name: 'Revoke' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  expect(page.url()).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
});

test('completes local OIDC linking and rejects forged responses', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const stamp = Date.now().toString();
  const email = `oidc-${stamp}@example.com`;
  const name = `OIDC ${stamp}`;
  const idp = await startIdentityProvider();
  try {
    await registerAndSignIn(page, email, name, `OIDC Org ${stamp}`);
    await page.getByRole('button', { name: 'Security Center' }).click();
    await expect(page.getByText('FREE_TRIAL')).toBeVisible();
    const organizationId = await organizationIdOf(page);
    await grantSso(organizationId);
    await page.goto('/workspace/sso');
    await page.getByLabel('Issuer').fill(idp.issuer);
    await page.getByLabel('Client ID').fill('salesos-browser');
    await page.getByLabel('Client secret').fill(oidcSecret);
    await page.getByLabel('Redirect URI').fill(`${webOrigin}/workspace/sso`);
    await page.getByRole('button', { name: 'Save local test provider' }).click();
    await expect(page.getByText('LOCAL_TEST · ENABLED')).toBeVisible();
    const discovery = await fetch(`${idp.issuer}/.well-known/openid-configuration`);
    expect(discovery.ok).toBe(true);
    const metadata = await discovery.json() as { issuer: string; authorization_endpoint: string };
    expect(metadata.issuer).toBe(idp.issuer);
    expect(metadata.authorization_endpoint).toBe(`${idp.issuer}/authorize`);

    const slug = await slugOf(page);
    const unlinked = await browser.newContext();
    const unlinkedStart = await postJson(unlinked.request, '/api/v1/auth/oidc/start', { organizationSlug: slug, providerKey: 'local' });
    expect(unlinkedStart.status).toBe(200);
    const forged = signToken({
      iss: idp.issuer,
      aud: 'salesos-browser',
      sub: subject,
      nonce: unlinkedStart.data.nonce,
      exp: Math.floor(Date.now() / 1000) + 300,
      email_verified: true,
    });
    const unlinkedCallback = await postJson(unlinked.request, '/api/v1/auth/oidc/callback', {
      state: unlinkedStart.data.state,
      idToken: forged,
      nonce: unlinkedStart.data.nonce,
    });
    expect(unlinkedCallback.status).toBe(200);
    expect(unlinkedCallback.data.status).toBe('LINK_REQUIRED');
    expect(unlinkedCallback.setCookie).not.toContain('salesos_session');
    await unlinked.close();

    await page.getByRole('button', { name: 'Start local test login' }).click();
    await expect(page.getByText(`Link this subject before a session is created: ${subject}`)).toBeVisible();
    expect(page.url()).not.toContain('id_token');
    await page.getByRole('button', { name: 'Link this SSO subject' }).click();
    await expect(page.getByText('SSO subject linked.')).toBeVisible();

    await page.getByRole('button', { name: 'Sign out' }).click();
    const started = await browserPost(page, '/api/v1/auth/oidc/start', { organizationSlug: slug, providerKey: 'local' });
    expect(started.status).toBe(200);
    const badIssuer = await browserPost(page, '/api/v1/auth/oidc/callback', {
      state: started.data.state,
      nonce: started.data.nonce,
      idToken: signToken({ iss: 'https://evil.example', aud: 'salesos-browser', sub: subject, nonce: started.data.nonce, exp: Math.floor(Date.now() / 1000) + 300, email_verified: true }),
    });
    expect(badIssuer.status).toBe(401);
    const replayStart = await browserPost(page, '/api/v1/auth/oidc/start', { organizationSlug: slug, providerKey: 'local' });
    const good = signToken({ iss: idp.issuer, aud: 'salesos-browser', sub: subject, nonce: replayStart.data.nonce, exp: Math.floor(Date.now() / 1000) + 300, email_verified: true });
    const first = await browserPost(page, '/api/v1/auth/oidc/callback', { state: replayStart.data.state, nonce: replayStart.data.nonce, idToken: good });
    expect(first.data.status).toBe('AUTHENTICATED');
    const replay = await browserPost(page, '/api/v1/auth/oidc/callback', { state: replayStart.data.state, nonce: replayStart.data.nonce, idToken: good });
    expect(replay.status).toBe(401);
    const unverifiedStart = await browserPost(page, '/api/v1/auth/oidc/start', { organizationSlug: slug, providerKey: 'local' });
    const unverified = await browserPost(page, '/api/v1/auth/oidc/callback', {
      state: unverifiedStart.data.state,
      nonce: unverifiedStart.data.nonce,
      idToken: signToken({ iss: idp.issuer, aud: 'salesos-browser', sub: subject, nonce: unverifiedStart.data.nonce, exp: Math.floor(Date.now() / 1000) + 300, email_verified: false }),
    });
    expect(unverified.status).toBe(401);
    await page.reload();
    await expect(page.getByText(name)).toBeVisible();
    await page.goto('/workspace/security');
    await page.getByRole('button', { name: 'mfa' }).click();
    await page.getByRole('button', { name: 'Start MFA enrollment' }).click();
    const setupKey = (await page.locator('code').first().innerText()).trim();
    await page.getByLabel('Authenticator code').fill(totpCode(Buffer.from(setupKey, 'base64url'), Date.now() - 30_000));
    await page.getByRole('button', { name: 'Confirm MFA' }).click();
    await expect(page.locator('li').first()).toBeVisible();
    await page.getByRole('button', { name: 'Sign out' }).click();
    const blockedStart = await browserPost(page, '/api/v1/auth/oidc/start', { organizationSlug: slug, providerKey: 'local' });
    const blocked = await browserPost(page, '/api/v1/auth/oidc/callback', {
      state: blockedStart.data.state,
      nonce: blockedStart.data.nonce,
      idToken: signToken({ iss: idp.issuer, aud: 'salesos-browser', sub: subject, nonce: blockedStart.data.nonce, exp: Math.floor(Date.now() / 1000) + 300, email_verified: true }),
    });
    expect(blocked.data.status).toBe('MFA_REQUIRED');
    expect(await sessionCookie(page)).toBe('');

    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await registerAndSignIn(otherPage, `other-${stamp}@example.com`, `Other ${stamp}`, `Other Org ${stamp}`);
    const wrong = await postJson(otherPage.request, '/api/v1/auth/oidc/start', { organizationSlug: slug, providerKey: 'missing-provider' });
    expect(wrong.status).toBe(404);
    const foreignLink = await postJson(otherPage.request, '/api/v1/auth/oidc/link', { providerId: '00000000-0000-4000-8000-000000000000', subject });
    expect(foreignLink.status).toBeGreaterThanOrEqual(400);
    await other.close();
  } finally {
    await closeServer(idp.server);
  }
});

async function organizationIdOf(page: Page): Promise<string> {
  const body = await page.evaluate(async () => {
    const response = await fetch('/backend/api/v1/organizations', { credentials: 'include' });
    return response.json() as Promise<{ data: Array<{ id: string; slug: string }> }>;
  });
  const id = body.data[0]?.id;
  if (!id) throw new Error('organization id missing');
  return id;
}

async function slugOf(page: Page): Promise<string> {
  const body = await page.evaluate(async () => {
    const response = await fetch('/backend/api/v1/organizations', { credentials: 'include' });
    return response.json() as Promise<{ data: Array<{ slug: string }> }>;
  });
  const slug = body.data[0]?.slug;
  if (!slug) throw new Error('organization slug missing');
  return slug;
}

async function grantSso(organizationId: string): Promise<void> {
  const client = new Client({ connectionString: env.DATABASE_URL });
  await client.connect();
  try {
    await client.query(
      `UPDATE subscriptions
       SET entitlements = COALESCE(entitlements, '{}'::jsonb) || '{"enterprise.sso": true}'::jsonb
       WHERE tenant_id = $1::uuid`,
      [organizationId],
    );
  } finally {
    await client.end();
  }
}

async function browserPost(page: Page, path: string, data: unknown): Promise<{ status: number; data: Record<string, string> }> {
  return page.evaluate(async ({ path: requestPath, data: requestData }) => {
    const response = await fetch(`/backend${requestPath}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', 'x-salesos-csrf': '1' },
      body: JSON.stringify(requestData),
    });
    const body = await response.json() as { data?: Record<string, string> };
    return { status: response.status, data: body.data ?? {} };
  }, { path, data });
}

async function postJson(
  request: { post: (url: string, options: { data: unknown; headers: Record<string, string> }) => Promise<{ status: () => number; headers: () => Record<string, string>; json: () => Promise<{ data?: Record<string, string>; error?: { message?: string } }> }> },
  path: string,
  data: unknown,
): Promise<{ status: number; data: Record<string, string>; setCookie: string }> {
  const response = await request.post(`${apiOrigin}${path}`, {
    data,
    headers: { 'content-type': 'application/json', 'x-salesos-csrf': '1' },
  });
  const body = await response.json();
  return { status: response.status(), data: body.data ?? {}, setCookie: response.headers()['set-cookie'] ?? '' };
}

async function startIdentityProvider(): Promise<{ server: Server; issuer: string }> {
  const server = createServer((incoming, response) => {
    const url = new URL(incoming.url ?? '/', 'http://127.0.0.1');
    const address = server.address();
    const port = address && typeof address === 'object' ? address.port : 0;
    const issuer = `http://127.0.0.1:${port}`;
    if (url.pathname === '/.well-known/openid-configuration') {
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        jwks_uri: `${issuer}/jwks`,
        response_types_supported: ['code'],
      }));
      return;
    }
    if (url.pathname !== '/authorize') {
      response.statusCode = 404;
      response.end();
      return;
    }
    const redirect = new URL(url.searchParams.get('redirect_uri') ?? '');
    if (redirect.hostname !== '127.0.0.1') {
      response.statusCode = 400;
      response.end('redirect rejected');
      return;
    }
    const nonce = url.searchParams.get('nonce') ?? '';
    const token = signToken({
      iss: issuer,
      aud: url.searchParams.get('client_id') ?? '',
      sub: subject,
      nonce,
      exp: Math.floor(Date.now() / 1000) + 300,
      email_verified: true,
    });
    redirect.searchParams.set('id_token', token);
    redirect.searchParams.set('state', url.searchParams.get('state') ?? '');
    redirect.searchParams.set('nonce', nonce);
    redirect.searchParams.set('subject', subject);
    response.statusCode = 302;
    response.setHeader('location', redirect.toString());
    response.end();
  });
  await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', () => resolveListen()));
  const address = server.address();
  const port = address && typeof address === 'object' ? address.port : 0;
  return { server, issuer: `http://127.0.0.1:${port}` };
}

function signToken(claims: { iss: string; aud: string; sub: string; nonce: string; exp: number; email_verified: boolean }): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const signature = createHmac('sha256', oidcSecret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

function totpCode(secret: Buffer, at = Date.now()): string {
  const counter = Math.floor(at / 1000 / 30);
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', secret).update(bytes).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary = ((digest[offset]! & 0x7f) << 24) | (digest[offset + 1]! << 16) | (digest[offset + 2]! << 8) | digest[offset + 3]!;
  return String(binary % 1_000_000).padStart(6, '0');
}

async function sessionCookie(page: Page): Promise<string> {
  const cookies = await page.context().cookies(webOrigin);
  return cookies.find((cookie) => cookie.name === 'salesos_session')?.value ?? '';
}

async function signIn(page: Page, email: string): Promise<void> {
  await page.getByLabel('Business email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

async function registerAndSignIn(page: Page, email: string, name: string, organization: string): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create an organization' }).click();
  await page.getByLabel('Display name').fill(name);
  await page.getByLabel('Organization').fill(organization);
  await page.getByLabel('Business email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  const token = await captured(email);
  await page.goto(`/?verify=${token}`);
  await signIn(page, email);
  await expect(page.getByText(name)).toBeVisible();
}

async function captured(email: string): Promise<string> {
  const key = Buffer.from(env.DATA_ENCRYPTION_KEY, 'base64');
  const hmac = createHmac('sha256', key).update(email.trim().toLowerCase()).digest('hex');
  const client = new Client({ connectionString: env.DATABASE_URL });
  await client.connect();
  try {
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      const row = await client.query<{ token: string }>(
        `SELECT token FROM captured_messages WHERE kind = $1 AND recipient_hmac = $2 ORDER BY created_at DESC LIMIT 1`,
        ['email_verification', hmac],
      );
      if (row.rows[0]?.token) return row.rows[0].token;
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 200));
    }
    throw new Error('missing verification token');
  } finally {
    await client.end();
  }
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolveClose) => server.close(() => resolveClose()));
}
