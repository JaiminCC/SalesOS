import { createHash } from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import { ANALYTICS_DEFINITION_VERSION, METRIC_CATALOG, analyticsCsv, rangeBounds, reportPage, validateReportDefinition, type ReportDefinition } from '@salesos/shared';
import { analyticsPause } from './analytics-pause';
import { readAnalytics, type AnalyticsBundle, type MetricRow } from './analytics-read';
import { withTenant } from './with-tenant';

export class AnalyticsError extends Error {
  constructor(message: string, readonly status = 409) {
    super(message);
  }
}

type Actor = { tenantId: string; userId: string };
type Client = Prisma.TransactionClient;
type Range = { from: string; to: string; timeZone: string };

export async function analyticsBundle(prisma: PrismaClient, actor: Actor, range: Range): Promise<AnalyticsBundle> {
  const bounds = requiredRange(range);
  return withTenant(prisma, actor.tenantId, async (tx) => {
    await assertGate(tx, actor);
    return readAnalytics(tx, bounds.start, bounds.end);
  });
}

export async function aggregateAnalytics(prisma: PrismaClient, actor: Actor, range: Range, leaseMs = 30_000): Promise<AnalyticsBundle> {
  const bounds = requiredRange(range);
  await analyticsPause('before-claim');
  const claimed = await withTenant(prisma, actor.tenantId, async (tx) => {
    await assertGate(tx, actor);
    return tx.analyticsAggregationRun.create({
      data: { tenantId: actor.tenantId, mode: 'incremental', status: 'RUNNING', leaseUntil: new Date(Date.now() + leaseMs), bucketStart: bounds.start, timeZone: range.timeZone, definitionVersion: ANALYTICS_DEFINITION_VERSION, createdBy: actor.userId },
    });
  });
  await analyticsPause('after-claim');
  await analyticsPause('calculating');
  const bundle = await withTenant(prisma, actor.tenantId, async (tx) => {
    const run = await tx.analyticsAggregationRun.findUnique({ where: { tenantId_id: { tenantId: actor.tenantId, id: claimed.id } } });
    if (!run || run.status !== 'RUNNING' || !run.leaseUntil || run.leaseUntil.getTime() <= Date.now()) throw new AnalyticsError('LEASE_LOST');
    await analyticsPause('persist');
    const bundle = await readAnalytics(tx, bounds.start, bounds.end);
    await tx.analyticsDailySnapshot.upsert({
      where: { tenantId_bucketStart_definitionVersion: { tenantId: actor.tenantId, bucketStart: bounds.start, definitionVersion: ANALYTICS_DEFINITION_VERSION } },
      create: { tenantId: actor.tenantId, bucketStart: bounds.start, timeZone: range.timeZone, definitionVersion: ANALYTICS_DEFINITION_VERSION, payload: bundle as never },
      update: { payload: bundle as never, timeZone: range.timeZone, calculatedAt: new Date() },
    });
    await analyticsPause('freshness');
    await tx.analyticsSourceFreshness.upsert({
      where: { tenantId_sourceName: { tenantId: actor.tenantId, sourceName: 'analytics' } },
      create: { tenantId: actor.tenantId, sourceName: 'analytics', observedAt: new Date() },
      update: { observedAt: new Date() },
    });
    await tx.analyticsAggregationRun.update({ where: { tenantId_id: { tenantId: actor.tenantId, id: claimed.id } }, data: { status: 'SUCCEEDED', includedCount: bundle.metrics.reduce((sum, metric) => sum + metric.included, 0) } });
    for (const metric of METRIC_CATALOG) {
      await tx.analyticsMetricDefinition.upsert({ where: { metricKey: metric.key }, create: { metricKey: metric.key, version: ANALYTICS_DEFINITION_VERSION, displayName: metric.name, unit: metric.unit, permission: metric.permission, sourceTable: metric.source }, update: { version: ANALYTICS_DEFINITION_VERSION } });
    }
    return bundle;
  });
  await analyticsPause('after-commit');
  return bundle;
}

