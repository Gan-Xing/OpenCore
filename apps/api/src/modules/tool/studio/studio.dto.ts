import { ApiProperty } from '@nestjs/swagger';
import type { StudioValue, StudioValues } from '@opencore/contracts';

export class StudioFieldDto {
  @ApiProperty({ type: String })
  key!: string;
  @ApiProperty({ type: String })
  label!: string;
  @ApiProperty({
    enum: ['text', 'textarea', 'number', 'date', 'select', 'boolean'],
  })
  kind!: 'text' | 'textarea' | 'number' | 'date' | 'select' | 'boolean';
  @ApiProperty({ required: false, type: Boolean })
  required?: boolean;
  @ApiProperty({ required: false, type: Boolean })
  unique?: boolean;
  @ApiProperty({ required: false, type: String, isArray: true })
  options?: string[];
  @ApiProperty({ required: false, type: Number })
  min?: number;
  @ApiProperty({ required: false, type: Number })
  max?: number;
}

export class StudioConditionDto {
  @ApiProperty({ type: String })
  field!: string;
  @ApiProperty({ enum: ['eq', 'gt', 'gte', 'lt', 'lte'] })
  op!: 'eq' | 'gt' | 'gte' | 'lt' | 'lte';
  @ApiProperty({ oneOf: scalarTypes() })
  value!: StudioValue;
}

export class StudioStepDto {
  @ApiProperty({ type: String })
  name!: string;
  @ApiProperty({ type: String })
  approverId!: string;
  @ApiProperty({ required: false, type: StudioConditionDto })
  condition?: StudioConditionDto;
}

export class StudioReportDto {
  @ApiProperty({ type: String })
  name!: string;
  @ApiProperty({ type: String })
  groupBy!: string;
  @ApiProperty({ required: false, type: String })
  sumField?: string;
}

export class StudioDefinitionDto {
  @ApiProperty({ type: String })
  code!: string;
  @ApiProperty({ type: String })
  name!: string;
  @ApiProperty({ required: false, type: String })
  description?: string;
  @ApiProperty({ type: StudioFieldDto, isArray: true })
  fields!: StudioFieldDto[];
  @ApiProperty({ type: StudioStepDto, isArray: true })
  steps!: StudioStepDto[];
  @ApiProperty({ type: StudioReportDto, isArray: true })
  reports!: StudioReportDto[];
  @ApiProperty({ type: String, isArray: true })
  dependencies!: string[];
  @ApiProperty({ type: String, isArray: true })
  readRoles!: string[];
  @ApiProperty({ type: String, isArray: true })
  writeRoles!: string[];
  @ApiProperty({ enum: ['all', 'own'] })
  scope!: 'all' | 'own';
}

