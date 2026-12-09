import { randomUUID } from 'node:crypto';
import { config } from 'dotenv';
import { resolve } from 'node:path';
import { createPrismaClient } from '@salesos/database';

config({ path: resolve(process.cwd(), '../../.env') });

const facts = {
  'crm.active_leads': { value: '0', status: 'ACTUAL' },
  'revenue.recognized': { value: null, status: 'UNAVAILABLE' },
  'campaign.delivery': { value: null, status: 'UNAVAILABLE' },
  'email.sent': { value: null, status: 'UNAVAILABLE' },
};
const prompt = `Summarize only these stored SalesOS facts in under 80 words. Do not invent customers, revenue, sent email, or conversions.\n${JSON.stringify(facts)}`;

async function main(): Promise<void> {
  const started = Date.now();
  const response = await fetch('http://127.0.0.1:11434/api/generate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'gemma4:e4b', prompt, stream: false }),
  });
  if (!response.ok) throw new Error(`ollama returned ${response.status}`);
  const payload = await response.json() as { response?: string; prompt_eval_count?: number; eval_count?: number };
  const narrative = (payload.response ?? '').trim();
  const invented = /\$\s*\d|emails were sent|customers converted|recognized revenue is \$|pipeline is \$/i.test(narrative);
  const accepted = narrative.length > 0 && !invented;
  const admin = createPrismaClient(process.env.DATABASE_URL ?? '');
  const stamp = randomUUID().slice(0, 8);
  const tenant = await admin.tenant.create({ data: { name: `Ollama analytics ${stamp}`, slug: `ollama-analytics-${stamp}` } });
  const user = await admin.user.create({ data: { emailHmac: `ollama-analytics-${stamp}`, emailCiphertext: Buffer.from('k'), displayName: 'Owner', status: 'ACTIVE' } });
  const run = await admin.agentRun.create({
    data: {
      tenantId: tenant.id,
      triggerType: 'analytics_narrative',
      state: accepted ? 'COMPLETED' : 'FAILED',
      modelProvider: 'ollama',
      modelName: 'gemma4:e4b',
      inputRedacted: facts,
      report: { narrative, validation: accepted ? 'ACCEPTED' : 'REJECTED', provenance: 'MODEL_GENERATED' },
      createdBy: user.id,
    },
  });
  await admin.llmUsage.create({
    data: {
      tenantId: tenant.id,
      runId: run.id,
      provider: 'ollama',
      model: 'gemma4:e4b',
      inputTokens: payload.prompt_eval_count ?? 0,
      outputTokens: payload.eval_count ?? 0,
      costMinor: 0,
      usageSource: 'local',
      requestStatus: accepted ? 'ACCEPTED' : 'REJECTED',
      durationMs: Date.now() - started,
    },
  });
  const stored = await admin.llmUsage.findFirst({ where: { tenantId: tenant.id, runId: run.id } });
  console.log(JSON.stringify({ accepted, invented, durationMs: Date.now() - started, stored: Boolean(stored), provider: 'ollama', model: 'gemma4:e4b', usageSource: 'local', costMinor: 0, narrative }));
  await admin.$disconnect();
  if (!accepted) process.exit(2);
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'ollama acceptance failed');
  process.exit(1);
});
