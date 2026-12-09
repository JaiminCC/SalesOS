import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { Prisma, decodeEncryptionKey, decryptField, verifyLocalOidc } from '@salesos/database';
import { findOidcLink } from '@salesos/database';
import { ApiException } from '../common/api.exception';
import { AppConfig } from '../config/app-config';
import { DatabaseService } from '../database/database.service';
import { IdentityDatabase } from './identity-database.service';
import { IdentityService, type SessionContext } from './identity.service';

@Injectable()
export class OidcService {
  private readonly key: Buffer;

  constructor(
    @Inject(IdentityDatabase) private readonly identityDb: IdentityDatabase,
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(AppConfig) private readonly config: AppConfig,
  ) {
    this.key = decodeEncryptionKey(config.env.DATA_ENCRYPTION_KEY);
  }

  async start(organizationSlug: string, providerKey: string) {
    if (this.config.env.NODE_ENV === 'production') {
      throw new ApiException(403, 'LOCAL_TEST_PROVIDER_REFUSED', 'Local test SSO is refused in production');
    }
    const state = randomBytes(32).toString('base64url');
    const nonce = randomBytes(32).toString('base64url');
    const expires = new Date(Date.now() + 10 * 60 * 1000);
    const rows = await this.identityDb.prisma.$queryRaw<Array<{ organization_id: string; provider_id: string; issuer: string; client_id: string; redirect_uri: string }>>`
      SELECT * FROM public.begin_oidc_login(${organizationSlug}, ${providerKey}, ${hash(state)}, ${hash(nonce)}, ${expires})`;
    const row = rows[0];
    if (!row?.redirect_uri) throw new ApiException(404, 'SSO_PROVIDER_UNAVAILABLE', 'That SSO provider is not enabled');
    return { state, nonce, issuer: row.issuer, clientId: row.client_id, redirectUri: row.redirect_uri };
  }

  async callback(state: string, idToken: string, nonce: string, request: { requestId: string; ip: string; userAgent?: string }) {
    const rows = await this.identityDb.prisma.$queryRaw<Array<{
      organization_id: string; provider_id: string; issuer: string; client_id: string; secret_ciphertext: Buffer; nonce_hash: string; status: string;
    }>>`SELECT * FROM public.oidc_verification_material(${hash(state)})`;
    const material = rows[0];
    if (!material || material.nonce_hash !== hash(nonce) || material.status !== 'ENABLED') {
      throw new ApiException(401, 'OIDC_STATE_INVALID', 'The SSO response could not be verified');
    }
    let claims;
    try {
      claims = verifyLocalOidc(idToken, decryptField(Buffer.from(material.secret_ciphertext), this.key), {
        issuer: material.issuer,
        audience: material.client_id,
        nonce,
      });
    } catch (error) {
      const code = error instanceof Error ? error.message : 'OIDC_REJECTED';
      throw new ApiException(401, code, 'The SSO token was rejected');
    }
    await this.identityDb.prisma.$executeRaw`SELECT public.consume_oidc_login(${hash(state)})`;
    const subjectHash = hash(claims.sub);
    const link = await findOidcLink(this.database.prisma, material.organization_id, material.provider_id, subjectHash);
    if (!link) return { status: 'LINK_REQUIRED' as const, providerId: material.provider_id, subjectHash };
    const memberships = await this.identityDb.prisma.$queryRaw<Array<{ membership_status: string; tenant_status: string }>>`
      SELECT membership_status, tenant_status FROM public.list_user_memberships(${link.userId}::uuid)
      WHERE tenant_id = ${material.organization_id}::uuid`;
    const allowed = memberships.some((row) => row.membership_status === 'ACTIVE' && row.tenant_status === 'ACTIVE');
    if (!allowed) throw new ApiException(403, 'MEMBERSHIP_BLOCKED', 'This membership cannot sign in');
    const challengeToken = await this.identity.mfaChallengeForVerifiedFactor(link.userId, request.requestId);
    if (challengeToken) return { status: 'MFA_REQUIRED' as const, challengeToken };
    const session = await this.identity.openSession(link.userId, request);
    return { status: 'AUTHENTICATED' as const, token: session.token, session: session.session };
  }

  async link(actor: SessionContext, providerId: string, subject: string) {
    if (!actor.tenantId) throw new ApiException(409, 'ORGANIZATION_REQUIRED', 'Choose an organization first');
    const { linkOidcSubject } = await import('@salesos/database');
    try {
      return await linkOidcSubject(this.database.prisma, { tenantId: actor.tenantId, userId: actor.userId }, providerId, hash(subject));
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ApiException(409, 'SSO_LINK_CONFLICT', 'That SSO subject is already linked');
      }
      throw error;
    }
  }
}

function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
