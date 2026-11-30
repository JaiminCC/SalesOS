import { randomUUID } from 'node:crypto';
import { blankWorkflowGraph, type WorkflowNode } from '@salesos/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from './client';
import './load-env';
import { cloneWorkflow, createBlankWorkflow, forkWorkflowDraft, getWorkflow, publishWorkflow, saveWorkflowDraft, startWorkflow } from './index';

const adminUrl = process.env.DATABASE_URL;
const appUrl = process.env.DATABASE_URL_APP;

describe.skipIf(!adminUrl || !appUrl)('workflow editor', () => {
  const admin = createPrismaClient(adminUrl as string);
  const app = createPrismaClient(appUrl as string);
  const stamp = randomUUID().slice(0, 8);
  let tenantId = '';
  let userId = '';

  afterAll(async () => {
    if (tenantId) await admin.tenant.delete({ where: { id: tenantId } }).catch(() => undefined);
    if (userId) await admin.user.delete({ where: { id: userId } }).catch(() => undefined);
    await Promise.all([admin.$disconnect(), app.$disconnect()]);
  });

  it('saves drafts, rejects a cycle, and keeps a published version immutable', async () => {
    const tenant = await admin.tenant.create({ data: { name: `Editor ${stamp}`, slug: `editor-${stamp}` } });
    tenantId = tenant.id;
    const user = await admin.user.create({ data: { emailHmac: `editor-${stamp}`, emailCiphertext: Buffer.from('e'), displayName: 'Editor', status: 'ACTIVE' } });
    userId = user.id;
    await admin.membership.create({ data: { tenantId, userId, status: 'ACTIVE' } });
    const actor = { tenantId, userId };
    const created = await createBlankWorkflow(app, actor, 'Blank');
    const added = step('qualify', 'LEAD_QUALIFICATION', 'crm.lead.qualify', ['knowledge']);
    const saved = await saveWorkflowDraft(app, actor, { definitionId: created.id, revision: created.revision, graph: [...blankWorkflowGraph(), added], maxSteps: 8 });
    expect(saved.saved).toBe(true);
    expect(saved.validation.ok).toBe(true);
    const cycle = blankWorkflowGraph().map((item) => ({ ...item, dependsOn: ['knowledge'] }));
    const rejected = await saveWorkflowDraft(app, actor, { definitionId: created.id, revision: saved.revision, graph: cycle, maxSteps: 8 });
    expect(rejected.validation).toMatchObject({ ok: false, code: 'CYCLE' });
    await expect(publishWorkflow(app, actor, created.id)).rejects.toThrow(/CYCLE/);
    const repaired = await saveWorkflowDraft(app, actor, { definitionId: created.id, revision: rejected.revision, graph: blankWorkflowGraph(), maxSteps: 8 });
    await publishWorkflow(app, actor, created.id);
    await expect(saveWorkflowDraft(app, actor, { definitionId: created.id, revision: repaired.revision, graph: blankWorkflowGraph(), maxSteps: 8 })).rejects.toThrow(/PUBLISHED_IMMUTABLE/);
    const forked = await forkWorkflowDraft(app, actor, created.id);
    expect(forked.versionNumber).toBe(2);
    const copy = await cloneWorkflow(app, actor, created.id);
    const loaded = await getWorkflow(app, actor, copy.id);
    expect(loaded.graph).toHaveLength(1);
    expect(loaded.state).toBe('DRAFT');
    await expect(startWorkflow(app, actor, { definitionId: copy.id, goal: 'Unpublished', defer: true })).rejects.toThrow(/NOT_FOUND/);
  });
});

function step(stepKey: string, agentType: WorkflowNode['agentType'], tool: string, dependsOn: string[]): WorkflowNode {
  return { stepKey, agentType, tool, dependsOn, approval: 'none', sideEffect: 'INTERNAL_PROPOSAL' };
}
