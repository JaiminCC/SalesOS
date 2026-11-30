import { IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { WORKFLOW_AGENTS, WORKFLOW_TEMPLATES } from '@salesos/shared';

export class WorkflowValidateDto {
  @IsString()
  @MaxLength(80)
  tool!: string;
}

export class WorkflowCreateDto {
  @IsString()
  @MaxLength(120)
  name!: string;

  @IsIn(WORKFLOW_TEMPLATES)
  template!: (typeof WORKFLOW_TEMPLATES)[number];

  @IsOptional()
  @IsUUID()
  productId?: string;
}

export class WorkflowIdDto {
  @IsUUID()
  id!: string;
}

export class WorkflowStartDto {
  @IsUUID()
  definitionId!: string;

  @IsString()
  @MaxLength(500)
  goal!: string;

  @IsOptional()
  @IsUUID()
  productId?: string;

  @IsOptional()
  @IsIn(['AUTHENTIC', 'LABELED_FIXTURE'])
  evidenceMode?: 'AUTHENTIC' | 'LABELED_FIXTURE';

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(16)
  maxSteps?: number;
}

export class WorkflowStepDto {
  @IsUUID()
  runId!: string;

  @IsString()
  @MaxLength(80)
  stepKey!: string;

  @IsOptional()
  @IsIn(['APPROVED', 'REJECTED'])
  decision?: 'APPROVED' | 'REJECTED';
}

export class WorkflowPolicyDto {
  @IsInt()
  @Min(1)
  @Max(16)
  maxSteps!: number;

  @IsInt()
  @Min(0)
  @Max(20)
  maxModelCalls!: number;

  @IsString()
  @MaxLength(80)
  timeZone!: string;

  @IsArray()
  @IsString({ each: true })
  enabledAgents!: string[];
}

export class WorkflowDraftDto {
  @IsUUID()
  id!: string;

  @IsInt()
  @Min(1)
  revision!: number;

  @IsString()
  @MaxLength(50000)
  graphJson!: string;

  @IsInt()
  @Min(1)
  @Max(16)
  maxSteps!: number;
}

export class WorkflowNameDto {
  @IsString()
  @MaxLength(120)
  name!: string;
}

export class WorkflowAgentDto {
  @IsIn(WORKFLOW_AGENTS)
  agentType!: (typeof WORKFLOW_AGENTS)[number];
}

export class WorkflowPlanDto {
  @IsString()
  @MaxLength(120)
  name!: string;

  @IsString()
  @MaxLength(20000)
  raw!: string;

  @IsString()
  @MaxLength(80)
  provider!: string;

  @IsString()
  @MaxLength(80)
  model!: string;

  @IsInt()
  @Min(0)
  inputTokens!: number;

  @IsInt()
  @Min(0)
  outputTokens!: number;

  @IsOptional()
  @IsUUID()
  productId?: string;
}
