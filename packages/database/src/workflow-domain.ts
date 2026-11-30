import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { classifyStoredEvidence, evidenceAllowsMeeting, type EvidenceClass } from '@salesos/shared';
import type { Actor } from './workflow-types';

type Client = Prisma.TransactionClient;
const KEY = (runId: string, stepKey: string) => `workflow:${runId}:${stepKey}`;

export type DomainLink = { domainType?: string; domainId?: string; provenance: EvidenceClass; detail: Record<string, unknown> };

export async function inboundClasses(tx: Client, tenantId: string): Promise<EvidenceClass[]> {
  const [mail, chat] = await Promise.all([
    tx.mailboxMessage.findMany({ where: { tenantId }, take: 20, select: { provenance: true } }),
    tx.whatsappMessage.findMany({ where: { tenantId }, take: 20, select: { origin: true } }),
  ]);
  return [...mail.map((row) => classifyStoredEvidence(row.provenance)), ...chat.map((row) => classifyStoredEvidence(row.origin))];
}

export async function discoveryRecord(tx: Client, actor: Actor, runId: string, stepId: string): Promise<DomainLink> {
  const leads = await tx.crmLead.findMany({ where: { tenantId: actor.tenantId, archivedAt: null }, take: 20, orderBy: { createdAt: 'desc' } });
  const marker = KEY(runId, stepId);
  const existing = await tx.crmEvidence.findFirst({ where: { tenantId: actor.tenantId, sourceRef: marker } });
  const first = leads[0];
  if (!existing && first) {
    await tx.crmActivity.create({ data: { tenantId: actor.tenantId, leadId: first.id, accountId: first.accountId, kind: 'NOTE', summary: 'Internal research note from an authorized workflow.', actorId: actor.userId } });
    await tx.crmEvidence.create({ data: { tenantId: actor.tenantId, leadId: first.id, accountId: first.accountId, claim: 'Stored lead fields were reviewed. Free text was not copied.', provenance: 'AUTHENTIC_INTERNAL_RECORD', sourceRef: marker, createdBy: actor.userId } });
  }
  const evidence = existing ?? await tx.crmEvidence.findFirst({ where: { tenantId: actor.tenantId, sourceRef: marker } });
  return { domainType: evidence ? 'crm_evidence' : undefined, domainId: evidence?.id, provenance: first ? 'AUTHENTIC_INTERNAL_RECORD' : 'UNKNOWN', detail: { leads: leads.map((lead) => ({ id: lead.id, stage: lead.stage, eligibility: lead.eligibilityState, suppression: lead.suppressionState })) } };
}

export async function qualificationRecord(tx: Client, actor: Actor, runId: string): Promise<DomainLink> {
  const lead = await tx.crmLead.findFirst({ where: { tenantId: actor.tenantId, archivedAt: null }, orderBy: { createdAt: 'desc' } });
  if (!lead) return { provenance: 'UNKNOWN', detail: { leads: [] } };
  const existing = await tx.crmQualification.findFirst({ where: { tenantId: actor.tenantId, leadId: lead.id, runId } });
  const row = existing ?? await tx.crmQualification.create({ data: { tenantId: actor.tenantId, leadId: lead.id, scoringVersion: 'stored-facts-1', score: lead.score ?? 0, grade: lead.grade, confidence: lead.confidence, dimensions: { source: 'stored-lead' }, weights: { source: 'stored-lead' }, explanation: 'Stored score and grade. This is not a model judgement and it is not permission to contact.', runId, createdBy: actor.userId } });
  return { domainType: 'crm_qualification', domainId: row.id, provenance: 'DETERMINISTIC_FALLBACK', detail: { leadId: lead.id, storedScore: lead.score, grade: lead.grade } };
}