export class StudioTemplateStepDto {
  @ApiProperty({ type: String })
  name!: string;
  @ApiProperty({ required: false, type: StudioConditionDto })
  condition?: StudioConditionDto;
}
export class StudioTemplateDefinitionDto {
  @ApiProperty({ type: String })
  code!: string;
  @ApiProperty({ type: String })
  name!: string;
  @ApiProperty({ type: String, required: false })
  description?: string;
  @ApiProperty({ type: StudioFieldDto, isArray: true })
  fields!: StudioFieldDto[];
  @ApiProperty({ type: StudioTemplateStepDto, isArray: true })
  steps!: StudioTemplateStepDto[];
  @ApiProperty({ type: StudioReportDto, isArray: true })
  reports!: StudioReportDto[];
  @ApiProperty({ type: String, isArray: true })
  dependencies!: string[];
  @ApiProperty({ enum: ['own', 'all'] })
  scope!: 'own' | 'all';
}
export class StudioTemplateFileDto {
  @ApiProperty({ enum: ['opencore.studio/v1'] })
  format!: 'opencore.studio/v1';
  @ApiProperty({ type: Number, minimum: 1 })
  version!: number;
  @ApiProperty({ type: StudioTemplateDefinitionDto })
  definition!: StudioTemplateDefinitionDto;
}
export class StudioTemplateRefDto {
  @ApiProperty({ enum: ['company', 'builtin'] })
  source!: 'company' | 'builtin';
  @ApiProperty({ type: String })
  code!: string;
  @ApiProperty({ type: Number, minimum: 1 })
  version!: number;
}
export class StudioTemplateItemDto {
  @ApiProperty({ enum: ['company', 'builtin'] })
  source!: 'company' | 'builtin';
  @ApiProperty({ type: StudioTemplateFileDto })
  template!: StudioTemplateFileDto;
}
export class StudioTemplateListingDto extends StudioTemplateItemDto {
  @ApiProperty({ type: Number, isArray: true })
  versions!: number[];
}
export class StudioPublishTemplateDto {
  @ApiProperty({ type: Number })
  revision!: number;
  @ApiProperty({ type: String })
  code!: string;
  @ApiProperty({ type: Number, minimum: 0 })
  previousVersion!: number;
}
export class StudioBindingsDto {
  @ApiProperty({ type: String, isArray: true })
  readRoles!: string[];
  @ApiProperty({ type: String, isArray: true })
  writeRoles!: string[];
  @ApiProperty({ type: String, isArray: true })
  approverIds!: string[];
  @ApiProperty({ type: String, isArray: true })
  dependencies!: string[];
}
export class StudioInstallTemplateDto {
  @ApiProperty({ type: StudioTemplateRefDto })
  ref!: StudioTemplateRefDto;
  @ApiProperty({ type: String })
  code!: string;
  @ApiProperty({ type: String })
  name!: string;
  @ApiProperty({ enum: ['own', 'all'] })
  scope!: 'own' | 'all';
  @ApiProperty({ type: StudioBindingsDto })
  bindings!: StudioBindingsDto;
}
export class StudioUpgradeTemplateDto {
  @ApiProperty({ type: Number })
  revision!: number;
  @ApiProperty({ type: StudioTemplateRefDto })
  ref!: StudioTemplateRefDto;
  @ApiProperty({ type: String, isArray: true })
  approverIds!: string[];
  @ApiProperty({ type: String, isArray: true })
  dependencies!: string[];
}
export class StudioNavigationItemDto {
  @ApiProperty({ type: String })
  code!: string;
  @ApiProperty({ type: String })
  name!: string;
}

export class ReviewBallotDto {
  @ApiProperty({ enum: ['all', 'any', 'quorum', 'sequential'] })
  mode!: 'all' | 'any' | 'quorum' | 'sequential';
  @ApiProperty({ type: String, isArray: true })
  reviewers!: string[];
  @ApiProperty({ type: String, isArray: true })
  approved!: string[];
  @ApiProperty({ type: Number })
  required!: number;
}

export class RunningStepDto extends StudioStepDto {
  @ApiProperty({ type: ReviewBallotDto, required: false })
  ballot?: ReviewBallotDto;
}

export class ReviewTriggerDto {
  @ApiProperty({ enum: ['all', 'any'] })
  match!: 'all' | 'any';
  @ApiProperty({ type: StudioConditionDto, isArray: true })
  conditions!: StudioConditionDto[];
}

export class ReviewStageDto {
  @ApiProperty({ type: String })
  name!: string;
  @ApiProperty({ enum: ['all', 'any', 'quorum', 'sequential'] })
  mode!: 'all' | 'any' | 'quorum' | 'sequential';
  @ApiProperty({ type: String, isArray: true })
  reviewers!: string[];
  @ApiProperty({ type: Number, required: false })
  required?: number;
  @ApiProperty({ type: ReviewTriggerDto, required: false })
  when?: ReviewTriggerDto;
}

export class StudioWorkflowDto {
  @ApiProperty({ type: ReviewStageDto, isArray: true })
  stages!: ReviewStageDto[];
}

export class PivotDimensionDto {
  @ApiProperty({ type: String })
  field!: string;
  @ApiProperty({ enum: ['day', 'month', 'quarter', 'year'], required: false })
  period?: 'day' | 'month' | 'quarter' | 'year';
}

