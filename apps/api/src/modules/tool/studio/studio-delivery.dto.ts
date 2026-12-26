import { ApiProperty } from '@nestjs/swagger';
import {
  impactActions,
  trialOutcomes,
  signalKinds,
  type SignalKind,
  type StudioValues,
  type ImpactReason,
} from '@opencore/contracts';
import {
  ExtensionDependencyDto,
  ExtensionRangeDto,
  StudioFieldDto,
  StudioModuleDto,
  StudioPersonDto,
  ReviewPlanStageDto,
  StudioFeatureUpdateDto,
  PivotInputDto,
  PivotResultDto,
  PivotCellDto,
  SignalPageDto,
} from './studio.dto';

export class ImpactInputDto {
  @ApiProperty({ type: String, example: '1.1.0' }) engine!: string;
}
export class ImpactStepDto {
  @ApiProperty({ type: String }) code!: string;
  @ApiProperty({ type: Boolean }) enabled!: boolean;
  @ApiProperty({ type: Number }) pending!: number;
  @ApiProperty({ type: String, required: false }) publisher?: string;
  @ApiProperty({ type: String, required: false }) version?: string;
  @ApiProperty({ type: ExtensionRangeDto, required: false })
  engine?: ExtensionRangeDto;
  @ApiProperty({ type: ExtensionDependencyDto, isArray: true })
  requires!: ExtensionDependencyDto[];
  @ApiProperty({ enum: Object.keys(impactActions), isArray: true })
  issues!: ImpactReason[];
  @ApiProperty({ type: Boolean }) blocking!: boolean;
}
export class ImpactReportDto extends ImpactInputDto {
  @ApiProperty({ type: Number }) blocked!: number;
  @ApiProperty({ type: Number }) pending!: number;
  @ApiProperty({ type: ImpactStepDto, isArray: true }) steps!: ImpactStepDto[];
}
export class ProcurementInstallDto {
  @ApiProperty({ type: String, isArray: true, minItems: 1 })
  readRoles!: string[];
  @ApiProperty({ type: String, isArray: true, minItems: 1 })
  writeRoles!: string[];
  @ApiProperty({ type: String }) supplierReviewer!: string;
  @ApiProperty({ type: String }) purchaseReviewer!: string;
  @ApiProperty({ type: String }) financeReviewer!: string;
}
export class ProcurementResultDto {
  @ApiProperty({
    type: Boolean,
    description: 'False for an identical repeat installation.',
  })
  installed!: boolean;
  @ApiProperty({ type: StudioModuleDto, isArray: true })
  modules!: StudioModuleDto[];
}
export class TrialSampleDto {
  @ApiProperty({ type: String, maxLength: 80 }) label!: string;
  @ApiProperty({
    type: 'object',
    additionalProperties: {
      oneOf: [{ type: 'boolean' }, { type: 'number' }, { type: 'string' }],
    },
  })
  values!: StudioValues;
}
export class TrialInputDto extends StudioFeatureUpdateDto {
  @ApiProperty({ type: String }) applicantId!: string;
  @ApiProperty({
    type: TrialSampleDto,
    isArray: true,
    minItems: 1,
    maxItems: 30,
  })
  samples!: TrialSampleDto[];
}
export class TrialIssueDto {
  @ApiProperty({ type: String }) en!: string;
  @ApiProperty({ type: String }) zh!: string;
  @ApiProperty({ type: String }) path!: string;
}
export class TrialPathDto {
  @ApiProperty({ type: ReviewPlanStageDto, isArray: true })
  stages!: ReviewPlanStageDto[];
  @ApiProperty({ type: TrialIssueDto, required: false }) error?: TrialIssueDto;
}
export class TrialCaseDto {
  @ApiProperty({ type: String }) label!: string;
  @ApiProperty({ type: TrialPathDto }) current!: TrialPathDto;
  @ApiProperty({ type: TrialPathDto }) proposed!: TrialPathDto;
  @ApiProperty({ enum: [...trialOutcomes] })
  outcome!: (typeof trialOutcomes)[number];
}
export class TrialResultDto {
  @ApiProperty({ type: Number }) version!: number;
  @ApiProperty({ type: Number }) revision!: number;
  @ApiProperty({ type: TrialCaseDto, isArray: true }) cases!: TrialCaseDto[];
}
export class ArchiveQueryDto {
  @ApiProperty({ type: Number, minimum: 1, maximum: 1000000 }) page!: number;
  @ApiProperty({ type: Number, minimum: 1, maximum: 50 }) pageSize!: number;
}
export class ArchiveSummaryDto {
  @ApiProperty({ type: String }) id!: string;
  @ApiProperty({ type: String, example: '2026-06' }) month!: string;
  @ApiProperty({ type: String }) reportName!: string;
  @ApiProperty({ type: Number }) version!: number;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: PivotCellDto }) total!: PivotCellDto;
}
export class ArchiveViewDto extends ArchiveSummaryDto {
  @ApiProperty({ type: PivotInputDto }) input!: PivotInputDto;
  @ApiProperty({ type: StudioFieldDto, isArray: true })
  fields!: StudioFieldDto[];
  @ApiProperty({ type: PivotResultDto }) result!: PivotResultDto;
}
export class ArchivePageDto {
  @ApiProperty({ type: ArchiveSummaryDto, isArray: true })
  items!: ArchiveSummaryDto[];
  @ApiProperty({ type: Number }) total!: number;
}
export class SubscriptionPauseDto {
  @ApiProperty({ type: String }) userId!: string;
  @ApiProperty({ type: Number, description: 'Use 0 for a new grant.' })
  revision!: number;
}
export class StudioGrantDto extends SubscriptionPauseDto {
  @ApiProperty({ type: String, maxLength: 80 }) name!: string;
  @ApiProperty({ enum: [...signalKinds], isArray: true, minItems: 1 })
  events!: SignalKind[];
  @ApiProperty({
    type: String,
    format: 'date-time',
    example: '2027-12-31T15:59:59.000Z',
  })
  expiresAt!: string;
}
export class SubscriptionViewDto extends StudioGrantDto {
  @ApiProperty({ type: String }) moduleId!: string;
  @ApiProperty({ enum: ['active', 'expired', 'paused', 'unavailable'] })
  status!: 'active' | 'expired' | 'paused' | 'unavailable';
  @ApiProperty({ type: String }) cursor!: string;
}
export class SubscriptionCandidateDto extends StudioPersonDto {
  @ApiProperty({ type: String, isArray: true }) modules!: string[];
}
export class SubscriptionListDto {
  @ApiProperty({ type: SubscriptionViewDto, isArray: true })
  items!: SubscriptionViewDto[];
  @ApiProperty({ type: SubscriptionCandidateDto, isArray: true })
  candidates!: SubscriptionCandidateDto[];
}
export class SubscriptionReadDto {
  @ApiProperty({ type: Number, minimum: 1, maximum: 100 }) limit!: number;
}
export class SubscriptionPageDto extends SignalPageDto {
  @ApiProperty({ type: Number }) revision!: number;
}
export class SubscriptionConfirmDto {
  @ApiProperty({ type: Number }) revision!: number;
  @ApiProperty({ type: String }) cursor!: string;
}
