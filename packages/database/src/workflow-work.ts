import { createHash } from 'node:crypto';
import { writeSync } from 'node:fs';
import type { Prisma, PrismaClient } from '@prisma/client';
import { AGENT_DIRECTORY, WORKFLOW_ADVANCE_EVENT, compileModelPlan, decideWorkflowPolicy, templateGraph, validateWorkflowGraph, type WorkflowNode, type WorkflowTemplate } from '@salesos/shared';
import { withTenant } from './with-tenant';
import { artifactHash, performWorkflowStep } from './workflow-perform';
import { WorkflowError, type Actor, type WorkflowPause } from './workflow-types';

type Client = Prisma.TransactionClient;
const TERMINAL = ['COMPLETED', 'FAILED', 'CANCELLED', 'BUDGET_EXCEEDED'];

export async function workflowOverview(prisma: PrismaClient, actor: Actor) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const [runs, waiting, handoffs] = await Promise.all([
      tx.agentWorkflowRun.groupBy({ by: ['state'], where: { tenantId: actor.tenantId }, _count: { _all: true } }),
      tx.agentWorkflowStep.count({ where: { tenantId: actor.tenantId, state: 'WAITING_APPROVAL' } }),
      tx.agentHandoffRequest.count({ where: { tenantId: actor.tenantId, status: 'OPEN' } }),
    ]);
    const count = (state: string) => runs.find((row) => row.state === state)?._count._all ?? 0;
    return {
      agents: AGENT_DIRECTORY.length,
      active: count('ACTIVE'),
      completed: count('COMPLETED'),
      failed: count('FAILED'),
      paused: count('PAUSED'),
      waitingApproval: waiting,
      openHandoffs: handoffs,
      externalSend: 'BLOCKED_BY_POLICY',
      emailsSent: 0,
      whatsappSent: 0,
      externalMeetings: 0,
    };
  });
}

export function workflowDirectory() {
  return AGENT_DIRECTORY.map((agent) => ({ ...agent, externalSend: 'BLOCKED_BY_POLICY' as const }));
}

export async function listWorkflowRuns(prisma: PrismaClient, actor: Actor) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const rows = await tx.agentWorkflowRun.findMany({ where: { tenantId: actor.tenantId }, orderBy: { createdAt: 'desc' }, take: 20 });
    return rows.map((row) => ({ id: row.id, goal: row.goal, state: row.state, evidenceMode: row.evidenceMode }));
  });
}

export async function listWorkflows(prisma: PrismaClient, actor: Actor) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const rows = await tx.agentWorkflowDefinition.findMany({ where: { tenantId: actor.tenantId }, orderBy: { createdAt: 'desc' }, take: 50 });
    return rows.map((row) => ({ id: row.id, name: row.name, templateKind: row.templateKind, state: row.state }));
  });
}

export async function createWorkflow(prisma: PrismaClient, actor: Actor, input: { name: string; template: WorkflowTemplate; productId?: string }) {
  const graph = templateGraph(input.template);
  const decision = validateWorkflowGraph(graph);
  if (!decision.ok) throw new WorkflowError(decision.code);
  return withTenant(prisma, actor.tenantId, async (tx) => {
    if (input.productId) await ownedProduct(tx, actor.tenantId, input.productId);
    const definition = await tx.agentWorkflowDefinition.create({ data: { tenantId: actor.tenantId, name: input.name.slice(0, 120), templateKind: input.template, state: 'DRAFT', createdBy: actor.userId } });
    const version = await tx.agentWorkflowVersion.create({ data: { tenantId: actor.tenantId, definitionId: definition.id, versionNumber: 1, graph, origin: 'TEMPLATE', createdBy: actor.userId } });
    await audit(tx, actor, 'workflow.create', definition.id, input.template);
    return { id: definition.id, versionId: version.id, state: 'DRAFT' };
  });
}

