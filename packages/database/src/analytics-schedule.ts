import type { Prisma, PrismaClient } from '@prisma/client';
import { ANALYTICS_REPORT_EVENT, SCHEDULE_CADENCES, analyticsCsv, isValidTimeZone, nextScheduleInstant, rangeBounds, reportPage, type ReportDefinition } from '@salesos/shared';
import { analyticsPause } from './analytics-pause';
import { AnalyticsError } from './analytics-work';
import { readAnalytics, type MetricRow } from './analytics-read';
import { withTenant } from './with-tenant';

type Actor = { tenantId: string; userId: string };
type Client = Prisma.TransactionClient;
type Cadence = (typeof SCHEDULE_CADENCES)[number];

export type ScheduleDraft = {
  reportId: string;
  cadence: Cadence;
  timeZone: string;
  localHour: number;
  weekday?: number | null;
  monthDay?: number | null;
  exportRequested?: boolean;
};

export async function saveAnalyticsSchedule(prisma: PrismaClient, actor: Actor, input: ScheduleDraft): Promise<{ id: string; nextRunAt: string }> {
  const next = validatedNext(input, new Date());
  return withTenant(prisma, actor.tenantId, async (tx) => {
    await assertGate(tx, actor);
    const report = await tx.analyticsSavedReport.findUnique({ where: { tenantId_id: { tenantId: actor.tenantId, id: input.reportId } } });
    const version = await tx.analyticsReportVersion.findFirst({ where: { tenantId: actor.tenantId, reportId: input.reportId }, orderBy: { versionNumber: 'desc' } });
    if (!report || !version) throw new AnalyticsError('NOT_FOUND', 404);
    if (report.state === 'ARCHIVED') throw new AnalyticsError('REPORT_ARCHIVED', 409);
    const row = await tx.analyticsReportSchedule.create({
      data: {
        tenantId: actor.tenantId, reportId: input.reportId, cadence: input.cadence, nextRunAt: next, status: 'ACTIVE', active: true,
        timeZone: input.timeZone, versionNumber: version.versionNumber, localHour: input.localHour, weekday: input.weekday ?? null,
        monthDay: input.monthDay ?? null, exportRequested: input.exportRequested === true, createdBy: actor.userId,
      },
    });
    return { id: row.id, nextRunAt: next.toISOString() };
  });
}

export async function updateAnalyticsSchedule(prisma: PrismaClient, actor: Actor, scheduleId: string, input: Partial<ScheduleDraft> & { status?: 'ACTIVE' | 'PAUSED' | 'DISABLED' | 'ARCHIVED' }): Promise<{ id: string; status: string; nextRunAt: string }> {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    await assertGate(tx, actor);
    const current = await tx.analyticsReportSchedule.findUnique({ where: { tenantId_id: { tenantId: actor.tenantId, id: scheduleId } } });
    if (!current) throw new AnalyticsError('NOT_FOUND', 404);
    const draft: ScheduleDraft = {
      reportId: current.reportId,
      cadence: (input.cadence ?? current.cadence) as Cadence,
      timeZone: input.timeZone ?? current.timeZone,
      localHour: input.localHour ?? current.localHour,
      weekday: input.weekday === undefined ? current.weekday : input.weekday,
      monthDay: input.monthDay === undefined ? current.monthDay : input.monthDay,
      exportRequested: input.exportRequested ?? current.exportRequested,
    };
    const status = input.status ?? current.status;
    if (!['ACTIVE', 'PAUSED', 'DISABLED', 'ARCHIVED'].includes(status)) throw new AnalyticsError('STATUS', 400);
    const next = status === 'ACTIVE' ? validatedNext(draft, new Date()) : current.nextRunAt;
    const missed = status === 'ACTIVE' && current.status === 'PAUSED' && current.nextRunAt.getTime() <= Date.now();
    await tx.analyticsReportSchedule.update({
      where: { tenantId_id: { tenantId: actor.tenantId, id: scheduleId } },
      data: {
        cadence: draft.cadence, timeZone: draft.timeZone, localHour: draft.localHour, weekday: draft.weekday, monthDay: draft.monthDay,
        exportRequested: draft.exportRequested, status, active: status === 'ACTIVE', nextRunAt: next,
        lastError: missed ? 'MISSED_WHILE_PAUSED' : current.lastError,
      },
    });
    return { id: scheduleId, status, nextRunAt: next.toISOString() };
  });
}

