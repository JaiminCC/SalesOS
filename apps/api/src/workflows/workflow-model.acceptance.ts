import { createHash, randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createPrismaClient, decodeEncryptionKey, emailHmac } from '@salesos/database';
import { templateGraph } from '@salesos/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module';
import { AllExceptionsFilter } from '../common/all-exceptions.filter';

process.env.SALESOS_PROCESS_AGENTS = 'inline';
process.env.SALESOS_LIVE_EMAIL_SEND_ENABLED = 'false';
process.env.SALESOS_LIVE_WHATSAPP_SEND_ENABLED = 'false';
process.env.SALESOS_LIVE_CALENDAR_WRITE_ENABLED = 'false';

describe('real Ollama workflow plan', () => {
  let app: INestApplication;
  const admin = createPrismaClient(process.env.DATABASE_URL as string);
  const key = decodeEncryptionKey(process.env.DATA_ENCRYPTION_KEY as string);
  const password = 'correct-horse-battery';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await admin.$disconnect();
  });

  it('accepts only a schema-valid model plan and does not send', async () => {
    const discovered = await fetch('http://127.0.0.1:11434/api/tags');
    expect(discovered.ok).toBe(true);
    const tags = await discovered.json() as { models?: Array<{ name: string }> };
    expect(tags.models?.some((item) => item.name === 'gemma4:e4b')).toBe(true);
    const graph = templateGraph('CAMPAIGN_PREPARATION');
    const prompt = `Return only this JSON object and no other text: ${JSON.stringify({ nodes: graph })}`;
    const generated = await fetch('http://127.0.0.1:11434/api/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'gemma4:e4b', prompt, stream: false }),
    });
    expect(generated.ok).toBe(true);
    const model = await generated.json() as { response?: string };
    const raw = model.response ?? '';
    const stamp = randomUUID().slice(0, 8);
    const email = `ollama-workflow-${stamp}@example.com`;
    const cookie = await login(email);
    const accepted = await post('/api/v1/management/workflows/plans/accept').set('Cookie', cookie).send({ name: `Model plan ${stamp}`, raw, provider: 'ollama', model: 'gemma4:e4b', inputTokens: prompt.length, outputTokens: raw.length });
    expect(accepted.status, `${JSON.stringify(accepted.body)}\n${raw}`).toBe(200);
    expect(accepted.body.data.accepted, raw).toBe(true);
    expect(accepted.body.data.model).toBe('gemma4:e4b');
    const usage = await admin.llmUsage.findFirst({ where: { model: 'gemma4:e4b', requestStatus: 'SUCCEEDED' }, orderBy: { createdAt: 'desc' } });
    expect(usage?.provider).toBe('ollama');
    const me = await request(app.getHttpServer()).get('/api/v1/auth/me').set('Cookie', cookie);
    const tenantId = me.body.data.organizationId as string;
    const userId = me.body.data.user.id as string;
    const knowledge = 'The published demonstration covers warehouse receiving. It states no price.';
    const inserted = await admin.$queryRaw<Array<{ id: string }>>`INSERT INTO products (tenant_id, name, product_type, created_by, updated_by) VALUES (${tenantId}::uuid, 'Northwind Fixture', 'PHYSICAL', ${userId}::uuid, ${userId}::uuid) RETURNING id`;
    const productId = inserted[0]!.id;
    const documentId = randomUUID();
    await admin.knowledgeDocument.create({ data: { id: documentId, tenantId, productId, fileName: 'demo-knowledge.txt', contentType: 'text/plain', byteSize: knowledge.length, sha256: createHash('sha256').update(knowledge).digest('hex'), storageKey: `acceptance/${stamp}.txt`, status: 'APPROVED', approvedBy: userId, approvedAt: new Date(), createdBy: userId } });
    await admin.knowledgeChunk.create({ data: { tenantId, documentId, productId, chunkIndex: 0, section: 'Demo', content: knowledge } });
    await admin.productVersion.create({ data: { tenantId, productId, versionNumber: 1, status: 'PUBLISHED', snapshot: { positioning: { capabilities: [knowledge], valuePropositions: [], restrictedClaims: [] }, knowledgeDocumentIds: [documentId] }, publishedAt: new Date(), createdBy: userId, updatedBy: userId } });
    const account = await admin.crmAccount.create({ data: { tenantId, legalName: 'Stored Mills', displayName: 'Stored Mills', createdBy: userId } });
    await admin.crmLead.create({ data: { tenantId, accountId: account.id, sourceType: 'manual', stage: 'NEW', suppressionState: 'CLEAR', createdBy: userId } });
    const started = await post('/api/v1/management/workflows/start').set('Cookie', cookie).send({ definitionId: accepted.body.data.id, goal: 'Prepare from stored internal records', evidenceMode: 'AUTHENTIC', productId });
    expect(started.status, JSON.stringify(started.body)).toBe(200);
    const inspected = await post('/api/v1/management/workflows/inspect').set('Cookie', cookie).send({ id: started.body.data.id });
    expect(inspected.body.data.state).toBe('WAITING_APPROVAL');
    const steps = inspected.body.data.steps as Array<{ agentType: string }>;
    expect(new Set(steps.map((step) => step.agentType)).size).toBeGreaterThanOrEqual(2);
    const artifacts = await admin.agentContextArtifact.findMany({ where: { tenantId, runId: started.body.data.id } });
    expect(artifacts.some((item) => item.domainType === 'crm_evidence' || item.domainType === 'campaign')).toBe(true);
    expect(artifacts.some((item) => JSON.stringify(item.body).includes('demonstration covers warehouse'))).toBe(true);
    expect(artifacts.every((item) => item.provenance !== 'AUTHENTIC_PROVIDER_EVENT')).toBe(true);
    expect(await admin.mailboxSendAttempt.count({ where: { tenantId: usage?.tenantId } })).toBe(0);
    expect(await admin.whatsappDraft.count({ where: { tenantId: usage?.tenantId } })).toBe(0);
    expect(await admin.calendarExternalLink.count({ where: { tenantId: usage?.tenantId } })).toBe(0);
  }, 180_000);

  async function login(email: string): Promise<string> {
    expect((await post('/api/v1/auth/register').send({ email, password, displayName: 'Ollama Workflow', organizationName: 'Ollama Workflow Org' })).status).toBe(202);
    const row = await admin.capturedMessage.findFirst({ where: { kind: 'email_verification', recipientHmac: emailHmac(email, key) }, orderBy: { createdAt: 'desc' } });
    expect((await post('/api/v1/auth/verify-email').send({ token: row?.token })).status).toBe(204);
    const logged = await post('/api/v1/auth/login').send({ email, password });
    const header = logged.headers['set-cookie'];
    const value = Array.isArray(header) ? header[0] : header;
    return value?.split(';')[0] ?? '';
  }

  function post(url: string) {
    return request(app.getHttpServer()).post(url).set('x-salesos-csrf', '1');
  }
});