export async function recoverExpiredAnalytics(prisma: PrismaClient, actor: Actor, now = new Date()): Promise<number> {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const expired = await tx.analyticsAggregationRun.updateMany({ where: { tenantId: actor.tenantId, status: 'RUNNING', leaseUntil: { lt: now } }, data: { status: 'FAILED' } });
    return expired.count;
  });
}

export async function saveAnalyticsReport(prisma: PrismaClient, actor: Actor, name: string, definition: ReportDefinition): Promise<{ id: string; version: number }> {
  const problem = validateReportDefinition(definition);
  if (problem) throw new AnalyticsError(problem, 400);
  return withTenant(prisma, actor.tenantId, async (tx) => {
    await assertGate(tx, actor);
    const report = await tx.analyticsSavedReport.create({ data: { tenantId: actor.tenantId, name: name.slice(0, 120), createdBy: actor.userId } });
    await tx.analyticsReportVersion.create({ data: { tenantId: actor.tenantId, reportId: report.id, versionNumber: 1, definition: definition as never, createdBy: actor.userId } });
    return { id: report.id, version: 1 };
  });
}

export async function reviseAnalyticsReport(prisma: PrismaClient, actor: Actor, reportId: string, definition: ReportDefinition): Promise<{ version: number }> {
  const problem = validateReportDefinition(definition);
  if (problem) throw new AnalyticsError(problem, 400);
  return withTenant(prisma, actor.tenantId, async (tx) => {
    await assertGate(tx, actor);
    const current = await tx.analyticsReportVersion.aggregate({ where: { tenantId: actor.tenantId, reportId }, _max: { versionNumber: true } });
    const version = (current._max.versionNumber ?? 0) + 1;
    if (version === 1) throw new AnalyticsError('NOT_FOUND', 404);
    await tx.analyticsSavedReport.update({ where: { tenantId_id: { tenantId: actor.tenantId, id: reportId } }, data: { revision: { increment: 1 } } });
    await tx.analyticsReportVersion.create({ data: { tenantId: actor.tenantId, reportId, versionNumber: version, definition: definition as never, createdBy: actor.userId } });
    return { version };
  });
}

export async function runAnalyticsReport(prisma: PrismaClient, actor: Actor, reportId: string): Promise<{ runId: string; metrics: MetricRow[] }> {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    await assertGate(tx, actor);
    const version = await tx.analyticsReportVersion.findFirst({ where: { tenantId: actor.tenantId, reportId }, orderBy: { versionNumber: 'desc' } });
    if (!version) throw new AnalyticsError('NOT_FOUND', 404);
    const definition = version.definition as ReportDefinition;
    const bounds = requiredRange(definition);
    const bundle = await readAnalytics(tx, bounds.start, bounds.end);
    const metrics = bundle.metrics.filter((metric) => definition.metrics.includes(metric.key));
    const run = await tx.analyticsReportRun.create({ data: { tenantId: actor.tenantId, reportId, versionNumber: version.versionNumber, status: 'SUCCEEDED', result: { metrics } as never, createdBy: actor.userId } });
    return { runId: run.id, metrics };
  });
}

export async function exportAnalyticsReport(prisma: PrismaClient, actor: Actor, reportId: string, idempotencyKey: string): Promise<{ jobId: string; fileName: string; body: string }> {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    await assertGate(tx, actor);
    await analyticsPause('export');
    const existing = await tx.analyticsExportJob.findUnique({ where: { tenantId_idempotencyKey: { tenantId: actor.tenantId, idempotencyKey } } });
    if (existing) {
      const artifact = await tx.analyticsExportArtifact.findUnique({ where: { tenantId_jobId: { tenantId: actor.tenantId, jobId: existing.id } } });
      if (!artifact || artifact.expiresAt.getTime() <= Date.now()) throw new AnalyticsError('EXPORT_EXPIRED', 410);
      return { jobId: existing.id, fileName: artifact.fileName, body: artifact.body };
    }
    const preview = await previewInside(tx, actor.tenantId, reportId);
    const body = analyticsCsv(preview.metrics.map((metric) => ({ metric: metric.key, status: metric.status, value: metric.value ?? '', classification: metric.classification, included: String(metric.included), excluded: String(metric.excluded), note: metric.note })));
    const job = await tx.analyticsExportJob.create({ data: { tenantId: actor.tenantId, reportId, idempotencyKey, status: 'READY', createdBy: actor.userId } });
    const fileName = `analytics-${createHash('sha256').update(job.id).digest('hex').slice(0, 12)}.csv`;
    await tx.analyticsExportArtifact.create({ data: { tenantId: actor.tenantId, jobId: job.id, fileName, body, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) } });
    return { jobId: job.id, fileName, body };
  });
}

