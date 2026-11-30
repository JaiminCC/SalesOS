import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { templateGraph, type WorkflowNode } from '@salesos/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from './client';
import './load-env';
import { advanceWorkflow, createBlankWorkflow, inspectWorkflow, publishWorkflow, saveWorkflowDraft, startWorkflow } from './index';
import { campaignRecord, discoveryRecord, mailboxDraftRecord, meetingRecord, qualificationRecord, whatsappDraftRecord } from './workflow-domain';
import { withTenant } from './with-tenant';

const adminUrl = process.env.DATABASE_URL;
const appUrl = process.env.DATABASE_URL_APP;

describe.skipIf(!adminUrl || !appUrl)('workflow domain persistence', () => {
  const admin = createPrismaClient(adminUrl as string);
  const app = createPrismaClient(appUrl as string);
  const stamp = randomUUID().slice(0, 8);
  let tenantId = '';
  let userId = '';

  afterAll(async () => {
    if (tenantId) await admin.tenant.delete({ where: { id: tenantId } }).catch(() => undefined);
    if (userId) await admin.user.delete({ where: { id: userId } }).catch(() => undefined);
    await Promise.all([admin.$disconnect(), app.$disconnect()]);
  });

  it('writes internal domain rows once and does not promote a fixture to provider evidence', async () => {
    const tenant = await admin.tenant.create({ data: { name: `Domain ${stamp}`, slug: `domain-${stamp}` } });
    tenantId = tenant.id;
    const user = await admin.user.create({ data: { emailHmac: `domain-${stamp}`, emailCiphertext: Buffer.from('d'), displayName: 'Domain', status: 'ACTIVE' } });
    userId = user.id;
    await admin.membership.create({ data: { tenantId, userId, status: 'ACTIVE' } });
    const actor = { tenantId, userId };
    const account = await admin.crmAccount.create({ data: { tenantId, legalName: 'North', displayName: 'North', createdBy: userId } });
    await admin.crmLead.create({ data: { tenantId, accountId: account.id, sourceType: 'manual', stage: 'NEW', suppressionState: 'CLEAR', createdBy: userId } });
    const connection = await admin.mailboxConnection.create({ data: { tenantId, provider: 'local', providerMailboxId: stamp, address: `${stamp}@example.com`, connectedBy: userId, status: 'CONFIGURED_UNVERIFIED', scopes: [] } });
    const thread = await admin.mailboxThread.create({ data: { tenantId, connectionId: connection.id, providerThreadId: stamp, subject: 'Stored' } });
    await admin.mailboxMessage.create({ data: { tenantId, connectionId: connection.id, threadId: thread.id, providerMessageId: stamp, direction: 'INBOUND', sender: 'buyer@example.com', provenance: 'LOCAL TEST DATA', textBody: 'Fixture text' } });
    const chat = await admin.whatsappConnection.create({ data: { tenantId, displayName: 'Line', mode: 'MANUAL', wabaId: `9${stamp}`, readiness: 'CONFIGURED_UNVERIFIED', createdBy: userId } });
    const phone = await admin.whatsappPhoneNumber.create({ data: { tenantId, connectionId: chat.id, wabaId: chat.wabaId, providerPhoneId: `1${stamp}`, displayNumber: '+15550001111', verificationState: 'UNVERIFIED' } });
    const conversation = await admin.whatsappConversation.create({ data: { tenantId, phoneId: phone.id, customerE164: '+15551230000', state: 'OPEN', windowState: 'WINDOW_OPEN', lastInboundAt: new Date() } });
    await admin.whatsappMessage.create({ data: { tenantId, conversationId: conversation.id, providerMessageId: `wamid.${stamp}`, direction: 'INBOUND', messageType: 'text', body: 'Fixture', providerTimestamp: new Date(), origin: 'STUB_TESTED', processingStatus: 'STORED' } });
    await admin.calendarRule.create({ data: { tenantId, organizerId: userId, timeZone: 'UTC', workingHours: [{ weekday: 1, startMinute: 540, endMinute: 1020 }], createdBy: userId } });
    await admin.calendarMeetingType.create({ data: { tenantId, name: 'Review', durationMinutes: 30, locationType: 'VIRTUAL_PENDING', timeZone: 'UTC', createdBy: userId } });

    const actorTx = actor;
    const marker = randomUUID();
    await rollback((tx) => discoveryRecord(tx, actorTx, marker, 'discovery'));
    expect(await admin.crmEvidence.count({ where: { tenantId } })).toBe(0);
    await rollback((tx) => qualificationRecord(tx, actorTx, marker));
    expect(await admin.crmQualification.count({ where: { tenantId } })).toBe(0);
    await rollback((tx) => campaignRecord(tx, actorTx, marker, 'campaign'));
    expect(await admin.campaign.count({ where: { tenantId } })).toBe(0);
    await rollback((tx) => mailboxDraftRecord(tx, actorTx, marker, 'email', false));
    expect(await admin.mailboxDraft.count({ where: { tenantId } })).toBe(0);
    await rollback((tx) => whatsappDraftRecord(tx, actorTx, marker, 'whatsapp', false));
    expect(await admin.whatsappDraft.count({ where: { tenantId } })).toBe(0);

    const discovery = await runStep(actor, 'Discovery', node('discovery', 'LEAD_DISCOVERY', 'crm.lead.search'));
    expect(await admin.crmEvidence.count({ where: { tenantId, sourceRef: `workflow:${discovery.id}:discovery` } })).toBe(1);
    await advanceWorkflow(app, actor, discovery.id);
    expect(await admin.crmEvidence.count({ where: { tenantId, sourceRef: `workflow:${discovery.id}:discovery` } })).toBe(1);
    const qualified = await runStep(actor, 'Qualify', node('qualify', 'LEAD_QUALIFICATION', 'crm.lead.qualify'));
    expect(await admin.crmQualification.count({ where: { tenantId, runId: qualified.id } })).toBe(1);
    const prepared = await runStep(actor, 'Campaign', node('campaign', 'CAMPAIGN_STRATEGY', 'campaign.prepare', [], 'required'));
    const campaign = await admin.campaign.findFirstOrThrow({ where: { tenantId, goal: `workflow:${prepared.id}:campaign` } });
    expect(campaign.state).toBe('DRAFT');
    expect(campaign.sendingStatus).toBe('NOT_AUTHORIZED');
    expect(campaign.liveDelivery).toBe(false);
    const mailed = await runStep(actor, 'Email', node('email', 'EMAIL_CONVERSATION', 'email.draft.propose', [], 'required'));
    const draft = await admin.mailboxDraft.findFirstOrThrow({ where: { tenantId, subject: `workflow:${mailed.id}:email` } });
    expect(draft.status).toBe('DRAFT');
    expect((await inspectWorkflow(app, actor, mailed.id)).artifacts[0]?.provenance).toBe('STUB_TEST');
    const chatted = await runStep(actor, 'WhatsApp', node('whatsapp', 'WHATSAPP_CONVERSATION', 'whatsapp.draft.propose'));
    const whatsapp = await admin.whatsappDraft.findFirstOrThrow({ where: { tenantId, conversationId: conversation.id } });
    expect(whatsapp.status).toBe('AWAITING_REVIEW');
    expect((await inspectWorkflow(app, actor, chatted.id)).artifacts[0]?.provenance).toBe('STUB_TEST');
    const blocked = await runStep(actor, 'Meeting blocked', { ...node('meeting', 'MEETING_SCHEDULING', 'calendar.slot.propose', [], 'required'), condition: 'evidence-present' });
    expect(blocked.state).toBe('WAITING_EXTERNAL_EVIDENCE');
    expect(await admin.calendarMeeting.count({ where: { tenantId } })).toBe(0);
    await admin.mailboxMessage.update({ where: { tenantId_id: { tenantId, id: (await admin.mailboxMessage.findFirstOrThrow({ where: { tenantId } })).id } }, data: { provenance: 'LOCAL_CAPTURE' } });
    await rollback((tx) => meetingRecord(tx, actor, randomUUID(), false));
    expect(await admin.calendarMeeting.count({ where: { tenantId } })).toBe(0);
    const proposed = await runStep(actor, 'Meeting', { ...node('meeting', 'MEETING_SCHEDULING', 'calendar.slot.propose', [], 'required'), condition: 'evidence-present' });
    const meeting = await admin.calendarMeeting.findFirstOrThrow({ where: { tenantId, sourceKind: 'AI_PROPOSAL' } });
    expect(meeting.state).toBe('DRAFT');
    expect(meeting.availabilityMode).toBe('LOCAL_ONLY');
    expect((await inspectWorkflow(app, actor, proposed.id)).artifacts[0]?.provenance).toBe('LOCAL_CAPTURE');
    expect((await inspectWorkflow(app, actor, proposed.id)).artifacts[0]?.provenance).not.toBe('AUTHENTIC_PROVIDER_EVENT');
    expect(await admin.mailboxSendAttempt.count({ where: { tenantId } })).toBe(0);
    expect(await admin.calendarExternalLink.count({ where: { tenantId } })).toBe(0);
    expect(templateGraph('QUALIFIED_LEAD_TO_MEETING_PREPARATION').some((item) => item.condition === 'evidence-present')).toBe(true);
  });

  async function rollback(work: (tx: Prisma.TransactionClient) => Promise<unknown>) {
    await expect(withTenant(app, tenantId, async (tx) => {
      await work(tx);
      throw new Error('INJECTED_ROLLBACK');
    })).rejects.toThrow('INJECTED_ROLLBACK');
  }

  async function runStep(actor: { tenantId: string; userId: string }, name: string, graphNode: WorkflowNode) {
    const created = await createBlankWorkflow(app, actor, name);
    const saved = await saveWorkflowDraft(app, actor, { definitionId: created.id, revision: created.revision, graph: [graphNode], maxSteps: 4 });
    expect(saved.validation.ok).toBe(true);
    await publishWorkflow(app, actor, created.id);
    const started = await startWorkflow(app, actor, { definitionId: created.id, goal: name, evidenceMode: 'AUTHENTIC', defer: true });
    const step = await advanceWorkflow(app, actor, started.id);
    return { id: started.id, state: step.state };
  }
});

function node(stepKey: string, agentType: WorkflowNode['agentType'], tool: string, dependsOn: string[] = [], approval: 'none' | 'required' = 'none'): WorkflowNode {
  return { stepKey, agentType, tool, dependsOn, approval, sideEffect: 'INTERNAL_PROPOSAL' };
}
