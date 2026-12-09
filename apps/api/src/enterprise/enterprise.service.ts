import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  EnterpriseError,
  Prisma,
  assertEntitlement,
  assignPlan,
  completeUsage,
  createDraftInvoice,
  createIncident,
  decodeEncryptionKey,
  emailHmac,
  encryptField,
  ensureTrial,
  issueInvoice,
  listEnterpriseIncidents,
  listOidcProviders,
  readFeatureFlag,
  readSecurityPolicy,
  recordSandboxPayment,
  reserveUsage,
  saveBillingAccount,
  saveFeatureFlag,
  saveIntegration,
  saveOidcProvider,
  savePreferences,
  saveSecurityPolicy,
  withTenant,
} from '@salesos/database';
import { externalActionAuthorized, foundationQueueName, validateOidcDiscovery } from '@salesos/shared';
import { ApiException } from '../common/api.exception';
import { AppConfig } from '../config/app-config';
import { DatabaseService } from '../database/database.service';
import { IdentityDatabase } from '../identity/identity-database.service';
import { IdentityService, type SessionContext } from '../identity/identity.service';
import { RedisService } from '../redis/redis.service';

@Injectable()
export class EnterpriseService {
  private readonly key: Buffer;

  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(IdentityDatabase) private readonly identityDb: IdentityDatabase,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(AppConfig) private readonly config: AppConfig,
  ) {
    this.key = decodeEncryptionKey(config.env.DATA_ENCRYPTION_KEY);
  }

  async overview(auth: SessionContext) {
    const actor = this.actor(auth);
    const [policy, subscription, plans] = await Promise.all([
      readSecurityPolicy(this.database.prisma, actor),
      ensureTrial(this.database.prisma, actor),
      this.plans(),
    ]);
    return {
      policy,
      subscription,
      plans,
      paymentCollectionEnabled: false,
      paymentMode: 'SANDBOX',
      externalActionsAuthorized: externalActionAuthorized({ flag: false, providerVerified: false, operationalApproval: false, liveMode: false }),
    };
  }

  plans() {
    return this.database.prisma.planCatalog.findMany({
      where: { status: 'ACTIVE' },
      orderBy: [{ code: 'asc' }, { version: 'desc' }],
      select: {
        code: true, version: true, name: true, currency: true, priceMinor: true, seats: true,
        crmLeadLimit: true, workflowLimit: true, aiTokenLimit: true, reportLimit: true,
        scheduleLimit: true, storageMb: true, entitlements: true, supportLevel: true,
      },
    });
  }

  policy(auth: SessionContext) {
    return readSecurityPolicy(this.database.prisma, this.actor(auth));
  }

  async savePolicy(auth: SessionContext, input: { mfaRequired: boolean; ssoOnly: boolean; timeZone: string; dateFormat: string; timeFormat: string }) {
    return this.wrap(saveSecurityPolicy(this.database.prisma, this.actor(auth), input));
  }

  sessions(auth: SessionContext) {
    return this.identity.listSessions(auth.userId, auth.sessionId);
  }

  async events(auth: SessionContext) {
    const actor = this.actor(auth);
    const rows = await this.identityDb.prisma.securityEvent.findMany({
      where: { OR: [{ actorId: actor.userId }, { metadata: { path: ['tenantId'], equals: actor.tenantId } }] },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map((row) => ({ action: row.action, result: row.result, createdAt: row.createdAt.toISOString(), requestId: row.requestId }));
  }

  async audit(auth: SessionContext) {
    const actor = this.actor(auth);
    return withTenant(this.database.prisma, actor.tenantId, async (tx) => {
      const rows = await tx.auditEvent.findMany({
        where: { tenantId: actor.tenantId, action: { startsWith: 'billing.' } },
        orderBy: { createdAt: 'desc' },
        take: 20,
      });
      const security = await tx.auditEvent.findMany({
        where: { tenantId: actor.tenantId, action: { in: ['security.policy_update', 'sso.provider_save', 'sso.account_link', 'membership.suspend', 'membership.restore', 'feature_flag.update', 'preferences.update', 'integration.configure', 'incident.create', 'plan.assigned'] } },
        orderBy: { createdAt: 'desc' },
        take: 40,
      });
      return [...security, ...rows].map((row) => ({ action: row.action, entityType: row.entityType, createdAt: row.createdAt.toISOString(), outcome: 'recorded' }));
    });
  }

  providers(auth: SessionContext) {
    return listOidcProviders(this.database.prisma, this.actor(auth));
  }

  async saveProvider(auth: SessionContext, input: {
    providerKey: string; kind: 'LOCAL_TEST' | 'ENTRA' | 'GOOGLE' | 'GENERIC'; displayName: string;
    issuer: string; clientId: string; clientSecret: string; redirectUri: string; discovery: Record<string, unknown>;
  }) {
    if (Object.keys(input.discovery).length > 0) {
      const verdict = validateOidcDiscovery(input.discovery, input.issuer);
      if (!verdict.ok) throw new ApiException(400, 'OIDC_DISCOVERY_REJECTED', verdict.reason);
    }
    return this.wrap(saveOidcProvider(this.database.prisma, this.actor(auth), {
      ...input,
      secretCiphertext: encryptField(input.clientSecret, this.key),
      redirectUris: [input.redirectUri],
      discovery: input.discovery as Prisma.InputJsonValue,
    }));
  }

  async assign(auth: SessionContext, planCode: string) {
    const platformAuthorized = await this.platformOperator(auth.userId);
    return this.wrap(assignPlan(this.database.prisma, this.actor(auth), planCode, platformAuthorized));
  }

  assert(auth: SessionContext, featureKey: string) {
    return this.wrap(assertEntitlement(this.database.prisma, this.actor(auth), featureKey));
  }

  reserve(auth: SessionContext, dimension: string, sourceEventId: string, amount: number) {
    return this.wrap(reserveUsage(this.database.prisma, this.actor(auth), dimension, sourceEventId, amount));
  }

  complete(auth: SessionContext, dimension: string, sourceEventId: string) {
    return this.wrap(completeUsage(this.database.prisma, this.actor(auth), sourceEventId, dimension));
  }

  async usage(auth: SessionContext) {
    const actor = this.actor(auth);
    return withTenant(this.database.prisma, actor.tenantId, async (tx) => {
      const rows = await tx.usageMeterEntry.findMany({ where: { tenantId: actor.tenantId }, orderBy: { createdAt: 'desc' }, take: 50 });
      return rows.map((row) => ({ dimension: row.dimension, sourceEventId: row.sourceEventId, amount: row.amount, state: row.state, periodStart: row.periodStart.toISOString().slice(0, 10) }));
    });
  }

  billingAccount(auth: SessionContext, input: { contactName: string; email: string; currency: string; address: Record<string, string>; taxProfile: Record<string, string> }) {
    return this.wrap(saveBillingAccount(this.database.prisma, this.actor(auth), {
      contactName: input.contactName,
      emailHmac: emailHmac(input.email, this.key),
      emailCiphertext: encryptField(input.email, this.key),
      address: input.address,
      taxProfile: input.taxProfile,
      currency: input.currency,
    }));
  }

  async billing(auth: SessionContext) {
    const actor = this.actor(auth);
    return withTenant(this.database.prisma, actor.tenantId, async (tx) => {
      const account = await tx.billingAccount.findUnique({ where: { tenantId: actor.tenantId } });
      const invoices = await tx.invoice.findMany({ where: { tenantId: actor.tenantId }, orderBy: { createdAt: 'desc' }, take: 30 });
      const payments = await tx.paymentEvent.findMany({ where: { tenantId: actor.tenantId }, orderBy: { createdAt: 'desc' }, take: 30 });
      return {
        account: account ? { contactName: account.contactName, currency: account.currency, address: account.address, taxProfile: account.taxProfile } : null,
        invoices: invoices.map((row) => ({ id: row.id, number: row.number, status: row.status, currency: row.currency, totalMinor: row.totalMinor })),
        payments: payments.map((row) => ({ status: row.status, evidence: row.evidence, currency: row.currency, amountMinor: row.amountMinor, provider: row.provider })),
        paymentCollectionEnabled: false,
      };
    });
  }

  draftInvoice(auth: SessionContext, input: { description: string; quantity: number; unitMinor: number; currency: string }) {
    return this.wrap(createDraftInvoice(this.database.prisma, this.actor(auth), input));
  }

  issue(auth: SessionContext, invoiceId: string) {
    return this.wrap(issueInvoice(this.database.prisma, this.actor(auth), invoiceId));
  }

  sandboxPayment(auth: SessionContext, input: { invoiceId: string; providerEventId: string; amountMinor: number; currency: string; claimedStatus: string; signature: string }) {
    const payload = `${input.invoiceId}|${input.providerEventId}|${input.amountMinor}|${input.currency}|${input.claimedStatus}`;
    const expected = createHmac('sha256', this.sandboxKey()).update(payload).digest('hex');
    const left = Buffer.from(expected);
    const right = Buffer.from(input.signature);
    if (left.length !== right.length || !timingSafeEqual(left, right)) {
      throw new ApiException(401, 'PAYMENT_SIGNATURE_INVALID', 'The payment fixture signature was rejected');
    }
    return this.wrap(recordSandboxPayment(this.database.prisma, this.actor(auth), input));
  }

  integrations(auth: SessionContext) {
    const actor = this.actor(auth);
    return withTenant(this.database.prisma, actor.tenantId, async (tx) => {
      const rows = await tx.integrationConfiguration.findMany({ where: { tenantId: actor.tenantId }, orderBy: { provider: 'asc' } });
      return rows.map((row) => ({
        provider: row.provider, status: row.status, verificationStatus: row.verificationStatus, enabled: row.enabled,
        callbackUrl: row.callbackUrl, scopes: row.scopes, webhookStatus: row.webhookStatus, lastError: row.lastError,
      }));
    });
  }

  saveIntegration(auth: SessionContext, input: { provider: string; callbackUrl: string; scopes: string[] }) {
    return this.wrap(saveIntegration(this.database.prisma, this.actor(auth), input));
  }

  preferences(auth: SessionContext) {
    const actor = this.actor(auth);
    return withTenant(this.database.prisma, actor.tenantId, async (tx) => {
      const row = await tx.userPreference.findUnique({ where: { tenantId_userId: { tenantId: actor.tenantId, userId: actor.userId } } });
      return row ? { displayName: row.displayName, timeZone: row.timeZone, dateFormat: row.dateFormat, timeFormat: row.timeFormat, language: row.language, emailOptIn: row.emailOptIn } : null;
    });
  }

  savePreferences(auth: SessionContext, input: { displayName: string; timeZone: string; dateFormat: string; timeFormat: string; language: string; emailOptIn: boolean }) {
    return this.wrap(savePreferences(this.database.prisma, this.actor(auth), input));
  }

  saveFlag(auth: SessionContext, flagKey: string, enabled: boolean) {
    return this.wrap(saveFeatureFlag(this.database.prisma, this.actor(auth), flagKey, enabled));
  }

  flag(auth: SessionContext, flagKey: string) {
    return readFeatureFlag(this.database.prisma, this.actor(auth), flagKey);
  }

  incidents(auth: SessionContext) {
    return listEnterpriseIncidents(this.database.prisma, this.actor(auth));
  }

  openIncident(auth: SessionContext, input: { severity: string; title: string; source: string; component: string }) {
    return this.wrap(createIncident(this.database.prisma, this.actor(auth), input));
  }

  async operations() {
    let redis: 'ok' | 'unavailable' = 'ok';
    let queueDepth: number | null = null;
    try {
      await this.redis.ping();
      const queue = foundationQueueName(this.config.env.SALESOS_QUEUE_PREFIX);
      queueDepth = await this.redis.client.llen(`bull:${queue}:wait`);
    } catch {
      redis = 'unavailable';
    }
    const backups = await this.identityDb.prisma.backupRun.findMany({ orderBy: { startedAt: 'desc' }, take: 10 });
    return {
      redis,
      queueDepth,
      paymentCollectionEnabled: false,
      backups: backups.map((row) => ({ status: row.status, startedAt: row.startedAt.toISOString(), destinationKind: row.destinationKind, error: row.error })),
    };
  }

  async platformTenants(auth: SessionContext) {
    const rows = await this.identityDb.prisma.$queryRaw<Array<{ id: string; name: string; slug: string; status: string }>>`
      SELECT id, name, slug, status FROM public.list_platform_tenants(${auth.userId}::uuid)`;
    return { operator: rows.length > 0 || await this.platformOperator(auth.userId), tenants: rows };
  }

  suspend(auth: SessionContext, userId: string, status: 'ACTIVE' | 'SUSPENDED', requestId: string) {
    return this.identity.setMembershipStatus(auth, userId, status, requestId);
  }

  sandboxSignature(input: { invoiceId: string; providerEventId: string; amountMinor: number; currency: string; claimedStatus: string }) {
    const payload = `${input.invoiceId}|${input.providerEventId}|${input.amountMinor}|${input.currency}|${input.claimedStatus}`;
    return createHmac('sha256', this.sandboxKey()).update(payload).digest('hex');
  }

  private sandboxKey(): Buffer {
    return createHmac('sha256', this.key).update('salesos-sandbox-billing-v1').digest();
  }

  private async platformOperator(userId: string): Promise<boolean> {
    const row = await this.identityDb.prisma.platformOperator.findUnique({ where: { userId } });
    return row?.status === 'ACTIVE';
  }

  private actor(auth: SessionContext) {
    if (!auth.tenantId) throw new ApiException(409, 'ORGANIZATION_REQUIRED', 'Choose an organization first');
    return { tenantId: auth.tenantId, userId: auth.userId };
  }

  private async wrap<T>(promise: Promise<T>): Promise<T> {
    try {
      return await promise;
    } catch (error) {
      if (error instanceof EnterpriseError) throw new ApiException(error.status, error.code, error.code);
      throw error;
    }
  }
}
