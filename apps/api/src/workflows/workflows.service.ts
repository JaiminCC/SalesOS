import { Inject, Injectable } from '@nestjs/common';
import {
  WorkflowError,
  agentScreen,
  acceptModelWorkflow,
  advanceWorkflow,
  cancelWorkflow,
  cloneWorkflow,
  compareWorkflowVersions,
  createBlankWorkflow,
  createWorkflow,
  decideWorkflowApproval,
  forkWorkflowDraft,
  getWorkflow,
  inspectWorkflow,
  listHandoffs,
  listWorkflowRuns,
  listIncidents,
  listWorkflows,
  pauseWorkflow,
  publishWorkflow,
  resolveHandoff,
  revokeWorkflowApproval,
  resumeWorkflow,
  retryWorkflowStep,
  saveWorkflowDraft,
  saveWorkflowPolicy,
  startWorkflow,
  workflowAnalytics,
  workflowDirectory,
  workflowOverview,
} from '@salesos/database';
import { WORKFLOW_TEMPLATES, templateGraph, validateWorkflowGraph } from '@salesos/shared';
import { ApiException } from '../common/api.exception';
import { DatabaseService } from '../database/database.service';
import type { SessionContext } from '../identity/identity.service';
import type { WorkflowAgentDto, WorkflowCreateDto, WorkflowDraftDto, WorkflowIdDto, WorkflowNameDto, WorkflowPlanDto, WorkflowPolicyDto, WorkflowStartDto, WorkflowStepDto } from './workflows.dto';
import type { WorkflowNode } from '@salesos/shared';

@Injectable()
export class WorkflowsService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  overview(actor: SessionContext) {
    return this.run(() => workflowOverview(this.database.prisma, this.actor(actor)));
  }

  directory() {
    return workflowDirectory();
  }

  templates() {
    return WORKFLOW_TEMPLATES.map((template) => ({ template, steps: templateGraph(template).map((step) => step.stepKey), externalSend: 'BLOCKED_BY_POLICY' }));
  }

  validateTool(tool: string) {
    return validateWorkflowGraph([{ stepKey: 'checked', agentType: 'PRODUCT_KNOWLEDGE', tool, dependsOn: [], approval: 'none', sideEffect: tool.includes('send') ? 'EXTERNAL_WRITE_BLOCKED' : 'PURE_READ' }]);
  }

  list(actor: SessionContext) {
    return this.run(() => listWorkflows(this.database.prisma, this.actor(actor)));
  }

  runs(actor: SessionContext) {
    return this.run(() => listWorkflowRuns(this.database.prisma, this.actor(actor)));
  }

  create(actor: SessionContext, input: WorkflowCreateDto) {
    return this.run(() => createWorkflow(this.database.prisma, this.actor(actor), input));
  }

  publish(actor: SessionContext, input: WorkflowIdDto) {
    return this.run(() => publishWorkflow(this.database.prisma, this.actor(actor), input.id));
  }

  start(actor: SessionContext, input: WorkflowStartDto) {
    return this.run(() => startWorkflow(this.database.prisma, this.actor(actor), input));
  }

  inspect(actor: SessionContext, input: WorkflowIdDto) {
    return this.run(() => inspectWorkflow(this.database.prisma, this.actor(actor), input.id));
  }

  advance(actor: SessionContext, input: WorkflowIdDto) {
    return this.run(() => advanceWorkflow(this.database.prisma, this.actor(actor), input.id));
  }

  pause(actor: SessionContext, input: WorkflowIdDto) {
    return this.run(() => pauseWorkflow(this.database.prisma, this.actor(actor), input.id));
  }

  resume(actor: SessionContext, input: WorkflowIdDto) {
    return this.run(() => resumeWorkflow(this.database.prisma, this.actor(actor), input.id));
  }

  cancel(actor: SessionContext, input: WorkflowIdDto) {
    return this.run(() => cancelWorkflow(this.database.prisma, this.actor(actor), input.id));
  }

  retry(actor: SessionContext, input: WorkflowStepDto) {
    return this.run(() => retryWorkflowStep(this.database.prisma, this.actor(actor), input));
  }

  decide(actor: SessionContext, input: WorkflowStepDto) {
    if (!input.decision) throw new ApiException(422, 'VALIDATION_ERROR', 'Decision is required');
    return this.run(() => decideWorkflowApproval(this.database.prisma, this.actor(actor), { runId: input.runId, stepKey: input.stepKey, decision: input.decision! }));
  }

  handoffs(actor: SessionContext) {
    return this.run(() => listHandoffs(this.database.prisma, this.actor(actor)));
  }

  resolve(actor: SessionContext, input: WorkflowIdDto) {
    return this.run(() => resolveHandoff(this.database.prisma, this.actor(actor), input.id));
  }

  savePolicy(actor: SessionContext, input: WorkflowPolicyDto) {
    return this.run(() => saveWorkflowPolicy(this.database.prisma, this.actor(actor), input));
  }

  analytics(actor: SessionContext) {
    return this.run(() => workflowAnalytics(this.database.prisma, this.actor(actor)));
  }

  incidents(actor: SessionContext) {
    return this.run(() => listIncidents(this.database.prisma, this.actor(actor)));
  }

  blank(actor: SessionContext, input: WorkflowNameDto) {
    return this.run(() => createBlankWorkflow(this.database.prisma, this.actor(actor), input.name));
  }

  read(actor: SessionContext, input: WorkflowIdDto) {
    return this.run(() => getWorkflow(this.database.prisma, this.actor(actor), input.id));
  }

  saveDraft(actor: SessionContext, input: WorkflowDraftDto) {
    let graph: WorkflowNode[];
    try {
      graph = JSON.parse(input.graphJson) as WorkflowNode[];
    } catch {
      throw new ApiException(422, 'MODEL_OUTPUT_INVALID', 'Graph must be JSON');
    }
    if (!Array.isArray(graph)) throw new ApiException(422, 'MODEL_OUTPUT_INVALID', 'Graph must be a list');
    return this.run(() => saveWorkflowDraft(this.database.prisma, this.actor(actor), { definitionId: input.id, revision: input.revision, graph, maxSteps: input.maxSteps }));
  }

  fork(actor: SessionContext, input: WorkflowIdDto) {
    return this.run(() => forkWorkflowDraft(this.database.prisma, this.actor(actor), input.id));
  }

  clone(actor: SessionContext, input: WorkflowIdDto) {
    return this.run(() => cloneWorkflow(this.database.prisma, this.actor(actor), input.id));
  }

  compare(actor: SessionContext, input: WorkflowIdDto) {
    return this.run(() => compareWorkflowVersions(this.database.prisma, this.actor(actor), input.id));
  }

  screen(actor: SessionContext, input: WorkflowAgentDto) {
    return this.run(() => agentScreen(this.database.prisma, this.actor(actor), input.agentType));
  }

  revoke(actor: SessionContext, input: WorkflowStepDto) {
    return this.run(() => revokeWorkflowApproval(this.database.prisma, this.actor(actor), input));
  }

  acceptPlan(actor: SessionContext, input: WorkflowPlanDto) {
    return this.run(() => acceptModelWorkflow(this.database.prisma, this.actor(actor), input));
  }

  private actor(actor: SessionContext) {
    if (!actor.tenantId) throw new ApiException(409, 'ORGANIZATION_REQUIRED', 'Choose an organization first');
    return { tenantId: actor.tenantId, userId: actor.userId };
  }

  private async run<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (error) {
      if (error instanceof WorkflowError) throw new ApiException(error.status, error.code, error.message);
      throw error;
    }
  }
}
