import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from './client';
import './load-env';
import { aggregateAnalytics, analyticsBundle, createOpportunity, exportAnalyticsReport, recoverExpiredAnalytics, saveAnalyticsReport } from './analytics-work';
import { readAnalytics } from './analytics-read';
import { withTenant } from './with-tenant';

const adminUrl = process.env.DATABASE_URL;
const appUrl = process.env.DATABASE_URL_APP;

describe.skipIf(!adminUrl || !appUrl)('analytics reconciliation', () => {
  const admin = createPrismaClient(adminUrl as string);
  const app = createPrismaClient(appUrl as string);
  const stamp = randomUUID().slice(0, 8);
  const range = { from: '2026-01-01', to: '2026-12-31', timeZone: 'UTC' };
  let tenantId = '';
  let otherId = '';
  let userId = '';

  afterAll(async () => {
    if (tenantId) await admin.tenant.delete({ where: { id: tenantId } }).catch(() => undefined);
    if (otherId) await admin.tenant.delete({ where: { id: otherId } }).catch(() => undefined);
    if (userId) await admin.user.delete({ where: { id: userId } }).catch(() => undefined);
    await Promise.all([admin.$disconnect(), app.$disconnect()]);
  });

  it('keeps measured counts, unavailable revenue, and one snapshot', async () => {
    const tenant = await admin.tenant.create({ data: { name: `Analytics ${stamp}`, slug: `analytics-${stamp}` } });
    tenantId = tenant.id;
    const other = await admin.tenant.create({ data: { name: `Analytics other ${stamp}`, slug: `analytics-b-${stamp}` } });
    otherId = other.id;
    const user = await admin.user.create({ data: { emailHmac: `analytics-${stamp}`, emailCiphertext: Buffer.from('a'), displayName: 'Analyst', status: 'ACTIVE' } });
    userId = user.id;
    await admin.membership.create({ data: { tenantId, userId, status: 'ACTIVE' } });
    await admin.membership.create({ data: { tenantId: otherId, userId, status: 'ACTIVE' } });
    const actor = { tenantId, userId };
    const account = await admin.crmAccount.create({ data: { tenantId, legalName: 'North', displayName: 'North', createdBy: userId } });
    await admin.crmLead.create({ data: { tenantId, accountId: account.id, sourceType: 'manual', stage: 'QUALIFIED', eligibilityState: 'CONSENT_UNKNOWN', createdBy: userId } });
    const connection = await admin.mailboxConnection.create({ data: { tenantId, provider: 'local', providerMailboxId: stamp, address: `${stamp}@example.com`, connectedBy: userId, status: 'CONFIGURED_UNVERIFIED', scopes: [] } });
    const thread = await admin.mailboxThread.create({ data: { tenantId, connectionId: connection.id, providerThreadId: stamp, subject: 'Stored' } });
    await admin.mailboxMessage.create({ data: { tenantId, connectionId: connection.id, threadId: thread.id, providerMessageId: stamp, direction: 'INBOUND', sender: 'buyer@example.com', provenance: 'LOCAL TEST DATA', textBody: 'Fixture' } });

    const first = await analyticsBundle(app, actor, range);
    expect(metric(first, 'crm.qualified_leads')).toMatchObject({ status: 'ACTUAL', value: '1' });
    expect(metric(first, 'email.stub')).toMatchObject({ status: 'STUB_TEST', value: '1' });
    expect(metric(first, 'email.provider_verified')).toMatchObject({ value: '0' });
    expect(metric(first, 'email.sent').status).toBe('UNAVAILABLE');
    expect(metric(first, 'meetings.external').status).toBe('UNAVAILABLE');
    expect(metric(first, 'revenue.recognized').status).toBe('UNAVAILABLE');
    expect(metric(first, 'revenue.pipeline').status).toBe('INSUFFICIENT_DATA');
    expect(metric(first, 'usage.estimated_cost').status).toBe('UNKNOWN');
    expect(first.conversion.status).toBe('HISTORY_INCOMPLETE');
    expect(first.groups.every((group) => group.count >= 5 || group.key === 'SUPPRESSED')).toBe(true);

    await createOpportunity(app, actor, { name: 'North', currency: 'USD', amountMinor: 10000, probabilityBps: 2500 });
    await createOpportunity(app, actor, { name: 'South', currency: 'INR', amountMinor: 5000, probabilityBps: 10000 });
    const money = await analyticsBundle(app, actor, range);
    expect(money.currencies).toEqual(expect.arrayContaining([
      { currency: 'USD', pipelineMinor: '10000', forecastMinor: '2500', wonMinor: '0' },
      { currency: 'INR', pipelineMinor: '5000', forecastMinor: '5000', wonMinor: '0' },
    ]));

    const saved = await saveAnalyticsReport(app, actor, 'Weekly', { metrics: ['crm.qualified_leads'], from: range.from, to: range.to, timeZone: 'UTC', grain: 'day', groupBy: null });
    const file = await exportAnalyticsReport(app, actor, saved.id, 'once');
    expect(file.body).toContain('crm.qualified_leads');
    expect(file.body).not.toContain('Fixture');
    const replay = await exportAnalyticsReport(app, actor, saved.id, 'once');
    expect(replay.jobId).toBe(file.jobId);

    await aggregateAnalytics(app, actor, range);
    await aggregateAnalytics(app, actor, range);
    expect(await admin.analyticsDailySnapshot.count({ where: { tenantId } })).toBe(1);
    await admin.crmLead.create({ data: { tenantId, accountId: account.id, sourceType: 'manual', stage: 'NEW', createdBy: userId } });
    await aggregateAnalytics(app, actor, range);
    const stored = await admin.analyticsDailySnapshot.findFirstOrThrow({ where: { tenantId } });
    const payload = stored.payload as { metrics: Array<{ key: string; value: string | null }> };
    expect(payload.metrics.find((item) => item.key === 'crm.active_leads')?.value).toBe('2');
    expect(await admin.analyticsDailySnapshot.count({ where: { tenantId } })).toBe(1);

    const hidden = await analyticsBundle(app, { tenantId: otherId, userId }, range);
    expect(metric(hidden, 'crm.qualified_leads').value).toBe('0');
    await admin.membership.update({ where: { tenantId_userId: { tenantId, userId } }, data: { status: 'SUSPENDED' } });
    await expect(analyticsBundle(app, actor, range)).rejects.toThrow(/PERMISSION_REVOKED/);
    await admin.membership.update({ where: { tenantId_userId: { tenantId, userId } }, data: { status: 'ACTIVE' } });
    await recoverExpiredAnalytics(app, actor);
  }, 40_000);

  it('labels a capped breakdown PARTIAL and keeps the full active-lead total', async () => {
    const tenant = await admin.tenant.create({ data: { name: `Cap ${stamp}`, slug: `analytics-cap-${stamp}` } });
    const user = await admin.user.create({ data: { emailHmac: `analytics-cap-${stamp}`, emailCiphertext: Buffer.from('c'), displayName: 'Analyst', status: 'ACTIVE' } });
    try {
      await admin.membership.create({ data: { tenantId: tenant.id, userId: user.id, status: 'ACTIVE' } });
      const account = await admin.crmAccount.create({ data: { tenantId: tenant.id, legalName: 'Cap', displayName: 'Cap', industry: 'Software', createdBy: user.id } });
      for (let index = 0; index < 6; index += 1) {
        await admin.crmLead.create({ data: { tenantId: tenant.id, accountId: account.id, sourceType: 'manual', stage: 'NEW', createdBy: user.id } });
      }
      const bundle = await withTenant(app, tenant.id, (tx) => readAnalytics(tx, new Date('2026-01-01T00:00:00.000Z'), new Date('2027-01-01T00:00:00.000Z'), 5));
      expect(metric(bundle, 'crm.active_leads')).toMatchObject({ status: 'ACTUAL', value: '6' });
      expect(metric(bundle, 'quality.missing_industry').status).toBe('PARTIAL');
      expect(metric(bundle, 'quality.missing_industry').note).toContain('Not a full-tenant total');
      expect(bundle.limitations.some((line) => line.startsWith('PARTIAL. Breakdown limit 5000'))).toBe(true);
      expect(bundle.groups.find((group) => group.dimension === 'industry')).toMatchObject({ key: 'Software', count: 5, status: 'PARTIAL' });
      expect(bundle.groups.find((group) => group.dimension === 'grade')).toMatchObject({ count: 6, status: 'ACTUAL' });
    } finally {
      await admin.tenant.delete({ where: { id: tenant.id } }).catch(() => undefined);
      await admin.user.delete({ where: { id: user.id } }).catch(() => undefined);
    }
  }, 40_000);
});

function metric(bundle: { metrics: Array<{ key: string; status: string; value: string | null; note?: string }> }, key: string) {
  const row = bundle.metrics.find((item) => item.key === key);
  if (!row) throw new Error(key);
  return row;
}
