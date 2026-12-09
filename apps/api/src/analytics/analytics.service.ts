import { Inject, Injectable } from '@nestjs/common';
import { AnalyticsError, aggregateAnalytics, analyticsBundle, archiveAnalyticsReport, cloneAnalyticsReport, confirmAttribution, createOpportunity, executeAnalyticsSchedule, exportAnalyticsReport, listAnalyticsReportVersions, listAnalyticsReports, listAnalyticsSchedules, reviseAnalyticsReport, runAnalyticsReport, saveAnalyticsReport, saveAnalyticsSchedule, updateAnalyticsSchedule } from '@salesos/database';
import { metricDefinition, type ReportDefinition } from '@salesos/shared';
import { ApiException } from '../common/api.exception';
import { DatabaseService } from '../database/database.service';
import type { SessionContext } from '../identity/identity.service';
import type { AnalyticsPageDto, AnalyticsRangeDto, AnalyticsReportDto, AnalyticsScheduleDto, AnalyticsScheduleUpdateDto, OpportunityDto } from './analytics.dto';

@Injectable()
export class AnalyticsService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  view(actor: SessionContext, range: AnalyticsRangeDto, permission: string) {
    const leadView = permission === 'analytics.overview.read' || permission === 'analytics.funnel.read' || permission === 'analytics.leads.read';
    return this.guard(analyticsBundle(this.database.prisma, this.actor(actor), range).then((bundle) => ({
      version: bundle.version,
      limitations: bundle.limitations,
      metrics: bundle.metrics.filter((metric) => metricVisible(permission, metric.key)),
      funnel: leadView ? bundle.funnel : [],
      conversion: leadView ? bundle.conversion : { status: 'UNAVAILABLE', numerator: null, denominator: null, note: 'This permission does not include funnel counts.' },
      groups: permission === 'analytics.leads.read' ? bundle.groups : [],
      currencies: permission === 'analytics.revenue.read' ? bundle.currencies : [],
    })));
  }

  refresh(actor: SessionContext, range: AnalyticsRangeDto) {
    return this.guard(aggregateAnalytics(this.database.prisma, this.actor(actor), range));
  }

  save(actor: SessionContext, body: AnalyticsReportDto) {
    const denied = body.metrics.find((key) => {
      const definition = metricDefinition(key);
      return !definition || !actor.permissions.includes(definition.permission);
    });
    if (denied) return Promise.reject(new ApiException(403, 'METRIC_FORBIDDEN', 'That metric is outside this role.'));
    return this.guard(saveAnalyticsReport(this.database.prisma, this.actor(actor), body.name, this.definition(body)));
  }

  revise(actor: SessionContext, reportId: string, body: AnalyticsReportDto) {
    return this.guard(reviseAnalyticsReport(this.database.prisma, this.actor(actor), reportId, this.definition(body)));
  }

  run(actor: SessionContext, reportId: string) {
    return this.guard(runAnalyticsReport(this.database.prisma, this.actor(actor), reportId));
  }

  export(actor: SessionContext, reportId: string, idempotencyKey: string) {
    return this.guard(exportAnalyticsReport(this.database.prisma, this.actor(actor), reportId, idempotencyKey));
  }

  reports(actor: SessionContext, query: AnalyticsPageDto) {
    return this.guard(listAnalyticsReports(this.database.prisma, this.actor(actor), query));
  }

  clone(actor: SessionContext, reportId: string) {
    return this.guard(cloneAnalyticsReport(this.database.prisma, this.actor(actor), reportId));
  }

  archive(actor: SessionContext, reportId: string) {
    return this.guard(archiveAnalyticsReport(this.database.prisma, this.actor(actor), reportId));
  }

  versions(actor: SessionContext, reportId: string) {
    return this.guard(listAnalyticsReportVersions(this.database.prisma, this.actor(actor), reportId));
  }

  schedules(actor: SessionContext, query: AnalyticsPageDto) {
    return this.guard(listAnalyticsSchedules(this.database.prisma, this.actor(actor), query));
  }

  schedule(actor: SessionContext, body: AnalyticsScheduleDto) {
    return this.guard(saveAnalyticsSchedule(this.database.prisma, this.actor(actor), body));
  }

  updateSchedule(actor: SessionContext, body: AnalyticsScheduleUpdateDto) {
    return this.guard(updateAnalyticsSchedule(this.database.prisma, this.actor(actor), body.scheduleId, body));
  }

  runSchedule(actor: SessionContext, scheduleId: string, idempotencyKey: string) {
    return this.guard(executeAnalyticsSchedule(this.database.prisma, this.actor(actor), scheduleId, { manualKey: idempotencyKey }));
  }

  opportunity(actor: SessionContext, body: OpportunityDto) {
    return this.guard(createOpportunity(this.database.prisma, this.actor(actor), body));
  }

  attribute(actor: SessionContext, opportunityId: string, subjectType: string, subjectId: string) {
    return this.guard(confirmAttribution(this.database.prisma, this.actor(actor), { opportunityId, subjectType, subjectId }));
  }

  private definition(body: AnalyticsReportDto): ReportDefinition {
    return { metrics: body.metrics, from: body.from, to: body.to, timeZone: body.timeZone, grain: body.grain, groupBy: body.groupBy ?? null };
  }

  private actor(actor: SessionContext): { tenantId: string; userId: string } {
    if (!actor.tenantId || !actor.userId) throw new ApiException(409, 'ORGANIZATION_REQUIRED', 'Choose an organization.');
    return { tenantId: actor.tenantId, userId: actor.userId };
  }

  private async guard<T>(promise: Promise<T>): Promise<T> {
    try {
      return await promise;
    } catch (error) {
      if (error instanceof AnalyticsError) throw new ApiException(error.status, error.message, error.message);
      throw error;
    }
  }
}

const EXECUTIVE_KEYS = new Set(['crm.active_leads', 'crm.qualified_leads', 'crm.review_required', 'crm.new_leads', 'campaign.total', 'agents.completed', 'agents.failed']);

function metricVisible(permission: string, key: string): boolean {
  if (permission === 'analytics.overview.read') return EXECUTIVE_KEYS.has(key);
  if (permission === 'analytics.funnel.read' || permission === 'analytics.leads.read') return key.startsWith('crm.');
  if (permission === 'analytics.campaigns.read') return key.startsWith('campaign.');
  if (permission === 'analytics.communications.read') return key.startsWith('email.') || key.startsWith('whatsapp.');
  if (permission === 'analytics.meetings.read') return key.startsWith('meetings.');
  if (permission === 'analytics.agents.read') return key.startsWith('agents.');
  if (permission === 'analytics.usage.read') return key.startsWith('usage.');
  if (permission === 'analytics.revenue.read') return key.startsWith('revenue.');
  if (permission === 'analytics.data_quality.read') return key.startsWith('quality.');
  return false;
}
