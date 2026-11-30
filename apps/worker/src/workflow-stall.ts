import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { advanceWorkflow, createPrismaClient } from '@salesos/database';
import { WORKFLOW_ADVANCE_JOB } from '@salesos/shared';

async function main(): Promise<void> {
  const redisUrl = process.env.REDIS_URL;
  const workerUrl = process.env.DATABASE_URL_WORKER;
  const queueName = process.env.SALESOS_QUEUE_NAME;
  const tenantId = process.env.SALESOS_WORKFLOW_TENANT;
  const userId = process.env.SALESOS_WORKFLOW_USER;
  const runId = process.env.SALESOS_WORKFLOW_RUN;
  const outboxId = process.env.SALESOS_WORKFLOW_OUTBOX;
  if (!redisUrl || !workerUrl || !queueName || !tenantId || !userId || !runId || !outboxId) process.exit(2);
  const connection = new IORedis(redisUrl, { maxRetriesPerRequest: null });
  const prisma = createPrismaClient(workerUrl);
  const queue = new Queue(queueName, { connection });
  await queue.add(WORKFLOW_ADVANCE_JOB, { tenantId, recordId: runId, outboxId }, { jobId: `${queueName}-job`, removeOnComplete: false, removeOnFail: false });
  const runner = new Worker(queueName, (job) => advanceWorkflow(prisma, { tenantId, userId }, String(job.data.recordId), 'during-step'), { connection, lockDuration: 500, stalledInterval: 500, maxStalledCount: 2 });
  await runner.waitUntilReady();
  await new Promise(() => undefined);
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'stall worker failed');
  process.exit(2);
});