export class PivotReportDto {
  @ApiProperty({ type: String })
  name!: string;
  @ApiProperty({ type: PivotDimensionDto })
  row!: PivotDimensionDto;
  @ApiProperty({ type: PivotDimensionDto, required: false })
  column?: PivotDimensionDto;
  @ApiProperty({ enum: ['count', 'sum', 'avg', 'min', 'max'] })
  metric!: 'count' | 'sum' | 'avg' | 'min' | 'max';
  @ApiProperty({ type: String, required: false })
  field?: string;
}

export class StudioFeaturesDto {
  @ApiProperty({ type: StudioWorkflowDto, required: false })
  workflow?: StudioWorkflowDto;
  @ApiProperty({ type: PivotReportDto, isArray: true })
  pivots!: PivotReportDto[];
}

export class ExtensionIdentityDto {
  @ApiProperty({ type: String })
  code!: string;
  @ApiProperty({ type: String })
  publisher!: string;
  @ApiProperty({ type: String })
  version!: string;
}

export class ExtensionRangeDto {
  @ApiProperty({ type: String })
  min!: string;
  @ApiProperty({ type: String })
  maxExclusive!: string;
}

export class ExtensionDependencyDto {
  @ApiProperty({ type: String })
  publisher!: string;
  @ApiProperty({ type: String })
  code!: string;
  @ApiProperty({ type: ExtensionRangeDto })
  range!: ExtensionRangeDto;
}

export class ExtensionRuleDto {
  @ApiProperty({ type: StudioConditionDto })
  when!: StudioConditionDto;
  @ApiProperty({ type: String, isArray: true })
  require!: string[];
  @ApiProperty({ type: String })
  message!: string;
}

export class ExtensionManifestDto extends ExtensionIdentityDto {
  @ApiProperty({ enum: ['opencore.extension/v1'] })
  format!: 'opencore.extension/v1';
  @ApiProperty({ type: ExtensionRangeDto })
  engine!: ExtensionRangeDto;
  @ApiProperty({ type: String })
  name!: string;
  @ApiProperty({ type: String, required: false })
  description?: string;
  @ApiProperty({ type: ExtensionDependencyDto, isArray: true })
  requires!: ExtensionDependencyDto[];
  @ApiProperty({ type: StudioFieldDto, isArray: true })
  fields!: StudioFieldDto[];
  @ApiProperty({ type: ExtensionRuleDto, isArray: true })
  rules!: ExtensionRuleDto[];
  @ApiProperty({ type: StudioWorkflowDto, required: false })
  workflow?: StudioWorkflowDto;
  @ApiProperty({ type: PivotReportDto, isArray: true })
  pivots!: PivotReportDto[];
  @ApiProperty({
    enum: [
      'created',
      'updated',
      'submitted',
      'reviewed',
      'returned',
      'rejected',
      'approved',
      'withdrawn',
      'reassigned',
    ],
    isArray: true,
  })
  events!: (
    | 'created'
    | 'updated'
    | 'submitted'
    | 'reviewed'
    | 'returned'
    | 'rejected'
    | 'approved'
    | 'withdrawn'
    | 'reassigned'
  )[];
}

export class ExtensionBindingDto {
  @ApiProperty({ type: String })
  slot!: string;
  @ApiProperty({ type: String })
  userId!: string;
}

export class ExtensionRebindDto {
  @ApiProperty({ type: ExtensionBindingDto, isArray: true })
  bindings!: ExtensionBindingDto[];
  @ApiProperty({ type: String, isArray: true })
  readRoles!: string[];
  @ApiProperty({ type: String, isArray: true })
  writeRoles!: string[];
  @ApiProperty({ enum: ['own', 'all'] })
  scope!: 'own' | 'all';
  @ApiProperty({ type: Number })
  revision!: number;
}

export class ExtensionInstallDto extends ExtensionRebindDto {
  @ApiProperty({ type: ExtensionManifestDto })
  manifest!: ExtensionManifestDto;
}

