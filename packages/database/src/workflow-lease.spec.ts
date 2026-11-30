import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from './client';
import './load-env';
import { claimWorkflowLease, commitWorkflowLease, createBlankWorkflow, publishWorkflow, recoverExpiredLeases, startWorkflow } from './index';

const adminUrl = process.env.DATABASE_URL;
const appUrl = process.env.DATABASE_URL_APP;

describe.skipIf(!adminUrl || !appUrl)('workflow lease expiry', () => {
  const admin = createPrismaClient(adminUrl as string);
  const app = createPrismaClient(appUrl as string);
  const stamp = randomUUID().slice(0, 8);
  let tenantId = '';
  let userId = '';
  let otherId = '';

  afterAll(async () => {
    if (tenantId) await admin.tenant.delete({ where: { id: tenantId } }).catch(() => undefined);
    if (userId) await admin.user.delete({ where: { id: userId } }).catch(() => undefined);
    if (otherId) await admin.user.delete({ where: { id: otherId } }).catch(() => undefined);
    await Promise.all([admin.$disconnect(), app.$disconnect()]);
  });

  it('lets a second worker commit after the lease expires and fences the late commit', async () => {
    const tenant = await admin.tenant.create({ data: { name: `Lease ${stamp}`, slug: `lease-${stamp}` } });
    tenantId = tenant.id;
    const first = await admin.user.create({ data: { emailHmac: `lease-a-${stamp}`, emailCiphertext: Buffer.from('a'), displayName: 'Worker A', status: 'ACTIVE' } });
    const second = await admin.user.create({ data: { emailHmac: `lease-b-${stamp}`, emailCiphertext: Buffer.from('b'), displayName: 'Worker B', status: 'ACTIVE' } });
    userId = first.id;
    otherId = second.id;
    await admin.membership.createMany({ data: [first, second].map((user) => ({ tenantId, userId: user.id, status: 'ACTIVE' as const })) });
    const created = await createBlankWorkflow(app, { tenantId, userId }, 'Lease');
    await publishWorkflow(app, { tenantId, userId }, created.id);
    const started = await startWorkflow(app, { tenantId, userId }, { definitionId: created.id, goal: 'Lease', maxSteps: 2, defer: true });
    const claimed = await claimWorkflowLease(app, { tenantId, userId }, started.id, 40);
    await new Promise((resolve) => setTimeout(resolve, 60));
    const recovered = await recoverExpiredLeases(app, { tenantId, userId: otherId }, started.id);
    expect(recovered.released).toBe(1);
    const next = await claimWorkflowLease(app, { tenantId, userId: otherId }, started.id, 30_000);
    const committed = await commitWorkflowLease(app, { tenantId, userId: otherId }, started.id, next.stepKey, next.leaseVersion);
    expect(committed.stepKey).toBe(claimed.stepKey);
    expect(committed.state).toBe('COMPLETED');
    await expect(commitWorkflowLease(app, { tenantId, userId }, started.id, claimed.stepKey, claimed.leaseVersion)).rejects.toThrow(/LEASE_LOST/);
    expect(await admin.agentContextArtifact.count({ where: { tenantId, runId: started.id, stepKey: claimed.stepKey } })).toBe(1);
    const run = await admin.agentWorkflowRun.findUniqueOrThrow({ where: { tenantId_id: { tenantId, id: started.id } } });
    expect(run.consumedSteps).toBe(1);
    expect(await admin.mailboxSendAttempt.count({ where: { tenantId } })).toBe(0);
  });
});
