import type { Prisma, PrismaClient } from '@prisma/client';
import type { WorkflowNode } from '@salesos/shared';
import { withTenant } from './with-tenant';
import { artifactHash, performWorkflowStep } from './workflow-perform';
import { WorkflowError, type Actor } from './workflow-types';

type Client = Prisma.TransactionClient;

export async function claimWorkflowLease(prisma: PrismaClient, actor: Actor, runId: string, leaseMs: number) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    await gate(tx, actor);
    await tx.$queryRaw`SELECT id FROM agent_workflow_runs WHERE tenant_id = ${actor.tenantId}::uuid AND id = ${runId}::uuid FOR UPDATE`;
    const run = await tx.agentWorkflowRun.findUnique({ where: { tenantId_id: { tenantId: actor.tenantId, id: runId } } });
    if (!run || run.state !== 'ACTIVE') throw new WorkflowError('CONFLICT', 409);
    const steps = await tx.agentWorkflowStep.findMany({ where: { tenantId: actor.tenantId, runId }, orderBy: { createdAt: 'asc' } });
    const ready = steps.find((step) => step.state === 'PENDING' && dependenciesDone(step.dependsOn, steps));
    if (!ready) throw new WorkflowError('CONFLICT', 409);
    const reserved = await tx.$executeRaw`UPDATE agent_workflow_runs SET consumed_steps = consumed_steps + 1, updated_at = now() WHERE tenant_id = ${actor.tenantId}::uuid AND id = ${runId}::uuid AND state = 'ACTIVE' AND consumed_steps < max_steps`;
    if (Number(reserved) !== 1) {
      await tx.agentWorkflowRun.update({ where: { tenantId_id: { tenantId: actor.tenantId, id: runId } }, data: { state: 'BUDGET_EXCEEDED' } });
      throw new WorkflowError('BUDGET_EXCEEDED', 409);
    }
    await tx.agentUsageReservation.create({ data: { tenantId: actor.tenantId, runId, stepKey: ready.stepKey } });
    const leaseUntil = new Date(Date.now() + leaseMs);
    await tx.agentWorkflowStep.update({ where: { tenantId_id: { tenantId: actor.tenantId, id: ready.id } }, data: { state: 'RUNNING', attempt: { increment: 1 }, leaseVersion: { increment: 1 }, leaseUntil, leaseOwner: actor.userId } });
    const claimed = await tx.agentWorkflowStep.findUniqueOrThrow({ where: { tenantId_id: { tenantId: actor.tenantId, id: ready.id } } });
    return { stepId: claimed.id, stepKey: claimed.stepKey, leaseVersion: claimed.leaseVersion, leaseUntil: claimed.leaseUntil };
  });
}

export async function commitWorkflowLease(prisma: PrismaClient, actor: Actor, runId: string, stepKey: string, leaseVersion: number) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    await gate(tx, actor);
    await tx.$queryRaw`SELECT id FROM agent_workflow_runs WHERE tenant_id = ${actor.tenantId}::uuid AND id = ${runId}::uuid FOR UPDATE`;
    const run = await tx.agentWorkflowRun.findUnique({ where: { tenantId_id: { tenantId: actor.tenantId, id: runId } } });
    const step = await tx.agentWorkflowStep.findFirst({ where: { tenantId: actor.tenantId, runId, stepKey } });
    const current = step?.leaseUntil && step.leaseUntil.getTime() > Date.now();
    if (!run || !step || step.state !== 'RUNNING' || step.leaseVersion !== leaseVersion || !current) throw new WorkflowError('LEASE_LOST', 409);
    const node = nodeFrom(step);
    const outcome = await performWorkflowStep(tx, actor, run, { id: step.id, stepKey: step.stepKey }, node);
    const hash = artifactHash(outcome.body);
    await tx.agentContextArtifact.create({ data: { tenantId: actor.tenantId, runId, stepKey, producer: step.agentType, artifactType: outcome.artifactType, body: outcome.body as Prisma.InputJsonValue, origin: outcome.origin, provenance: outcome.provenance, domainType: outcome.domainType, domainId: outcome.domainId, contentHash: hash } });
    await tx.agentWorkflowStep.update({ where: { tenantId_id: { tenantId: actor.tenantId, id: step.id } }, data: { state: outcome.state === 'COMPLETED' ? 'COMPLETED' : outcome.state } });
    return { stepKey, state: outcome.state, leaseVersion };
  });
}

export async function recoverExpiredLeases(prisma: PrismaClient, actor: Actor, runId: string) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const steps = await tx.agentWorkflowStep.findMany({ where: { tenantId: actor.tenantId, runId, state: 'RUNNING', leaseUntil: { lt: new Date() } } });
    let released = 0;
    for (const step of steps) {
      const artifact = await tx.agentContextArtifact.findFirst({ where: { tenantId: actor.tenantId, runId, stepKey: step.stepKey } });
      if (artifact) continue;
      await tx.agentUsageReservation.deleteMany({ where: { tenantId: actor.tenantId, runId, stepKey: step.stepKey } });
      await tx.agentWorkflowRun.update({ where: { tenantId_id: { tenantId: actor.tenantId, id: runId } }, data: { consumedSteps: { decrement: 1 } } });
      await tx.agentWorkflowStep.update({ where: { tenantId_id: { tenantId: actor.tenantId, id: step.id } }, data: { state: 'PENDING', leaseVersion: { increment: 1 }, leaseUntil: null, leaseOwner: null } });
      released += 1;
    }
    return { released };
  });
}

function nodeFrom(step: { stepKey: string; agentType: string; toolName: string; dependsOn: Prisma.JsonValue; approval: string }): WorkflowNode {
  return { stepKey: step.stepKey, agentType: step.agentType as WorkflowNode['agentType'], tool: step.toolName, dependsOn: Array.isArray(step.dependsOn) ? step.dependsOn.map(String) : [], approval: step.approval === 'required' ? 'required' : 'none', sideEffect: 'INTERNAL_PROPOSAL' };
}

function dependenciesDone(dependsOn: Prisma.JsonValue, steps: Array<{ stepKey: string; state: string }>): boolean {
  const keys = Array.isArray(dependsOn) ? dependsOn.map(String) : [];
  return keys.every((key) => steps.some((step) => step.stepKey === key && step.state === 'COMPLETED'));
}

async function gate(tx: Client, actor: Actor) {
  const rows = await tx.$queryRaw<Array<{ ok: boolean }>>`SELECT public.tenant_is_active(${actor.tenantId}::uuid) AS ok`;
  if (rows[0]?.ok !== true) throw new WorkflowError('TENANT_SUSPENDED', 409);
}
