import type { Prisma, PrismaClient } from '@prisma/client';
import { allowedRedirectUri } from '@salesos/shared';
import { EnterpriseError } from './enterprise-billing';
import { withTenant } from './with-tenant';

type Actor = { tenantId: string; userId: string };
type Client = Prisma.TransactionClient;

export async function readSecurityPolicy(prisma: PrismaClient, actor: Actor) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const row = await tx.tenantSecurityPolicy.findUnique({ where: { tenantId: actor.tenantId } });
    return row ? publicPolicy(row) : defaultPolicy();
  });
}

export async function saveSecurityPolicy(prisma: PrismaClient, actor: Actor, input: {
  mfaRequired: boolean;
  ssoOnly: boolean;
  timeZone: string;
  dateFormat: string;
  timeFormat: string;
}) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    if (input.ssoOnly) {
      const enabled = await tx.oidcProvider.count({ where: { tenantId: actor.tenantId, status: 'ENABLED' } });
      if (enabled < 1) throw new EnterpriseError('SSO_PROVIDER_REQUIRED', 409);
    }
    const row = await tx.tenantSecurityPolicy.upsert({
      where: { tenantId: actor.tenantId },
      create: { tenantId: actor.tenantId, ...input },
      update: input,
    });
    await audit(tx, actor, 'security.policy_update', 'tenant_security_policy', actor.tenantId, { ssoOnly: input.ssoOnly, mfaRequired: input.mfaRequired });
    return publicPolicy(row);
  });
}

export async function saveOidcProvider(prisma: PrismaClient, actor: Actor, input: {
  providerKey: string;
  kind: 'LOCAL_TEST' | 'ENTRA' | 'GOOGLE' | 'GENERIC';
  displayName: string;
  issuer: string;
  clientId: string;
  secretCiphertext: Buffer;
  redirectUris: string[];
  discovery: Prisma.InputJsonValue;
}) {
  if (input.kind === 'LOCAL_TEST' && process.env.NODE_ENV === 'production') {
    throw new EnterpriseError('LOCAL_TEST_PROVIDER_REFUSED', 403);
  }
  if (input.redirectUris.length < 1 || input.redirectUris.some((uri) => !allowedRedirectUri(uri))) {
    throw new EnterpriseError('REDIRECT_REJECTED', 400);
  }
  const status = input.kind === 'LOCAL_TEST' ? 'ENABLED' : 'CONFIGURED_UNVERIFIED';
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const subscription = await tx.subscription.findFirst({
      where: { tenantId: actor.tenantId, status: { in: ['TRIALING', 'ACTIVE', 'GRACE', 'PENDING_CANCELLATION'] } },
    });
    const entitlements = subscription?.entitlements;
    const allowed = entitlements && typeof entitlements === 'object' && !Array.isArray(entitlements)
      ? (entitlements as Record<string, boolean>)['enterprise.sso']
      : false;
    if (allowed !== true) throw new EnterpriseError('ENTITLEMENT_DENIED', 402);
    const row = await tx.oidcProvider.upsert({
      where: { tenantId_providerKey: { tenantId: actor.tenantId, providerKey: input.providerKey } },
      create: {
        tenantId: actor.tenantId,
        providerKey: input.providerKey,
        kind: input.kind,
        displayName: input.displayName,
        issuer: input.issuer,
        clientId: input.clientId,
        secretCiphertext: new Uint8Array(input.secretCiphertext),
        redirectUris: input.redirectUris,
        status,
        discovery: input.discovery,
        createdBy: actor.userId,
      },
      update: {
        displayName: input.displayName,
        issuer: input.issuer,
        clientId: input.clientId,
        secretCiphertext: new Uint8Array(input.secretCiphertext),
        redirectUris: input.redirectUris,
        status,
        discovery: input.discovery,
      },
    });
    await audit(tx, actor, 'sso.provider_save', 'oidc_provider', row.id, { kind: input.kind, status });
    return { id: row.id, providerKey: row.providerKey, status: row.status, clientId: row.clientId };
  });
}

export async function listOidcProviders(prisma: PrismaClient, actor: Actor) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const rows = await tx.oidcProvider.findMany({ where: { tenantId: actor.tenantId }, orderBy: { providerKey: 'asc' } });
    return rows.map((row) => ({
      id: row.id,
      providerKey: row.providerKey,
      kind: row.kind,
      displayName: row.displayName,
      issuer: row.issuer,
      clientId: row.clientId,
      status: row.status,
      redirectUris: row.redirectUris,
    }));
  });
}

export async function linkOidcSubject(prisma: PrismaClient, actor: Actor, providerId: string, subjectHash: string) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const provider = await tx.oidcProvider.findUnique({ where: { tenantId_id: { tenantId: actor.tenantId, id: providerId } } });
    if (!provider || provider.status !== 'ENABLED') throw new EnterpriseError('PROVIDER_DISABLED', 409);
    const row = await tx.oidcAccountLink.create({
      data: { tenantId: actor.tenantId, providerId, userId: actor.userId, subjectHash, linkedBy: actor.userId },
    });
    await audit(tx, actor, 'sso.account_link', 'oidc_account_link', row.id, {});
    return { id: row.id };
  });
}

