import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { advanceWorkflow, commitWorkflowLease, createPrismaClient, recoverExpiredLeases } from '@salesos/database';

type Database = ReturnType<typeof createPrismaClient>;
const GRAPH = JSON.stringify({ nodes: [{ stepKey: 'knowledge', agentType: 'PRODUCT_KNOWLEDGE', tool: 'product.knowledge.read', dependsOn: [], approval: 'none', sideEffect: 'PURE_READ' }] });

export async function killDuringModelHttp(input: { tenantId: string; userId: string; runId: string; worker: Database; admin: Database }): Promise<'PASS'> {
  const fixture = await startFixture();
  const actor = { tenantId: input.tenantId, userId: input.userId };
  const campaignsBefore = await input.admin.campaign.count({ where: { tenantId: input.tenantId } });
  const usageBefore = await input.admin.llmUsage.count({ where: { tenantId: input.tenantId } });
  const killer = spawnChild(fixture.url, input, '700');
  const holding = await waitForHold(fixture, killer.child);
  if (!holding) {
    killer.child.kill('SIGKILL');
    const ended = await killer.exited;
    await fixture.close();
    throw new Error(`model HTTP request was not in flight (${JSON.stringify(ended)} ${killer.output()} seen=${fixture.seen()} url=${fixture.url})`);
  }
  killer.child.kill('SIGKILL');
  const killed = await killer.exited;
  if (killed.signal !== 'SIGKILL') throw new Error(`model child was not killed: ${JSON.stringify(killed)}`);
  const running = await input.admin.agentWorkflowStep.findFirst({ where: { tenantId: input.tenantId, runId: input.runId, state: 'RUNNING' } });
  if (!running?.leaseUntil) throw new Error('claimed step did not keep a lease');
  const remaining = running.leaseUntil.getTime() - Date.now() + 50;
  if (remaining > 0) await delay(remaining);
  await expectLost(input.worker, actor, input.runId, running.stepKey, running.leaseVersion);
  if (await input.admin.agentContextArtifact.count({ where: { tenantId: input.tenantId, runId: input.runId } }) !== 0) throw new Error('killed model step left an artifact');
  if (await input.admin.campaign.count({ where: { tenantId: input.tenantId } }) !== campaignsBefore) throw new Error('killed model step wrote a campaign');
  const recovered = await recoverExpiredLeases(input.worker, actor, input.runId);
  if (recovered.released !== 1) throw new Error(`lease recovery released ${recovered.released}`);
  await expectLost(input.worker, actor, input.runId, running.stepKey, running.leaseVersion);
  const replacement = spawnChild(fixture.url, input, '10000');
  const finished = await replacement.exited;
  if (finished.code !== 0) throw new Error(`replacement model step failed: ${JSON.stringify(finished)}`);
  if (await input.admin.agentContextArtifact.count({ where: { tenantId: input.tenantId, runId: input.runId } }) !== 1) throw new Error('replacement did not leave one artifact');
  if (await input.admin.campaign.count({ where: { tenantId: input.tenantId } }) !== campaignsBefore + 1) throw new Error('replacement did not leave one campaign');
  const again = await advanceWorkflow(input.worker, actor, input.runId);
  if (again.advanced) throw new Error('recovered step advanced twice');
  const run = await input.admin.agentWorkflowRun.findUniqueOrThrow({ where: { tenantId_id: { tenantId: input.tenantId, id: input.runId } } });
  if (run.consumedSteps !== 1) throw new Error(`consumed steps ${run.consumedSteps}`);
  if (await input.admin.llmUsage.count({ where: { tenantId: input.tenantId } }) !== usageBefore + 1) throw new Error('model usage was not recorded once');
  if (await input.admin.mailboxSendAttempt.count({ where: { tenantId: input.tenantId } }) !== 0) throw new Error('model recovery sent mail');
  if (await input.admin.calendarExternalLink.count({ where: { tenantId: input.tenantId } }) !== 0) throw new Error('model recovery wrote a calendar link');
  await fixture.close();
  return 'PASS';
}

function spawnChild(fixtureUrl: string, input: { tenantId: string; userId: string; runId: string }, leaseMs: string) {
  let settle: (result: { code: number | null; signal: NodeJS.Signals | null }) => void = () => undefined;
  const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => { settle = resolve; });
  const child: ChildProcess = spawn(process.execPath, ['--import', 'tsx', resolve(process.cwd(), 'src/workflow-crash.ts'), 'during-model'], {
    cwd: process.cwd(),
    env: { ...process.env, SALESOS_MODEL_FIXTURE_URL: fixtureUrl, SALESOS_WORKFLOW_LEASE_MS: leaseMs, SALESOS_WORKFLOW_TENANT: input.tenantId, SALESOS_WORKFLOW_USER: input.userId, SALESOS_WORKFLOW_RUN: input.runId },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout?.on('data', (chunk: Buffer) => { output += chunk.toString(); });
  child.stderr?.on('data', (chunk: Buffer) => { output += chunk.toString(); });
  child.on('exit', (code, signal) => settle({ code, signal }));
  return { child, exited, output: () => output };
}

async function waitForHold(fixture: { url: string }, child: ChildProcess): Promise<boolean> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode) return false;
    const status = await fetch(`${fixture.url}/status`).then((response) => response.json() as Promise<{ holding: boolean }>).catch(() => ({ holding: false }));
    if (status.holding) return true;
    await delay(40);
  }
  return false;
}

async function expectLost(worker: Database, actor: { tenantId: string; userId: string }, runId: string, stepKey: string, leaseVersion: number) {
  try {
    await commitWorkflowLease(worker, actor, runId, stepKey, leaseVersion);
  } catch (error) {
    if (error instanceof Error && error.message.includes('LEASE_LOST')) return;
    throw error;
  }
  throw new Error('stale model worker commit was accepted');
}

function startFixture(): Promise<{ url: string; seen(): number; close(): Promise<void> }> {
  let held = false;
  let holding = false;
  let seen = 0;
  const server = createServer((request, response) => {
    if (request.url !== '/status') seen += 1;
    if (request.url === '/status') {
      response.end(JSON.stringify({ holding }));
      return;
    }
    if (request.method !== 'POST' || request.url !== '/api/generate') {
      response.statusCode = 404;
      response.end();
      return;
    }
    request.resume();
    if (!held) {
      held = true;
      holding = true;
      response.on('close', () => { holding = false; });
      return;
    }
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ model: 'fixture', done: true, response: GRAPH }));
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      resolve({ url: `http://127.0.0.1:${port}`, seen: () => seen, close: () => new Promise((done) => server.close(() => done())) });
    });
  });
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