export async function publishWorkflow(prisma: PrismaClient, actor: Actor, definitionId: string) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const version = await tx.agentWorkflowVersion.findFirst({ where: { tenantId: actor.tenantId, definitionId, publishedAt: null }, orderBy: { versionNumber: 'desc' } });
    if (!version) throw new WorkflowError('NOT_FOUND', 404);
    const decision = validateWorkflowGraph(version.graph as WorkflowNode[]);
    if (!decision.ok) throw new WorkflowError(decision.code);
    await tx.agentWorkflowVersion.update({ where: { tenantId_id: { tenantId: actor.tenantId, id: version.id } }, data: { publishedAt: new Date() } });
    await tx.agentWorkflowDefinition.update({ where: { tenantId_id: { tenantId: actor.tenantId, id: definitionId } }, data: { state: 'ACTIVE' } });
    await audit(tx, actor, 'workflow.publish', definitionId, String(version.versionNumber));
    return { id: definitionId, versionId: version.id, state: 'ACTIVE' };
  });
}

export async function startWorkflow(prisma: PrismaClient, actor: Actor, input: { definitionId: string; goal: string; productId?: string; evidenceMode?: 'AUTHENTIC' | 'LABELED_FIXTURE'; maxSteps?: number; defer?: boolean }, pause?: WorkflowPause) {
  const created = await withTenant(prisma, actor.tenantId, async (tx) => {
    await assertGate(tx, actor);
    const definition = await tx.agentWorkflowDefinition.findUnique({ where: { tenantId_id: { tenantId: actor.tenantId, id: input.definitionId } } });
    const version = await tx.agentWorkflowVersion.findFirst({ where: { tenantId: actor.tenantId, definitionId: input.definitionId, publishedAt: { not: null } }, orderBy: { versionNumber: 'desc' } });
    if (!definition || !version) throw new WorkflowError('NOT_FOUND', 404);
    const graph = version.graph as WorkflowNode[];
    const policy = await tx.agentExecutionPolicy.findFirst({ where: { tenantId: actor.tenantId } });
    const maxSteps = Math.min(input.maxSteps ?? definition.maxSteps ?? policy?.maxSteps ?? 16, policy?.maxSteps ?? 16, definition.maxSteps ?? 16, 16);
    const run = await tx.agentWorkflowRun.create({
      data: {
        tenantId: actor.tenantId, definitionId: definition.id, versionId: version.id, goal: input.goal.slice(0, 500), templateKind: definition.templateKind,
        productId: input.productId ?? null, state: 'ACTIVE', evidenceMode: input.evidenceMode ?? 'AUTHENTIC', maxSteps, createdBy: actor.userId,
      },
    });
    await tx.agentWorkflowStep.createMany({
      data: graph.map((node) => ({
        tenantId: actor.tenantId, runId: run.id, stepKey: node.stepKey, agentType: node.agentType, toolName: node.tool, state: 'PENDING', dependsOn: node.dependsOn, approval: node.approval,
      })),
    });
    await tx.outboxEvent.create({ data: { tenantId: actor.tenantId, eventType: WORKFLOW_ADVANCE_EVENT, aggregateId: run.id, payload: { externalSend: false, userId: actor.userId } } });
    await audit(tx, actor, 'workflow.start', run.id, definition.templateKind);
    return { id: run.id, versionId: version.id };
  });
  if (input.defer) return { ...created, state: 'ACTIVE' };
  let state = 'ACTIVE';
  for (let index = 0; index < 16 && !TERMINAL.includes(state) && state !== 'WAITING_APPROVAL' && state !== 'WAITING_EXTERNAL_EVIDENCE' && state !== 'PAUSED' && state !== 'BLOCKED'; index += 1) {
    const step = await advanceWorkflow(prisma, actor, created.id, index === 0 ? pause : undefined);
    state = step.state;
    if (!step.advanced && state === 'ACTIVE') break;
  }
  return { ...created, state };
}