export class ExtensionEntryDto {
  @ApiProperty({ type: ExtensionManifestDto })
  manifest!: ExtensionManifestDto;
  @ApiProperty({ type: ExtensionBindingDto, isArray: true })
  bindings!: ExtensionBindingDto[];
  @ApiProperty({ type: String })
  moduleId!: string;
  @ApiProperty({ enum: ['draft', 'enabled', 'disabled', 'uninstalled'] })
  status!: 'draft' | 'enabled' | 'disabled' | 'uninstalled';
  @ApiProperty({ type: Number })
  revision!: number;
  @ApiProperty({ type: String, isArray: true })
  issues!: string[];
}

export class ExtensionInventoryDto {
  @ApiProperty({ type: ExtensionManifestDto }) starter!: ExtensionManifestDto;
  @ApiProperty({ type: String })
  engine!: string;
  @ApiProperty({ type: ExtensionEntryDto, isArray: true })
  items!: ExtensionEntryDto[];
}

export class ExtensionPreviewDto {
  @ApiProperty({ type: String })
  code!: string;
  @ApiProperty({ type: String })
  version!: string;
  @ApiProperty({ type: String, required: false })
  previous?: string;
  @ApiProperty({ type: String, isArray: true })
  added!: string[];
  @ApiProperty({ type: String, isArray: true })
  changed!: string[];
  @ApiProperty({ type: String, isArray: true })
  removed!: string[];
  @ApiProperty({ type: Number })
  records!: number;
  @ApiProperty({ type: Number })
  pending!: number;
  @ApiProperty({ type: Boolean })
  localWorkflow!: boolean;
}

export class StudioModuleDto {
  @ApiProperty({ type: ExtensionIdentityDto, required: false })
  extension?: ExtensionIdentityDto;
  @ApiProperty({ type: StudioFeaturesDto, required: false })
  features?: StudioFeaturesDto;
  @ApiProperty({ type: Boolean, required: false })
  advanced?: boolean;
  @ApiProperty({ type: Boolean, required: false })
  customWorkflow?: boolean;
  @ApiProperty({ type: ExtensionRuleDto, isArray: true, required: false })
  rules?: ExtensionRuleDto[];
  @ApiProperty({ type: PivotReportDto, isArray: true, required: false })
  pivots?: PivotReportDto[];

  @ApiProperty({ type: String })
  id!: string;
  @ApiProperty({ type: String })
  code!: string;
  @ApiProperty({ enum: ['draft', 'enabled', 'disabled', 'uninstalled'] })
  status!: 'draft' | 'enabled' | 'disabled' | 'uninstalled';
  @ApiProperty({ type: Number })
  revision!: number;
  @ApiProperty({ type: Number })
  version!: number;
  @ApiProperty({ type: String })
  updatedAt!: string;
  @ApiProperty({ type: StudioDefinitionDto })
  definition!: StudioDefinitionDto;
  @ApiProperty({ required: false, type: StudioDefinitionDto })
  draft?: StudioDefinitionDto;
  @ApiProperty({ type: Boolean })
  canWrite!: boolean;
  @ApiProperty({ type: StudioTemplateItemDto, required: false })
  template?: StudioTemplateItemDto;
}

export class StudioVersionDto {
  @ApiProperty({ type: ExtensionIdentityDto, required: false })
  extension?: ExtensionIdentityDto;
  @ApiProperty({ type: StudioFeaturesDto, required: false })
  features?: StudioFeaturesDto;
  @ApiProperty({ type: Number })
  version!: number;
  @ApiProperty({ type: String })
  publishedAt!: string;
  @ApiProperty({ type: String })
  publishedBy!: string;
  @ApiProperty({ type: StudioTemplateRefDto, required: false })
  template?: StudioTemplateRefDto;
  @ApiProperty({ type: StudioDefinitionDto })
  definition!: StudioDefinitionDto;
}

export class StudioPersonDto {
  @ApiProperty({ type: String })
  id!: string;
  @ApiProperty({ type: String })
  name!: string;
}

