import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';

export class AnalyticsRangeDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  from!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  to!: string;

  @IsString()
  @MaxLength(80)
  timeZone!: string;
}

export class AnalyticsReportDto extends AnalyticsRangeDto {
  @IsString()
  @MaxLength(120)
  name!: string;

  @IsString({ each: true })
  metrics!: string[];

  @IsIn(['hour', 'day', 'week', 'month', 'quarter', 'year'])
  grain!: 'hour' | 'day' | 'week' | 'month' | 'quarter' | 'year';

  @IsOptional()
  @IsIn(['stage', 'source', 'currency', 'agent'])
  groupBy?: 'stage' | 'source' | 'currency' | 'agent';
}

export class AnalyticsReportIdDto {
  @IsUUID()
  reportId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  idempotencyKey?: string;
}

export class AnalyticsPageDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  page?: number;

  @IsOptional()
  @IsIn([10, 25, 50, 100])
  pageSize?: 10 | 25 | 50 | 100;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  search?: string;

  @IsOptional()
  @IsIn(['ACTIVE', 'ARCHIVED'])
  state?: 'ACTIVE' | 'ARCHIVED';

  @IsOptional()
  @IsIn(['name', 'updatedAt', 'state'])
  sortBy?: 'name' | 'updatedAt' | 'state';

  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortDirection?: 'asc' | 'desc';
}

export class AnalyticsScheduleDto {
  @IsUUID()
  reportId!: string;

  @IsIn(['DAILY', 'WEEKLY', 'MONTHLY'])
  cadence!: 'DAILY' | 'WEEKLY' | 'MONTHLY';

  @IsString()
  @MaxLength(80)
  timeZone!: string;

  @IsInt()
  @Min(0)
  @Max(23)
  localHour!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(6)
  weekday?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  monthDay?: number;

  @IsOptional()
  @IsBoolean()
  exportRequested?: boolean;
}

export class AnalyticsReportReviseDto extends AnalyticsReportDto {
  @IsUUID()
  reportId!: string;
}

export class AnalyticsScheduleRunDto {
  @IsUUID()
  scheduleId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  idempotencyKey?: string;
}

export class AnalyticsScheduleUpdateDto {
  @IsUUID()
  scheduleId!: string;

  @IsOptional()
  @IsIn(['ACTIVE', 'PAUSED', 'DISABLED', 'ARCHIVED'])
  status?: 'ACTIVE' | 'PAUSED' | 'DISABLED' | 'ARCHIVED';

  @IsOptional()
  @IsIn(['DAILY', 'WEEKLY', 'MONTHLY'])
  cadence?: 'DAILY' | 'WEEKLY' | 'MONTHLY';

  @IsOptional()
  @IsString()
  @MaxLength(80)
  timeZone?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  localHour?: number;
}

export class OpportunityDto {
  @IsString()
  @MaxLength(160)
  name!: string;

  @Matches(/^[A-Z]{3}$/)
  currency!: string;

  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  amountMinor!: number;

  @IsInt()
  @Min(0)
  @Max(10000)
  probabilityBps!: number;

  @IsOptional()
  @IsIn(['OPEN', 'QUALIFYING', 'MEETING', 'WON', 'LOST'])
  stage?: 'OPEN' | 'QUALIFYING' | 'MEETING' | 'WON' | 'LOST';
}
