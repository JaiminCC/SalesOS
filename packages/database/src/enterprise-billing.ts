import type { Prisma, PrismaClient } from '@prisma/client';
import { withTenant } from './with-tenant';

export class EnterpriseError extends Error {
  constructor(readonly code: string, readonly status: number) {
    super(code);
  }
}

type Actor = { tenantId: string; userId: string };
type Client = Prisma.TransactionClient;
const OPEN_STATUSES = ['TRIALING', 'ACTIVE', 'GRACE', 'PENDING_CANCELLATION'] as const;

export async function ensureTrial(prisma: PrismaClient, actor: Actor) {
  return withTenant(prisma, actor.tenantId, async (tx) => openOrCreateTrial(tx, actor));
}

export async function assignPlan(prisma: PrismaClient, actor: Actor, planCode: string, platformAuthorized: boolean) {
  if (planCode !== 'FREE_TRIAL' && !platformAuthorized) throw new EnterpriseError('PAID_ASSIGNMENT_REQUIRES_PLATFORM', 403);
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const plan = await tx.planCatalog.findFirst({ where: { code: planCode, status: 'ACTIVE' }, orderBy: { version: 'desc' } });
    if (!plan) throw new EnterpriseError('PLAN_NOT_FOUND', 404);
    await tx.subscription.updateMany({
      where: { tenantId: actor.tenantId, status: { in: [...OPEN_STATUSES] } },
      data: { status: 'CANCELLED' },
    });
    const trialEndsAt = planCode === 'FREE_TRIAL' ? new Date(Date.now() + 14 * 24 * 60 * 60 * 1000) : null;
    const row = await tx.subscription.create({
      data: {
        tenantId: actor.tenantId,
        planCode: plan.code,
        planVersion: plan.version,
        status: planCode === 'FREE_TRIAL' ? 'TRIALING' : 'ACTIVE',
        trialEndsAt,
        periodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        entitlements: plan.entitlements ?? {},
        currency: plan.currency,
        seats: plan.seats,
        crmLeadLimit: plan.crmLeadLimit,
        workflowLimit: plan.workflowLimit,
        createdBy: actor.userId,
      },
    });
    await recordEvent(tx, actor, row.id, 'plan.assigned', { planCode, version: plan.version, platformAuthorized });
    return presentSubscription(row);
  });
}

export async function assertEntitlement(prisma: PrismaClient, actor: Actor, featureKey: string) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const subscription = await openOrCreateTrial(tx, actor);
    await assertFeature(tx, actor, subscription, featureKey);
    return subscription.id;
  });
}

export async function accountCrmLeadUsage<T>(
  tx: Client,
  actor: Actor,
  sourceEventId: string,
  persistLead: () => Promise<T>,
): Promise<{ duplicate: boolean; result: T | null; usageId: string; state: string }> {
  assertAmount(1);
  const active = await tx.$queryRaw<Array<{ ok: boolean }>>`SELECT public.tenant_is_active(${actor.tenantId}::uuid) AS ok`;
  if (active[0]?.ok !== true) throw new EnterpriseError('TENANT_SUSPENDED', 409);
  const subscription = await openOrCreateTrial(tx, actor);
  await assertFeature(tx, actor, subscription, 'crm.leads');
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${actor.tenantId}:crm.leads`}, 0))`;
  const existing = await tx.usageMeterEntry.findUnique({
    where: { tenantId_dimension_sourceEventId: { tenantId: actor.tenantId, dimension: 'crm.leads', sourceEventId } },
  });
  if (existing?.state === 'COMPLETED') return { duplicate: true, result: null, usageId: existing.id, state: existing.state };
  if (existing?.state === 'RESERVED') {
    const result = await persistLead();
    await tx.usageMeterEntry.update({
      where: { tenantId_id: { tenantId: actor.tenantId, id: existing.id } },
      data: { state: 'COMPLETED' },
    });
    return { duplicate: false, result, usageId: existing.id, state: 'COMPLETED' };
  }
  if (existing) throw new EnterpriseError('USAGE_NOT_RESERVED', 409);
  const used = await reservedOrCompleted(tx, actor.tenantId, 'crm.leads');
  if (used + 1 > subscription.crmLeadLimit) throw new EnterpriseError('QUOTA_EXCEEDED', 402);
  const result = await persistLead();
  const row = await tx.usageMeterEntry.create({
    data: {
      tenantId: actor.tenantId,
      dimension: 'crm.leads',
      sourceEventId,
      amount: 1,
      state: 'COMPLETED',
      periodStart: meterPeriod(),
    },
  });
  return { duplicate: false, result, usageId: row.id, state: row.state };
}