export class StudioApproverDto extends StudioPersonDto {
  @ApiProperty({ type: String, isArray: true })
  roles!: string[];
  @ApiProperty({ type: Boolean })
  manager!: boolean;
}

export class StudioRoleDto {
  @ApiProperty({ type: Boolean, required: false })
  canRead?: boolean;
  @ApiProperty({ type: Boolean, required: false })
  canWrite?: boolean;
  @ApiProperty({ type: String })
  code!: string;
  @ApiProperty({ type: String })
  name!: string;
}

export class StudioCatalogDto {
  @ApiProperty({ type: StudioApproverDto, required: false, isArray: true })
  approvers?: StudioApproverDto[];
  @ApiProperty({ type: StudioApproverDto, required: false, isArray: true })
  applicants?: StudioApproverDto[];
  @ApiProperty({ type: String })
  userId!: string;
  @ApiProperty({ type: StudioPersonDto, isArray: true })
  people!: StudioPersonDto[];
  @ApiProperty({ type: StudioRoleDto, isArray: true })
  roles!: StudioRoleDto[];
  @ApiProperty({ type: StudioModuleDto, isArray: true })
  modules!: StudioModuleDto[];
}

export class StudioSaveDto {
  @ApiProperty({ type: Number })
  revision!: number;
  @ApiProperty({ type: StudioDefinitionDto })
  definition!: StudioDefinitionDto;
}

export class StudioLifecycleDto {
  @ApiProperty({ type: Number })
  revision!: number;
  @ApiProperty({
    enum: ['publish', 'disable', 'enable', 'uninstall', 'install'],
  })
  action!: 'publish' | 'disable' | 'enable' | 'uninstall' | 'install';
}

export class StudioQueryDto {
  @ApiProperty({ required: false, type: String })
  search?: string;
  @ApiProperty({ required: false, type: String })
  field?: string;
  @ApiProperty({ required: false, type: String })
  value?: string;
  @ApiProperty({ required: false, type: Number })
  page?: number;
  @ApiProperty({ required: false, type: Number })
  pageSize?: number;
  @ApiProperty({
    required: false,
    enum: ['draft', 'pending', 'approved', 'rejected', 'returned'],
  })
  status?: 'draft' | 'pending' | 'approved' | 'rejected' | 'returned';
  @ApiProperty({ required: false, type: Boolean })
  assigned?: boolean;
}

export class ReviewPlanStageDto {
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ enum: ['all', 'any', 'sequential', 'quorum'] }) mode!:
    | 'all'
    | 'any'
    | 'sequential'
    | 'quorum';
  @ApiProperty({ type: Number }) required!: number;
  @ApiProperty({ type: StudioPersonDto, isArray: true })
  reviewers!: StudioPersonDto[];
}
export class ReviewPlanDto {
  @ApiProperty({ type: Number }) version!: number;
  @ApiProperty({ type: Number }) revision!: number;
  @ApiProperty({ type: ReviewPlanStageDto, isArray: true })
  stages!: ReviewPlanStageDto[];
}
export class StudioTransitionDto {
  @ApiProperty({ type: Number, required: false }) moduleVersion?: number;
  @ApiProperty({ enum: ['submit', 'withdraw', 'approve', 'reject', 'return'] })
  action!: 'submit' | 'withdraw' | 'approve' | 'reject' | 'return';
  @ApiProperty({ type: Number })
  revision!: number;
  @ApiProperty({ required: false, type: String })
  comment?: string;
}

export class StudioEventDto {
  @ApiProperty({
    enum: ['submit', 'withdraw', 'approve', 'reject', 'return', 'reassign'],
  })
  action!: 'submit' | 'withdraw' | 'approve' | 'reject' | 'return' | 'reassign';
  @ApiProperty({ type: String, required: false })
  from?: string;
  @ApiProperty({ type: String, required: false })
  to?: string;
  @ApiProperty({ type: String })
  actorId!: string;
  @ApiProperty({ type: String })
  at!: string;
  @ApiProperty({ required: false, type: String })
  comment?: string;
  @ApiProperty({ required: false, type: String })
  step?: string;
}

