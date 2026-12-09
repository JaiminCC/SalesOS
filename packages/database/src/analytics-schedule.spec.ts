import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { archiveAnalyticsReport, cloneAnalyticsReport, createPrismaClient, executeAnalyticsSchedule, listAnalyticsReports, reviseAnalyticsReport, runAnalyticsReport, saveAnalyticsReport, saveAnalyticsSchedule, updateAnalyticsSchedule } from './index';
import './load-env';

const adminUrl = process.env.DATABASE_URL;
const appUrl = process.env.DATABASE_URL_APP;
const definition = { metrics: ['crm.active_leads'], from: '2026-01-01', to: '2026-02-01', timeZone: 'UTC', grain: 'day' as const, groupBy: null };

describe.skipIf(!adminUrl || !appUrl)('analytics report lifecycle', () => {
  const admin = createPrismaClient(adminUrl as string);
  const app = createPrismaClient(appUrl as string);
  const stamp = randomUUID().slice(0, 8);
  let tenantId = '';
  let otherId = '';
  let userId = '';

  afterAll(async () => {
    if (tenantId) await admin.tenant.delete({ where: { id: tenantId } }).catch(() => undefined);
    if (otherId) await admin.tenant.delete({ where: { id: otherId } }).catch(() => undefined);
    if (userId) await admin.user.delete({ where: { id: userId } }).catch(() => undefined);
    await Promise.all([admin.$disconnect(), app.$disconnect()]);
  });

  it('pages, clones, archives, and runs one schedule without rewriting history', async () => {
    const tenant = await admin.tenant.create({ data: { name: `Schedule ${stamp}`, slug: `schedule-${stamp}` } });
    tenantId = tenant.id;
    const other = await admin.tenant.create({ data: { name: `Schedule other ${stamp}`, slug: `schedule-b-${stamp}` } });
    otherId = other.id;
    const user = await admin.user.create({ data: { emailHmac: `schedule-${stamp}`, emailCiphertext: Buffer.from('s'), displayName: 'Owner', status: 'ACTIVE' } });
    userId = user.id;
    await admin.membership.create({ data: { tenantId, userId, status: 'ACTIVE' } });
    await admin.membership.create({ data: { tenantId: otherId, userId, status: 'ACTIVE' } });
    const actor = { tenantId, userId };
    const first = await saveAnalyticsReport(app, actor, 'Alpha report', definition);
    for (let index = 0; index < 11; index += 1) await saveAnalyticsReport(app, actor, `Report ${index}`, definition);
    const page = await listAnalyticsReports(app, actor, { page: 2, pageSize: 10, sortBy: 'name', sortDirection: 'asc' });
    expect(page.total).toBe(12);
    expect(page.items).toHaveLength(2);
    const copy = await cloneAnalyticsReport(app, actor, first.id);
    expect(copy.id).not.toBe(first.id);
    const generated = await runAnalyticsReport(app, actor, first.id);
    await reviseAnalyticsReport(app, actor, first.id, { ...definition, metrics: ['crm.qualified_leads'] });
    const stored = await admin.analyticsReportRun.findUniqueOrThrow({ where: { tenantId_id: { tenantId, id: generated.runId } } });
    expect(JSON.stringify(stored.result)).toContain('crm.active_leads');
    expect(JSON.stringify(stored.result)).not.toContain('crm.qualified_leads');
    const schedule = await saveAnalyticsSchedule(app, actor, { reportId: first.id, cadence: 'WEEKLY', timeZone: 'Asia/Kolkata', localHour: 9, weekday: 1 });
    await admin.analyticsReportSchedule.update({ where: { tenantId_id: { tenantId, id: schedule.id } }, data: { nextRunAt: new Date(Date.now() - 1000) } });
    await updateAnalyticsSchedule(app, actor, schedule.id, { status: 'PAUSED' });
    await expect(executeAnalyticsSchedule(app, actor, schedule.id)).rejects.toThrow(/SCHEDULE_PAUSED/);
    await updateAnalyticsSchedule(app, actor, schedule.id, { status: 'ACTIVE' });
    await admin.analyticsReportSchedule.update({ where: { tenantId_id: { tenantId, id: schedule.id } }, data: { nextRunAt: new Date(Date.now() - 1000) } });
    const once = await executeAnalyticsSchedule(app, actor, schedule.id);
    const twice = await executeAnalyticsSchedule(app, actor, schedule.id);
    expect(twice).toMatchObject({ runId: once.runId, duplicate: true });
    await archiveAnalyticsReport(app, actor, first.id);
    const archivedRuns = await admin.analyticsReportRun.count({ where: { tenantId, reportId: first.id } });
    expect(archivedRuns).toBeGreaterThan(0);
    const hidden = await listAnalyticsReports(app, { tenantId: otherId, userId }, { page: 1, pageSize: 10 });
    expect(hidden.total).toBe(0);
  }, 40_000);
});