export async function reserveUsage(prisma: PrismaClient, actor: Actor, dimension: string, sourceEventId: string, amount: number) {
  assertAmount(amount);
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const subscription = await openOrCreateTrial(tx, actor);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${actor.tenantId}:${dimension}`}, 0))`;
    const existing = await tx.usageMeterEntry.findUnique({
      where: { tenantId_dimension_sourceEventId: { tenantId: actor.tenantId, dimension, sourceEventId } },
    });
    if (existing) return { id: existing.id, state: existing.state, duplicate: true };
    const limit = dimension === 'workflow.executions' ? subscription.workflowLimit : subscription.crmLeadLimit;
    if ((await reservedOrCompleted(tx, actor.tenantId, dimension)) + amount > limit) throw new EnterpriseError('QUOTA_EXCEEDED', 402);
    const row = await tx.usageMeterEntry.create({
      data: {
        tenantId: actor.tenantId,
        dimension,
        sourceEventId,
        amount,
        state: 'RESERVED',
        periodStart: meterPeriod(),
      },
    });
    return { id: row.id, state: row.state, duplicate: false };
  });
}

export async function completeUsage(prisma: PrismaClient, actor: Actor, sourceEventId: string, dimension: string) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const row = await tx.usageMeterEntry.findUnique({
      where: { tenantId_dimension_sourceEventId: { tenantId: actor.tenantId, dimension, sourceEventId } },
    });
    if (!row) throw new EnterpriseError('USAGE_NOT_FOUND', 404);
    if (row.state === 'COMPLETED') return { id: row.id, state: row.state, duplicate: true };
    if (row.state !== 'RESERVED') throw new EnterpriseError('USAGE_NOT_RESERVED', 409);
    await tx.usageMeterEntry.update({
      where: { tenantId_id: { tenantId: actor.tenantId, id: row.id } },
      data: { state: 'COMPLETED' },
    });
    return { id: row.id, state: 'COMPLETED', duplicate: false };
  });
}

export async function saveBillingAccount(prisma: PrismaClient, actor: Actor, input: {
  contactName: string;
  emailHmac: string;
  emailCiphertext: Buffer;
  address: Prisma.InputJsonValue;
  taxProfile: Prisma.InputJsonValue;
  currency: string;
}) {
  if (!/^[A-Z]{3}$/.test(input.currency)) throw new EnterpriseError('CURRENCY_INVALID', 400);
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const row = await tx.billingAccount.upsert({
      where: { tenantId: actor.tenantId },
      create: {
        tenantId: actor.tenantId,
        contactName: input.contactName,
        contactEmailHmac: input.emailHmac,
        contactEmailCiphertext: new Uint8Array(input.emailCiphertext),
        address: input.address,
        taxProfile: input.taxProfile,
        currency: input.currency,
      },
      update: {
        contactName: input.contactName,
        contactEmailHmac: input.emailHmac,
        contactEmailCiphertext: new Uint8Array(input.emailCiphertext),
        address: input.address,
        taxProfile: input.taxProfile,
        currency: input.currency,
      },
    });
    await audit(tx, actor, 'billing.account_update', 'billing_account', actor.tenantId, { currency: row.currency });
    return { currency: row.currency, contactName: row.contactName };
  });
}

