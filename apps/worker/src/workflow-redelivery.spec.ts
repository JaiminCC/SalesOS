import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { createPrismaClient, createWorkflow, publishWorkflow, startWorkflow } from '@salesos/database';
import { WORKFLOW_ADVANCE_JOB } from '@salesos/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { processWorkflowWorkerJob } from './processor';

const adminUrl = process.env.DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;
const redisUrl = process.env.REDIS_URL;

describe.skipIf(!adminUrl || !workerUrl || !redisUrl)('workflow bullmq redelivery', () => {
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

  it('redelivers a stalled job after the worker is killed and persists one artifact', async () => {
    const tenant = await admin.tenant.create({ data: { name: `Redelivery ${stamp}`, slug: `redelivery-${stamp}` } });
    tenantId = tenant.id;
    const user = await admin.user.create({ data: { emailHmac: `redelivery-${stamp}`, emailCiphertext: Buffer.from('r'), displayName: 'Owner', status: 'ACTIVE' } });
    userId = user.id;
    await admin.membership.create({ data: { tenantId, userId, status: 'ACTIVE' } });
    const created = await createWorkflow(worker, { tenantId, userId }, { name: 'Redelivery', template: 'LEAD_RESEARCH_AND_QUALIFICATION' });
    await publishWorkflow(worker, { tenantId, userId }, created.id);
    const started = await startWorkflow(worker, { tenantId, userId }, { definitionId: created.id, goal: 'Redeliver', defer: true });
    const outbox = await admin.outboxEvent.findFirstOrThrow({ where: { tenantId, aggregateId: started.id } });
    const queueName = `wf-stall-${stamp}`;
    const child = spawn(process.execPath, ['--import', 'tsx', resolve(process.cwd(), 'src/workflow-stall.ts')], {
      cwd: process.cwd(),
      env: { ...process.env, SALESOS_QUEUE_NAME: queueName, SALESOS_WORKFLOW_TENANT: tenantId, SALESOS_WORKFLOW_USER: userId, SALESOS_WORKFLOW_RUN: started.id, SALESOS_WORKFLOW_OUTBOX: outbox.id },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await waitForCheckpoint(child);
    child.kill('SIGKILL');
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 1000));
    const connection = new IORedis(redisUrl as string, { maxRetriesPerRequest: null });
    const queue = new Queue(queueName, { connection });
    const runner = new Worker(queueName, (job) => processWorkflowWorkerJob(job, worker), { connection, lockDuration: 1000, stalledInterval: 500, maxStalledCount: 3 });
    await runner.waitUntilReady();
    let artifacts = 0;
    const deadline = Date.now() + 12_000;
    while (Date.now() < deadline && artifacts !== 1) {
      artifacts = await admin.agentContextArtifact.count({ where: { tenantId, runId: started.id } });
      if (artifacts !== 1) await new Promise((resolvePromise) => setTimeout(resolvePromise, 250));
    }
    const job = await queue.getJob(`${queueName}-job`);
    const state = job ? await job.getState() : 'missing';
    const completed = await admin.agentWorkflowStep.count({ where: { tenantId, runId: started.id, state: 'COMPLETED' } });
    expect(artifacts).toBe(1);
    expect(completed).toBe(1);
    expect(await admin.mailboxSendAttempt.count({ where: { tenantId } })).toBe(0);
    expect(['completed', 'active', 'waiting']).toContain(state);
    expect(outbox.id).toBeTruthy();
    expect(job?.name).toBe(WORKFLOW_ADVANCE_JOB);
    await runner.close();
    await queue.close();
    await connection.quit();
  }, 40_000);
});

function waitForCheckpoint(child: ChildProcess): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('stall checkpoint timed out')), 15000);
    child.stdout?.on('data', (chunk: Buffer) => {
      if (!chunk.toString().includes('checkpoint')) return;
      clearTimeout(timer);
      resolve();
    });
    child.on('exit', () => { clearTimeout(timer); reject(new Error('stall worker exited before checkpoint')); });
  });
}
