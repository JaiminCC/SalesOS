import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { accountCrmLeadUsage, completeUsage } from './enterprise-billing';
import { createPrismaClient } from './client';
import './load-env';
import { withTenant } from './with-tenant';

const adminUrl = process.env.DATABASE_URL;
const appUrl = process.env.DATABASE_URL_APP;

describe.skipIf(!adminUrl || !appUrl)('lead usage atomicity', () => {
  const admin = createPrismaClient(adminUrl as string);
  const app = createPrismaClient(appUrl as string);
  const stamp = randomUUID().slice(0, 8);
  let tenantId = '';
  let otherId = '';
  let userId = '';
  let accountId = '';

  beforeAll(async () => {
    const tenant = await admin.tenant.create({ data: { name: `Meter ${stamp}`, slug: `meter-${stamp}` } });
    const other = await admin.tenant.create({ data: { name: `Meter other ${stamp}`, slug: `meter-b-${stamp}` } });
    const user = await admin.user.create({
      data: { emailHmac: `meter-${stamp}`, emailCiphertext: Buffer.from('meter'), displayName: 'Meter owner', status: 'ACTIVE' },
    });
    const account = await admin.crmAccount.create({
      data: { tenantId: tenant.id, legalName: 'Harbor', displayName: 'Harbor', createdBy: user.id },
    });
    tenantId = tenant.id;
    otherId = other.id;
    userId = user.id;
    accountId = account.id;
  });

  afterAll(async () => {
    if (tenantId) await admin.tenant.delete({ where: { id: tenantId } }).catch(() => undefined);
    if (otherId) await admin.tenant.delete({ where: { id: otherId } }).catch(() => undefined);
    if (userId) await admin.user.delete({ where: { id: userId } }).catch(() => undefined);
    await Promise.all([admin.$disconnect(), app.$disconnect()]);
  });

  it('records one completed entry when the lead commits', async () => {
    await reset();
    const sourceEventId = randomUUID();
    const settled = await withTenant(app, tenantId, (tx) => accountCrmLeadUsage(tx, actor(), sourceEventId, () => insertLead(tx, sourceEventId)));
    expect(settled.duplicate).toBe(false);
    expect(settled.state).toBe('COMPLETED');
    const usage = await admin.usageMeterEntry.findMany({ where: { tenantId, dimension: 'crm.leads' } });
    expect(usage).toHaveLength(1);
    expect(usage[0]?.sourceEventId).toBe(sourceEventId);
    expect(usage[0]?.amount).toBe(1);
    expect(await admin.crmLead.count({ where: { tenantId, id: sourceEventId } })).toBe(1);
  });

  it('does not add usage or a second lead for the same source event', async () => {
    await reset();
    const sourceEventId = randomUUID();
    await withTenant(app, tenantId, (tx) => accountCrmLeadUsage(tx, actor(), sourceEventId, () => insertLead(tx, sourceEventId)));
    let persisted = false;
    const replay = await withTenant(app, tenantId, (tx) => accountCrmLeadUsage(tx, actor(), sourceEventId, async () => {
      persisted = true;
      return insertLead(tx, randomUUID());
    }));
    expect(replay.duplicate).toBe(true);
    expect(persisted).toBe(false);
    expect(await admin.usageMeterEntry.count({ where: { tenantId, dimension: 'crm.leads' } })).toBe(1);
    expect(await admin.crmLead.count({ where: { tenantId } })).toBe(1);
  });

  it('rolls the lead and the meter back together when lead persistence throws', async () => {
    await reset();
    const sourceEventId = randomUUID();
    await expect(withTenant(app, tenantId, (tx) => accountCrmLeadUsage(tx, actor(), sourceEventId, async () => {
      await insertLead(tx, sourceEventId);
      throw new Error('LEAD_WRITE_FAILED');
    }))).rejects.toThrow(/LEAD_WRITE_FAILED/);
    expect(await admin.crmLead.count({ where: { tenantId } })).toBe(0);
    expect(await admin.usageMeterEntry.count({ where: { tenantId } })).toBe(0);
  });

  it('rolls the lead back when the meter insert fails', async () => {
    await reset();
    const sourceEventId = randomUUID();
    await expect(withTenant(app, tenantId, (tx) => accountCrmLeadUsage(tx, actor(), sourceEventId, async () => {
      await insertLead(tx, sourceEventId);
      await tx.usageMeterEntry.create({
        data: { tenantId, dimension: 'crm.leads', sourceEventId, amount: 1, state: 'COMPLETED', periodStart: new Date() },
      });
      return sourceEventId;
    }))).rejects.toThrow();
    expect(await admin.crmLead.count({ where: { tenantId } })).toBe(0);
    expect(await admin.usageMeterEntry.count({ where: { tenantId } })).toBe(0);
  });

  it('refuses a lead once the quota is exhausted', async () => {
    await reset(1);
    await withTenant(app, tenantId, (tx) => accountCrmLeadUsage(tx, actor(), randomUUID(), () => insertLead(tx, randomUUID())));
    let persisted = false;
    await expect(withTenant(app, tenantId, (tx) => accountCrmLeadUsage(tx, actor(), randomUUID(), async () => {
      persisted = true;
      return insertLead(tx, randomUUID());
    }))).rejects.toThrow(/QUOTA_EXCEEDED/);
    expect(persisted).toBe(false);
    expect(await admin.crmLead.count({ where: { tenantId } })).toBe(1);
    expect(await admin.usageMeterEntry.count({ where: { tenantId, state: 'COMPLETED' } })).toBe(1);
  });

  it('lets concurrent creates keep the quota', async () => {
    await reset(1);
    const ready = startTogether(2);
    const attempts = await Promise.allSettled([0, 1].map(async () => {
      await ready();
      const sourceEventId = randomUUID();
      return withTenant(app, tenantId, (tx) => accountCrmLeadUsage(tx, actor(), sourceEventId, () => insertLead(tx, sourceEventId)));
    }));
    const fulfilled = attempts.filter((attempt) => attempt.status === 'fulfilled');
    const rejected = attempts.filter((attempt) => attempt.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(String((rejected[0] as PromiseRejectedResult).reason)).toContain('QUOTA_EXCEEDED');
    expect(await admin.crmLead.count({ where: { tenantId } })).toBe(1);
    expect(await admin.usageMeterEntry.count({ where: { tenantId, state: 'COMPLETED' } })).toBe(1);
  });

  it('completes a reserved source once and ignores a repeated delivery', async () => {
    await reset();
    const sourceEventId = randomUUID();
    await admin.usageMeterEntry.create({
      data: { tenantId, dimension: 'crm.leads', sourceEventId, amount: 1, state: 'RESERVED', periodStart: new Date() },
    });
    const recovered = await withTenant(app, tenantId, (tx) => accountCrmLeadUsage(tx, actor(), sourceEventId, () => insertLead(tx, sourceEventId)));
    expect(recovered.state).toBe('COMPLETED');
    expect(recovered.duplicate).toBe(false);
    const replay = await withTenant(app, tenantId, (tx) => accountCrmLeadUsage(tx, actor(), sourceEventId, () => insertLead(tx, randomUUID())));
    expect(replay.duplicate).toBe(true);
    const rows = await admin.usageMeterEntry.findMany({ where: { tenantId, sourceEventId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.state).toBe('COMPLETED');
    expect(rows[0]?.amount).toBe(1);
    expect(await admin.crmLead.count({ where: { tenantId } })).toBe(1);
  });

  it('keeps another tenant from reserving or completing this usage', async () => {
    await reset();
    const sourceEventId = randomUUID();
    await withTenant(app, tenantId, (tx) => accountCrmLeadUsage(tx, actor(), sourceEventId, () => insertLead(tx, sourceEventId)));
    await expect(completeUsage(app, { tenantId: otherId, userId }, sourceEventId, 'crm.leads')).rejects.toThrow(/USAGE_NOT_FOUND/);
    await expect(withTenant(app, otherId, (tx) => tx.usageMeterEntry.create({
      data: { tenantId, dimension: 'crm.leads', sourceEventId: `cross-${stamp}`, amount: 1, state: 'COMPLETED', periodStart: new Date() },
    }))).rejects.toThrow();
    const rows = await admin.usageMeterEntry.findMany({ where: { tenantId, dimension: 'crm.leads' } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.sourceEventId).toBe(sourceEventId);
    expect(await admin.usageMeterEntry.count({ where: { tenantId: otherId } })).toBe(0);
  });

  it('blocks a suspended tenant before a lead or meter row exists', async () => {
    await reset();
    await admin.tenant.update({ where: { id: tenantId }, data: { status: 'SUSPENDED' } });
    await expect(withTenant(app, tenantId, (tx) => accountCrmLeadUsage(tx, actor(), randomUUID(), () => insertLead(tx, randomUUID())))).rejects.toThrow(/TENANT_SUSPENDED/);
    expect(await admin.crmLead.count({ where: { tenantId } })).toBe(0);
    expect(await admin.usageMeterEntry.count({ where: { tenantId } })).toBe(0);
    await admin.tenant.update({ where: { id: tenantId }, data: { status: 'ACTIVE' } });
  });

  function actor() {
    return { tenantId, userId };
  }

  async function reset(crmLeadLimit = 1000) {
    await admin.crmLead.deleteMany({ where: { tenantId } });
    await admin.usageMeterEntry.deleteMany({ where: { tenantId } });
    await admin.tenant.update({ where: { id: tenantId }, data: { status: 'ACTIVE' } });
    await admin.subscription.updateMany({ where: { tenantId }, data: { crmLeadLimit, status: 'TRIALING' } });
  }

  function insertLead(tx: Parameters<Parameters<typeof withTenant>[2]>[0], sourceEventId: string) {
    return tx.crmLead.create({
      data: { id: sourceEventId, tenantId, accountId, sourceType: 'manual', createdBy: userId },
    });
  }
});

function startTogether(count: number): () => Promise<void> {
  let arrived = 0;
  let openGate: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => {
    openGate = resolve;
  });
  return () => {
    arrived += 1;
    if (arrived === count) openGate();
    return opened;
  };
}
