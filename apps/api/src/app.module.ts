import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { AppConfig } from './config/app-config';
import { RequestContextMiddleware } from './common/request-context';
import { DatabaseService } from './database/database.service';
import { HealthController, HealthProbeController } from './health/health.controller';
import { HealthService } from './health/health.service';
import { CsrfMiddleware } from './identity/csrf.middleware';
import { AuthController } from './identity/auth.controller';
import { IdentityDatabase } from './identity/identity-database.service';
import { IdentityService } from './identity/identity.service';
import { MfaController } from './identity/mfa.controller';
import { MfaService } from './identity/mfa.service';
import { OidcController } from './identity/oidc.controller';
import { OidcService } from './identity/oidc.service';
import { EnterpriseController } from './enterprise/enterprise.controller';
import { EnterpriseService } from './enterprise/enterprise.service';
import { OrganizationsController } from './identity/organizations.controller';
import { JobsController } from './jobs/jobs.controller';
import { AgentsController } from './agents/agents.controller';
import { AgentsService } from './agents/agents.service';
import { CampaignController } from './campaigns/campaign.controller';
import { CampaignService } from './campaigns/campaign.service';
import { WhatsAppController, WhatsAppWebhookController } from './whatsapp/whatsapp.controller';
import { WhatsAppService } from './whatsapp/whatsapp.service';
import { CalendarController } from './calendar/calendar.controller';
import { AnalyticsController } from './analytics/analytics.controller';
import { WorkflowsController } from './workflows/workflows.controller';
import { CalendarService } from './calendar/calendar.service';
import { AnalyticsService } from './analytics/analytics.service';
import { WorkflowsService } from './workflows/workflows.service';
import { CrmController } from './crm/crm.controller';
import { CrmService } from './crm/crm.service';
import { MailboxController, MailboxOauthController } from './mailbox/mailbox.controller';
import { MailboxConnectionService, MailboxHealthService, MailboxMessageService, MailboxSendService, MailboxSyncService, MailboxWebhookService } from './mailbox/mailbox.service';
import { ManagementController } from './management/management.controller';
import { NavigationController } from './navigation/navigation.controller';
import { NavigationService } from './navigation/navigation.service';
import { ProductDefaultsController, ProductsController } from './products/products.controller';
import { ProductsService } from './products/products.service';
import { JobsService } from './jobs/jobs.service';
import { FoundationQueue } from './jobs/queue.provider';
import { RedisService } from './redis/redis.service';

@Module({
  controllers: [HealthProbeController, HealthController, JobsController, AuthController, MfaController, OidcController, OrganizationsController, ProductsController, ProductDefaultsController, NavigationController, ManagementController, AgentsController, CrmController, MailboxController, MailboxOauthController, CampaignController, WhatsAppController, WhatsAppWebhookController, CalendarController, WorkflowsController, AnalyticsController, EnterpriseController],
  providers: [AppConfig, DatabaseService, RedisService, HealthService, FoundationQueue, JobsService, IdentityDatabase, IdentityService, MfaService, OidcService, EnterpriseService, CsrfMiddleware, ProductsService, NavigationService, AgentsService, CrmService, MailboxConnectionService, MailboxSyncService, MailboxMessageService, MailboxSendService, MailboxWebhookService, MailboxHealthService, CampaignService, WhatsAppService, CalendarService, WorkflowsService, AnalyticsService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(RequestContextMiddleware, CsrfMiddleware)
      .forRoutes({ path: '{*path}', method: RequestMethod.ALL });
  }
}
