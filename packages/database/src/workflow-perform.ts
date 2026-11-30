import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type { EvidenceClass, WorkflowNode } from '@salesos/shared';
import { campaignRecord, complianceRecord, discoveryRecord, mailboxDraftRecord, meetingRecord, qualificationRecord, whatsappDraftRecord } from './workflow-domain';
import type { Actor } from './workflow-types';

type Client = Prisma.TransactionClient;

export type StepOutcome = {
  state: 'COMPLETED' | 'WAITING_APPROVAL' | 'WAITING_EXTERNAL_EVIDENCE' | 'BLOCKED';
  artifactType: string;
  body: Record<string, unknown>;
  origin: 'REAL_INTERNAL_EXECUTION' | 'STUB_TEST' | 'EXTERNAL_NOT_AUTHORIZED';
  provenance: EvidenceClass;
  domainType?: string;
  domainId?: string;
  handoffReason?: string;
};

export async function performWorkflowStep(tx: Client, actor: Actor, run: { id: string; productId: string | null; evidenceMode: string }, step: { id: string; stepKey: string }, node: WorkflowNode): Promise<StepOutcome> {
  const labeled = run.evidenceMode === 'LABELED_FIXTURE';
  if (node.condition === 'evidence-present' && node.tool === 'calendar.slot.propose') {
    const meeting = await meetingRecord(tx, actor, step.id, labeled);
    if (meeting.waiting) return fromLink('MEETING_PROPOSAL', meeting, 'WAITING_EXTERNAL_EVIDENCE', 'PROVIDER_NOT_CONFIGURED');
    return fromLink('MEETING_PROPOSAL', meeting, meeting.domainId ? 'WAITING_APPROVAL' : 'COMPLETED', meeting.domainId ? undefined : 'MISSING_INFORMATION');
  }
  if (node.tool === 'product.knowledge.read') return knowledge(tx, actor.tenantId, run.productId);
  if (node.tool === 'crm.lead.search') return fromLink('RESEARCH_NOTE', await discoveryRecord(tx, actor, run.id, step.stepKey), 'COMPLETED');
  if (node.tool === 'crm.lead.qualify') return fromLink('QUALIFICATION', await qualificationRecord(tx, actor, run.id), 'COMPLETED');
  if (node.tool === 'compliance.review') return fromLink('COMPLIANCE_REVIEW', await complianceRecord(tx, actor, run.id, step.stepKey), 'COMPLETED');
  if (node.tool === 'campaign.prepare') {
    const campaign = await campaignRecord(tx, actor, run.id, step.stepKey);
    if (campaign.blocked) return fromLink('CAMPAIGN_PROPOSAL', campaign, 'BLOCKED', 'SUPPRESSION');
    return fromLink('CAMPAIGN_PROPOSAL', campaign, 'WAITING_APPROVAL');
  }
  if (node.tool === 'email.draft.propose') {
    const draft = await mailboxDraftRecord(tx, actor, run.id, step.stepKey, labeled);
    if (draft.waiting) return fromLink('CONVERSATION_DRAFT', draft, 'WAITING_EXTERNAL_EVIDENCE', 'PROVIDER_NOT_CONFIGURED');
    return fromLink('CONVERSATION_DRAFT', draft, 'WAITING_APPROVAL');
  }
  if (node.tool === 'whatsapp.draft.propose') {
    const draft = await whatsappDraftRecord(tx, actor, run.id, step.stepKey, labeled);
    if (draft.waiting) return fromLink('CONVERSATION_DRAFT', draft, 'WAITING_EXTERNAL_EVIDENCE', 'PROVIDER_NOT_CONFIGURED');
    return fromLink('CONVERSATION_DRAFT', draft, 'WAITING_APPROVAL');
  }
  const meeting = await meetingRecord(tx, actor, step.id, labeled);
  if (meeting.waiting) return fromLink('MEETING_PROPOSAL', meeting, 'WAITING_EXTERNAL_EVIDENCE', 'PROVIDER_NOT_CONFIGURED');
  return fromLink('MEETING_PROPOSAL', meeting, meeting.domainId ? 'WAITING_APPROVAL' : 'COMPLETED', meeting.domainId ? undefined : 'MISSING_INFORMATION');
}

async function knowledge(tx: Client, tenantId: string, productId: string | null): Promise<StepOutcome> {
  const version = productId
    ? await tx.productVersion.findFirst({ where: { tenantId, productId, status: 'PUBLISHED' }, orderBy: { versionNumber: 'desc' } })
    : null;
  if (!version) return done('KNOWLEDGE_FACTS', { published: false, citations: [], externalSend: 'BLOCKED_BY_POLICY' }, 'UNKNOWN', 'MISSING_INFORMATION');
  const chunks = await tx.knowledgeChunk.findMany({ where: { tenantId, productId: productId! }, take: 3, orderBy: { chunkIndex: 'asc' } });
  const product = await tx.product.findUnique({ where: { tenantId_id: { tenantId, id: productId! } } });
  return done('KNOWLEDGE_FACTS', {
    productName: product?.name ?? '',
    citations: chunks.map((chunk) => ({ section: chunk.section ?? '', excerpt: chunk.content.slice(0, 240) })),
    externalSend: 'BLOCKED_BY_POLICY',
  }, 'AUTHENTIC_INTERNAL_RECORD');
}

function fromLink(artifactType: string, link: { provenance: EvidenceClass; domainType?: string; domainId?: string; detail: Record<string, unknown> }, state: StepOutcome['state'], handoffReason?: string): StepOutcome {
  const origin = link.provenance === 'STUB_TEST' ? 'STUB_TEST' : state === 'WAITING_EXTERNAL_EVIDENCE' ? 'EXTERNAL_NOT_AUTHORIZED' : 'REAL_INTERNAL_EXECUTION';
  return { state, artifactType, body: { ...link.detail, provenance: link.provenance, externalSend: 'BLOCKED_BY_POLICY' }, origin, provenance: link.provenance, domainType: link.domainType, domainId: link.domainId, handoffReason };
}

function done(artifactType: string, body: Record<string, unknown>, provenance: EvidenceClass, handoffReason?: string): StepOutcome {
  return { state: 'COMPLETED', artifactType, body: { ...body, provenance }, origin: 'REAL_INTERNAL_EXECUTION', provenance, handoffReason };
}

export function artifactHash(body: Record<string, unknown>): string {
  return createHash('sha256').update(JSON.stringify(body)).digest('hex');
}
