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

export class StudioModuleDto {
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

export class StudioTransitionDto {
  @ApiProperty({ enum: ['submit', 'withdraw', 'approve', 'reject', 'return'] })
  action!: 'submit' | 'withdraw' | 'approve' | 'reject' | 'return';
  @ApiProperty({ type: Number })
  revision!: number;
  @ApiProperty({ required: false, type: String })
  comment?: string;
}

export class StudioEventDto {
  @ApiProperty({ enum: ['submit', 'withdraw', 'approve', 'reject', 'return'] })
  action!: 'submit' | 'withdraw' | 'approve' | 'reject' | 'return';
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
  @ApiProperty({ type: StudioStepDto, isArray: true })
  steps!: StudioStepDto[];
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