export async function createDraftInvoice(prisma: PrismaClient, actor: Actor, input: { description: string; quantity: number; unitMinor: number; currency: string }) {
  assertAmount(input.quantity);
  assertAmount(input.unitMinor);
  const amount = input.quantity * input.unitMinor;
  if (!Number.isSafeInteger(amount) || amount > 2_000_000_000) throw new EnterpriseError('AMOUNT_OVERFLOW', 400);
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const account = await tx.billingAccount.findUnique({ where: { tenantId: actor.tenantId } });
    if (!account) throw new EnterpriseError('BILLING_ACCOUNT_REQUIRED', 409);
    if (account.currency !== input.currency) throw new EnterpriseError('CURRENCY_MISMATCH', 409);
    const number = `DRAFT-${Date.now().toString(36)}`;
    const invoice = await tx.invoice.create({
      data: {
        tenantId: actor.tenantId,
        number,
        status: 'DRAFT',
        currency: input.currency,
        totalMinor: amount,
        createdBy: actor.userId,
      },
    });
    await tx.invoiceLine.create({
      data: {
        tenantId: actor.tenantId,
        invoiceId: invoice.id,
        description: input.description,
        quantity: input.quantity,
        unitMinor: input.unitMinor,
        amountMinor: amount,
      },
    });
    await audit(tx, actor, 'billing.invoice_draft', 'invoice', invoice.id, { currency: input.currency, totalMinor: amount });
    return { id: invoice.id, number, status: invoice.status, totalMinor: amount, currency: input.currency };
  });
}

export async function issueInvoice(prisma: PrismaClient, actor: Actor, invoiceId: string) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const invoice = await tx.invoice.findUnique({ where: { tenantId_id: { tenantId: actor.tenantId, id: invoiceId } } });
    if (!invoice) throw new EnterpriseError('NOT_FOUND', 404);
    if (invoice.status !== 'DRAFT') throw new EnterpriseError('INVOICE_LOCKED', 409);
    const issued = await tx.invoice.update({
      where: { tenantId_id: { tenantId: actor.tenantId, id: invoiceId } },
      data: { status: 'ISSUED', issuedAt: new Date() },
    });
    await audit(tx, actor, 'billing.invoice_issue', 'invoice', invoiceId, {});
    return { id: issued.id, status: issued.status };
  });
}

export async function recordSandboxPayment(prisma: PrismaClient, actor: Actor, input: {
  invoiceId: string;
  providerEventId: string;
  amountMinor: number;
  currency: string;
  claimedStatus: string;
}) {
  if (input.claimedStatus === 'PAID_VERIFIED') {
    throw new EnterpriseError('SANDBOX_CANNOT_VERIFY_PAYMENT', 409);
  }
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const invoice = await tx.invoice.findUnique({ where: { tenantId_id: { tenantId: actor.tenantId, id: input.invoiceId } } });
    if (!invoice) throw new EnterpriseError('NOT_FOUND', 404);
    if (invoice.currency !== input.currency || invoice.totalMinor !== input.amountMinor) throw new EnterpriseError('CURRENCY_MISMATCH', 409);
    const existing = await tx.paymentEvent.findUnique({
      where: { tenantId_provider_providerEventId: { tenantId: actor.tenantId, provider: 'SANDBOX', providerEventId: input.providerEventId } },
    });
    if (existing) return { id: existing.id, status: existing.status, duplicate: true };
    const row = await tx.paymentEvent.create({
      data: {
        tenantId: actor.tenantId,
        invoiceId: invoice.id,
        provider: 'SANDBOX',
        providerEventId: input.providerEventId,
        status: 'SANDBOX_RECORDED',
        amountMinor: input.amountMinor,
        currency: input.currency,
        evidence: 'LOCAL_SANDBOX_FIXTURE',
      },
    });
    if (invoice.status === 'ISSUED') {
      await tx.invoice.update({
        where: { tenantId_id: { tenantId: actor.tenantId, id: invoice.id } },
        data: { status: 'PAYMENT_PENDING' },
      });
    }
    await audit(tx, actor, 'billing.sandbox_event', 'payment_event', row.id, { evidence: 'LOCAL_SANDBOX_FIXTURE' });
    return { id: row.id, status: row.status, duplicate: false };
  });
}

