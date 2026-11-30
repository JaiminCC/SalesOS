import { writeSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { acceptModelWorkflow, advanceWorkflow, cancelWorkflow, claimWorkflowLease, commitWorkflowLease, type WorkflowPause } from '@salesos/database';
import { createPrismaClient } from '@salesos/database';
import { templateGraph } from '@salesos/shared';

async function main(): Promise<void> {
  const pause = process.argv[2] as WorkflowPause;
  const workerUrl = process.env.DATABASE_URL_WORKER;
  const tenantId = process.env.SALESOS_WORKFLOW_TENANT;
  const userId = process.env.SALESOS_WORKFLOW_USER;
  const runId = process.env.SALESOS_WORKFLOW_RUN;
  if (!workerUrl || !tenantId || !userId) process.exit(2);
  const prisma = createPrismaClient(workerUrl);
  const actor = { tenantId, userId };
  if (pause === 'during-model') {
    const fixture = process.env.SALESOS_MODEL_FIXTURE_URL;
    if (!fixture || !runId) process.exit(2);
    const claimed = await claimWorkflowLease(prisma, actor, runId, Number(process.env.SALESOS_WORKFLOW_LEASE_MS || '800'));
    const payload = await postJson(fixture, { model: 'fixture', prompt: 'Return the workflow graph.', stream: false });
    await acceptModelWorkflow(prisma, actor, { name: 'Recovered fixture plan', raw: payload.response, provider: 'fixture', model: 'fixture', inputTokens: 1, outputTokens: 1 });
    await commitWorkflowLease(prisma, actor, runId, claimed.stepKey, claimed.leaseVersion);
    writeSync(1, 'committed\n');
    await prisma.$disconnect();
    return;
  }
  if (!runId && pause !== 'after-model') process.exit(2);
  if (pause === 'after-model') await acceptModelWorkflow(prisma, actor, { name: 'Killed plan', raw: { nodes: templateGraph('LEAD_RESEARCH_AND_QUALIFICATION').slice(0, 2) }, provider: 'ollama', model: 'gemma4:e4b', inputTokens: 1, outputTokens: 1 }, pause);
  else if (pause === 'during-cancel') await cancelWorkflow(prisma, actor, runId as string, pause);
  else await advanceWorkflow(prisma, actor, runId as string, pause);
  await prisma.$disconnect();
}

function postJson(baseUrl: string, body: Record<string, unknown>): Promise<{ response?: string }> {
  const url = new URL('/api/generate', baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`);
  const encoded = JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = httpRequest({ hostname: url.hostname, port: Number(url.port), path: url.pathname, method: 'POST', family: 4, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(encoded) } }, (response) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('end', () => {
        if ((response.statusCode ?? 500) >= 300) reject(new Error(`model fixture returned ${response.statusCode}`));
        else resolve(JSON.parse(Buffer.concat(chunks).toString()) as { response?: string });
      });
    });
    req.on('error', reject);
    req.end(encoded);
  });
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'workflow crash failed');
  process.exit(2);
});