export class StudioRecordDto {
  @ApiProperty({ required: false, type: StudioPersonDto, isArray: true })
  people?: StudioPersonDto[];
  @ApiProperty({ type: String })
  id!: string;
  @ApiProperty({ type: String })
  moduleId!: string;
  @ApiProperty({ type: Number })
  revision!: number;
  @ApiProperty({ type: Number })
  version!: number;
  @ApiProperty({
    type: 'object',
    additionalProperties: { oneOf: scalarTypes() },
  })
  values!: StudioValues;
  @ApiProperty({ type: String })
  createdBy!: string;
  @ApiProperty({ type: String })
  createdAt!: string;
  @ApiProperty({ type: String })
  updatedAt!: string;
  @ApiProperty({
    enum: ['draft', 'pending', 'approved', 'rejected', 'returned'],
  })
  status!: 'draft' | 'pending' | 'approved' | 'rejected' | 'returned';
  @ApiProperty({ type: RunningStepDto, isArray: true })
  steps!: RunningStepDto[];
  @ApiProperty({ type: Number })
  stepIndex!: number;
  @ApiProperty({ type: StudioEventDto, isArray: true })
  history!: StudioEventDto[];
}

export class StudioPageDto {
  @ApiProperty({ type: Number })
  page!: number;
  @ApiProperty({ type: Number })
  pageSize!: number;
  @ApiProperty({ type: Number })
  total!: number;
  @ApiProperty({ type: StudioRecordDto, isArray: true })
  items!: StudioRecordDto[];
}

export class StudioCreateRowDto {
  @ApiProperty({ type: Number })
  version!: number;
  @ApiProperty({
    type: 'object',
    additionalProperties: { oneOf: scalarTypes() },
  })
  values!: StudioValues;
}

export class StudioUpdateRowDto {
  @ApiProperty({ type: Number })
  version!: number;
  @ApiProperty({
    type: 'object',
    additionalProperties: { oneOf: scalarTypes() },
  })
  values!: StudioValues;
  @ApiProperty({ type: Number })
  revision!: number;
}

export class StudioDeletedDto {
  @ApiProperty({ type: Boolean })
  deleted!: boolean;
}

export class StudioImportInputDto {
  @ApiProperty({ type: Number })
  version!: number;
  @ApiProperty({ type: String })
  contentBase64!: string;
  @ApiProperty({ type: Boolean })
  commit!: boolean;
}

export class StudioImportIssueDto {
  @ApiProperty({ type: Number })
  row!: number;
  @ApiProperty({ type: String })
  message!: string;
}

export class StudioImportDto {
  @ApiProperty({ type: Number })
  valid!: number;
  @ApiProperty({ type: StudioImportIssueDto, isArray: true })
  errors!: StudioImportIssueDto[];
  @ApiProperty({
    type: 'object',
    additionalProperties: { oneOf: scalarTypes() },
    isArray: true,
  })
  preview!: StudioValues[];
  @ApiProperty({ type: Number })
  inserted!: number;
}

export class StudioExportInputDto {
  @ApiProperty({ type: StudioQueryDto })
  query!: StudioQueryDto;
  @ApiProperty({ enum: ['xlsx', 'csv'] })
  format!: 'xlsx' | 'csv';
  @ApiProperty({ required: false, type: Boolean })
  template?: boolean;
}

export class StudioFileDto {
  @ApiProperty({ type: String })
  fileName!: string;
  @ApiProperty({ type: String })
  contentBase64!: string;
}

export class StudioGroupDto {
  @ApiProperty({ type: String })
  label!: string;
  @ApiProperty({ type: Number })
  count!: number;
  @ApiProperty({ required: false, type: Number })
  sum?: number;
}

export class StudioReportInputDto {
  @ApiProperty({ type: StudioQueryDto })
  query!: StudioQueryDto;
  @ApiProperty({ type: StudioReportDto })
  report!: StudioReportDto;
}

