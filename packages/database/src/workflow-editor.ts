import type { Prisma, PrismaClient } from '@prisma/client';
import { AGENT_DIRECTORY, blankWorkflowGraph, validateWorkflowGraph, type WorkflowNode } from '@salesos/shared';
import { withTenant } from './with-tenant';
import { WorkflowError, type Actor } from './workflow-types';

export async function createBlankWorkflow(prisma: PrismaClient, actor: Actor, name: string) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const definition = await tx.agentWorkflowDefinition.create({ data: { tenantId: actor.tenantId, name: name.slice(0, 120), templateKind: 'CUSTOM', state: 'DRAFT', createdBy: actor.userId } });
    const version = await tx.agentWorkflowVersion.create({ data: { tenantId: actor.tenantId, definitionId: definition.id, versionNumber: 1, graph: blankWorkflowGraph(), origin: 'TEMPLATE', createdBy: actor.userId } });
    return { id: definition.id, versionId: version.id, revision: definition.revision, state: 'DRAFT' };
  });
}

export async function getWorkflow(prisma: PrismaClient, actor: Actor, definitionId: string) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const definition = await tx.agentWorkflowDefinition.findUnique({ where: { tenantId_id: { tenantId: actor.tenantId, id: definitionId } } });
    if (!definition) throw new WorkflowError('NOT_FOUND', 404);
    const versions = await tx.agentWorkflowVersion.findMany({ where: { tenantId: actor.tenantId, definitionId }, orderBy: { versionNumber: 'desc' } });
    const draft = versions.find((item) => !item.publishedAt) ?? versions[0];
    const graph = (draft?.graph ?? []) as WorkflowNode[];
    return {
      id: definition.id,
      name: definition.name,
      state: definition.state,
      revision: definition.revision,
      maxSteps: definition.maxSteps,
      editable: Boolean(draft && !draft.publishedAt),
      graph,
      validation: validateWorkflowGraph(graph),
      versions: versions.map((item) => ({ versionNumber: item.versionNumber, origin: item.origin, published: Boolean(item.publishedAt), steps: Array.isArray(item.graph) ? item.graph.length : 0 })),
    };
  });
}

export async function saveWorkflowDraft(prisma: PrismaClient, actor: Actor, input: { definitionId: string; revision: number; graph: WorkflowNode[]; maxSteps: number }) {
  const decision = validateWorkflowGraph(input.graph);
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const definition = await tx.agentWorkflowDefinition.findUnique({ where: { tenantId_id: { tenantId: actor.tenantId, id: input.definitionId } } });
    if (!definition || definition.revision !== input.revision) throw new WorkflowError('STALE_REVISION', 409);
    const draft = await tx.agentWorkflowVersion.findFirst({ where: { tenantId: actor.tenantId, definitionId: input.definitionId, publishedAt: null }, orderBy: { versionNumber: 'desc' } });
    if (!draft) throw new WorkflowError('PUBLISHED_IMMUTABLE', 409);
    await tx.agentWorkflowVersion.update({ where: { tenantId_id: { tenantId: actor.tenantId, id: draft.id } }, data: { graph: input.graph as unknown as Prisma.InputJsonValue } });
    await tx.agentWorkflowDefinition.update({ where: { tenantId_id: { tenantId: actor.tenantId, id: definition.id } }, data: { revision: { increment: 1 }, maxSteps: input.maxSteps } });
    return { id: definition.id, revision: definition.revision + 1, saved: true, validation: decision };
  });
}

export async function forkWorkflowDraft(prisma: PrismaClient, actor: Actor, definitionId: string) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const definition = await tx.agentWorkflowDefinition.findUnique({ where: { tenantId_id: { tenantId: actor.tenantId, id: definitionId } } });
    const latest = await tx.agentWorkflowVersion.findFirst({ where: { tenantId: actor.tenantId, definitionId }, orderBy: { versionNumber: 'desc' } });
    if (!definition || !latest) throw new WorkflowError('NOT_FOUND', 404);
    if (!latest.publishedAt) return { id: definitionId, versionNumber: latest.versionNumber, revision: definition.revision };
    const created = await tx.agentWorkflowVersion.create({ data: { tenantId: actor.tenantId, definitionId, versionNumber: latest.versionNumber + 1, graph: latest.graph as Prisma.InputJsonValue, origin: 'TEMPLATE', createdBy: actor.userId } });
    const bumped = await tx.agentWorkflowDefinition.update({ where: { tenantId_id: { tenantId: actor.tenantId, id: definitionId } }, data: { state: 'DRAFT', revision: { increment: 1 } } });
    return { id: definitionId, versionId: created.id, versionNumber: created.versionNumber, revision: bumped.revision };
  });
}

