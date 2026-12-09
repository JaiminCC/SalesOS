import { Body, Controller, HttpCode, Inject, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { apiSuccess } from '@salesos/shared';
import { ApiException } from '../common/api.exception';
import { AppConfig } from '../config/app-config';
import { RedisService } from '../redis/redis.service';
import { SessionGuard, type AuthenticatedRequest } from './auth.guard';
import { OidcService } from './oidc.service';
import { writeSessionCookie } from './session-cookie';

class StartDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  organizationSlug!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(40)
  providerKey!: string;
}

class CallbackDto {
  @IsString()
  @MinLength(20)
  @MaxLength(200)
  state!: string;

  @IsString()
  @MinLength(20)
  @MaxLength(4000)
  idToken!: string;

  @IsString()
  @MinLength(20)
  @MaxLength(200)
  nonce!: string;
}

class LinkDto {
  @IsString()
  @MinLength(16)
  @MaxLength(80)
  providerId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  subject!: string;
}

@Controller('auth/oidc')
export class OidcController {
  constructor(
    @Inject(OidcService) private readonly oidc: OidcService,
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(AppConfig) private readonly config: AppConfig,
  ) {}

  @Post('start')
  @HttpCode(200)
  async start(@Body() body: StartDto, @Req() request: AuthenticatedRequest) {
    await this.limit(`oidc-start:${body.organizationSlug}`);
    return apiSuccess(await this.oidc.start(body.organizationSlug, body.providerKey), request.requestId);
  }

  @Post('callback')
  @HttpCode(200)
  async callback(@Body() body: CallbackDto, @Req() request: AuthenticatedRequest, @Res({ passthrough: true }) response: Response) {
    await this.limit(`oidc-callback:${body.state}`);
    const result = await this.oidc.callback(body.state, body.idToken, body.nonce, {
      requestId: request.requestId,
      ip: request.ip ?? 'unknown',
      userAgent: request.header('user-agent'),
    });
    if (result.status === 'AUTHENTICATED') {
      response.setHeader('Set-Cookie', writeSessionCookie(result.token, false, this.config.env.NODE_ENV === 'production'));
      return apiSuccess({
        status: result.status,
        user: { id: result.session.userId, email: result.session.email, displayName: result.session.displayName },
        organizationId: result.session.tenantId,
      }, request.requestId);
    }
    if (result.status === 'MFA_REQUIRED') {
      return apiSuccess({ status: result.status, challengeToken: result.challengeToken }, request.requestId);
    }
    return apiSuccess({ status: result.status, providerId: result.providerId }, request.requestId);
  }

  @Post('link')
  @UseGuards(SessionGuard)
  @HttpCode(200)
  async link(@Body() body: LinkDto, @Req() request: AuthenticatedRequest) {
    return apiSuccess(await this.oidc.link(request.auth!, body.providerId, body.subject), request.requestId);
  }

  private async limit(bucket: string): Promise<void> {
    const decision = await this.redis.consumeSecurity(bucket, 20, 900);
    if (decision === 'UNAVAILABLE') throw new ApiException(503, 'RATE_LIMIT_UNAVAILABLE', 'Try again when the limiter is available');
    if (decision === 'LIMITED') throw new ApiException(429, 'RATE_LIMITED', 'Too many attempts');
  }
}