export async function listAnalyticsSchedules(prisma: PrismaClient, actor: Actor, query: { page?: number; pageSize?: number; reportId?: string } = {}): Promise<{ items: Array<{ id: string; reportId: string; cadence: string; status: string; nextRunAt: string; lastError: string | null; failureCount: number }>; total: number; page: number; pageSize: number }> {
  const page = reportPage(query.page ?? 1, query.pageSize ?? 25);
  if (!page) throw new AnalyticsError('PAGE', 400);
  return withTenant(prisma, actor.tenantId, async (tx) => {
    await assertGate(tx, actor);
    const where = query.reportId ? { reportId: query.reportId } : {};
    const [total, rows] = await Promise.all([
      tx.analyticsReportSchedule.count({ where }),
      tx.analyticsReportSchedule.findMany({ where, orderBy: { nextRunAt: 'asc' }, skip: page.skip, take: page.pageSize }),
    ]);
    return {
      items: rows.map((row) => ({ id: row.id, reportId: row.reportId, cadence: row.cadence, status: row.status, nextRunAt: row.nextRunAt.toISOString(), lastError: row.lastError, failureCount: row.failureCount })),
      total, page: page.page, pageSize: page.pageSize,
    };
  });
}

export async function executeAnalyticsSchedule(prisma: PrismaClient, actor: Actor, scheduleId: string, options: { manualKey?: string; leaseMs?: number; now?: Date } = {}): Promise<{ runId: string; duplicate: boolean; status: string }> {
  const now = options.now ?? new Date();
  if (options.manualKey) return runManual(prisma, actor, scheduleId, options.manualKey);
  const claimed = await withTenant(prisma, actor.tenantId, async (tx) => {
    await assertGate(tx, actor);
    const schedule = await tx.analyticsReportSchedule.findUnique({ where: { tenantId_id: { tenantId: actor.tenantId, id: scheduleId } } });
    if (!schedule) throw new AnalyticsError('NOT_FOUND', 404);
    if (schedule.status === 'PAUSED') throw new AnalyticsError('SCHEDULE_PAUSED', 409);
    if (schedule.status !== 'ACTIVE') throw new AnalyticsError('SCHEDULE_DISABLED', 409);
    if (schedule.nextRunAt.getTime() > now.getTime()) {
      const existing = schedule.lastDueAt ? await tx.analyticsReportRun.findFirst({ where: { tenantId: actor.tenantId, scheduleId, dueAt: schedule.lastDueAt } }) : null;
      if (existing) return { duplicate: true as const, runId: existing.id, status: existing.status, leaseVersion: 0, dueAt: schedule.lastDueAt as Date };
      throw new AnalyticsError('NOT_DUE', 409);
    }
    if (schedule.leaseUntil && schedule.leaseUntil.getTime() > now.getTime()) throw new AnalyticsError('LEASE_HELD', 409);
    const leaseVersion = schedule.leaseVersion + 1;
    await tx.analyticsReportSchedule.update({ where: { tenantId_id: { tenantId: actor.tenantId, id: scheduleId } }, data: { leaseVersion, leaseUntil: new Date(now.getTime() + (options.leaseMs ?? 30_000)) } });
    return { duplicate: false as const, runId: '', status: 'CLAIMED', leaseVersion, dueAt: schedule.nextRunAt };
  });
  if (claimed.duplicate) return { runId: claimed.runId, duplicate: true, status: claimed.status };
  await analyticsPause('report');
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const schedule = await tx.analyticsReportSchedule.findUnique({ where: { tenantId_id: { tenantId: actor.tenantId, id: scheduleId } } });
    if (!schedule || schedule.leaseVersion !== claimed.leaseVersion) throw new AnalyticsError('LEASE_LOST');
    return finishSchedule(tx, actor, schedule, claimed.dueAt, null);
  });
}

