import { createHmac } from 'node:crypto';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import { apiOrigin, e2eProcessEnv, loadRootEnv, repoRoot } from './env';

const { Client } = createRequire(resolve(repoRoot, 'packages/database/package.json'))('pg') as {
  Client: new (config: { connectionString: string }) => {
    connect(): Promise<void>;
    end(): Promise<void>;
    query<T>(text: string, values?: unknown[]): Promise<{ rows: T[] }>;
  };
};

const password = 'browser-session-pass';
const env = e2eProcessEnv(loadRootEnv());

test('uses the security center, billing sandbox, and tenant isolation', async ({ page, browser }) => {
  const stamp = Date.now().toString();
  const email = `enterprise-${stamp}@example.com`;
  await registerAndSignIn(page, email, 'Enterprise Owner', `Enterprise ${stamp}`);
  await page.getByRole('button', { name: 'Security Center' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Security Center' })).toBeVisible();
  await expect(page.getByText('Payment collection enabled: false')).toBeVisible();
  await expect(page.getByText('FREE_TRIAL')).toBeVisible();
  expect(page.url()).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);

  await page.getByRole('button', { name: 'billing' }).click();
  await page.getByLabel('Billing contact').fill('Accounts');
  await page.getByLabel('Billing email').fill(email);
  await page.getByRole('button', { name: 'Save billing account and draft invoice' }).click();
  await expect(page.getByText('No payment collected.')).toBeVisible();
  await expect(page.locator('li').filter({ hasText: 'DRAFT-' })).toBeVisible();

  await page.getByRole('button', { name: 'Preferences', exact: true }).click();
  await page.getByLabel('Display name').fill(`Owner ${stamp}`);
  await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(page.getByText('Preferences saved.')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Preferences', exact: true }).click();
  await expect(page.getByText(`Saved display name: Owner ${stamp}`)).toBeVisible();

  await page.getByRole('button', { name: 'SSO & Authentication' }).click();
  await expect(page.getByText('SAML is not implemented.')).toBeVisible();
  await page.goto('/workspace/integrations');
  await page.getByRole('button', { name: 'Save configuration' }).click();
  await expect(page.getByText('Integration stored as not verified.')).toBeVisible();

  await page.goto('/workspace/security');
  await page.getByRole('button', { name: 'operations' }).click();
  await expect(page.getByText(/Redis/)).toBeVisible();
  await page.getByRole('button', { name: 'platform' }).click();
  await expect(page.getByText('Organization membership does not grant it.')).toBeVisible();
  await page.getByRole('button', { name: 'incidents' }).click();
  await page.getByLabel('Incident title').fill('Local drill');
  await page.getByRole('button', { name: 'Record incident' }).click();
  await expect(page.getByText('No external notification was sent.')).toBeVisible();

  const second = await browser.newContext();
  const other = await second.newPage();
  await registerAndSignIn(other, `isolated-${stamp}@example.com`, 'Isolated Owner', `Isolated ${stamp}`);
  await other.getByRole('button', { name: 'Security Center' }).click();
  await other.getByRole('button', { name: 'billing' }).click();
  await expect(other.getByText(/· DRAFT ·/)).toHaveCount(0);
  await second.close();

  const health = await page.request.get(`${apiOrigin}/health/live`);
  expect(health.ok()).toBe(true);
});

async function registerAndSignIn(page: import('@playwright/test').Page, email: string, name: string, organization: string): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create an organization' }).click();
  await page.getByLabel('Display name').fill(name);
  await page.getByLabel('Organization').fill(organization);
  await page.getByLabel('Business email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  const token = await captured(email);
  await page.goto(`/?verify=${token}`);
  await page.getByLabel('Business email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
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
