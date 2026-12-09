export const PLAN_CODES = ['FREE_TRIAL', 'STARTER', 'GROWTH', 'BUSINESS', 'ENTERPRISE'] as const;

export const FEATURE_KEYS = [
  'crm.leads',
  'campaigns.create',
  'agents.execute',
  'analytics.reports',
  'analytics.schedules',
  'analytics.exports',
  'enterprise.sso',
  'enterprise.mfa',
] as const;

export type PlanCode = (typeof PLAN_CODES)[number];
export type FeatureKey = (typeof FEATURE_KEYS)[number];

export function externalActionAuthorized(input: {
  flag: boolean;
  providerVerified: boolean;
  operationalApproval: boolean;
  liveMode: boolean;
}): boolean {
  return input.flag && input.providerVerified && input.operationalApproval && input.liveMode;
}

export function validateOidcDiscovery(document: unknown, expectedIssuer: string): { ok: true } | { ok: false; reason: string } {
  if (!document || typeof document !== 'object') return { ok: false, reason: 'discovery must be an object' };
  const record = document as Record<string, unknown>;
  const issuer = record.issuer;
  const authorization = record.authorization_endpoint;
  const token = record.token_endpoint;
  const jwks = record.jwks_uri;
  const responseTypes = record.response_types_supported;
  if (issuer !== expectedIssuer) return { ok: false, reason: 'issuer does not match the configured issuer' };
  for (const endpoint of [authorization, token, jwks]) {
    if (typeof endpoint !== 'string' || !isHttpsEndpoint(endpoint)) return { ok: false, reason: 'discovery endpoints must be https URLs' };
  }
  if (!Array.isArray(responseTypes) || !responseTypes.includes('code')) return { ok: false, reason: 'authorization code response is required' };
  return { ok: true };
}

export function allowedRedirectUri(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.username || url.password || url.hash) return false;
    if (url.protocol === 'https:') return true;
    return url.protocol === 'http:' && (url.hostname === '127.0.0.1' || url.hostname === 'localhost');
  } catch {
    return false;
  }
}

function isHttpsEndpoint(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}
