import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve as resolvePath } from 'node:path';
import { advanceWorkflow, acceptModelWorkflow, createBlankWorkflow, createPrismaClient, publishWorkflow, saveWorkflowDraft, startWorkflow, type WorkflowPause } from '@salesos/database';
import { templateGraph, type WorkflowNode } from '@salesos/shared';
import { killDuringModelHttp } from './workflow-model-kill';
import { afterAll, describe, expect, it } from 'vitest';

const adminUrl = process.env.DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;

describe.skipIf(!adminUrl || !workerUrl)('workflow kill matrix', () => {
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

  it('rolls back each open checkpoint and commits exactly once afterward', async () => {
    const tenant = await admin.tenant.create({ data: { name: `Matrix ${stamp}`, slug: `matrix-${stamp}` } });
    tenantId = tenant.id;
    const user = await admin.user.create({ data: { emailHmac: `matrix-${stamp}`, emailCiphertext: Buffer.from('m'), displayName: 'Owner', status: 'ACTIVE' } });
    userId = user.id;
    await admin.membership.create({ data: { tenantId, userId, status: 'ACTIVE' } });
    const account = await admin.crmAccount.create({ data: { tenantId, legalName: 'North', displayName: 'North', createdBy: userId } });
    await admin.crmLead.create({ data: { tenantId, accountId: account.id, sourceType: 'manual', createdBy: userId } });
    const connection = await admin.mailboxConnection.create({ data: { tenantId, provider: 'local', providerMailboxId: stamp, address: `${stamp}@example.com`, connectedBy: userId, status: 'CONFIGURED_UNVERIFIED', scopes: [] } });
    const thread = await admin.mailboxThread.create({ data: { tenantId, connectionId: connection.id, providerThreadId: stamp } });
    await admin.mailboxMessage.create({ data: { tenantId, connectionId: connection.id, threadId: thread.id, providerMessageId: stamp, direction: 'INBOUND', sender: 'buyer@example.com', provenance: 'LOCAL_CAPTURE' } });
    const chat = await admin.whatsappConnection.create({ data: { tenantId, displayName: 'Line', mode: 'MANUAL', wabaId: `8${stamp}`, readiness: 'CONFIGURED_UNVERIFIED', createdBy: userId } });
    const phone = await admin.whatsappPhoneNumber.create({ data: { tenantId, connectionId: chat.id, wabaId: chat.wabaId, providerPhoneId: `2${stamp}`, displayNumber: '+15550003333', verificationState: 'UNVERIFIED' } });
    const conversation = await admin.whatsappConversation.create({ data: { tenantId, phoneId: phone.id, customerE164: '+15551230001', state: 'OPEN', windowState: 'WINDOW_OPEN', lastInboundAt: new Date() } });
    await admin.whatsappMessage.create({ data: { tenantId, conversationId: conversation.id, providerMessageId: `wamid.matrix.${stamp}`, direction: 'INBOUND', messageType: 'text', providerTimestamp: new Date(), origin: 'LOCAL_CAPTURE', processingStatus: 'STORED' } });
    await admin.calendarRule.create({ data: { tenantId, organizerId: userId, timeZone: 'UTC', workingHours: [{ weekday: 1, startMinute: 540, endMinute: 1020 }], createdBy: userId } });
    await admin.calendarMeetingType.create({ data: { tenantId, name: 'Review', durationMinutes: 30, locationType: 'VIRTUAL_PENDING', timeZone: 'UTC', createdBy: userId } });
    const actor = { tenantId, userId };
    const results: Record<string, string> = {};

    results.A = await recover('before-claim', knowledge());
    results.B = await recover('after-claim', knowledge());
    results.E = await recover('during-domain', knowledge());
    results.F = await committed('after-step', knowledge());
    results.G = await recover('during-domain', node('discovery', 'LEAD_DISCOVERY', 'crm.lead.search'), () => admin.crmEvidence.count({ where: { tenantId } }));
    results.H = await recover('during-domain', node('campaign', 'CAMPAIGN_STRATEGY', 'campaign.prepare', [], 'required'), () => admin.campaign.count({ where: { tenantId } }));
    results.I = await recover('during-domain', node('email', 'EMAIL_CONVERSATION', 'email.draft.propose', [], 'required'), () => admin.mailboxDraft.count({ where: { tenantId } }));
    results.J = await recover('during-domain', node('whatsapp', 'WHATSAPP_CONVERSATION', 'whatsapp.draft.propose'), () => admin.whatsappDraft.count({ where: { tenantId } }));
    results.K = await recover('during-domain', { ...node('meeting', 'MEETING_SCHEDULING', 'calendar.slot.propose', [], 'required'), condition: 'evidence-present' }, () => admin.calendarMeeting.count({ where: { tenantId } }));
    results.L = await recover('during-approval', node('campaign', 'CAMPAIGN_STRATEGY', 'campaign.prepare', [], 'required'), () => admin.agentApprovalBinding.count({ where: { tenantId } }));
    results.N = await recover('during-budget', knowledge());
    const cancelRun = await prepare(knowledge());
    const cancelCode = await signal('during-cancel', cancelRun);
    expect(cancelCode.signal).toBe('SIGKILL');
    expect((await admin.agentWorkflowRun.findUniqueOrThrow({ where: { tenantId_id: { tenantId, id: cancelRun } } })).state).toBe('ACTIVE');
    expect((await advanceWorkflow(worker, actor, cancelRun)).advanced).toBe(true);
    results.M = 'PASS';
    const modelRun = await prepare(node('campaign', 'CAMPAIGN_STRATEGY', 'campaign.prepare', [], 'required'));
    results.C = await killDuringModelHttp({ tenantId, userId, runId: modelRun, worker, admin });
    const beforeUsage = await admin.llmUsage.count({ where: { tenantId } });
    const afterModel = await signal('after-model');
    expect(afterModel.signal).toBe('SIGKILL');
    expect(await admin.llmUsage.count({ where: { tenantId } })).toBe(beforeUsage);
    await acceptModelWorkflow(worker, { tenantId, userId }, { name: 'Recovered plan', raw: { nodes: templateGraph('LEAD_RESEARCH_AND_QUALIFICATION').slice(0, 2) }, provider: 'ollama', model: 'gemma4:e4b', inputTokens: 1, outputTokens: 1 });
    expect(await admin.llmUsage.count({ where: { tenantId } })).toBe(beforeUsage + 1);
    results.D = 'PASS';
    expect(await admin.mailboxSendAttempt.count({ where: { tenantId } })).toBe(0);
    expect(await admin.calendarExternalLink.count({ where: { tenantId } })).toBe(0);
    expect(results).toMatchObject({ A: 'PASS', B: 'PASS', C: 'PASS', D: 'PASS', E: 'PASS', F: 'PASS', G: 'PASS', H: 'PASS', I: 'PASS', J: 'PASS', K: 'PASS', L: 'PASS', M: 'PASS', N: 'PASS' });
  }, 180_000);

  async function recover(pause: WorkflowPause, graphNode: WorkflowNode, domainCount?: () => Promise<number>): Promise<string> {
    const runId = await prepare(graphNode);
    const before = domainCount ? await domainCount() : await admin.agentContextArtifact.count({ where: { tenantId, runId } });
    const killed = await signal(pause, runId);
    if (killed.signal !== 'SIGKILL') throw new Error(`${pause} child failed ${JSON.stringify(killed)}`);
    const rolled = domainCount ? await domainCount() : await admin.agentContextArtifact.count({ where: { tenantId, runId } });
    expect(rolled).toBe(before);
    await advanceWorkflow(worker, { tenantId, userId }, runId);
    const after = domainCount ? await domainCount() : await admin.agentContextArtifact.count({ where: { tenantId, runId } });
    expect(after).toBe(before + 1);
    return 'PASS';
  }

  async function committed(pause: WorkflowPause, graphNode: WorkflowNode): Promise<string> {
    const runId = await prepare(graphNode);
    const killed = await signal(pause, runId);
    if (killed.signal !== 'SIGKILL') throw new Error(`${pause} child failed ${JSON.stringify(killed)}`);
    expect(await admin.agentContextArtifact.count({ where: { tenantId, runId } })).toBe(1);
    const again = await advanceWorkflow(worker, { tenantId, userId }, runId);
    expect(again.advanced).toBe(false);
    expect(await admin.agentContextArtifact.count({ where: { tenantId, runId } })).toBe(1);
    return 'PASS';
  }

  async function prepare(graphNode: WorkflowNode): Promise<string> {
    const created = await createBlankWorkflow(worker, { tenantId, userId }, graphNode.stepKey);
    const saved = await saveWorkflowDraft(worker, { tenantId, userId }, { definitionId: created.id, revision: created.revision, graph: [graphNode], maxSteps: 4 });
    if (!saved.validation.ok) throw new Error(saved.validation.code);
    await publishWorkflow(worker, { tenantId, userId }, created.id);
    const started = await startWorkflow(worker, { tenantId, userId }, { definitionId: created.id, goal: graphNode.stepKey, defer: true });
    return started.id;
  }

  function signal(pause: string, runId = ''): Promise<{ code: number | null; signal: NodeJS.Signals | null }> {
    return new Promise((resolve, reject) => {
      const child: ChildProcess = spawn(process.execPath, ['--import', 'tsx', resolvePath(process.cwd(), 'src/workflow-crash.ts'), pause], {
        cwd: process.cwd(),
        env: { ...process.env, SALESOS_WORKFLOW_TENANT: tenantId, SALESOS_WORKFLOW_USER: userId, SALESOS_WORKFLOW_RUN: runId },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error(`${pause} checkpoint timed out`)); }, 20000);
      child.stdout?.on('data', (chunk: Buffer) => {
        if (!chunk.toString().includes('checkpoint')) return;
        clearTimeout(timer);
        child.kill('SIGKILL');
      });
      child.on('exit', (code, exitSignal) => {
        clearTimeout(timer);
        resolve({ code, signal: exitSignal });
      });
      child.on('error', reject);
    });
  }
});

function knowledge(): WorkflowNode {
  return node('knowledge', 'PRODUCT_KNOWLEDGE', 'product.knowledge.read');
}

function node(stepKey: string, agentType: WorkflowNode['agentType'], tool: string, dependsOn: string[] = [], approval: 'none' | 'required' = 'none'): WorkflowNode {
  return { stepKey, agentType, tool, dependsOn, approval, sideEffect: 'PURE_READ' };
}