export async function cloneWorkflow(prisma: PrismaClient, actor: Actor, definitionId: string) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const source = await tx.agentWorkflowDefinition.findUnique({ where: { tenantId_id: { tenantId: actor.tenantId, id: definitionId } } });
    const version = await tx.agentWorkflowVersion.findFirst({ where: { tenantId: actor.tenantId, definitionId, publishedAt: { not: null } }, orderBy: { versionNumber: 'desc' } });
    if (!source || !version) throw new WorkflowError('NOT_FOUND', 404);
    const definition = await tx.agentWorkflowDefinition.create({ data: { tenantId: actor.tenantId, name: `${source.name} copy`.slice(0, 120), templateKind: source.templateKind, state: 'DRAFT', maxSteps: source.maxSteps, createdBy: actor.userId } });
    await tx.agentWorkflowVersion.create({ data: { tenantId: actor.tenantId, definitionId: definition.id, versionNumber: 1, graph: version.graph as Prisma.InputJsonValue, origin: 'TEMPLATE', createdBy: actor.userId } });
    return { id: definition.id, revision: definition.revision, state: 'DRAFT' };
  });
}

export async function compareWorkflowVersions(prisma: PrismaClient, actor: Actor, definitionId: string) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const versions = await tx.agentWorkflowVersion.findMany({ where: { tenantId: actor.tenantId, definitionId }, orderBy: { versionNumber: 'asc' } });
    return versions.map((item, index) => {
      const keys = keysOf(item.graph);
      const previous = index === 0 ? [] : keysOf(versions[index - 1]?.graph);
      return { versionNumber: item.versionNumber, added: keys.filter((key) => !previous.includes(key)), removed: previous.filter((key) => !keys.includes(key)) };
    });
  });
}

export async function agentScreen(prisma: PrismaClient, actor: Actor, agentType: string) {
  const agent = AGENT_DIRECTORY.find((entry) => entry.type === agentType);
  if (!agent) throw new WorkflowError('UNKNOWN_AGENT');
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const policy = await tx.agentExecutionPolicy.findFirst({ where: { tenantId: actor.tenantId } });
    const enabled = !policy || (Array.isArray(policy.enabledAgents) && policy.enabledAgents.map(String).includes(agent.type));
    const steps = await tx.agentWorkflowStep.findMany({ where: { tenantId: actor.tenantId, agentType: agent.type }, orderBy: { createdAt: 'desc' }, take: 20 });
    const artifacts = await tx.agentContextArtifact.findMany({ where: { tenantId: actor.tenantId, producer: agent.type }, orderBy: { createdAt: 'desc' }, take: 20 });
    return {
      type: agent.type,
      purpose: agent.purpose,
      version: '2026.12.1',
      enabled,
      tools: agent.tools,
      timeoutMs: agent.timeoutMs,
      retries: agent.retries,
      externalSend: 'BLOCKED_BY_POLICY' as const,
      budget: { maxSteps: policy?.maxSteps ?? 16, maxModelCalls: policy?.maxModelCalls ?? 0 },
      active: steps.filter((step) => step.state === 'RUNNING' || step.state === 'PENDING').length,
      completed: steps.filter((step) => step.state === 'COMPLETED').length,
      failed: steps.filter((step) => step.state === 'FAILED' || step.state === 'BLOCKED').length,
      lastError: steps.find((step) => step.errorCode)?.errorCode ?? null,
      steps: steps.map((step) => ({ stepKey: step.stepKey, state: step.state, attempt: step.attempt, leaseVersion: step.leaseVersion })),
      artifacts: artifacts.map((item) => ({ stepKey: item.stepKey, type: item.artifactType, provenance: item.provenance, domainType: item.domainType, origin: item.origin })),
    };
  });
}

export async function revokeWorkflowApproval(prisma: PrismaClient, actor: Actor, input: { runId: string; stepKey: string }) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const run = await tx.agentWorkflowRun.findUnique({ where: { tenantId_id: { tenantId: actor.tenantId, id: input.runId } } });
    const step = await tx.agentWorkflowStep.findFirst({ where: { tenantId: actor.tenantId, runId: input.runId, stepKey: input.stepKey, state: 'WAITING_APPROVAL' } });
    if (!run || !step) throw new WorkflowError('CONFLICT', 409);
    if (run.createdBy === actor.userId) throw new WorkflowError('SELF_APPROVAL', 403);
    const updated = await tx.agentApprovalBinding.updateMany({ where: { tenantId: actor.tenantId, stepId: step.id, decision: 'PENDING' }, data: { decision: 'REVOKED', reviewerId: actor.userId } });
    if (updated.count !== 1) throw new WorkflowError('CONFLICT', 409);
    await tx.agentWorkflowStep.update({ where: { tenantId_id: { tenantId: actor.tenantId, id: step.id } }, data: { state: 'FAILED', errorCode: 'APPROVAL_REVOKED' } });
    return { id: run.id, state: 'REVOKED', externalSend: 'BLOCKED_BY_POLICY' as const };
  });
}

function keysOf(graph: Prisma.JsonValue): string[] {
  return Array.isArray(graph) ? graph.flatMap((item) => item && typeof item === 'object' && 'stepKey' in item ? [String(item.stepKey)] : []) : [];
}