export async function enqueueDueAnalyticsSchedules(prisma: PrismaClient): Promise<number> {
  const due = await prisma.$queryRaw<Array<{ tenant_id: string; schedule_id: string; created_by: string }>>`SELECT tenant_id, schedule_id, created_by FROM public.list_due_analytics_schedules()`;
  let created = 0;
  for (const row of due) {
    const inserted = await withTenant(prisma, row.tenant_id, async (tx) => {
      const pending = await tx.outboxEvent.findFirst({ where: { tenantId: row.tenant_id, aggregateId: row.schedule_id, eventType: ANALYTICS_REPORT_EVENT, status: 'PENDING' } });
      if (pending) return false;
      await tx.outboxEvent.create({ data: { tenantId: row.tenant_id, eventType: ANALYTICS_REPORT_EVENT, aggregateId: row.schedule_id, payload: { userId: row.created_by } } });
      return true;
    });
    if (inserted) created += 1;
  }
  return created;
}

export async function recoverExpiredScheduleLeases(prisma: PrismaClient, actor: Actor, now = new Date()): Promise<number> {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const expired = await tx.analyticsReportSchedule.updateMany({ where: { tenantId: actor.tenantId, leaseUntil: { lt: now }, status: 'ACTIVE' }, data: { leaseUntil: null } });
    return expired.count;
  });
}

async function runManual(prisma: PrismaClient, actor: Actor, scheduleId: string, manualKey: string): Promise<{ runId: string; duplicate: boolean; status: string }> {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    await assertGate(tx, actor);
    const existing = await tx.analyticsReportRun.findFirst({ where: { tenantId: actor.tenantId, manualKey } });
    if (existing) return { runId: existing.id, duplicate: true, status: existing.status };
    const schedule = await tx.analyticsReportSchedule.findUnique({ where: { tenantId_id: { tenantId: actor.tenantId, id: scheduleId } } });
    if (!schedule) throw new AnalyticsError('NOT_FOUND', 404);
    if (schedule.status === 'DISABLED' || schedule.status === 'ARCHIVED') throw new AnalyticsError('SCHEDULE_DISABLED', 409);
    return finishSchedule(tx, actor, schedule, null, manualKey);
  });
}

async function finishSchedule(tx: Client, actor: Actor, schedule: { id: string; reportId: string; versionNumber: number; timeZone: string; cadence: string; localHour: number; weekday: number | null; monthDay: number | null; exportRequested: boolean; nextRunAt: Date; failureCount: number }, dueAt: Date | null, manualKey: string | null): Promise<{ runId: string; duplicate: boolean; status: string }> {
  const report = await tx.analyticsSavedReport.findUnique({ where: { tenantId_id: { tenantId: actor.tenantId, id: schedule.reportId } } });
  const version = await tx.analyticsReportVersion.findFirst({ where: { tenantId: actor.tenantId, reportId: schedule.reportId, versionNumber: schedule.versionNumber } });
  if (!report || report.state === 'ARCHIVED' || !version) {
    const errorCode = report?.state === 'ARCHIVED' ? 'REPORT_ARCHIVED' : 'VERSION_MISSING';
    const failed = await tx.analyticsReportRun.create({ data: { tenantId: actor.tenantId, reportId: schedule.reportId, versionNumber: schedule.versionNumber, status: 'FAILED', errorCode, scheduleId: schedule.id, dueAt, manualKey, result: { metrics: [] }, createdBy: actor.userId } });
    if (!manualKey && dueAt) await advance(tx, actor, schedule, dueAt, errorCode, false);
    return { runId: failed.id, duplicate: false, status: 'FAILED' };
  }
  const definition = version.definition as ReportDefinition;
  const bounds = rangeBounds(definition.from, definition.to, definition.timeZone);
  if (!bounds) throw new AnalyticsError('RANGE', 400);
  const bundle = await readAnalytics(tx, bounds.start, bounds.end);
  const metrics = bundle.metrics.filter((metric) => definition.metrics.includes(metric.key));
  const run = await tx.analyticsReportRun.create({ data: { tenantId: actor.tenantId, reportId: schedule.reportId, versionNumber: version.versionNumber, status: 'SUCCEEDED', scheduleId: schedule.id, dueAt, manualKey, result: { metrics } as never, createdBy: actor.userId } });
  if (schedule.exportRequested) await storeExport(tx, actor, schedule.reportId, metrics, manualKey ?? `schedule:${schedule.id}:${dueAt?.toISOString() ?? run.id}`);
  if (!manualKey && dueAt) await advance(tx, actor, schedule, dueAt, null, true);
  else await tx.analyticsReportSchedule.update({ where: { tenantId_id: { tenantId: actor.tenantId, id: schedule.id } }, data: { lastSuccessAt: new Date(), lastError: null } });
  return { runId: run.id, duplicate: false, status: 'SUCCEEDED' };
}