export async function createOpportunity(prisma: PrismaClient, actor: Actor, input: { name: string; currency: string; amountMinor: number; probabilityBps: number; stage?: string }): Promise<{ id: string }> {
  if (!/^[A-Z]{3}$/.test(input.currency) || input.amountMinor < 0 || input.probabilityBps < 0 || input.probabilityBps > 10000) throw new AnalyticsError('AMOUNT', 400);
  const stage = input.stage ?? 'OPEN';
  if (!['OPEN', 'QUALIFYING', 'MEETING', 'WON', 'LOST'].includes(stage)) throw new AnalyticsError('STAGE', 400);
  return withTenant(prisma, actor.tenantId, async (tx) => {
    await assertGate(tx, actor);
    const row = await tx.salesOpportunity.create({ data: { tenantId: actor.tenantId, name: input.name.slice(0, 160), stage, currency: input.currency, amountMinor: input.amountMinor, probabilityBps: input.probabilityBps, createdBy: actor.userId } });
    await tx.$executeRaw`INSERT INTO sales_opportunity_stage_events (tenant_id, opportunity_id, to_stage, actor_id) VALUES (${actor.tenantId}::uuid, ${row.id}::uuid, ${stage}, ${actor.userId}::uuid)`;
    await tx.$executeRaw`INSERT INTO sales_opportunity_amount_history (tenant_id, opportunity_id, currency, amount_minor, actor_id) VALUES (${actor.tenantId}::uuid, ${row.id}::uuid, ${input.currency}, ${input.amountMinor}, ${actor.userId}::uuid)`;
    return { id: row.id };
  });
}

export async function confirmAttribution(prisma: PrismaClient, actor: Actor, input: { opportunityId: string; subjectType: string; subjectId: string }): Promise<{ id: string; basis: 'MANUAL' }> {
  if (!['crm_lead', 'campaign', 'calendar_meeting'].includes(input.subjectType)) throw new AnalyticsError('SUBJECT', 400);
  return withTenant(prisma, actor.tenantId, async (tx) => {
    await assertGate(tx, actor);
    const opportunity = await tx.salesOpportunity.findUnique({ where: { tenantId_id: { tenantId: actor.tenantId, id: input.opportunityId } } });
    if (!opportunity) throw new AnalyticsError('NOT_FOUND', 404);
    const link = await tx.salesAttributionLink.create({ data: { tenantId: actor.tenantId, opportunityId: input.opportunityId, subjectType: input.subjectType, subjectId: input.subjectId, basis: 'MANUAL', confirmedBy: actor.userId } });
    return { id: link.id, basis: 'MANUAL' };
  });
}

export async function listAnalyticsReports(prisma: PrismaClient, actor: Actor, query: { page?: number; pageSize?: number; search?: string; state?: string; sortBy?: string; sortDirection?: string } = {}): Promise<{ items: Array<{ id: string; name: string; state: string; revision: number }>; total: number; page: number; pageSize: number }> {
  const page = reportPage(query.page ?? 1, query.pageSize ?? 25);
  if (!page) throw new AnalyticsError('PAGE', 400);
  const sortBy = query.sortBy ?? 'updatedAt';
  const sortDirection = query.sortDirection ?? 'desc';
  if (!['name', 'updatedAt', 'state'].includes(sortBy) || !['asc', 'desc'].includes(sortDirection)) throw new AnalyticsError('SORT', 400);
  if (query.state && !['ACTIVE', 'ARCHIVED'].includes(query.state)) throw new AnalyticsError('STATE', 400);
  return withTenant(prisma, actor.tenantId, async (tx) => {
    await assertGate(tx, actor);
    const where = { ...(query.search ? { name: { contains: query.search.slice(0, 80), mode: 'insensitive' as const } } : {}), ...(query.state ? { state: query.state } : {}) };
    const [total, rows] = await Promise.all([
      tx.analyticsSavedReport.count({ where }),
      tx.analyticsSavedReport.findMany({ where, orderBy: { [sortBy]: sortDirection }, skip: page.skip, take: page.pageSize }),
    ]);
    return { items: rows.map((row) => ({ id: row.id, name: row.name, state: row.state, revision: row.revision })), total, page: page.page, pageSize: page.pageSize };
  });
}

