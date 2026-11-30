import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { advanceWorkflow, createPrismaClient, createWorkflow, publishWorkflow, startWorkflow } from '@salesos/database';
import { WORKFLOW_ADVANCE_JOB } from '@salesos/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { processWorkflowWorkerJob } from './processor';

const adminUrl = process.env.DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;
const redisUrl = process.env.REDIS_URL;

describe.skipIf(!adminUrl || !workerUrl)('workflow worker recovery', () => {
  const admin = createPrismaClient(adminUrl as string);
  const worker = createPrismaClient(workerUrl as string);
  const stamp = randomUUID().slice(0, 8);
  let tenantId = '';
  let userId = '';
  let runId = '';

  afterAll(async () => {
    if (tenantId) await admin.tenant.delete({ where: { id: tenantId } }).catch(() => undefined);
    if (userId) await admin.user.delete({ where: { id: userId } }).catch(() => undefined);
    await admin.$disconnect();
    await worker.$disconnect();
  });

  it('rolls back a killed step and does not duplicate a committed artifact', async () => {
    const tenant = await admin.tenant.create({ data: { name: `Kill workflow ${stamp}`, slug: `kill-wf-${stamp}` } });
    tenantId = tenant.id;
    const user = await admin.user.create({ data: { emailHmac: `kill-wf-${stamp}`, emailCiphertext: Buffer.from('w'), displayName: 'Owner', status: 'ACTIVE' } });
    userId = user.id;
    await admin.membership.create({ data: { tenantId, userId, status: 'ACTIVE' } });
    const actor = { tenantId, userId };
    const created = await createWorkflow(worker, actor, { name: 'Kill research', template: 'LEAD_RESEARCH_AND_QUALIFICATION' });
    await publishWorkflow(worker, actor, created.id);
    const started = await startWorkflow(worker, actor, { definitionId: created.id, goal: 'Recover', defer: true });
    runId = started.id;
    await killChild('during-step');
    expect(await admin.agentContextArtifact.count({ where: { tenantId, runId } })).toBe(0);
    await killChild('after-step');
    expect(await admin.agentContextArtifact.count({ where: { tenantId, runId } })).toBe(1);
    const again = await advanceWorkflow(worker, actor, runId);
    expect(again.advanced).toBe(true);
    expect(await admin.agentContextArtifact.count({ where: { tenantId, runId, stepKey: 'knowledge' } })).toBe(1);

    const outbox = await admin.outboxEvent.findFirstOrThrow({ where: { tenantId, aggregateId: runId } });
    const job = { name: WORKFLOW_ADVANCE_JOB, data: { tenantId, recordId: runId, outboxId: outbox.id } } as never;
    await processWorkflowWorkerJob(job, worker);
    await processWorkflowWorkerJob(job, worker);
    const artifacts = await admin.agentContextArtifact.count({ where: { tenantId, runId } });
    expect(artifacts).toBeLessThanOrEqual(4);

    if (redisUrl) {
      const connection = new IORedis(redisUrl, { maxRetriesPerRequest: null });
      const queueName = `workflowspec${stamp}`;
      const queue = new Queue(queueName, { connection });
      const runner = new Worker(queueName, (delivery) => processWorkflowWorkerJob(delivery, worker), { connection });
      await queue.add(WORKFLOW_ADVANCE_JOB, { tenantId, recordId: runId, outboxId: outbox.id }, { jobId: `wf-${stamp}-a` });
      await queue.add(WORKFLOW_ADVANCE_JOB, { tenantId, recordId: runId, outboxId: outbox.id }, { jobId: `wf-${stamp}-b` });
      await runner.waitUntilReady();
      await new Promise((resolvePromise) => setTimeout(resolvePromise, 1500));
      await runner.close();
      await queue.close();
      await connection.quit();
      expect(await admin.agentContextArtifact.count({ where: { tenantId, runId, stepKey: 'knowledge' } })).toBe(1);
      expect(await admin.mailboxSendAttempt.count({ where: { tenantId } })).toBe(0);
    }

    await admin.tenant.update({ where: { id: tenantId }, data: { status: 'SUSPENDED' } });
    await expect(advanceWorkflow(worker, actor, runId)).rejects.toThrow(/TENANT_SUSPENDED/);
    await admin.tenant.update({ where: { id: tenantId }, data: { status: 'ACTIVE' } });
    await admin.membership.update({ where: { tenantId_userId: { tenantId, userId } }, data: { status: 'SUSPENDED' } });
    await expect(advanceWorkflow(worker, actor, runId)).rejects.toThrow(/PERMISSION_REVOKED/);
  }, 60_000);

  function killChild(pause: string): Promise<void> {
    return new Promise((done, fail) => {
      const child: ChildProcess = spawn(process.execPath, ['--import', 'tsx', resolve(process.cwd(), 'src/workflow-crash.ts'), pause], {
        cwd: process.cwd(),
        env: { ...process.env, SALESOS_WORKFLOW_TENANT: tenantId, SALESOS_WORKFLOW_USER: userId, SALESOS_WORKFLOW_RUN: runId },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const timer = setTimeout(() => { child.kill('SIGKILL'); fail(new Error('checkpoint timed out')); }, 20000);
      child.stdout?.on('data', (chunk: Buffer) => {
        if (!chunk.toString().includes('checkpoint')) return;
        clearTimeout(timer);
        child.kill('SIGKILL');
      });
      child.on('exit', () => { clearTimeout(timer); done(); });
      child.on('error', fail);
    });
  }
});
