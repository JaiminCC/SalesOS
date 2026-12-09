import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from './client';
import { assignPlan, createDraftInvoice, ensureTrial, recordSandboxPayment, reserveUsage, saveBillingAccount } from './enterprise-billing';
import { saveOidcProvider } from './enterprise-access';
import './load-env';
import { sandboxSignature, signLocalOidc, verifyLocalOidc } from './oidc-token';
import { encryptField } from './crypto';
import { generateTotpSecret, totpCode, verifyTotp } from './totp';
import { externalActionAuthorized } from '@salesos/shared';

const adminUrl = process.env.DATABASE_URL;
const appUrl = process.env.DATABASE_URL_APP;
const identityUrl = process.env.DATABASE_URL_IDENTITY;

describe.skipIf(!adminUrl || !appUrl || !identityUrl)('enterprise foundation', () => {
  const admin = createPrismaClient(adminUrl as string);
  const app = createPrismaClient(appUrl as string);
  const identity = createPrismaClient(identityUrl as string);
  const stamp = randomUUID().slice(0, 8);
  let tenantId = '';
  let otherId = '';
  let userId = '';

  afterAll(async () => {
    if (tenantId) await admin.tenant.delete({ where: { id: tenantId } }).catch(() => undefined);
    if (otherId) await admin.tenant.delete({ where: { id: otherId } }).catch(() => undefined);
    if (userId) await admin.user.delete({ where: { id: userId } }).catch(() => undefined);
    await Promise.all([admin.$disconnect(), app.$disconnect(), identity.$disconnect()]);
  });

  it('enforces trial entitlements, quotas, sandbox payments, and tenant isolation', async () => {
    const tenant = await admin.tenant.create({ data: { name: `Enterprise ${stamp}`, slug: `enterprise-${stamp}` } });
    tenantId = tenant.id;
    const other = await admin.tenant.create({ data: { name: `Enterprise other ${stamp}`, slug: `enterprise-b-${stamp}` } });
    otherId = other.id;
    const user = await admin.user.create({
      data: { emailHmac: `enterprise-${stamp}`, emailCiphertext: Buffer.from('enterprise'), displayName: 'Owner', status: 'ACTIVE' },
    });
    userId = user.id;
    const actor = { tenantId, userId };
    const previousEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      await expect(saveOidcProvider(app, actor, {
        providerKey: 'local',
        kind: 'LOCAL_TEST',
        displayName: 'Local',
        issuer: 'https://issuer.example',
        clientId: 'client',
        secretCiphertext: encryptField('secret', Buffer.alloc(32, 1)),
        redirectUris: ['https://app.example/callback'],
        discovery: {},
      })).rejects.toThrow(/LOCAL_TEST_PROVIDER_REFUSED/);
    } finally {
      process.env.NODE_ENV = previousEnv;
    }
    const policy = await admin.$queryRaw<Array<{ prosecdef: boolean; owner: string }>>`
      SELECT prosecdef, pg_get_userbyid(proowner) AS owner
      FROM pg_proc
      WHERE proname = 'tenant_login_policy'`;
    expect(policy[0]?.prosecdef).toBe(true);
    expect(policy[0]?.owner).toBe('salesos_directory');
    const trial = await ensureTrial(app, actor);
    expect(trial.status).toBe('TRIALING');
    await expect(assignPlan(app, actor, 'ENTERPRISE', false)).rejects.toThrow(/PAID_ASSIGNMENT_REQUIRES_PLATFORM/);
    await expect(saveOidcProvider(app, actor, {
      providerKey: 'local',
      kind: 'LOCAL_TEST',
      displayName: 'Local',
      issuer: 'https://issuer.example',
      clientId: 'client',
      secretCiphertext: encryptField('secret', Buffer.alloc(32, 1)),
      redirectUris: ['https://app.example/callback'],
      discovery: {},
    })).rejects.toThrow(/ENTITLEMENT_DENIED|SSO_PROVIDER|/);
    const opened = await assignPlan(app, actor, 'FREE_TRIAL', false);
    expect(opened.planCode).toBe('FREE_TRIAL');
    await admin.subscription.updateMany({ where: { tenantId }, data: { crmLeadLimit: 1 } });
    const first = await reserveUsage(app, actor, 'crm.leads', `event-${stamp}`, 1);
    const replay = await reserveUsage(app, actor, 'crm.leads', `event-${stamp}`, 1);
    expect(replay.duplicate).toBe(true);
    expect(replay.id).toBe(first.id);
    await expect(reserveUsage(app, actor, 'crm.leads', `event-b-${stamp}`, 1)).rejects.toThrow(/QUOTA_EXCEEDED/);
    const key = Buffer.alloc(32, 7);
    await saveBillingAccount(app, actor, {
      contactName: 'Ada',
      emailHmac: 'hmac',
      emailCiphertext: encryptField('ada@example.com', key),
      address: { country: 'IN' },
      taxProfile: { gstin: '' },
      currency: 'USD',
    });
    const draft = await createDraftInvoice(app, actor, { description: 'Trial', quantity: 1, unitMinor: 100, currency: 'USD' });
    expect(draft.status).toBe('DRAFT');
    await expect(recordSandboxPayment(app, actor, {
      invoiceId: draft.id, providerEventId: `pay-${stamp}`, amountMinor: 100, currency: 'USD', claimedStatus: 'PAID_VERIFIED',
    })).rejects.toThrow(/SANDBOX_CANNOT_VERIFY_PAYMENT/);
    const hidden = await app.invoice.findMany();
    expect(hidden).toEqual([]);
    const foreign = await ensureTrial(app, { tenantId: otherId, userId });
    expect(foreign.id).not.toBe(opened.id);
    const operators = await identity.$queryRaw<Array<{ id: string }>>`SELECT * FROM public.list_platform_tenants(${userId}::uuid)`;
    expect(operators).toEqual([]);
  });

  it('rejects replayed TOTP codes and forged OIDC or payment signatures', () => {
    const secret = generateTotpSecret();
    const code = totpCode(secret);
    const first = verifyTotp(secret, code, null);
    expect(first.ok).toBe(true);
    expect(verifyTotp(secret, code, first.step).ok).toBe(false);
    const claims = { iss: 'https://issuer.example', aud: 'client', sub: 'subject', nonce: 'nonce', exp: Math.floor(Date.now() / 1000) + 60, email_verified: true };
    const token = signLocalOidc(claims, 'secret');
    expect(verifyLocalOidc(token, 'secret', { issuer: claims.iss, audience: claims.aud, nonce: claims.nonce }).sub).toBe('subject');
    expect(() => verifyLocalOidc(token, 'other', { issuer: claims.iss, audience: claims.aud, nonce: claims.nonce })).toThrow(/OIDC_SIGNATURE_INVALID/);
    expect(() => verifyLocalOidc(token, 'secret', { issuer: 'https://evil.example', audience: claims.aud, nonce: claims.nonce })).toThrow(/OIDC_ISSUER_MISMATCH/);
    const body = '{"status":"paid"}';
    const signature = sandboxSignature(body, 'sandbox');
    expect(sandboxSignature(body, 'sandbox')).toBe(signature);
    expect(sandboxSignature(body, 'forged')).not.toBe(signature);
    expect(externalActionAuthorized({ flag: true, providerVerified: false, operationalApproval: false, liveMode: false })).toBe(false);
  });
});