export async function advanceWorkflow(prisma: PrismaClient, actor: Actor, runId: string, pause?: WorkflowPause) {
  await checkpoint(pause, 'before-claim');
  const advanced = await withTenant(prisma, actor.tenantId, async (tx) => {
    await assertGate(tx, actor);
    await tx.$queryRaw`SELECT id FROM agent_workflow_runs WHERE tenant_id = ${actor.tenantId}::uuid AND id = ${runId}::uuid FOR UPDATE`;
    const run = await tx.agentWorkflowRun.findUnique({ where: { tenantId_id: { tenantId: actor.tenantId, id: runId } } });
    if (!run) throw new WorkflowError('NOT_FOUND', 404);
    if (run.state !== 'ACTIVE') return { state: run.state, advanced: false };
    const steps = await tx.agentWorkflowStep.findMany({ where: { tenantId: actor.tenantId, runId } });
    const ready = steps.filter((step) => step.state === 'PENDING' && dependenciesDone(step.dependsOn, steps));
    if (!ready.length) {
      const state = await settle(tx, actor.tenantId, runId, steps);
      return { state, advanced: false };
    }
    const policy = decideWorkflowPolicy({ tenantActive: true, memberActive: true, approval: 'none', budgetRemaining: run.consumedSteps < run.maxSteps, cancelled: false });
    if (policy === 'BUDGET_EXCEEDED') {
      await tx.agentWorkflowRun.update({ where: { tenantId_id: { tenantId: actor.tenantId, id: runId } }, data: { state: 'BUDGET_EXCEEDED' } });
      return { state: 'BUDGET_EXCEEDED', advanced: false };
    }
    const step = ready[0]!;
    const reserved = await tx.$executeRaw`
      UPDATE agent_workflow_runs SET consumed_steps = consumed_steps + 1, updated_at = now()
      WHERE tenant_id = ${actor.tenantId}::uuid AND id = ${runId}::uuid AND state = 'ACTIVE' AND consumed_steps < max_steps`;
    if (Number(reserved) !== 1) {
      await tx.agentWorkflowRun.update({ where: { tenantId_id: { tenantId: actor.tenantId, id: runId } }, data: { state: 'BUDGET_EXCEEDED' } });
      return { state: 'BUDGET_EXCEEDED', advanced: false };
    }
    await checkpoint(pause, 'during-budget');
    const claimed = await tx.agentWorkflowStep.updateMany({ where: { tenantId: actor.tenantId, id: step.id, state: 'PENDING' }, data: { state: 'RUNNING', attempt: { increment: 1 }, leaseVersion: { increment: 1 }, leaseUntil: new Date(Date.now() + 30_000), leaseOwner: actor.userId } });
    if (claimed.count !== 1) throw new WorkflowError('LEASE_LOST', 409);
    await checkpoint(pause, 'after-claim');
    await checkpoint(pause, 'during-step');
    const node = (runGraph(steps, step.stepKey));
    const outcome = await performWorkflowStep(tx, actor, run, { id: step.id, stepKey: step.stepKey }, { ...node, approval: step.approval === 'required' ? 'required' : 'none' });
    await checkpoint(pause, 'during-domain');
    const state = step.approval === 'required' && outcome.state === 'COMPLETED' ? 'WAITING_APPROVAL' : outcome.state;
    const hash = artifactHash(outcome.body);
    await tx.agentContextArtifact.create({ data: { tenantId: actor.tenantId, runId, stepKey: step.stepKey, producer: step.agentType, artifactType: outcome.artifactType, body: outcome.body as Prisma.InputJsonValue, origin: outcome.origin, provenance: outcome.provenance, domainType: outcome.domainType, domainId: outcome.domainId, contentHash: hash } });
    await tx.agentUsageReservation.create({ data: { tenantId: actor.tenantId, runId, stepKey: step.stepKey } });
    if (state === 'WAITING_APPROVAL') {
      const digest = createHash('sha256').update(`${run.versionId}:${step.stepKey}:${hash}`).digest('hex');
      await tx.agentApprovalBinding.create({ data: { tenantId: actor.tenantId, runId, stepId: step.id, digest, decision: 'PENDING', expiresAt: new Date(Date.now() + 7 * 86_400_000), createdBy: run.createdBy } });
      await checkpoint(pause, 'during-approval');
    }
    if (outcome.handoffReason) {
      await tx.agentHandoffRequest.create({ data: { tenantId: actor.tenantId, runId, stepKey: step.stepKey, reason: outcome.handoffReason, status: 'OPEN', ownerId: actor.userId, evidence: { origin: outcome.origin }, createdBy: actor.userId } });
    }
    await tx.agentWorkflowStep.update({ where: { tenantId_id: { tenantId: actor.tenantId, id: step.id } }, data: { state } });
    await tx.agentExecutionEvent.create({ data: { tenantId: actor.tenantId, runId, action: state, detail: step.stepKey, actorId: actor.userId } });
    const next = await tx.agentWorkflowStep.findMany({ where: { tenantId: actor.tenantId, runId } });
    return { state: await settle(tx, actor.tenantId, runId, next), advanced: true };
  });
  await checkpoint(pause, 'after-step');
  return advanced;
}

