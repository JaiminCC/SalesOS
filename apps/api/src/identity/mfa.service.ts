import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { decodeEncryptionKey, decryptField, encryptField, generateTotpSecret, otpauthUri, verifyTotp } from '@salesos/database';
import { ApiException } from '../common/api.exception';
import { AppConfig } from '../config/app-config';
import { IdentityDatabase } from './identity-database.service';
import { IdentityService } from './identity.service';
import { verifyPassword } from './passwords';

@Injectable()
export class MfaService {
  private readonly key: Buffer;

  constructor(
    @Inject(IdentityDatabase) private readonly database: IdentityDatabase,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(AppConfig) config: AppConfig,
  ) {
    this.key = decodeEncryptionKey(config.env.DATA_ENCRYPTION_KEY);
  }

  async enroll(userId: string, accountLabel: string) {
    const secret = generateTotpSecret();
    await this.database.prisma.mfaFactor.updateMany({
      where: { userId, verifiedAt: null, disabledAt: null },
      data: { disabledAt: new Date() },
    });
    await this.database.prisma.mfaFactor.create({
      data: { userId, secretCiphertext: new Uint8Array(encryptField(secret.toString('base64url'), this.key)) },
    });
    return { setupKey: secret.toString('base64url'), otpauthUri: otpauthUri(secret, accountLabel) };
  }

  async confirm(userId: string, code: string, requestId: string) {
    const factor = await this.database.prisma.mfaFactor.findFirst({
      where: { userId, verifiedAt: null, disabledAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!factor) throw new ApiException(404, 'MFA_ENROLLMENT_MISSING', 'Start enrollment before confirming');
    const secret = Buffer.from(decryptField(Buffer.from(factor.secretCiphertext), this.key), 'base64url');
    const verdict = verifyTotp(secret, code, factor.lastAcceptedStep);
    if (!verdict.ok) throw new ApiException(401, 'MFA_INVALID', 'That authenticator code was not accepted');
    const codes = Array.from({ length: 8 }, () => randomBytes(6).toString('hex'));
    await this.database.prisma.recoveryCode.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } });
    await this.database.prisma.recoveryCode.createMany({
      data: codes.map((value) => ({ userId, codeHash: hash(value) })),
    });
    await this.database.prisma.mfaFactor.update({
      where: { id: factor.id },
      data: { verifiedAt: new Date(), lastAcceptedStep: verdict.step },
    });
    await this.database.prisma.securityEvent.create({
      data: { actorId: userId, action: 'auth.mfa_enroll', result: 'accepted', requestId, metadata: {} },
    });
    return { recoveryCodes: codes };
  }

  async verify(challengeToken: string, code: string, request: { requestId: string; ip: string; userAgent?: string }) {
    const challenge = await this.challenge(challengeToken);
    const factor = await this.database.prisma.mfaFactor.findFirst({
      where: { userId: challenge.userId, verifiedAt: { not: null }, disabledAt: null },
    });
    if (!factor) throw new ApiException(401, 'MFA_INVALID', 'Authenticator verification is not available');
    const secret = Buffer.from(decryptField(Buffer.from(factor.secretCiphertext), this.key), 'base64url');
    const verdict = verifyTotp(secret, code, factor.lastAcceptedStep);
    if (!verdict.ok) {
      await this.database.prisma.mfaChallenge.update({ where: { id: challenge.id }, data: { attempts: { increment: 1 } } });
      throw new ApiException(401, 'MFA_INVALID', 'That authenticator code was not accepted');
    }
    await this.database.prisma.mfaFactor.update({ where: { id: factor.id }, data: { lastAcceptedStep: verdict.step } });
    await this.database.prisma.mfaChallenge.update({ where: { id: challenge.id }, data: { usedAt: new Date() } });
    return this.identity.openSession(challenge.userId, request);
  }

  async recover(challengeToken: string, recoveryCode: string, request: { requestId: string; ip: string; userAgent?: string }) {
    const challenge = await this.challenge(challengeToken);
    const row = await this.database.prisma.recoveryCode.findFirst({
      where: { userId: challenge.userId, codeHash: hash(recoveryCode), usedAt: null },
    });
    if (!row) throw new ApiException(401, 'RECOVERY_CODE_INVALID', 'That recovery code was not accepted');
    await this.database.prisma.recoveryCode.update({ where: { id: row.id }, data: { usedAt: new Date() } });
    await this.database.prisma.mfaChallenge.update({ where: { id: challenge.id }, data: { usedAt: new Date() } });
    await this.database.prisma.securityEvent.create({
      data: { actorId: challenge.userId, action: 'auth.mfa_recovery', result: 'accepted', requestId: request.requestId, metadata: {} },
    });
    return this.identity.openSession(challenge.userId, request);
  }

  async disable(userId: string, password: string, code: string, requestId: string) {
    const user = await this.database.prisma.user.findUnique({ where: { id: userId } });
    if (!user?.passwordHash || !(await verifyPassword(user.passwordHash, password))) {
      throw new ApiException(401, 'INVALID_CREDENTIALS', 'Password confirmation failed');
    }
    const factor = await this.database.prisma.mfaFactor.findFirst({
      where: { userId, verifiedAt: { not: null }, disabledAt: null },
    });
    if (!factor) throw new ApiException(404, 'MFA_NOT_ENABLED', 'MFA is not enabled');
    const secret = Buffer.from(decryptField(Buffer.from(factor.secretCiphertext), this.key), 'base64url');
    const verdict = verifyTotp(secret, code, factor.lastAcceptedStep);
    if (!verdict.ok) throw new ApiException(401, 'MFA_INVALID', 'That authenticator code was not accepted');
    await this.database.prisma.mfaFactor.update({ where: { id: factor.id }, data: { disabledAt: new Date(), lastAcceptedStep: verdict.step } });
    await this.database.prisma.securityEvent.create({
      data: { actorId: userId, action: 'auth.mfa_disable', result: 'accepted', requestId, metadata: {} },
    });
  }

  private async challenge(token: string) {
    const row = await this.database.prisma.mfaChallenge.findUnique({ where: { tokenHash: hash(token) } });
    if (!row || row.usedAt || row.expiresAt.getTime() < Date.now() || row.attempts >= 5) {
      throw new ApiException(401, 'MFA_CHALLENGE_INVALID', 'The MFA challenge is no longer valid');
    }
    return row;
  }
}

function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