async function openOrCreateTrial(tx: Client, actor: Actor) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`trial:${actor.tenantId}`}, 0))`;
  const existing = await tx.subscription.findFirst({
    where: { tenantId: actor.tenantId, status: { in: [...OPEN_STATUSES] } },
    orderBy: { createdAt: 'desc' },
  });
  if (existing) return existing;
  const plan = await tx.planCatalog.findFirst({ where: { code: 'FREE_TRIAL', status: 'ACTIVE' }, orderBy: { version: 'desc' } });
  if (!plan) throw new EnterpriseError('PLAN_NOT_FOUND', 500);
  const created = await tx.subscription.create({
    data: {
      tenantId: actor.tenantId,
      planCode: plan.code,
      planVersion: plan.version,
      status: 'TRIALING',
      trialEndsAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      entitlements: plan.entitlements ?? {},
      currency: plan.currency,
      seats: plan.seats,
      crmLeadLimit: plan.crmLeadLimit,
      workflowLimit: plan.workflowLimit,
      createdBy: actor.userId,
    },
  });
  await recordEvent(tx, actor, created.id, 'trial.opened', {});
  return created;
}

async function assertFeature(
  tx: Client,
  actor: Actor,
  subscription: { id: string; status: string; trialEndsAt: Date | null; entitlements: Prisma.JsonValue },
  featureKey: string,
) {
  if (!OPEN_STATUSES.includes(subscription.status as (typeof OPEN_STATUSES)[number])) {
    throw new EnterpriseError('ENTITLEMENT_DENIED', 402);
  }
  if (subscription.status === 'TRIALING' && subscription.trialEndsAt && subscription.trialEndsAt.getTime() < Date.now()) {
    await tx.subscription.update({ where: { tenantId_id: { tenantId: actor.tenantId, id: subscription.id } }, data: { status: 'EXPIRED' } });
    throw new EnterpriseError('TRIAL_EXPIRED', 402);
  }
  const override = await tx.entitlementOverride.findFirst({
    where: { tenantId: actor.tenantId, featureKey },
    orderBy: { createdAt: 'desc' },
  });
  if (override) {
    if (!override.allowed) throw new EnterpriseError('ENTITLEMENT_DENIED', 402);
    return;
  }
  if (flags(subscription.entitlements)[featureKey] === false) throw new EnterpriseError('ENTITLEMENT_DENIED', 402);
}

async function reservedOrCompleted(tx: Client, tenantId: string, dimension: string): Promise<number> {
  const used = await tx.usageMeterEntry.aggregate({
    where: { tenantId, dimension, state: { in: ['RESERVED', 'COMPLETED'] } },
    _sum: { amount: true },
  });
  return used._sum.amount ?? 0;
}

function meterPeriod(): Date {
  return new Date(new Date().toISOString().slice(0, 10));
}

function presentSubscription(row: { id: string; planCode: string; status: string; currency: string }) {
  return { id: row.id, planCode: row.planCode, status: row.status, currency: row.currency };
}

function flags(value: Prisma.JsonValue): Record<string, boolean> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as Record<string, boolean>;
}

function assertAmount(value: number) {
  if (!Number.isInteger(value) || value <= 0 || value > 2_000_000_000) throw new EnterpriseError('AMOUNT_INVALID', 400);
}

async function recordEvent(tx: Client, actor: Actor, subscriptionId: string, action: string, payload: Prisma.InputJsonValue) {
  await tx.subscriptionEvent.create({
    data: { tenantId: actor.tenantId, subscriptionId, action, actorId: actor.userId, payload },
  });
  await audit(tx, actor, action, 'subscription', subscriptionId, payload);
}

async function audit(tx: Client, actor: Actor, action: string, entityType: string, entityId: string, payload: Prisma.InputJsonValue) {
  await tx.auditEvent.create({
    data: { tenantId: actor.tenantId, actorType: 'user', actorId: actor.userId, action, entityType, entityId, payload },
  });
}
