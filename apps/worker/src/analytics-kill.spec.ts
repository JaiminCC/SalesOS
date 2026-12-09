import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { aggregateAnalytics, createPrismaClient, executeAnalyticsSchedule, exportAnalyticsReport, recoverExpiredAnalytics, saveAnalyticsReport, saveAnalyticsSchedule } from '@salesos/database';
import { ANALYTICS_AGGREGATE_JOB, ANALYTICS_AGGREGATE_EVENT } from '@salesos/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { processAnalyticsWorkerJob } from './processor';

const adminUrl = process.env.DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;
const redisUrl = process.env.REDIS_URL;
const range = { from: '2026-01-01', to: '2026-02-01', timeZone: 'UTC' };

describe.skipIf(!adminUrl || !workerUrl)('analytics worker recovery', () => {
  const admin = createPrismaClient(adminUrl as string);
  const worker = createPrismaClient(workerUrl as string);
  const stamp = randomUUID().slice(0, 8);
  let tenantId = '';
  let userId = '';

  afterAll(async () => {
    if (tenantId) await admin.tenant.delete({ where: { id: tenantId } }).catch(() => undefined);
    if (userId) await admin.user.delete({ where: { id: userId } }).catch(() => undefined);
    await Promise.all([admin.$disconnect(), worker.$disconnect()]);
  });

  it('does not keep a killed snapshot and does not double a delivered job', async () => {
    const tenant = await admin.tenant.create({ data: { name: `Analytics kill ${stamp}`, slug: `analytics-kill-${stamp}` } });
    tenantId = tenant.id;
    const user = await admin.user.create({ data: { emailHmac: `analytics-kill-${stamp}`, emailCiphertext: Buffer.from('k'), displayName: 'Owner', status: 'ACTIVE' } });
    userId = user.id;
    await admin.membership.create({ data: { tenantId, userId, status: 'ACTIVE' } });
    const actor = { tenantId, userId };
    await killChild('persist');
    expect(await admin.analyticsDailySnapshot.count({ where: { tenantId } })).toBe(0);
    await admin.analyticsAggregationRun.updateMany({ where: { tenantId, status: 'RUNNING' }, data: { leaseUntil: new Date(0) } });
    expect(await recoverExpiredAnalytics(worker, actor)).toBeGreaterThan(0);
    await aggregateAnalytics(worker, actor, range);
    expect(await admin.analyticsDailySnapshot.count({ where: { tenantId } })).toBe(1);
    const outbox = await admin.outboxEvent.create({ data: { tenantId, eventType: ANALYTICS_AGGREGATE_EVENT, aggregateId: randomUUID(), payload: { userId, ...range } } });
    const data = { tenantId, recordId: outbox.aggregateId, outboxId: outbox.id };
    const job = { name: ANALYTICS_AGGREGATE_JOB, data } as never;
    await processAnalyticsWorkerJob(job, worker);
    await processAnalyticsWorkerJob(job, worker);
    expect(await admin.analyticsDailySnapshot.count({ where: { tenantId } })).toBe(1);
    if (redisUrl) {
      const connection = new IORedis(redisUrl, { maxRetriesPerRequest: null });
      const queueName = `analytics${stamp}`;
      const queue = new Queue(queueName, { connection });
      const runner = new Worker(queueName, (delivery) => processAnalyticsWorkerJob(delivery, worker), { connection, stalledInterval: 1000 });
      await queue.add(ANALYTICS_AGGREGATE_JOB, data, { jobId: `analytics-${stamp}` });
      await queue.add(ANALYTICS_AGGREGATE_JOB, data, { jobId: `analytics-${stamp}` }).catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 500));
      await runner.close();
      await queue.close();
      connection.disconnect();
    }
    expect(await admin.analyticsDailySnapshot.count({ where: { tenantId } })).toBe(1);
    await killChild('before-claim');
    await killChild('after-claim');
    await killChild('calculating');
    await killChild('freshness');
    expect(await admin.analyticsDailySnapshot.count({ where: { tenantId } })).toBe(1);
    await killChild('after-commit');
    expect(await admin.analyticsDailySnapshot.count({ where: { tenantId } })).toBe(1);
    const saved = await saveAnalyticsReport(worker, actor, 'Kill report', { metrics: ['crm.active_leads'], ...range, grain: 'day', groupBy: null });
    const schedule = await saveAnalyticsSchedule(worker, actor, { reportId: saved.id, cadence: 'DAILY', timeZone: 'UTC', localHour: 8 });
    await admin.analyticsReportSchedule.update({ where: { tenantId_id: { tenantId, id: schedule.id } }, data: { nextRunAt: new Date(Date.now() - 60_000) } });
    await killChild('report', { SALESOS_ANALYTICS_SCHEDULE: schedule.id });
    expect(await admin.analyticsReportRun.count({ where: { tenantId, scheduleId: schedule.id } })).toBe(0);
    await admin.analyticsReportSchedule.update({ where: { tenantId_id: { tenantId, id: schedule.id } }, data: { leaseUntil: null } });
    await executeAnalyticsSchedule(worker, actor, schedule.id);
    await executeAnalyticsSchedule(worker, actor, schedule.id);
    expect(await admin.analyticsReportRun.count({ where: { tenantId, scheduleId: schedule.id } })).toBe(1);
    await killChild('export', { SALESOS_ANALYTICS_REPORT: saved.id });
    expect(await admin.analyticsExportArtifact.count({ where: { tenantId } })).toBe(0);
    const exported = await exportAnalyticsReport(worker, actor, saved.id, 'crash-export');
    const replayed = await exportAnalyticsReport(worker, actor, saved.id, 'crash-export');
    expect(replayed.jobId).toBe(exported.jobId);
    await admin.membership.update({ where: { tenantId_userId: { tenantId, userId } }, data: { status: 'SUSPENDED' } });
    await expect(exportAnalyticsReport(worker, actor, saved.id, 'revoked-export')).rejects.toThrow(/PERMISSION_REVOKED/);
    await admin.membership.update({ where: { tenantId_userId: { tenantId, userId } }, data: { status: 'ACTIVE' } });
    const before = await admin.crmLead.count({ where: { tenantId } });
    await releaseChild();
    const stored = await admin.analyticsDailySnapshot.findFirstOrThrow({ where: { tenantId } });
    const payload = stored.payload as { metrics: Array<{ key: string; value: string | null }> };
    expect(payload.metrics.find((item) => item.key === 'crm.active_leads')?.value).toBe(String(before + 1));
    await admin.tenant.update({ where: { id: tenantId }, data: { status: 'SUSPENDED' } });
    await expect(aggregateAnalytics(worker, actor, range)).rejects.toThrow(/TENANT_SUSPENDED/);
  }, 90_000);

  function releaseChild(): Promise<void> {
    return new Promise((done, fail) => {
      const child: ChildProcess = spawn(process.execPath, ['--import', 'tsx', resolve(process.cwd(), 'src/analytics-crash.ts')], {
        cwd: process.cwd(),
        env: { ...process.env, SALESOS_ANALYTICS_PAUSE: 'calculating', SALESOS_ANALYTICS_PAUSE_MS: '2500', SALESOS_ANALYTICS_TENANT: tenantId, SALESOS_ANALYTICS_USER: userId },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let output = '';
      const timer = setTimeout(() => { child.kill('SIGKILL'); fail(new Error(`analytics source update timed out ${output}`)); }, 20_000);
      child.stdout?.on('data', (chunk: Buffer) => {
        output += chunk.toString();
        if (!output.includes('calculating\n') || output.includes('lead-added')) return;
        output += 'lead-added';
        void admin.crmAccount.create({ data: { tenantId, legalName: 'Late', displayName: 'Late', createdBy: userId } }).then((account) => admin.crmLead.create({ data: { tenantId, accountId: account.id, sourceType: 'manual', stage: 'NEW', createdBy: userId } }));
      });
      child.on('exit', (code) => {
        clearTimeout(timer);
        if (code === 0 && output.includes('calculating\n')) done();
        else fail(new Error(`analytics source child ended ${code ?? ''} ${output}`));
      });
    });
  }

  function killChild(pause: string, extra: Record<string, string> = {}): Promise<void> {
    const token = `${pause}\n`;
    return new Promise((done, fail) => {
      const child: ChildProcess = spawn(process.execPath, ['--import', 'tsx', resolve(process.cwd(), 'src/analytics-crash.ts')], {
        cwd: process.cwd(),
        env: { ...process.env, SALESOS_ANALYTICS_PAUSE: pause, SALESOS_ANALYTICS_TENANT: tenantId, SALESOS_ANALYTICS_USER: userId, ...extra },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let output = '';
      const timer = setTimeout(() => { child.kill('SIGKILL'); fail(new Error(`analytics checkpoint timed out ${output}`)); }, 20_000);
      const watch = (chunk: Buffer) => {
        output += chunk.toString();
        if (!output.includes(token)) return;
        clearTimeout(timer);
        child.kill('SIGKILL');
      };
      child.stdout?.on('data', watch);
      child.stderr?.on('data', watch);
      child.on('exit', (code, signal) => {
        clearTimeout(timer);
        if (!output.includes(token)) fail(new Error(`analytics child ended ${code ?? signal ?? ''} ${output}`));
        else done();
      });
      child.on('error', fail);
    });
  }
});
