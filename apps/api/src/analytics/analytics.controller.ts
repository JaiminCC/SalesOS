import { Body, Controller, HttpCode, Inject, Post, Req, UseGuards } from '@nestjs/common';
import { apiSuccess } from '@salesos/shared';
import { PermissionGuard, SessionGuard, type AuthenticatedRequest } from '../identity/auth.guard';
import { RequirePermissions } from '../identity/require-permissions';
import { AnalyticsPageDto, AnalyticsRangeDto, AnalyticsReportDto, AnalyticsReportIdDto, AnalyticsReportReviseDto, AnalyticsScheduleDto, AnalyticsScheduleRunDto, AnalyticsScheduleUpdateDto, OpportunityDto } from './analytics.dto';
import { AnalyticsService } from './analytics.service';

@Controller('management')
@UseGuards(SessionGuard, PermissionGuard)
export class AnalyticsController {
  constructor(@Inject(AnalyticsService) private readonly analytics: AnalyticsService) {}

  @Post('analytics/overview')
  @RequirePermissions('analytics.overview.read')
  @HttpCode(200)
  overview(@Body() body: AnalyticsRangeDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.view(request.auth!, body, 'analytics.overview.read'), request.requestId);
  }

  @Post('analytics/funnel')
  @RequirePermissions('analytics.funnel.read')
  @HttpCode(200)
  funnel(@Body() body: AnalyticsRangeDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.view(request.auth!, body, 'analytics.funnel.read'), request.requestId);
  }

  @Post('analytics/leads')
  @RequirePermissions('analytics.leads.read')
  @HttpCode(200)
  leads(@Body() body: AnalyticsRangeDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.view(request.auth!, body, 'analytics.leads.read'), request.requestId);
  }

  @Post('analytics/campaigns')
  @RequirePermissions('analytics.campaigns.read')
  @HttpCode(200)
  campaigns(@Body() body: AnalyticsRangeDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.view(request.auth!, body, 'analytics.campaigns.read'), request.requestId);
  }

  @Post('analytics/email')
  @RequirePermissions('analytics.communications.read')
  @HttpCode(200)
  email(@Body() body: AnalyticsRangeDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.view(request.auth!, body, 'analytics.communications.read'), request.requestId);
  }

  @Post('analytics/whatsapp')
  @RequirePermissions('analytics.communications.read')
  @HttpCode(200)
  whatsapp(@Body() body: AnalyticsRangeDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.view(request.auth!, body, 'analytics.communications.read'), request.requestId);
  }

  @Post('analytics/meetings')
  @RequirePermissions('analytics.meetings.read')
  @HttpCode(200)
  meetings(@Body() body: AnalyticsRangeDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.view(request.auth!, body, 'analytics.meetings.read'), request.requestId);
  }

  @Post('analytics/agents')
  @RequirePermissions('analytics.agents.read')
  @HttpCode(200)
  agents(@Body() body: AnalyticsRangeDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.view(request.auth!, body, 'analytics.agents.read'), request.requestId);
  }

  @Post('analytics/model-usage')
  @RequirePermissions('analytics.usage.read')
  @HttpCode(200)
  usage(@Body() body: AnalyticsRangeDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.view(request.auth!, body, 'analytics.usage.read'), request.requestId);
  }

  @Post('analytics/revenue')
  @RequirePermissions('analytics.revenue.read')
  @HttpCode(200)
  revenue(@Body() body: AnalyticsRangeDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.view(request.auth!, body, 'analytics.revenue.read'), request.requestId);
  }

  @Post('analytics/forecast')
  @RequirePermissions('analytics.revenue.read')
  @HttpCode(200)
  forecast(@Body() body: AnalyticsRangeDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.view(request.auth!, body, 'analytics.revenue.read'), request.requestId);
  }

  @Post('analytics/attribution')
  @RequirePermissions('analytics.revenue.read')
  @HttpCode(200)
  attribution(@Body() body: AnalyticsRangeDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.view(request.auth!, body, 'analytics.revenue.read'), request.requestId);
  }

  @Post('analytics/data-quality')
  @RequirePermissions('analytics.data_quality.read')
  @HttpCode(200)
  quality(@Body() body: AnalyticsRangeDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.view(request.auth!, body, 'analytics.data_quality.read'), request.requestId);
  }

  @Post('analytics/operations')
  @RequirePermissions('analytics.operations.read')
  @HttpCode(200)
  operations(@Body() body: AnalyticsRangeDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.refresh(request.auth!, body).then(() => this.analytics.view(request.auth!, body, 'analytics.operations.read')), request.requestId);
  }

  @Post('analytics/reports')
  @RequirePermissions('analytics.reports.read')
  @HttpCode(200)
  reports(@Body() body: AnalyticsPageDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.reports(request.auth!, body), request.requestId);
  }

  @Post('analytics/reports/clone')
  @RequirePermissions('analytics.reports.manage')
  @HttpCode(201)
  clone(@Body() body: AnalyticsReportIdDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.clone(request.auth!, body.reportId), request.requestId);
  }

  @Post('analytics/reports/archive')
  @RequirePermissions('analytics.reports.manage')
  @HttpCode(200)
  archive(@Body() body: AnalyticsReportIdDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.archive(request.auth!, body.reportId), request.requestId);
  }

  @Post('analytics/reports/versions')
  @RequirePermissions('analytics.reports.read')
  @HttpCode(200)
  versions(@Body() body: AnalyticsReportIdDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.versions(request.auth!, body.reportId), request.requestId);
  }

  @Post('analytics/reports/revise')
  @RequirePermissions('analytics.reports.manage')
  @HttpCode(200)
  revise(@Body() body: AnalyticsReportReviseDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.revise(request.auth!, body.reportId, body), request.requestId);
  }

  @Post('analytics/schedules')
  @RequirePermissions('analytics.reports.read')
  @HttpCode(200)
  schedules(@Body() body: AnalyticsPageDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.schedules(request.auth!, body), request.requestId);
  }

  @Post('analytics/schedules/save')
  @RequirePermissions('analytics.reports.manage')
  @HttpCode(201)
  schedule(@Body() body: AnalyticsScheduleDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.schedule(request.auth!, body), request.requestId);
  }

  @Post('analytics/schedules/update')
  @RequirePermissions('analytics.reports.manage')
  @HttpCode(200)
  updateSchedule(@Body() body: AnalyticsScheduleUpdateDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.updateSchedule(request.auth!, body), request.requestId);
  }

  @Post('analytics/schedules/run')
  @RequirePermissions('analytics.reports.manage')
  @HttpCode(200)
  runSchedule(@Body() body: AnalyticsScheduleRunDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.runSchedule(request.auth!, body.scheduleId, body.idempotencyKey || body.scheduleId), request.requestId);
  }

  @Post('analytics/reports/save')
  @RequirePermissions('analytics.reports.manage')
  @HttpCode(201)
  save(@Body() body: AnalyticsReportDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.save(request.auth!, body), request.requestId);
  }

  @Post('analytics/reports/run')
  @RequirePermissions('analytics.reports.read')
  @HttpCode(200)
  run(@Body() body: AnalyticsReportIdDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.run(request.auth!, body.reportId), request.requestId);
  }

  @Post('analytics/exports')
  @RequirePermissions('analytics.reports.export')
  @HttpCode(200)
  export(@Body() body: AnalyticsReportIdDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.export(request.auth!, body.reportId, body.idempotencyKey || body.reportId), request.requestId);
  }

  @Post('analytics/opportunities')
  @RequirePermissions('analytics.revenue.manage')
  @HttpCode(201)
  opportunity(@Body() body: OpportunityDto, @Req() request: AuthenticatedRequest) {
    return this.ok(this.analytics.opportunity(request.auth!, body), request.requestId);
  }

  private ok<T>(promise: Promise<T>, requestId: string) {
    return promise.then((data) => apiSuccess(data, requestId));
  }
}