export async function pauseWorkflow(prisma: PrismaClient, actor: Actor, runId: string) {
  return setRunState(prisma, actor, runId, ['ACTIVE', 'WAITING_APPROVAL', 'WAITING_EXTERNAL_EVIDENCE'], 'PAUSED', 'workflow.pause');
}

export async function resumeWorkflow(prisma: PrismaClient, actor: Actor, runId: string) {
  return setRunState(prisma, actor, runId, ['PAUSED'], 'ACTIVE', 'workflow.resume');
}

export async function cancelWorkflow(prisma: PrismaClient, actor: Actor, runId: string, pause?: WorkflowPause) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    await assertGate(tx, actor);
    await tx.$queryRaw`SELECT id FROM agent_workflow_runs WHERE tenant_id = ${actor.tenantId}::uuid AND id = ${runId}::uuid FOR UPDATE`;
    await checkpoint(pause, 'during-cancel');
    const updated = await tx.agentWorkflowRun.updateMany({ where: { tenantId: actor.tenantId, id: runId, state: { notIn: ['COMPLETED', 'CANCELLED'] } }, data: { state: 'CANCELLED' } });
    if (updated.count !== 1) throw new WorkflowError('CONFLICT', 409);
    await tx.agentWorkflowStep.updateMany({ where: { tenantId: actor.tenantId, runId, state: { in: ['PENDING', 'READY', 'RUNNING', 'WAITING_APPROVAL', 'WAITING_EXTERNAL_EVIDENCE'] } }, data: { state: 'CANCELLED' } });
    await audit(tx, actor, 'workflow.cancel', runId, 'CANCELLED');
    return { id: runId, state: 'CANCELLED' };
  });
}

export async function retryWorkflowStep(prisma: PrismaClient, actor: Actor, input: { runId: string; stepKey: string }) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    await assertGate(tx, actor);
    const step = await tx.agentWorkflowStep.findFirst({ where: { tenantId: actor.tenantId, runId: input.runId, stepKey: input.stepKey } });
    if (!step || step.state !== 'FAILED' || step.errorCode === 'REJECTED' || step.attempt > 2) throw new WorkflowError('CONFLICT', 409);
    const artifact = await tx.agentContextArtifact.findFirst({ where: { tenantId: actor.tenantId, runId: input.runId, stepKey: input.stepKey } });
    await tx.agentWorkflowStep.update({ where: { tenantId_id: { tenantId: actor.tenantId, id: step.id } }, data: { state: artifact ? 'COMPLETED' : 'PENDING', errorCode: null } });
    await tx.agentWorkflowRun.updateMany({ where: { tenantId: actor.tenantId, id: input.runId, state: { in: ['FAILED', 'BLOCKED'] } }, data: { state: 'ACTIVE' } });
    return { id: input.runId, stepKey: input.stepKey, state: artifact ? 'COMPLETED' : 'PENDING' };
  });
}

