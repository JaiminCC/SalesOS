import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { aggregateAnalytics, createPrismaClient } from '@salesos/database';
import { ANALYTICS_AGGREGATE_JOB } from '@salesos/shared';

async function main(): Promise<void> {
  const redisUrl = process.env.REDIS_URL;
  const workerUrl = process.env.DATABASE_URL_WORKER;
  const queueName = process.env.SALESOS_QUEUE_NAME;
  const tenantId = process.env.SALESOS_ANALYTICS_TENANT;
  const userId = process.env.SALESOS_ANALYTICS_USER;
  if (!redisUrl || !workerUrl || !queueName || !tenantId || !userId) process.exit(2);
  const connection = new IORedis(redisUrl, { maxRetriesPerRequest: null });
  const prisma = createPrismaClient(workerUrl);
  const queue = new Queue(queueName, { connection });
  const range = { from: '2026-01-01', to: '2026-02-01', timeZone: 'UTC' };
  await queue.add(ANALYTICS_AGGREGATE_JOB, { tenantId, recordId: tenantId, outboxId: tenantId }, { jobId: `${queueName}-job`, removeOnComplete: false, removeOnFail: false });
  const runner = new Worker(queueName, () => aggregateAnalytics(prisma, { tenantId, userId }, range, 60_000), { connection, lockDuration: 500, stalledInterval: 500, maxStalledCount: 2 });
  await runner.waitUntilReady();
  await new Promise(() => undefined);
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'analytics stall failed');
  process.exit(2);
});