export async function campaignRecord(tx: Client, actor: Actor, runId: string, stepKey: string): Promise<DomainLink & { blocked?: boolean }> {
  const [leads, suppressed] = await Promise.all([
    tx.crmLead.count({ where: { tenantId: actor.tenantId, archivedAt: null } }),
    tx.crmLead.count({ where: { tenantId: actor.tenantId, archivedAt: null, suppressionState: { not: 'CLEAR' } } }),
  ]);
  if (leads > 0 && suppressed === leads) return { provenance: 'AUTHENTIC_INTERNAL_RECORD', blocked: true, detail: { excluded: suppressed } };
  const goal = KEY(runId, stepKey);
  const existing = await tx.campaign.findFirst({ where: { tenantId: actor.tenantId, goal } });
  const row = existing ?? await tx.campaign.create({ data: { tenantId: actor.tenantId, name: `Internal preparation ${stepKey}`, goal, state: 'DRAFT', sendingStatus: 'NOT_AUTHORIZED', liveDelivery: false, createdBy: actor.userId, ownerUserId: actor.userId } });
  return { domainType: 'campaign', domainId: row.id, provenance: 'AUTHENTIC_INTERNAL_RECORD', detail: { eligible: Math.max(leads - suppressed, 0), excluded: suppressed, sendingStatus: 'NOT_AUTHORIZED' } };
}

export async function mailboxDraftRecord(tx: Client, actor: Actor, runId: string, stepKey: string, labeledFixture: boolean): Promise<DomainLink & { waiting?: boolean }> {
  const connection = await tx.mailboxConnection.findFirst({ where: { tenantId: actor.tenantId }, orderBy: { createdAt: 'desc' } });
  const messages = connection ? await tx.mailboxMessage.findMany({ where: { tenantId: actor.tenantId, connectionId: connection.id }, take: 5 }) : [];
  const classes = messages.map((row) => labeledFixture ? 'STUB_TEST' as const : classifyStoredEvidence(row.provenance));
  if (!connection || messages.length === 0) return { provenance: 'UNKNOWN', waiting: true, detail: { channel: 'mailbox', storedMessages: 0, draft: null } };
  const subject = KEY(runId, stepKey);
  const existing = await tx.mailboxDraft.findFirst({ where: { tenantId: actor.tenantId, connectionId: connection.id, subject } });
  const draft = existing ?? await tx.mailboxDraft.create({ data: { tenantId: actor.tenantId, connectionId: connection.id, threadId: messages[0]?.threadId, subject, body: draftText(classes), status: 'DRAFT', aiGenerated: true, createdBy: actor.userId } });
  if (!existing) {
    await tx.mailboxDraftVersion.create({ data: { tenantId: actor.tenantId, draftId: draft.id, version: 1, subject, body: draft.body, recipients: [], bodySha256: createHash('sha256').update(draft.body).digest('hex'), aiGenerated: true, citations: [], createdBy: actor.userId } });
  }
  return { domainType: 'mailbox_draft', domainId: draft.id, provenance: classes.includes('STUB_TEST') && !classes.some((item) => item === 'LOCAL_CAPTURE' || item === 'AUTHENTIC_PROVIDER_EVENT') ? 'STUB_TEST' : classes[0] ?? 'UNKNOWN', detail: { channel: 'mailbox', storedMessages: messages.length, draft: draft.body } };
}

export async function whatsappDraftRecord(tx: Client, actor: Actor, runId: string, stepKey: string, labeledFixture: boolean): Promise<DomainLink & { waiting?: boolean }> {
  const message = await tx.whatsappMessage.findFirst({ where: { tenantId: actor.tenantId }, orderBy: { createdAt: 'desc' } });
  if (!message) return { provenance: 'UNKNOWN', waiting: true, detail: { channel: 'whatsapp', storedMessages: 0, draft: null } };
  const provenance = labeledFixture ? 'STUB_TEST' as const : classifyStoredEvidence(message.origin);
  const existing = message.id ? await tx.whatsappDraft.findFirst({ where: { tenantId: actor.tenantId, sourceMessageId: message.id } }) : null;
  const draft = existing ?? await tx.whatsappDraft.create({ data: { tenantId: actor.tenantId, conversationId: message.conversationId, sourceMessageId: message.id, status: 'AWAITING_REVIEW', createdBy: actor.userId } });
  if (!existing) {
    const body = provenance === 'STUB_TEST' ? 'Labeled fixture draft. This is not a customer reply and it was not sent.' : 'Draft prepared from stored conversation context. It was not sent.';
    await tx.whatsappDraftVersion.create({ data: { tenantId: actor.tenantId, draftId: draft.id, versionNumber: 1, body, source: 'DETERMINISTIC', risk: 'REVIEW', digest: createHash('sha256').update(`${KEY(runId, stepKey)}:${body}`).digest('hex') } });
  }
  return { domainType: 'whatsapp_conversation', domainId: message.conversationId, provenance, detail: { channel: 'whatsapp', storedMessages: 1, draftId: draft.id } };
}

