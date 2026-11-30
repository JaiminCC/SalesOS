import { randomUUID } from 'node:crypto';
import { createBlankWorkflow, createPrismaClient, publishWorkflow, saveWorkflowDraft, startWorkflow } from '@salesos/database';
import type { WorkflowNode } from '@salesos/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { killDuringModelHttp } from './workflow-model-kill';

const adminUrl = process.env.DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;

describe.skipIf(!adminUrl || !workerUrl)('deterministic model HTTP kill', () => {
  const admin = createPrismaClient(adminUrl as string);
  const worker = createPrismaClient(workerUrl as string);
  const stamp = randomUUID().slice(0, 8);
  let tenantId = '';
  let userId = '';

  afterAll(async () => {
    if (tenantId) await admin.tenant.delete({ where: { id: tenantId } }).catch(() => undefined);
    if (userId) await admin.user.delete({ where: { id: userId } }).catch(() => undefined);
    await Promise.all([admin.$disconnect(), worker.$disconnect()]);
  });

  it('kills the process while the model HTTP request is held and recovers one result', async () => {
    const tenant = await admin.tenant.create({ data: { name: `Model kill ${stamp}`, slug: `model-kill-${stamp}` } });
    tenantId = tenant.id;
    const user = await admin.user.create({ data: { emailHmac: `model-kill-${stamp}`, emailCiphertext: Buffer.from('k'), displayName: 'Owner', status: 'ACTIVE' } });
    userId = user.id;
    await admin.membership.create({ data: { tenantId, userId, status: 'ACTIVE' } });
    const account = await admin.crmAccount.create({ data: { tenantId, legalName: 'North', displayName: 'North', createdBy: userId } });
    await admin.crmLead.create({ data: { tenantId, accountId: account.id, sourceType: 'manual', createdBy: userId } });
    const actor = { tenantId, userId };
    const created = await createBlankWorkflow(worker, actor, 'Model kill');
    const node: WorkflowNode = { stepKey: 'campaign', agentType: 'CAMPAIGN_STRATEGY', tool: 'campaign.prepare', dependsOn: [], approval: 'required', sideEffect: 'INTERNAL_PROPOSAL' };
    const saved = await saveWorkflowDraft(worker, actor, { definitionId: created.id, revision: created.revision, graph: [node], maxSteps: 4 });
    expect(saved.validation.ok).toBe(true);
    await publishWorkflow(worker, actor, created.id);
    const started = await startWorkflow(worker, actor, { definitionId: created.id, goal: 'model-kill', defer: true });
    await expect(killDuringModelHttp({ tenantId, userId, runId: started.id, worker, admin })).resolves.toBe('PASS');
  }, 40_000);
});
