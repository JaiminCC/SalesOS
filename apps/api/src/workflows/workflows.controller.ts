import { Body, Controller, HttpCode, Inject, Post, Req, UseGuards } from '@nestjs/common';
import { apiSuccess } from '@salesos/shared';
import { PermissionGuard, SessionGuard, type AuthenticatedRequest } from '../identity/auth.guard';
import { RequirePermissions } from '../identity/require-permissions';
import { WorkflowAgentDto, WorkflowCreateDto, WorkflowDraftDto, WorkflowIdDto, WorkflowNameDto, WorkflowPlanDto, WorkflowPolicyDto, WorkflowStartDto, WorkflowStepDto, WorkflowValidateDto } from './workflows.dto';
import { WorkflowsService } from './workflows.service';

@Controller('management')
@UseGuards(SessionGuard, PermissionGuard)
export class WorkflowsController {
  constructor(@Inject(WorkflowsService) private readonly workflows: WorkflowsService) {}

  @Post('workflows/overview')
  @RequirePermissions('agents.read')
  @HttpCode(200)
  overview(@Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.overview(request.auth!), request.requestId);
  }

  @Post('workflows/directory')
  @RequirePermissions('agents.read')
  @HttpCode(200)
  directory(@Req() request: AuthenticatedRequest) {
    return this.ok(Promise.resolve(this.workflows.directory()), request.requestId);
  }

  @Post('workflows/templates')
  @RequirePermissions('agents.read')
  @HttpCode(200)
  templates(@Req() request: AuthenticatedRequest) {
    return this.ok(Promise.resolve(this.workflows.templates()), request.requestId);
  }

  @Post('workflows/validate')
  @RequirePermissions('agents.read')
  @HttpCode(200)
  validate(@Body() body: WorkflowValidateDto, @Req() request: AuthenticatedRequest) {
    return this.ok(Promise.resolve(this.workflows.validateTool(body.tool)), request.requestId);
  }

  @Post('workflows/runs')
  @RequirePermissions('agents.read')
  @HttpCode(200)
  runs(@Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.runs(request.auth!), request.requestId);
  }

  @Post('workflows/list')
  @RequirePermissions('agents.read')
  @HttpCode(200)
  list(@Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.list(request.auth!), request.requestId);
  }

  @Post('workflows/create')
  @RequirePermissions('agents.workflows.create')
  @HttpCode(201)
  create(@Body() body: WorkflowCreateDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.create(request.auth!, body), request.requestId);
  }

  @Post('workflows/publish')
  @RequirePermissions('agents.workflows.manage')
  @HttpCode(200)
  publish(@Body() body: WorkflowIdDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.publish(request.auth!, body), request.requestId);
  }

  @Post('workflows/start')
  @RequirePermissions('agents.execute')
  @HttpCode(200)
  start(@Body() body: WorkflowStartDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.start(request.auth!, body), request.requestId);
  }

  @Post('workflows/inspect')
  @RequirePermissions('agents.traces.read')
  @HttpCode(200)
  inspect(@Body() body: WorkflowIdDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.inspect(request.auth!, body), request.requestId);
  }

  @Post('workflows/pause')
  @RequirePermissions('agents.pause')
  @HttpCode(200)
  pause(@Body() body: WorkflowIdDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.pause(request.auth!, body), request.requestId);
  }

  @Post('workflows/resume')
  @RequirePermissions('agents.pause')
  @HttpCode(200)
  resume(@Body() body: WorkflowIdDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.resume(request.auth!, body), request.requestId);
  }

  @Post('workflows/cancel')
  @RequirePermissions('agents.cancel')
  @HttpCode(200)
  cancel(@Body() body: WorkflowIdDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.cancel(request.auth!, body), request.requestId);
  }

  @Post('workflows/retry')
  @RequirePermissions('agents.retry')
  @HttpCode(200)
  retry(@Body() body: WorkflowStepDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.retry(request.auth!, body), request.requestId);
  }

  @Post('workflows/approvals/decide')
  @RequirePermissions('agents.approvals.review')
  @HttpCode(200)
  decide(@Body() body: WorkflowStepDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.decide(request.auth!, body), request.requestId);
  }

  @Post('workflows/handoffs')
  @RequirePermissions('agents.read')
  @HttpCode(200)
  handoffs(@Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.handoffs(request.auth!), request.requestId);
  }

  @Post('workflows/handoffs/resolve')
  @RequirePermissions('agents.handoffs.manage')
  @HttpCode(200)
  resolve(@Body() body: WorkflowIdDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.resolve(request.auth!, body), request.requestId);
  }

  @Post('workflows/policy')
  @RequirePermissions('agents.policies.manage')
  @HttpCode(200)
  policy(@Body() body: WorkflowPolicyDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.savePolicy(request.auth!, body), request.requestId);
  }

  @Post('workflows/analytics')
  @RequirePermissions('agents.usage.read')
  @HttpCode(200)
  analytics(@Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.analytics(request.auth!), request.requestId);
  }

  @Post('workflows/incidents')
  @RequirePermissions('agents.incidents.read')
  @HttpCode(200)
  incidents(@Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.incidents(request.auth!), request.requestId);
  }

  @Post('workflows/drafts/create')
  @RequirePermissions('agents.workflows.create')
  @HttpCode(201)
  blank(@Body() body: WorkflowNameDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.blank(request.auth!, body), request.requestId);
  }

  @Post('workflows/drafts/get')
  @RequirePermissions('agents.read')
  @HttpCode(200)
  read(@Body() body: WorkflowIdDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.read(request.auth!, body), request.requestId);
  }

  @Post('workflows/drafts/save')
  @RequirePermissions('agents.workflows.manage')
  @HttpCode(200)
  saveDraft(@Body() body: WorkflowDraftDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.saveDraft(request.auth!, body), request.requestId);
  }

  @Post('workflows/drafts/fork')
  @RequirePermissions('agents.workflows.manage')
  @HttpCode(200)
  fork(@Body() body: WorkflowIdDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.fork(request.auth!, body), request.requestId);
  }

  @Post('workflows/clone')
  @RequirePermissions('agents.workflows.create')
  @HttpCode(201)
  clone(@Body() body: WorkflowIdDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.clone(request.auth!, body), request.requestId);
  }

  @Post('workflows/versions')
  @RequirePermissions('agents.read')
  @HttpCode(200)
  compare(@Body() body: WorkflowIdDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.compare(request.auth!, body), request.requestId);
  }

  @Post('workflows/agents/screen')
  @RequirePermissions('agents.read')
  @HttpCode(200)
  screen(@Body() body: WorkflowAgentDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.screen(request.auth!, body), request.requestId);
  }

  @Post('workflows/approvals/revoke')
  @RequirePermissions('agents.approvals.review')
  @HttpCode(200)
  revoke(@Body() body: WorkflowStepDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.revoke(request.auth!, body), request.requestId);
  }

  @Post('workflows/plans/accept')
  @RequirePermissions('agents.workflows.manage')
  @HttpCode(200)
  accept(@Body() body: WorkflowPlanDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.workflows.acceptPlan(request.auth!, body), request.requestId);
  }

  private ok<T>(result: Promise<T>, requestId: string) {
    return result.then((data) => apiSuccess(data, requestId));
  }
}