export class StudioResultDto {
  @ApiProperty({ type: StudioGroupDto, isArray: true })
  groups!: StudioGroupDto[];
  @ApiProperty({ type: Number })
  count!: number;
  @ApiProperty({ required: false, type: Number })
  sum?: number;
}

function scalarTypes() {
  return [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }];
}

export class StudioFeatureUpdateDto {
  @ApiProperty({ type: Number })
  revision!: number;
  @ApiProperty({ type: StudioFeaturesDto })
  features!: StudioFeaturesDto;
}

export class StudioReassignDto {
  @ApiProperty({ type: Number })
  revision!: number;
  @ApiProperty({ type: String })
  from!: string;
  @ApiProperty({ type: String })
  to!: string;
  @ApiProperty({ type: String })
  reason!: string;
}

export class SignalQueryDto {
  @ApiProperty({ type: String })
  after!: string;
  @ApiProperty({ type: Number })
  limit!: number;
}

export class StudioSignalDto {
  @ApiProperty({ type: String })
  sequence!: string;
  @ApiProperty({
    enum: [
      'created',
      'updated',
      'submitted',
      'reviewed',
      'returned',
      'rejected',
      'approved',
      'withdrawn',
      'reassigned',
    ],
  })
  kind!:
    | 'created'
    | 'updated'
    | 'submitted'
    | 'reviewed'
    | 'returned'
    | 'rejected'
    | 'approved'
    | 'withdrawn'
    | 'reassigned';
  @ApiProperty({ type: String })
  recordId!: string;
  @ApiProperty({ type: String })
  release!: string;
  @ApiProperty({ type: Number })
  revision!: number;
  @ApiProperty({ type: String })
  at!: string;
}

export class SignalPageDto {
  @ApiProperty({ type: StudioSignalDto, isArray: true })
  items!: StudioSignalDto[];
  @ApiProperty({ type: String })
  cursor!: string;
  @ApiProperty({ type: Boolean })
  more!: boolean;
}

export class PivotRangeDto {
  @ApiProperty({ type: String })
  field!: string;
  @ApiProperty({ type: String })
  from!: string;
  @ApiProperty({ type: String })
  to!: string;
}

export class PivotInputDto {
  @ApiProperty({ type: Number })
  version!: number;
  @ApiProperty({ type: PivotReportDto })
  report!: PivotReportDto;
  @ApiProperty({ type: StudioQueryDto })
  query!: StudioQueryDto;
  @ApiProperty({ type: PivotRangeDto, required: false })
  date?: PivotRangeDto;
}

export class PivotSelectionDto {
  @ApiProperty({ oneOf: scalarTypes(), nullable: true, required: false })
  row?: StudioValue | null;
  @ApiProperty({ oneOf: scalarTypes(), nullable: true, required: false })
  column?: StudioValue | null;
}

export class PivotDrillDto extends PivotInputDto {
  @ApiProperty({ type: PivotSelectionDto })
  selection!: PivotSelectionDto;
  @ApiProperty({ type: Number })
  page!: number;
  @ApiProperty({ type: Number })
  pageSize!: number;
}

export class PivotCellDto {
  @ApiProperty({ type: Number })
  count!: number;
  @ApiProperty({ type: Number })
  samples!: number;
  @ApiProperty({ type: String, nullable: true })
  value!: string | null;
}

export class PivotColumnDto {
  @ApiProperty({ oneOf: scalarTypes(), nullable: true })
  label!: StudioValue | null;
  @ApiProperty({ type: PivotCellDto })
  total!: PivotCellDto;
}

export class PivotRowDto extends PivotColumnDto {
  @ApiProperty({ type: PivotCellDto, isArray: true })
  cells!: PivotCellDto[];
}

export class PivotResultDto {
  @ApiProperty({ type: PivotRowDto, isArray: true })
  rows!: PivotRowDto[];
  @ApiProperty({ type: PivotColumnDto, isArray: true })
  columns!: PivotColumnDto[];
  @ApiProperty({ type: PivotCellDto })
  total!: PivotCellDto;
}
