import { Body, Controller, HttpCode, Inject, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { apiSuccess } from '@salesos/shared';
import { ApiException } from '../common/api.exception';
import { AppConfig } from '../config/app-config';
import { RedisService } from '../redis/redis.service';
import { SessionGuard, type AuthenticatedRequest } from './auth.guard';
import { MfaService } from './mfa.service';
import { writeSessionCookie } from './session-cookie';

class CodeDto {
  @IsString()
  @MinLength(6)
  @MaxLength(12)
  code!: string;
}

class ChallengeDto extends CodeDto {
  @IsString()
  @MinLength(20)
  @MaxLength(200)
  challengeToken!: string;
}

class RecoveryDto {
  @IsString()
  @MinLength(8)
  @MaxLength(64)
  recoveryCode!: string;

  @IsString()
  @MinLength(20)
  @MaxLength(200)
  challengeToken!: string;
}

class DisableDto {
  @IsString()
  @MinLength(12)
  @MaxLength(200)
  password!: string;

  @IsString()
  @MinLength(6)
  @MaxLength(12)
  code!: string;
}

@Controller('auth/mfa')
export class MfaController {
  constructor(
    @Inject(MfaService) private readonly mfa: MfaService,
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(AppConfig) private readonly config: AppConfig,
  ) {}

  @Post('enroll')
  @UseGuards(SessionGuard)
  @HttpCode(200)
  async enroll(@Req() request: AuthenticatedRequest) {
    const data = await this.mfa.enroll(request.auth!.userId, request.auth!.email);
    return apiSuccess(data, request.requestId);
  }

  @Post('confirm')
  @UseGuards(SessionGuard)
  @HttpCode(200)
  async confirm(@Body() body: CodeDto, @Req() request: AuthenticatedRequest) {
    await this.limit(`mfa:${request.auth!.userId}`);
    return apiSuccess(await this.mfa.confirm(request.auth!.userId, body.code, request.requestId), request.requestId);
  }

  @Post('verify')
  @HttpCode(200)
  async verify(@Body() body: ChallengeDto, @Req() request: AuthenticatedRequest, @Res({ passthrough: true }) response: Response) {
    await this.limit(`mfa-verify:${body.challengeToken}`);
    const result = await this.mfa.verify(body.challengeToken, body.code, this.meta(request));
    response.setHeader('Set-Cookie', writeSessionCookie(result.token, false, this.config.env.NODE_ENV === 'production'));
    return apiSuccess(publicSession(result.session), request.requestId);
  }

  @Post('recover')
  @HttpCode(200)
  async recover(@Body() body: RecoveryDto, @Req() request: AuthenticatedRequest, @Res({ passthrough: true }) response: Response) {
    await this.limit(`mfa-recover:${body.challengeToken}`);
    const result = await this.mfa.recover(body.challengeToken, body.recoveryCode, this.meta(request));
    response.setHeader('Set-Cookie', writeSessionCookie(result.token, false, this.config.env.NODE_ENV === 'production'));
    return apiSuccess(publicSession(result.session), request.requestId);
  }

  @Post('disable')
  @UseGuards(SessionGuard)
  @HttpCode(204)
  async disable(@Body() body: DisableDto, @Req() request: AuthenticatedRequest) {
    await this.limit(`mfa-disable:${request.auth!.userId}`);
    await this.mfa.disable(request.auth!.userId, body.password, body.code, request.requestId);
  }

  private meta(request: AuthenticatedRequest) {
    return { requestId: request.requestId, ip: request.ip ?? 'unknown', userAgent: request.header('user-agent') };
  }

  private async limit(bucket: string): Promise<void> {
    const decision = await this.redis.consumeSecurity(bucket, 8, 900);
    if (decision === 'UNAVAILABLE') throw new ApiException(503, 'RATE_LIMIT_UNAVAILABLE', 'Try again when the limiter is available');
    if (decision === 'LIMITED') throw new ApiException(429, 'RATE_LIMITED', 'Too many attempts');
  }
}

function publicSession(session: { userId: string; sessionId: string; email: string; displayName: string; tenantId: string | null; permissions: string[]; roles: string[] }) {
  return {
    user: { id: session.userId, email: session.email, displayName: session.displayName },
    organizationId: session.tenantId,
    roles: session.roles,
    permissions: session.permissions,
    sessionId: session.sessionId,
  };
}