export async function cloneAnalyticsReport(prisma: PrismaClient, actor: Actor, reportId: string): Promise<{ id: string; version: number }> {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    await assertGate(tx, actor);
    const source = await tx.analyticsSavedReport.findUnique({ where: { tenantId_id: { tenantId: actor.tenantId, id: reportId } } });
    const version = await tx.analyticsReportVersion.findFirst({ where: { tenantId: actor.tenantId, reportId }, orderBy: { versionNumber: 'desc' } });
    if (!source || !version) throw new AnalyticsError('NOT_FOUND', 404);
    const copy = await tx.analyticsSavedReport.create({ data: { tenantId: actor.tenantId, name: `Copy of ${source.name}`.slice(0, 120), createdBy: actor.userId } });
    await tx.analyticsReportVersion.create({ data: { tenantId: actor.tenantId, reportId: copy.id, versionNumber: 1, definition: version.definition as never, createdBy: actor.userId } });
    return { id: copy.id, version: 1 };
  });
}

export async function archiveAnalyticsReport(prisma: PrismaClient, actor: Actor, reportId: string): Promise<{ id: string; state: 'ARCHIVED' }> {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    await assertGate(tx, actor);
    const updated = await tx.analyticsSavedReport.updateMany({ where: { tenantId: actor.tenantId, id: reportId }, data: { state: 'ARCHIVED' } });
    if (updated.count !== 1) throw new AnalyticsError('NOT_FOUND', 404);
    return { id: reportId, state: 'ARCHIVED' };
  });
}

export async function listAnalyticsReportVersions(prisma: PrismaClient, actor: Actor, reportId: string): Promise<Array<{ version: number; createdAt: string }>> {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    await assertGate(tx, actor);
    const rows = await tx.analyticsReportVersion.findMany({ where: { tenantId: actor.tenantId, reportId }, orderBy: { versionNumber: 'desc' }, take: 100 });
    return rows.map((row) => ({ version: row.versionNumber, createdAt: row.createdAt.toISOString() }));
  });
}

async function previewInside(tx: Client, tenantId: string, reportId: string): Promise<{ metrics: MetricRow[] }> {
  const version = await tx.analyticsReportVersion.findFirst({ where: { tenantId, reportId }, orderBy: { versionNumber: 'desc' } });
  if (!version) throw new AnalyticsError('NOT_FOUND', 404);
  const definition = version.definition as ReportDefinition;
  const bounds = requiredRange(definition);
  const bundle = await readAnalytics(tx, bounds.start, bounds.end);
  return { metrics: bundle.metrics.filter((metric) => definition.metrics.includes(metric.key)) };
}

function requiredRange(range: Range): { start: Date; end: Date } {
  const bounds = rangeBounds(range.from, range.to, range.timeZone);
  if (!bounds) throw new AnalyticsError('RANGE', 400);
  return bounds;
}

async function assertGate(tx: Client, actor: Actor) {
  const rows = await tx.$queryRaw<Array<{ ok: boolean }>>`SELECT public.tenant_is_active(${actor.tenantId}::uuid) AS ok`;
  if (rows[0]?.ok !== true) throw new AnalyticsError('TENANT_SUSPENDED');
  const membership = await tx.membership.findUnique({ where: { tenantId_userId: { tenantId: actor.tenantId, userId: actor.userId } } });
  if (!membership || membership.status !== 'ACTIVE') throw new AnalyticsError('PERMISSION_REVOKED');
}
