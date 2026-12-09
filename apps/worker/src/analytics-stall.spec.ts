import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { aggregateAnalytics, createPrismaClient } from '@salesos/database';
import { ANALYTICS_AGGREGATE_JOB } from '@salesos/shared';
import { afterAll, describe, expect, it } from 'vitest';

const adminUrl = process.env.DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;
const redisUrl = process.env.REDIS_URL;
const range = { from: '2026-01-01', to: '2026-02-01', timeZone: 'UTC' };

describe.skipIf(!adminUrl || !workerUrl || !redisUrl)('analytics bullmq redelivery', () => {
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

  it('redelivers a stalled aggregation after SIGKILL and keeps one snapshot', async () => {
    const tenant = await admin.tenant.create({ data: { name: `Analytics stall ${stamp}`, slug: `analytics-stall-${stamp}` } });
    tenantId = tenant.id;
    const user = await admin.user.create({ data: { emailHmac: `analytics-stall-${stamp}`, emailCiphertext: Buffer.from('s'), displayName: 'Owner', status: 'ACTIVE' } });
    userId = user.id;
    await admin.membership.create({ data: { tenantId, userId, status: 'ACTIVE' } });
    const queueName = `analytics-stall-${stamp}`;
    const child = spawn(process.execPath, ['--import', 'tsx', resolve(process.cwd(), 'src/analytics-stall.ts')], {
      cwd: process.cwd(),
      env: { ...process.env, SALESOS_ANALYTICS_PAUSE: 'calculating', SALESOS_QUEUE_NAME: queueName, SALESOS_ANALYTICS_TENANT: tenantId, SALESOS_ANALYTICS_USER: userId },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await waitFor(child, 'calculating');
    child.kill('SIGKILL');
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 1000));
    const connection = new IORedis(redisUrl as string, { maxRetriesPerRequest: null });
    const queue = new Queue(queueName, { connection });
    const runner = new Worker(queueName, () => aggregateAnalytics(worker, { tenantId, userId }, range), { connection, lockDuration: 1000, stalledInterval: 500, maxStalledCount: 3 });
    await runner.waitUntilReady();
    const deadline = Date.now() + 12_000;
    let snapshots = 0;
    while (Date.now() < deadline && snapshots !== 1) {
      snapshots = await admin.analyticsDailySnapshot.count({ where: { tenantId } });
      if (snapshots !== 1) await new Promise((resolveDelay) => setTimeout(resolveDelay, 250));
    }
    const job = await queue.getJob(`${queueName}-job`);
    expect(job?.name).toBe(ANALYTICS_AGGREGATE_JOB);
    expect(snapshots).toBe(1);
    await runner.close();
    await queue.close();
    connection.disconnect();
  }, 40_000);
});

function waitFor(child: ChildProcess, token: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('analytics stall checkpoint timed out')), 15_000);
    let output = '';
    child.stdout?.on('data', (chunk: Buffer) => {
      output += chunk.toString();
      if (!output.includes(token)) return;
      clearTimeout(timer);
      resolve();
    });
    child.on('exit', () => {
      clearTimeout(timer);
      reject(new Error(`analytics stall exited before ${token}`));
    });
  });
}
