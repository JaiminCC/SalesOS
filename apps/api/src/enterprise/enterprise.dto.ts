import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';

export class PolicyDto {
  @IsBoolean()
  mfaRequired!: boolean;

  @IsBoolean()
  ssoOnly!: boolean;

  @IsString()
  @MaxLength(80)
  timeZone!: string;

  @IsString()
  @MaxLength(32)
  dateFormat!: string;

  @IsString()
  @MaxLength(16)
  timeFormat!: string;
}

export class OidcProviderDto {
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  providerKey!: string;

  @IsIn(['LOCAL_TEST', 'ENTRA', 'GOOGLE', 'GENERIC'])
  kind!: 'LOCAL_TEST' | 'ENTRA' | 'GOOGLE' | 'GENERIC';

  @IsString()
  @MaxLength(80)
  displayName!: string;

  @IsString()
  @MaxLength(200)
  issuer!: string;

  @IsString()
  @MaxLength(200)
  clientId!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(200)
  clientSecret!: string;

  @IsString()
  @MaxLength(300)
  redirectUri!: string;

  @IsObject()
  discovery!: Record<string, unknown>;
}

export class PlanAssignDto {
  @IsString()
  @MaxLength(40)
  planCode!: string;
}

export class FeatureDto {
  @IsString()
  @MaxLength(80)
  featureKey!: string;
}

export class UsageDto {
  @IsString()
  @MaxLength(80)
  dimension!: string;

  @IsString()
  @MaxLength(120)
  sourceEventId!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  amount?: number;
}

export class BillingAccountDto {
  @IsString()
  @MaxLength(80)
  contactName!: string;

  @IsString()
  @MaxLength(200)
  email!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(3)
  currency!: string;

  @IsObject()
  address!: Record<string, string>;

  @IsObject()
  taxProfile!: Record<string, string>;
}

export class InvoiceDraftDto {
  @IsString()
  @MaxLength(160)
  description!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  quantity!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  unitMinor!: number;

  @IsString()
  @MinLength(3)
  @MaxLength(3)
  currency!: string;
}

export class InvoiceIdDto {
  @IsUUID()
  invoiceId!: string;
}

export class SandboxPaymentDto extends InvoiceIdDto {
  @IsString()
  @MaxLength(80)
  providerEventId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  amountMinor!: number;

  @IsString()
  @MinLength(3)
  @MaxLength(3)
  currency!: string;

  @IsString()
  @MaxLength(40)
  claimedStatus!: string;

  @IsString()
  @MaxLength(128)
  signature!: string;
}

export class IntegrationDto {
  @IsString()
  @MaxLength(40)
  provider!: string;

  @IsString()
  @MaxLength(300)
  callbackUrl!: string;

  @IsArray()
  @IsString({ each: true })
  scopes!: string[];
}

export class PreferenceDto {
  @IsString()
  @MaxLength(80)
  displayName!: string;

  @IsString()
  @MaxLength(80)
  timeZone!: string;

  @IsString()
  @MaxLength(32)
  dateFormat!: string;

  @IsString()
  @MaxLength(16)
  timeFormat!: string;

  @IsString()
  @MaxLength(16)
  language!: string;

  @IsBoolean()
  emailOptIn!: boolean;
}

export class FlagDto {
  @IsString()
  @MaxLength(80)
  flagKey!: string;

  @IsBoolean()
  enabled!: boolean;
}

export class IncidentDto {
  @IsIn(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])
  severity!: string;

  @IsString()
  @MaxLength(160)
  title!: string;

  @IsString()
  @MaxLength(40)
  source!: string;

  @IsString()
  @MaxLength(40)
  component!: string;
}

export class MembershipStatusDto {
  @IsUUID()
  userId!: string;

  @IsIn(['ACTIVE', 'SUSPENDED'])
  status!: 'ACTIVE' | 'SUSPENDED';
}