export async function decideWorkflowApproval(prisma: PrismaClient, actor: Actor, input: { runId: string; stepKey: string; decision: 'APPROVED' | 'REJECTED' }) {
  const decided = await withTenant(prisma, actor.tenantId, async (tx) => {
    await assertGate(tx, actor);
    const run = await tx.agentWorkflowRun.findUnique({ where: { tenantId_id: { tenantId: actor.tenantId, id: input.runId } } });
    const step = await tx.agentWorkflowStep.findFirst({ where: { tenantId: actor.tenantId, runId: input.runId, stepKey: input.stepKey, state: 'WAITING_APPROVAL' } });
    if (!run || !step) throw new WorkflowError('CONFLICT', 409);
    if (run.createdBy === actor.userId) throw new WorkflowError('SELF_APPROVAL', 403);
    const artifact = await tx.agentContextArtifact.findFirst({ where: { tenantId: actor.tenantId, runId: input.runId, stepKey: input.stepKey } });
    if (!artifact) throw new WorkflowError('CONFLICT', 409);
    const digest = createHash('sha256').update(`${run.versionId}:${step.stepKey}:${artifact.contentHash}`).digest('hex');
    const pending = await tx.agentApprovalBinding.findFirst({ where: { tenantId: actor.tenantId, stepId: step.id, digest, decision: 'PENDING' } });
    if (pending?.expiresAt && pending.expiresAt.getTime() < Date.now()) throw new WorkflowError('APPROVAL_EXPIRED', 409);
    const updated = await tx.agentApprovalBinding.updateMany({ where: { tenantId: actor.tenantId, stepId: step.id, digest, decision: 'PENDING' }, data: { decision: input.decision, reviewerId: actor.userId } });
    if (updated.count !== 1) throw new WorkflowError('APPROVAL_REPLAY', 409);
    await tx.agentWorkflowStep.update({ where: { tenantId_id: { tenantId: actor.tenantId, id: step.id } }, data: { state: input.decision === 'APPROVED' ? 'COMPLETED' : 'FAILED', errorCode: input.decision === 'REJECTED' ? 'REJECTED' : null } });
    if (input.decision === 'APPROVED') await tx.agentWorkflowRun.updateMany({ where: { tenantId: actor.tenantId, id: run.id, state: { in: ['WAITING_APPROVAL', 'PAUSED'] } }, data: { state: 'ACTIVE' } });
    await audit(tx, actor, 'workflow.approval', run.id, input.decision);
    return { id: run.id, state: input.decision };
  });
  if (input.decision === 'APPROVED') await advanceWorkflow(prisma, actor, input.runId).catch(() => undefined);
  return decided;
}

export async function inspectWorkflow(prisma: PrismaClient, actor: Actor, runId: string) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const run = await tx.agentWorkflowRun.findUnique({ where: { tenantId_id: { tenantId: actor.tenantId, id: runId } } });
    if (!run) throw new WorkflowError('NOT_FOUND', 404);
    const [steps, artifacts, events] = await Promise.all([
      tx.agentWorkflowStep.findMany({ where: { tenantId: actor.tenantId, runId }, orderBy: { createdAt: 'asc' } }),
      tx.agentContextArtifact.findMany({ where: { tenantId: actor.tenantId, runId } }),
      tx.agentExecutionEvent.findMany({ where: { tenantId: actor.tenantId, runId }, orderBy: { createdAt: 'asc' }, take: 50 }),
    ]);
    return {
      id: run.id,
      state: run.state,
      goal: run.goal,
      versionId: run.versionId,
      consumedSteps: run.consumedSteps,
      maxSteps: run.maxSteps,
      evidenceMode: run.evidenceMode,
      externalSend: 'BLOCKED_BY_POLICY',
      steps: steps.map((step) => ({ stepKey: step.stepKey, agentType: step.agentType, tool: step.toolName, state: step.state, attempt: step.attempt, leaseVersion: step.leaseVersion })),
      artifacts: artifacts.map((item) => ({ stepKey: item.stepKey, type: item.artifactType, origin: item.origin, provenance: item.provenance, domainType: item.domainType, domainId: item.domainId, hash: item.contentHash })),
      events,
    };
  });
}