export async function findOidcLink(prisma: PrismaClient, tenantId: string, providerId: string, subjectHash: string) {
  return withTenant(prisma, tenantId, async (tx) => tx.oidcAccountLink.findFirst({
    where: { tenantId, providerId, subjectHash },
  }));
}

export async function saveIntegration(prisma: PrismaClient, actor: Actor, input: { provider: string; callbackUrl: string; scopes: string[] }) {
  if (input.callbackUrl && !allowedRedirectUri(input.callbackUrl)) throw new EnterpriseError('REDIRECT_REJECTED', 400);
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const row = await tx.integrationConfiguration.upsert({
      where: { tenantId_provider: { tenantId: actor.tenantId, provider: input.provider } },
      create: {
        tenantId: actor.tenantId,
        provider: input.provider,
        status: 'CONFIGURED',
        verificationStatus: 'NOT_VERIFIED',
        enabled: false,
        ownerUserId: actor.userId,
        credentialHint: 'write-only',
        callbackUrl: input.callbackUrl,
        scopes: input.scopes,
        webhookStatus: 'NOT_CONFIGURED',
      },
      update: { callbackUrl: input.callbackUrl, scopes: input.scopes, verificationStatus: 'NOT_VERIFIED', enabled: false },
    });
    await audit(tx, actor, 'integration.configure', 'integration_configuration', row.id, { provider: input.provider, verificationStatus: 'NOT_VERIFIED' });
    return { id: row.id, provider: row.provider, verificationStatus: row.verificationStatus, enabled: row.enabled };
  });
}

export async function saveFeatureFlag(prisma: PrismaClient, actor: Actor, flagKey: string, enabled: boolean) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const row = await tx.featureFlag.upsert({
      where: { tenantId_flagKey: { tenantId: actor.tenantId, flagKey } },
      create: { tenantId: actor.tenantId, flagKey, enabled, updatedBy: actor.userId },
      update: { enabled, updatedBy: actor.userId },
    });
    await audit(tx, actor, 'feature_flag.update', 'feature_flag', row.id, { flagKey, enabled });
    return { flagKey: row.flagKey, enabled: row.enabled };
  });
}

export async function readFeatureFlag(prisma: PrismaClient, actor: Actor, flagKey: string) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const tenantFlag = await tx.featureFlag.findUnique({ where: { tenantId_flagKey: { tenantId: actor.tenantId, flagKey } } });
    if (tenantFlag) return tenantFlag.enabled;
    const platform = await tx.platformFeatureFlag.findUnique({ where: { flagKey } });
    return platform?.enabled ?? false;
  });
}

export async function savePreferences(prisma: PrismaClient, actor: Actor, input: {
  displayName: string;
  timeZone: string;
  dateFormat: string;
  timeFormat: string;
  language: string;
  emailOptIn: boolean;
}) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const row = await tx.userPreference.upsert({
      where: { tenantId_userId: { tenantId: actor.tenantId, userId: actor.userId } },
      create: { tenantId: actor.tenantId, userId: actor.userId, ...input },
      update: input,
    });
    await audit(tx, actor, 'preferences.update', 'user_preference', actor.userId, { timeZone: input.timeZone });
    return { displayName: row.displayName, timeZone: row.timeZone, language: row.language };
  });
}

export async function createIncident(prisma: PrismaClient, actor: Actor, input: { severity: string; title: string; source: string; component: string }) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const row = await tx.enterpriseIncident.create({
      data: {
        tenantId: actor.tenantId,
        severity: input.severity,
        status: 'OPEN',
        title: input.title,
        source: input.source,
        component: input.component,
        startedAt: new Date(),
        createdBy: actor.userId,
      },
    });
    await audit(tx, actor, 'incident.create', 'enterprise_incident', row.id, { severity: input.severity });
    return { id: row.id, status: row.status };
  });
}

export async function listIncidents(prisma: PrismaClient, actor: Actor) {
  return withTenant(prisma, actor.tenantId, async (tx) => {
    const rows = await tx.enterpriseIncident.findMany({ where: { tenantId: actor.tenantId }, orderBy: { startedAt: 'desc' }, take: 50 });
    return rows.map((row) => ({ id: row.id, severity: row.severity, status: row.status, title: row.title, component: row.component }));
  });
}

function publicPolicy(row: { mfaRequired: boolean; ssoOnly: boolean; timeZone: string; dateFormat: string; timeFormat: string }) {
  return { mfaRequired: row.mfaRequired, ssoOnly: row.ssoOnly, timeZone: row.timeZone, dateFormat: row.dateFormat, timeFormat: row.timeFormat };
}

function defaultPolicy() {
  return { mfaRequired: false, ssoOnly: false, timeZone: 'UTC', dateFormat: 'YYYY-MM-DD', timeFormat: '24h' };
}

async function audit(tx: Client, actor: Actor, action: string, entityType: string, entityId: string, payload: Prisma.InputJsonValue) {
  await tx.auditEvent.create({
    data: { tenantId: actor.tenantId, actorType: 'user', actorId: actor.userId, action, entityType, entityId, payload },
  });
}
