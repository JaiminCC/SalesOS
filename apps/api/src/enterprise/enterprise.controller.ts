import { Body, Controller, HttpCode, Inject, Post, Req, UseGuards } from '@nestjs/common';
import { apiSuccess } from '@salesos/shared';
import { PermissionGuard, SessionGuard, type AuthenticatedRequest } from '../identity/auth.guard';
import { RequirePermissions } from '../identity/require-permissions';
import { BillingAccountDto, FeatureDto, FlagDto, IncidentDto, IntegrationDto, InvoiceDraftDto, InvoiceIdDto, MembershipStatusDto, OidcProviderDto, PlanAssignDto, PolicyDto, PreferenceDto, SandboxPaymentDto, UsageDto } from './enterprise.dto';
import { EnterpriseService } from './enterprise.service';

@Controller('management/enterprise')
@UseGuards(SessionGuard, PermissionGuard)
export class EnterpriseController {
  constructor(@Inject(EnterpriseService) private readonly enterprise: EnterpriseService) {}

  @Post('overview')
  @RequirePermissions('enterprise.security.read')
  @HttpCode(200)
  overview(@Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.overview(request.auth!), request.requestId);
  }

  @Post('policy')
  @RequirePermissions('enterprise.security.read')
  @HttpCode(200)
  policy(@Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.policy(request.auth!), request.requestId);
  }

  @Post('policy/save')
  @RequirePermissions('enterprise.security.manage')
  @HttpCode(200)
  savePolicy(@Body() body: PolicyDto, @Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.savePolicy(request.auth!, body), request.requestId);
  }

  @Post('sessions')
  @RequirePermissions('enterprise.security.read')
  @HttpCode(200)
  sessions(@Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.sessions(request.auth!), request.requestId);
  }

  @Post('events')
  @RequirePermissions('enterprise.security.read')
  @HttpCode(200)
  events(@Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.events(request.auth!), request.requestId);
  }

  @Post('audit')
  @RequirePermissions('audit.read')
  @HttpCode(200)
  audit(@Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.audit(request.auth!), request.requestId);
  }

  @Post('oidc')
  @RequirePermissions('enterprise.security.read')
  @HttpCode(200)
  providers(@Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.providers(request.auth!), request.requestId);
  }

  @Post('oidc/save')
  @RequirePermissions('enterprise.security.manage')
  @HttpCode(200)
  saveProvider(@Body() body: OidcProviderDto, @Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.saveProvider(request.auth!, body), request.requestId);
  }

  @Post('plans')
  @RequirePermissions('enterprise.billing.read')
  @HttpCode(200)
  plans(@Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.plans(), request.requestId);
  }

  @Post('subscription/assign')
  @RequirePermissions('enterprise.billing.manage')
  @HttpCode(200)
  assign(@Body() body: PlanAssignDto, @Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.assign(request.auth!, body.planCode), request.requestId);
  }

  @Post('entitlements/assert')
  @RequirePermissions('enterprise.billing.read')
  @HttpCode(200)
  assert(@Body() body: FeatureDto, @Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.assert(request.auth!, body.featureKey), request.requestId);
  }

  @Post('usage/reserve')
  @RequirePermissions('enterprise.billing.manage')
  @HttpCode(200)
  reserve(@Body() body: UsageDto, @Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.reserve(request.auth!, body.dimension, body.sourceEventId, body.amount ?? 1), request.requestId);
  }

  @Post('usage/complete')
  @RequirePermissions('enterprise.billing.manage')
  @HttpCode(200)
  complete(@Body() body: UsageDto, @Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.complete(request.auth!, body.dimension, body.sourceEventId), request.requestId);
  }

  @Post('usage')
  @RequirePermissions('enterprise.billing.read')
  @HttpCode(200)
  usage(@Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.usage(request.auth!), request.requestId);
  }

  @Post('billing')
  @RequirePermissions('enterprise.billing.read')
  @HttpCode(200)
  billing(@Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.billing(request.auth!), request.requestId);
  }

  @Post('billing/account')
  @RequirePermissions('enterprise.billing.manage')
  @HttpCode(200)
  account(@Body() body: BillingAccountDto, @Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.billingAccount(request.auth!, body), request.requestId);
  }

  @Post('billing/invoices')
  @RequirePermissions('enterprise.billing.manage')
  @HttpCode(201)
  invoice(@Body() body: InvoiceDraftDto, @Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.draftInvoice(request.auth!, body), request.requestId);
  }

  @Post('billing/invoices/issue')
  @RequirePermissions('enterprise.billing.manage')
  @HttpCode(200)
  issue(@Body() body: InvoiceIdDto, @Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.issue(request.auth!, body.invoiceId), request.requestId);
  }

  @Post('billing/sandbox')
  @RequirePermissions('enterprise.billing.manage')
  @HttpCode(200)
  sandbox(@Body() body: SandboxPaymentDto, @Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.sandboxPayment(request.auth!, body), request.requestId);
  }

  @Post('integrations')
  @RequirePermissions('enterprise.integrations.manage')
  @HttpCode(200)
  integrations(@Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.integrations(request.auth!), request.requestId);
  }

  @Post('integrations/save')
  @RequirePermissions('enterprise.integrations.manage')
  @HttpCode(200)
  saveIntegration(@Body() body: IntegrationDto, @Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.saveIntegration(request.auth!, body), request.requestId);
  }

  @Post('preferences')
  @RequirePermissions('enterprise.security.read')
  @HttpCode(200)
  preferences(@Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.preferences(request.auth!), request.requestId);
  }

  @Post('preferences/save')
  @HttpCode(200)
  savePreferences(@Body() body: PreferenceDto, @Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.savePreferences(request.auth!, body), request.requestId);
  }

  @Post('flags')
  @RequirePermissions('enterprise.security.manage')
  @HttpCode(200)
  flag(@Body() body: FlagDto, @Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.saveFlag(request.auth!, body.flagKey, body.enabled), request.requestId);
  }

  @Post('incidents')
  @RequirePermissions('enterprise.operations.read')
  @HttpCode(200)
  incidents(@Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.incidents(request.auth!), request.requestId);
  }

  @Post('incidents/open')
  @RequirePermissions('enterprise.operations.read')
  @HttpCode(201)
  openIncident(@Body() body: IncidentDto, @Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.openIncident(request.auth!, body), request.requestId);
  }

  @Post('operations')
  @RequirePermissions('enterprise.operations.read')
  @HttpCode(200)
  operations(@Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.operations(), request.requestId);
  }

  @Post('platform/tenants')
  @RequirePermissions('enterprise.operations.read')
  @HttpCode(200)
  platform(@Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.platformTenants(request.auth!), request.requestId);
  }

  @Post('members/status')
  @RequirePermissions('users.manage')
  @HttpCode(200)
  membership(@Body() body: MembershipStatusDto, @Req() request: AuthenticatedRequest) {
    return ok(this.enterprise.suspend(request.auth!, body.userId, body.status, request.requestId).then(() => ({ status: body.status })), request.requestId);
  }
}

function ok<T>(promise: Promise<T>, requestId: string) {
  return promise.then((data) => apiSuccess(data, requestId));
}