async function advance(tx: Client, actor: Actor, schedule: { id: string; cadence: string; timeZone: string; localHour: number; weekday: number | null; monthDay: number | null; failureCount: number }, dueAt: Date, error: string | null, succeeded: boolean): Promise<void> {
  const next = nextScheduleInstant({ cadence: schedule.cadence as Cadence, timeZone: schedule.timeZone, localHour: schedule.localHour, weekday: schedule.weekday, monthDay: schedule.monthDay, after: dueAt });
  if (!next) throw new AnalyticsError('TIME', 400);
  await tx.analyticsReportSchedule.update({
    where: { tenantId_id: { tenantId: actor.tenantId, id: schedule.id } },
    data: { nextRunAt: next, lastDueAt: dueAt, leaseUntil: null, lastError: error, lastSuccessAt: succeeded ? new Date() : undefined, failureCount: succeeded ? schedule.failureCount : schedule.failureCount + 1 },
  });
}

async function storeExport(tx: Client, actor: Actor, reportId: string, metrics: MetricRow[], idempotencyKey: string): Promise<void> {
  const existing = await tx.analyticsExportJob.findUnique({ where: { tenantId_idempotencyKey: { tenantId: actor.tenantId, idempotencyKey } } });
  if (existing) return;
  const body = analyticsCsv(metrics.map((metric) => ({ metric: metric.key, status: metric.status, value: metric.value ?? '', classification: metric.classification, included: String(metric.included), excluded: String(metric.excluded), note: metric.note })));
  const job = await tx.analyticsExportJob.create({ data: { tenantId: actor.tenantId, reportId, idempotencyKey, status: 'READY', createdBy: actor.userId } });
  await tx.analyticsExportArtifact.create({ data: { tenantId: actor.tenantId, jobId: job.id, fileName: `schedule-${job.id.slice(0, 8)}.csv`, body, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) } });
}

function validatedNext(input: ScheduleDraft, after: Date): Date {
  if (!SCHEDULE_CADENCES.includes(input.cadence) || !isValidTimeZone(input.timeZone)) throw new AnalyticsError('SCHEDULE', 400);
  const next = nextScheduleInstant({ cadence: input.cadence, timeZone: input.timeZone, localHour: input.localHour, weekday: input.weekday ?? null, monthDay: input.monthDay ?? null, after });
  if (!next) throw new AnalyticsError('SCHEDULE', 400);
  return next;
}

async function assertGate(tx: Client, actor: Actor): Promise<void> {
  const rows = await tx.$queryRaw<Array<{ ok: boolean }>>`SELECT public.tenant_is_active(${actor.tenantId}::uuid) AS ok`;
  if (rows[0]?.ok !== true) throw new AnalyticsError('TENANT_SUSPENDED');
  const membership = await tx.membership.findUnique({ where: { tenantId_userId: { tenantId: actor.tenantId, userId: actor.userId } } });
  if (!membership || membership.status !== 'ACTIVE') throw new AnalyticsError('PERMISSION_REVOKED');
}