export async function listHandoffs(prisma: PrismaClient, actor: Actor) {
  return withTenant(prisma, actor.tenantId, (tx) => tx.agentHandoffRequest.findMany({ where: { tenantId: actor.tenantId, status: 'OPEN' }, take: 50, orderBy: { createdAt: 'desc' } }));
}

export async function resolveHandoff(prisma: PrismaClient, actor: Actor, handoffId: string) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const updated = await tx.agentHandoffRequest.updateMany({ where: { tenantId: actor.tenantId, id: handoffId, status: 'OPEN' }, data: { status: 'RESOLVED', resolvedBy: actor.userId } });
    if (updated.count !== 1) throw new WorkflowError('NOT_FOUND', 404);
    return { id: handoffId, status: 'RESOLVED', resumedExternal: false };
  });
}

export async function saveWorkflowPolicy(prisma: PrismaClient, actor: Actor, input: { maxSteps: number; maxModelCalls: number; timeZone: string; enabledAgents: string[] }) {
  if (input.enabledAgents.some((agent) => !AGENT_DIRECTORY.some((entry) => entry.type === agent))) throw new WorkflowError('UNKNOWN_AGENT');
  return withTenant(prisma, actor.tenantId, async (tx) => {
    await tx.agentExecutionPolicy.deleteMany({ where: { tenantId: actor.tenantId } });
    const row = await tx.agentExecutionPolicy.create({
      data: { tenantId: actor.tenantId, enabledAgents: input.enabledAgents, maxSteps: input.maxSteps, maxModelCalls: input.maxModelCalls, timeZone: input.timeZone, externalSendEnabled: false, createdBy: actor.userId },
    });
    return { id: row.id, externalSendEnabled: false };
  });
}

export async function workflowAnalytics(prisma: PrismaClient, actor: Actor) {
  return workflowOverview(prisma, actor);
}

export async function listIncidents(prisma: PrismaClient, actor: Actor) {
  return withTenant(prisma, actor.tenantId, (tx) => tx.agentIncident.findMany({ where: { tenantId: actor.tenantId }, take: 50, orderBy: { createdAt: 'desc' } }));
}

export async function acceptModelWorkflow(prisma: PrismaClient, actor: Actor, input: { name: string; productId?: string; raw: unknown; provider: string; model: string; inputTokens: number; outputTokens: number }, pause?: WorkflowPause) {
  const compiled = compileModelPlan(input.raw);
  await checkpoint(pause, 'during-model');
  return withTenant(prisma, actor.tenantId, async (tx) => {
    await checkpoint(pause, 'after-model');
    const agentRun = await tx.agentRun.create({ data: { tenantId: actor.tenantId, triggerType: 'WORKFLOW_PLAN', goal: input.name.slice(0, 200), modelProvider: input.provider, modelName: input.model, state: compiled.ok ? 'SUCCEEDED' : 'FAILED_FINAL', createdBy: actor.userId, errorCode: compiled.ok ? null : compiled.code } });
    await tx.llmUsage.create({ data: { tenantId: actor.tenantId, runId: agentRun.id, provider: input.provider, model: input.model, inputTokens: input.inputTokens, outputTokens: input.outputTokens, usageSource: 'provider', requestStatus: compiled.ok ? 'SUCCEEDED' : 'FAILED' } });
    if (!compiled.ok) return { accepted: false as const, code: compiled.code, model: input.model };
    const definition = await tx.agentWorkflowDefinition.create({ data: { tenantId: actor.tenantId, name: input.name.slice(0, 120), templateKind: 'MODEL_PLAN', state: 'ACTIVE', createdBy: actor.userId } });
    const version = await tx.agentWorkflowVersion.create({ data: { tenantId: actor.tenantId, definitionId: definition.id, versionNumber: 1, graph: compiled.nodes, origin: 'MODEL_ACCEPTED', publishedAt: new Date(), createdBy: actor.userId } });
    return { accepted: true as const, id: definition.id, versionId: version.id, origin: 'MODEL_ACCEPTED' as const, model: input.model };
  });
}

