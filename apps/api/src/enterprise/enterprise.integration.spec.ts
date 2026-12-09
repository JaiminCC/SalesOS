import { createHmac } from 'node:crypto';
import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createPrismaClient, decodeEncryptionKey, emailHmac, signLocalOidc, totpCode, withTenant } from '@salesos/database';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module';
import { AllExceptionsFilter } from '../common/all-exceptions.filter';

const password = 'correct-horse-battery';

describe.skipIf(!process.env.DATABASE_URL || !process.env.DATABASE_URL_IDENTITY || !process.env.DATA_ENCRYPTION_KEY)(
  'enterprise identity and billing',
  () => {
    let app: INestApplication;
    const admin = createPrismaClient(process.env.DATABASE_URL as string);
    const key = decodeEncryptionKey(process.env.DATA_ENCRYPTION_KEY as string);
    const stamp = `${Date.now()}`;
    const secret = 'local-test-secret';

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
      app = moduleRef.createNestApplication();
      app.setGlobalPrefix('api');
      app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
      app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
      app.useGlobalFilters(new AllExceptionsFilter());
      await app.init();
    });

    afterAll(async () => {
      await app?.close();
      await admin.$disconnect();
    });

    it('enforces MFA, rejects forged payments, and keeps tenants apart', async () => {
      const email = `enterprise-${stamp}@example.com`;
      const otherEmail = `other-${stamp}@example.com`;
      const owner = await signIn(email, 'Enterprise Org');
      const other = await signIn(otherEmail, 'Other Org');

      const overview = await post('/api/v1/management/enterprise/overview').set('Cookie', owner.cookie);
      expect(overview.status).toBe(200);
      expect(overview.body.data.subscription.planCode).toBe('FREE_TRIAL');
      expect(overview.body.data.paymentCollectionEnabled).toBe(false);
      expect(overview.body.data.externalActionsAuthorized).toBe(false);

      const paid = await post('/api/v1/management/enterprise/subscription/assign').set('Cookie', owner.cookie).send({ planCode: 'BUSINESS' });
      expect(paid.body.error.code).toBe('PAID_ASSIGNMENT_REQUIRES_PLATFORM');
      const ssoDenied = await post('/api/v1/management/enterprise/oidc/save').set('Cookie', owner.cookie).send(providerBody());
      expect(ssoDenied.body.error.code).toBe('ENTITLEMENT_DENIED');

      const enrolled = await post('/api/v1/auth/mfa/enroll').set('Cookie', owner.cookie);
      expect(enrolled.status).toBe(200);
      expect(enrolled.body.data.otpauthUri).toContain('otpauth://totp/');
      const setup = Buffer.from(enrolled.body.data.setupKey, 'base64url');
      const confirmed = await post('/api/v1/auth/mfa/confirm').set('Cookie', owner.cookie).send({ code: totpCode(setup, Date.now() - 30_000) });
      expect(confirmed.status).toBe(200);
      const recovery = confirmed.body.data.recoveryCodes[0] as string;
      await post('/api/v1/auth/logout').set('Cookie', owner.cookie);
      const challenged = await post('/api/v1/auth/login').send({ email, password, remember: false });
      expect(challenged.body.data.mfaRequired).toBe(true);
      const replay = await post('/api/v1/auth/mfa/verify').send({ challengeToken: challenged.body.data.challengeToken, code: totpCode(setup) });
      expect(replay.status).toBe(200);
      const reused = await post('/api/v1/auth/mfa/verify').send({ challengeToken: challenged.body.data.challengeToken, code: totpCode(setup) });
      expect(reused.status).toBe(401);
      const again = await post('/api/v1/auth/login').send({ email, password, remember: false });
      const recovered = await post('/api/v1/auth/mfa/recover').send({ challengeToken: again.body.data.challengeToken, recoveryCode: recovery });
      expect(recovered.status).toBe(200);
      const third = await post('/api/v1/auth/login').send({ email, password, remember: false });
      const recoveryReuse = await post('/api/v1/auth/mfa/recover').send({ challengeToken: third.body.data.challengeToken, recoveryCode: recovery });
      expect(recoveryReuse.body.error.code).toBe('RECOVERY_CODE_INVALID');
      owner.cookie = pair(sessionCookie(recovered));

      await withTenant(admin, owner.organizationId, (tx) => tx.subscription.updateMany({
        where: { tenantId: owner.organizationId, status: 'TRIALING' },
        data: { crmLeadLimit: 1 },
      }));
      const reserved = await post('/api/v1/management/enterprise/usage/reserve').set('Cookie', owner.cookie).send({ dimension: 'crm.leads', sourceEventId: `event-${stamp}`, amount: 1 });
      expect(reserved.body.data.state).toBe('RESERVED');
      const duplicate = await post('/api/v1/management/enterprise/usage/reserve').set('Cookie', owner.cookie).send({ dimension: 'crm.leads', sourceEventId: `event-${stamp}`, amount: 1 });
      expect(duplicate.body.data.duplicate).toBe(true);
      const exceeded = await post('/api/v1/management/enterprise/usage/reserve').set('Cookie', owner.cookie).send({ dimension: 'crm.leads', sourceEventId: `other-${stamp}`, amount: 1 });
      expect(exceeded.body.error.code).toBe('QUOTA_EXCEEDED');

      await post('/api/v1/management/enterprise/billing/account').set('Cookie', owner.cookie).send({
        contactName: 'Billing', email, currency: 'USD', address: { country: 'IN' }, taxProfile: { gstin: '' },
      });
      const draft = await post('/api/v1/management/enterprise/billing/invoices').set('Cookie', owner.cookie).send({
        description: 'Trial', quantity: 1, unitMinor: 100, currency: 'USD',
      });
      expect(draft.body.data.status).toBe('DRAFT');
      const forged = await post('/api/v1/management/enterprise/billing/sandbox').set('Cookie', owner.cookie).send({
        invoiceId: draft.body.data.id, providerEventId: `pay-${stamp}`, amountMinor: 100, currency: 'USD', claimedStatus: 'PAID_VERIFIED', signature: '0'.repeat(64),
      });
      expect(forged.body.error.code).toBe('PAYMENT_SIGNATURE_INVALID');
      const signed = sandboxSign(draft.body.data.id, `pay-${stamp}`, 100, 'USD', 'PAYMENT_PENDING');
      const recorded = await post('/api/v1/management/enterprise/billing/sandbox').set('Cookie', owner.cookie).send({
        invoiceId: draft.body.data.id, providerEventId: `pay-${stamp}`, amountMinor: 100, currency: 'USD', claimedStatus: 'PAYMENT_PENDING', signature: signed,
      });
      expect(recorded.body.data.status).toBe('SANDBOX_RECORDED');
      const verifiedClaim = sandboxSign(draft.body.data.id, `paid-${stamp}`, 100, 'USD', 'PAID_VERIFIED');
      const rejected = await post('/api/v1/management/enterprise/billing/sandbox').set('Cookie', owner.cookie).send({
        invoiceId: draft.body.data.id, providerEventId: `paid-${stamp}`, amountMinor: 100, currency: 'USD', claimedStatus: 'PAID_VERIFIED', signature: verifiedClaim,
      });
      expect(rejected.body.error.code).toBe('SANDBOX_CANNOT_VERIFY_PAYMENT');
      const foreign = await post('/api/v1/management/enterprise/billing').set('Cookie', other.cookie);
      expect(foreign.body.data.invoices.find((row: { number: string }) => row.number === draft.body.data.number)).toBeUndefined();

      const directory = await post('/api/v1/management/enterprise/platform/tenants').set('Cookie', owner.cookie);
      expect(directory.body.data.operator).toBe(false);
      expect(directory.body.data.tenants).toEqual([]);

      const sessions = await get('/api/v1/auth/sessions').set('Cookie', owner.cookie);
      const current = sessions.body.data.find((row: { current: boolean }) => row.current);
      const revoked = await request(app.getHttpServer()).delete(`/api/v1/auth/sessions/${current.id}`).set('Cookie', owner.cookie).set('x-salesos-csrf', '1');
      expect(revoked.status).toBe(204);
      const after = await get('/api/v1/auth/me').set('Cookie', owner.cookie);
      expect(after.status).toBe(401);
    });

    it('accepts a local OIDC login and rejects a bad issuer', async () => {
      const email = `sso-${stamp}@example.com`;
      const owner = await signIn(email, 'SSO Org');
      const user = await admin.user.findUnique({ where: { emailHmac: emailHmac(email, key) } });
      await admin.platformOperator.create({ data: { userId: user!.id, status: 'ACTIVE' } });
      const assigned = await post('/api/v1/management/enterprise/subscription/assign').set('Cookie', owner.cookie).send({ planCode: 'BUSINESS' });
      expect(assigned.status).toBe(200);
      const saved = await post('/api/v1/management/enterprise/oidc/save').set('Cookie', owner.cookie).send(providerBody());
      expect(saved.body.data.status).toBe('ENABLED');
      const orgs = await get('/api/v1/organizations').set('Cookie', owner.cookie);
      const slug = orgs.body.data[0].slug as string;
      const started = await post('/api/v1/auth/oidc/start').send({ organizationSlug: slug, providerKey: 'local' });
      expect(started.status).toBe(200);
      const bad = signLocalOidc({
        iss: 'https://evil.example', aud: started.body.data.clientId, sub: `subject-${stamp}`, nonce: started.body.data.nonce,
        exp: Math.floor(Date.now() / 1000) + 300, email_verified: true,
      }, secret);
      const rejected = await post('/api/v1/auth/oidc/callback').send({ state: started.body.data.state, idToken: bad, nonce: started.body.data.nonce });
      expect(rejected.status).toBe(401);

      const next = await post('/api/v1/auth/oidc/start').send({ organizationSlug: slug, providerKey: 'local' });
      const token = signLocalOidc({
        iss: next.body.data.issuer, aud: next.body.data.clientId, sub: `subject-${stamp}`, nonce: next.body.data.nonce,
        exp: Math.floor(Date.now() / 1000) + 300, email_verified: false,
      }, secret);
      const unverified = await post('/api/v1/auth/oidc/callback').send({ state: next.body.data.state, idToken: token, nonce: next.body.data.nonce });
      expect(unverified.status).toBe(401);

      const fresh = await post('/api/v1/auth/oidc/start').send({ organizationSlug: slug, providerKey: 'local' });
      const good = signLocalOidc({
        iss: fresh.body.data.issuer, aud: fresh.body.data.clientId, sub: `subject-${stamp}`, nonce: fresh.body.data.nonce,
        exp: Math.floor(Date.now() / 1000) + 300, email_verified: true,
      }, secret);
      const pending = await post('/api/v1/auth/oidc/callback').send({ state: fresh.body.data.state, idToken: good, nonce: fresh.body.data.nonce });
      expect(pending.body.data.status).toBe('LINK_REQUIRED');
      const linked = await post('/api/v1/auth/oidc/link').set('Cookie', owner.cookie).send({ providerId: pending.body.data.providerId, subject: `subject-${stamp}` });
      expect(linked.status).toBe(200);
      const replayed = await post('/api/v1/auth/oidc/callback').send({ state: fresh.body.data.state, idToken: good, nonce: fresh.body.data.nonce });
      expect(replayed.status).toBe(401);
      const finalStart = await post('/api/v1/auth/oidc/start').send({ organizationSlug: slug, providerKey: 'local' });
      const finalToken = signLocalOidc({
        iss: finalStart.body.data.issuer, aud: finalStart.body.data.clientId, sub: `subject-${stamp}`, nonce: finalStart.body.data.nonce,
        exp: Math.floor(Date.now() / 1000) + 300, email_verified: true,
      }, secret);
      const authed = await post('/api/v1/auth/oidc/callback').send({ state: finalStart.body.data.state, idToken: finalToken, nonce: finalStart.body.data.nonce });
      expect(authed.body.data.status).toBe('AUTHENTICATED');
      const cookieHeader = authed.headers['set-cookie'];
      const cookieText = Array.isArray(cookieHeader) ? cookieHeader.join('') : cookieHeader ?? '';
      expect(cookieText).toContain('HttpOnly');
    });

    async function signIn(email: string, organizationName: string) {
      expect((await post('/api/v1/auth/register').send({ email, password, displayName: 'Owner', organizationName })).status).toBe(202);
      const row = await admin.capturedMessage.findFirst({ where: { kind: 'email_verification', recipientHmac: emailHmac(email, key) }, orderBy: { createdAt: 'desc' } });
      expect((await post('/api/v1/auth/verify-email').send({ token: row!.token })).status).toBe(204);
      const login = await post('/api/v1/auth/login').send({ email, password, remember: false });
      expect(login.status).toBe(200);
      const cookie = pair(sessionCookie(login));
      const me = await get('/api/v1/auth/me').set('Cookie', cookie);
      return { cookie, organizationId: me.body.data.organizationId as string };
    }

    function providerBody() {
      return {
        providerKey: 'local', kind: 'LOCAL_TEST', displayName: 'Local test', issuer: 'https://sso.salesos.local',
        clientId: 'salesos-local', clientSecret: secret, redirectUri: 'http://127.0.0.1:3000/workspace/sso', discovery: {},
      };
    }

    function sandboxSign(invoiceId: string, providerEventId: string, amountMinor: number, currency: string, claimedStatus: string) {
      const material = createHmac('sha256', key).update('salesos-sandbox-billing-v1').digest();
      return createHmac('sha256', material).update(`${invoiceId}|${providerEventId}|${amountMinor}|${currency}|${claimedStatus}`).digest('hex');
    }

    function post(url: string) {
      return request(app.getHttpServer()).post(url).set('x-salesos-csrf', '1');
    }

    function get(url: string) {
      return request(app.getHttpServer()).get(url).set('x-salesos-csrf', '1');
    }
  },
);

function sessionCookie(response: request.Response): string {
  const header = response.headers['set-cookie'];
  const value = Array.isArray(header) ? header[0] : header;
  if (!value) throw new Error('session cookie missing');
  return value;
}

function pair(cookie: string): string {
  return cookie.split(';')[0] ?? cookie;
}