export async function meetingRecord(tx: Client, actor: Actor, stepId: string, labeledFixture: boolean): Promise<DomainLink & { waiting?: boolean }> {
  const classes = await inboundClasses(tx, actor.tenantId);
  if (!evidenceAllowsMeeting(classes, labeledFixture)) return { provenance: labeledFixture ? 'STUB_TEST' : 'UNKNOWN', waiting: true, detail: { slots: [], externalEvent: 'NOT_AUTHORIZED', booked: false, reason: 'WAITING_EXTERNAL_EVIDENCE' } };
  const [type, rule] = await Promise.all([
    tx.calendarMeetingType.findFirst({ where: { tenantId: actor.tenantId, active: true, archivedAt: null }, orderBy: { createdAt: 'desc' } }),
    tx.calendarRule.findFirst({ where: { tenantId: actor.tenantId, organizerId: actor.userId }, orderBy: { createdAt: 'desc' } }),
  ]);
  if (!type || !rule) return { provenance: 'UNKNOWN', waiting: false, detail: { slots: [], externalEvent: 'NOT_AUTHORIZED', booked: false } };
  const existing = await tx.calendarMeeting.findFirst({ where: { tenantId: actor.tenantId, sourceId: stepId, sourceKind: 'AI_PROPOSAL' } });
  const start = new Date(Date.now() + 86_400_000);
  const end = new Date(start.getTime() + type.durationMinutes * 60_000);
  const meeting = existing ?? await tx.calendarMeeting.create({ data: { tenantId: actor.tenantId, meetingTypeId: type.id, organizerId: actor.userId, title: type.name, agenda: 'Internal proposal from stored availability. No invitation was sent.', startAt: start, endAt: end, timeZone: type.timeZone, locationType: 'VIRTUAL_PENDING', state: 'DRAFT', availabilityMode: 'LOCAL_ONLY', sourceKind: 'AI_PROPOSAL', sourceId: stepId, createdBy: actor.userId } });
  return { domainType: 'calendar_meeting', domainId: meeting.id, provenance: classes.find((item) => item === 'LOCAL_CAPTURE' || item === 'AUTHENTIC_PROVIDER_EVENT') ?? 'UNKNOWN', detail: { externalEvent: 'NOT_AUTHORIZED', booked: false, state: 'DRAFT' } };
}

export async function complianceRecord(tx: Client, actor: Actor, runId: string, stepKey: string): Promise<DomainLink> {
  const marker = KEY(runId, stepKey);
  const [suppressed, takeovers] = await Promise.all([
    tx.crmSuppression.count({ where: { tenantId: actor.tenantId, active: true } }),
    tx.crmTakeover.count({ where: { tenantId: actor.tenantId, active: true } }),
  ]);
  const existing = await tx.crmEvidence.findFirst({ where: { tenantId: actor.tenantId, sourceRef: marker } });
  const row = existing ?? await tx.crmEvidence.create({ data: { tenantId: actor.tenantId, claim: `Advisory compliance counts. Suppressed ${suppressed}. Takeovers ${takeovers}. This does not authorize a send.`, provenance: 'DETERMINISTIC_POLICY', sourceRef: marker, createdBy: actor.userId } });
  return { domainType: 'crm_evidence', domainId: row.id, provenance: 'DETERMINISTIC_FALLBACK', detail: { suppressed, takeovers, advisory: true, enforcement: 'DETERMINISTIC_POLICY' } };
}

function draftText(classes: EvidenceClass[]): string {
  if (classes.every((item) => item === 'STUB_TEST')) return 'Labeled fixture draft. This is not a customer reply and it was not sent.';
  return 'Draft prepared from stored conversation context. It was not sent.';
}