async function setRunState(prisma: PrismaClient, actor: Actor, runId: string, from: string[], state: string, action: string) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    await assertGate(tx, actor);
    const updated = await tx.agentWorkflowRun.updateMany({ where: { tenantId: actor.tenantId, id: runId, state: { in: from } }, data: { state } });
    if (updated.count !== 1) throw new WorkflowError('CONFLICT', 409);
    await audit(tx, actor, action, runId, state);
    return { id: runId, state };
  });
}

async function settle(tx: Client, tenantId: string, runId: string, steps: Array<{ state: string }>): Promise<string> {
  const states = new Set(steps.map((step) => step.state));
  const state = states.has('WAITING_APPROVAL')
    ? 'WAITING_APPROVAL'
    : states.has('WAITING_EXTERNAL_EVIDENCE')
      ? 'WAITING_EXTERNAL_EVIDENCE'
      : states.has('BLOCKED')
        ? 'BLOCKED'
        : states.has('FAILED')
          ? 'FAILED'
          : steps.every((step) => step.state === 'COMPLETED' || step.state === 'CANCELLED')
            ? 'COMPLETED'
            : 'ACTIVE';
  await tx.agentWorkflowRun.updateMany({ where: { tenantId, id: runId, state: 'ACTIVE' }, data: { state } });
  if (state === 'FAILED' || state === 'BLOCKED') {
    await tx.agentIncident.create({ data: { tenantId, runId, code: state, summary: 'Workflow stopped on a failed or blocked step.' } });
  }
  return state;
}

function dependenciesDone(dependsOn: Prisma.JsonValue, steps: Array<{ stepKey: string; state: string }>): boolean {
  const keys = Array.isArray(dependsOn) ? dependsOn.map(String) : [];
  return keys.every((key) => steps.some((step) => step.stepKey === key && step.state === 'COMPLETED'));
}

function runGraph(steps: Array<{ stepKey: string; agentType: string; toolName: string; dependsOn: Prisma.JsonValue; approval: string }>, stepKey: string): WorkflowNode {
  const step = steps.find((item) => item.stepKey === stepKey)!;
  return {
    stepKey,
    agentType: step.agentType as WorkflowNode['agentType'],
    tool: step.toolName,
    dependsOn: Array.isArray(step.dependsOn) ? step.dependsOn.map(String) : [],
    approval: step.approval === 'required' ? 'required' : 'none',
    sideEffect: 'INTERNAL_PROPOSAL',
  };
}

async function assertGate(tx: Client, actor: Actor) {
  const rows = await tx.$queryRaw<Array<{ ok: boolean }>>`SELECT public.tenant_is_active(${actor.tenantId}::uuid) AS ok`;
  if (rows[0]?.ok !== true) throw new WorkflowError('TENANT_SUSPENDED', 409);
  const membership = await tx.membership.findUnique({ where: { tenantId_userId: { tenantId: actor.tenantId, userId: actor.userId } } });
  if (!membership || membership.status !== 'ACTIVE') throw new WorkflowError('PERMISSION_REVOKED', 409);
}

async function ownedProduct(tx: Client, tenantId: string, productId: string) {
  const product = await tx.product.findUnique({ where: { tenantId_id: { tenantId, id: productId } } });
  if (!product) throw new WorkflowError('NOT_FOUND', 404);
}

async function audit(tx: Client, actor: Actor, action: string, entityId: string, detail: string) {
  await tx.auditEvent.create({ data: { tenantId: actor.tenantId, actorType: 'user', actorId: actor.userId, action, entityType: 'workflow', entityId, payload: { detail, externalSend: false } } });
}

async function checkpoint(pause: WorkflowPause | undefined, point: WorkflowPause) {
  if (pause !== point) return;
  writeSync(1, 'checkpoint\n');
  await new Promise(() => undefined);
}

export { WorkflowError } from './workflow-types';
export type { WorkflowPause } from './workflow-types';
