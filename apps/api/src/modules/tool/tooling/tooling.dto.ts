import { ApiProperty } from '@nestjs/swagger';

export class OpenApiDriftStatusDto {
  @ApiProperty({ nullable: true, type: String })
  swaggerPath!: string | null;

  @ApiProperty({ enum: ['configured', 'invalid', 'missing'] })
  status!: 'configured' | 'invalid' | 'missing';

  @ApiProperty()
  snapshotPath!: string;

  @ApiProperty()
  exportCommand!: string;

  @ApiProperty()
  driftCheckCommand!: string;

  @ApiProperty()
  checkedAt!: string;

  @ApiProperty()
  snapshotExists!: boolean;

  @ApiProperty({ nullable: true, type: String })
  snapshotUpdatedAt!: string | null;

  @ApiProperty({ nullable: true, type: String })
  snapshotSha256!: string | null;

  @ApiProperty()
  pathCount!: number;

  @ApiProperty()
  schemaCount!: number;

  @ApiProperty()
  operationCount!: number;
}

export class CurrentPageExportProtocolDto {
  @ApiProperty()
  stage!: string;

  @ApiProperty()
  status!: string;

  @ApiProperty()
  scope!: string;

  @ApiProperty({ type: [String] })
  supportedFormats!: readonly string[];

  @ApiProperty()
  maxRows!: number;

  @ApiProperty()
  asyncExport!: false;

  @ApiProperty()
  sensitiveFieldPolicy!: string;

  @ApiProperty()
  ownerPackage!: string;
}

export class CreateExportPreviewDto {
  @ApiProperty({ example: 'dicts' })
  resource!: string;

  @ApiProperty({ type: [String] })
  columns!: readonly string[];

  @ApiProperty()
  rowCount!: number;
}

export class ExportPlanDto {
  @ApiProperty()
  resource!: string;

  @ApiProperty()
  filename!: string;

  @ApiProperty()
  format!: 'csv';

  @ApiProperty()
  scope!: 'current-page';

  @ApiProperty({ type: [String] })
  columns!: readonly string[];

  @ApiProperty()
  rowCount!: number;

  @ApiProperty()
  generatedAt!: string;
}

export class AreaIpRangeDto {
  @ApiProperty()
  cidr!: string;

  @ApiProperty()
  startIp!: string;

  @ApiProperty()
  endIp!: string;
}

export class AreaRegionDto {
  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ nullable: true, type: String })
  parentCode!: string | null;

  @ApiProperty()
  level!: number;

  @ApiProperty({ type: [String] })
  path!: readonly string[];

  @ApiProperty({ type: [String] })
  aliases!: readonly string[];

  @ApiProperty({ type: [AreaIpRangeDto] })
  ipRanges!: readonly AreaIpRangeDto[];
}

export class AreaRegionTreeNodeDto extends AreaRegionDto {
  @ApiProperty({ type: () => [AreaRegionTreeNodeDto] })
  children!: readonly AreaRegionTreeNodeDto[];
}

export class AreaRegionTreeDto {
  @ApiProperty()
  datasetVersion!: string;

  @ApiProperty()
  total!: number;

  @ApiProperty({ type: [AreaRegionTreeNodeDto] })
  items!: readonly AreaRegionTreeNodeDto[];
}

export class AreaDatasetSummaryDto {
  @ApiProperty({ enum: ['active'] })
  status!: 'active';

  @ApiProperty()
  version!: string;

  @ApiProperty()
  source!: string;

  @ApiProperty()
  importedAt!: string;

  @ApiProperty()
  checksum!: string;

  @ApiProperty()
  regionCount!: number;

  @ApiProperty()
  ipRangeCount!: number;

  @ApiProperty()
  maxDepth!: number;

  @ApiProperty({ type: [String] })
  capabilities!: readonly string[];
}

export class AreaDatasetVersionDto extends AreaDatasetSummaryDto {
  @ApiProperty()
  active!: boolean;
}

export class AreaDatasetVersionListDto {
  @ApiProperty()
  activeVersion!: string;

  @ApiProperty({ type: [AreaDatasetVersionDto] })
  versions!: readonly AreaDatasetVersionDto[];
}

export class AreaRegionListDto {
  @ApiProperty()
  datasetVersion!: string;

  @ApiProperty()
  total!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty({ type: [AreaRegionDto] })
  items!: readonly AreaRegionDto[];
}

export class AreaRegionQueryDto {
  @ApiProperty({ required: false })
  query?: string;

  @ApiProperty({ required: false })
  parentCode?: string;

  @ApiProperty({ required: false })
  level?: number;

  @ApiProperty({ required: false })
  limit?: number;
}

export class AreaTreeQueryDto {
  @ApiProperty({ required: false })
  parentCode?: string;

  @ApiProperty({ required: false })
  maxLevel?: number;
}

export class AreaRegionFormatQueryDto {
  @ApiProperty()
  code!: string;

  @ApiProperty({ required: false })
  separator?: string;
}

export class AreaRegionFormatDto {
  @ApiProperty()
  code!: string;

  @ApiProperty()
  datasetVersion!: string;

  @ApiProperty()
  formatted!: string;

  @ApiProperty({ type: [String] })
  names!: readonly string[];

  @ApiProperty({ type: [String] })
  path!: readonly string[];

  @ApiProperty({ type: AreaRegionDto })
  region!: AreaRegionDto;

  @ApiProperty()
  separator!: string;
}

export class AreaIpLookupQueryDto {
  @ApiProperty({ example: '203.0.113.7' })
  ip!: string;
}

export class AreaIpLookupRequestDto {
  @ApiProperty({ example: '203.0.113.7' })
  ip!: string;
}

export class AreaIpLookupDto {
  @ApiProperty()
  ip!: string;

  @ApiProperty()
  normalizedIp!: string;

  @ApiProperty()
  networkType!: string;

  @ApiProperty()
  location!: string;

  @ApiProperty()
  datasetVersion!: string;

  @ApiProperty()
  matched!: boolean;

  @ApiProperty({ nullable: true, type: AreaRegionDto })
  region!: AreaRegionDto | null;

  @ApiProperty({ nullable: true, type: AreaIpRangeDto })
  range!: AreaIpRangeDto | null;
}

export class AreaDatasetImportEntryDto {
  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ required: false })
  parentCode?: string;

  @ApiProperty({ required: false, type: [String] })
  aliases?: readonly string[];

  @ApiProperty({ required: false, type: [String] })
  ipRanges?: readonly string[];
}

export class AreaDatasetImportRequestDto {
  @ApiProperty()
  version!: string;

  @ApiProperty()
  source!: string;

  @ApiProperty({ default: true, required: false })
  dryRun?: boolean;

  @ApiProperty({ type: [AreaDatasetImportEntryDto] })
  entries!: readonly AreaDatasetImportEntryDto[];
}

export class AreaDatasetImportResultDto {
  @ApiProperty()
  dryRun!: boolean;

  @ApiProperty()
  applied!: boolean;

  @ApiProperty({ type: AreaDatasetSummaryDto })
  dataset!: AreaDatasetSummaryDto;

  @ApiProperty({ type: [String] })
  warnings!: readonly string[];
}

export class AreaDatasetActivationResultDto {
  @ApiProperty()
  activated!: boolean;

  @ApiProperty({ type: AreaDatasetSummaryDto })
  dataset!: AreaDatasetSummaryDto;
}

export class OpenForgeSchemaRequestDto {
  @ApiProperty({
    default: 'tools/generator/examples/core.dict.v1.schema.json',
  })
  schemaPath!: string;
}

export class OpenForgeApplyDryRunRequestDto extends OpenForgeSchemaRequestDto {
  @ApiProperty({
    required: false,
    default: 'tools/generator/examples/openforge.v1.config.json',
  })
  configPath?: string;

  @ApiProperty({ required: false, enum: ['dry-run', 'write'] })
  requestedMode?: 'dry-run' | 'write';

  @ApiProperty({
    default: 'OPENFORGE DRY RUN',
    description: 'Required confirmation text for Admin-triggered dry-runs.',
  })
  confirmationText!: string;
}

export class OpenForgeManifestPreviewRequestDto extends OpenForgeSchemaRequestDto {
  @ApiProperty({
    required: false,
    default: 'tools/generator/examples/openforge.v1.config.json',
  })
  configPath?: string;
}

export class OpenForgeRollbackDryRunRequestDto {
  @ApiProperty({
    description: 'Manifest id returned by the OpenForge manifest list.',
  })
  manifestId!: string;

  @ApiProperty({ required: false, enum: ['dry-run', 'write'] })
  requestedMode?: 'dry-run' | 'write';

  @ApiProperty({
    default: 'OPENFORGE DRY RUN',
    description: 'Required confirmation text for Admin-triggered dry-runs.',
  })
  confirmationText!: string;
}

export class OpenForgeStatusDto {
  @ApiProperty({ enum: ['workspace-ready'] })
  status!: 'workspace-ready';

  @ApiProperty()
  message!: string;

  @ApiProperty({ type: Object })
  workspace!: object;

  @ApiProperty({ type: Object })
  generatorCore!: object;

  @ApiProperty({ type: Object })
  operationPolicy!: object;
}

export class OpenForgeDoctorDto {
  @ApiProperty()
  generatedAt!: string;

  @ApiProperty()
  repoRoot!: string;

  @ApiProperty()
  valid!: boolean;

  @ApiProperty({ type: [Object] })
  checks!: readonly object[];

  @ApiProperty({ type: [Object] })
  errors!: readonly object[];
}

export class OpenForgePlanDto {
  @ApiProperty()
  moduleCode!: string;

  @ApiProperty()
  templateVersion!: string;

  @ApiProperty({ type: [Object] })
  artifacts!: readonly object[];

  @ApiProperty({ type: [String] })
  permissions!: readonly string[];

  @ApiProperty({ type: [String] })
  openapiTags!: readonly string[];

  @ApiProperty({ type: [Object] })
  warnings!: readonly object[];

  @ApiProperty({ type: [Object] })
  errors!: readonly object[];

  @ApiProperty({ type: Object })
  safety!: object;
}

export class OpenForgeDiffDto {
  @ApiProperty()
  moduleCode!: string;

  @ApiProperty()
  templateVersion!: string;

  @ApiProperty()
  generatedAt!: string;

  @ApiProperty({ type: [Object] })
  entries!: readonly object[];

  @ApiProperty({ type: [Object] })
  warnings!: readonly object[];

  @ApiProperty({ type: [Object] })
  errors!: readonly object[];

  @ApiProperty({ type: Object })
  safety!: object;
}

export class OpenForgePreflightDto {
  @ApiProperty()
  templateVersion!: string;

  @ApiProperty()
  generatedAt!: string;

  @ApiProperty()
  schemaPath!: string;

  @ApiProperty()
  moduleCode!: string;

  @ApiProperty()
  valid!: boolean;

  @ApiProperty()
  noWrite!: true;

  @ApiProperty({ type: Object })
  registry!: object;

  @ApiProperty({ type: Object })
  openApi!: object;

  @ApiProperty({ type: Object })
  safety!: object;

  @ApiProperty({ type: [Object] })
  warnings!: readonly object[];

  @ApiProperty({ type: [Object] })
  errors!: readonly object[];
}

export class OpenForgeManifestListDto {
  @ApiProperty({ type: [Object] })
  manifests!: readonly object[];

  @ApiProperty({ type: [Object] })
  warnings!: readonly object[];

  @ApiProperty({ type: [Object] })
  errors!: readonly object[];
}

export class OpenForgeManifestDetailDto {
  @ApiProperty()
  manifestPath!: string;

  @ApiProperty({ type: Object, required: false })
  manifest?: object;

  @ApiProperty({ type: [Object] })
  warnings!: readonly object[];

  @ApiProperty({ type: [Object] })
  errors!: readonly object[];
}

export class OpenForgeApplyDryRunDto {
  @ApiProperty({ enum: ['dry-run'] })
  mode!: 'dry-run';

  @ApiProperty()
  applied!: boolean;

  @ApiProperty({ type: Object, required: false })
  manifest?: object;

  @ApiProperty({ type: [Object] })
  entries!: readonly object[];

  @ApiProperty({ type: [Object] })
  warnings!: readonly object[];

  @ApiProperty({ type: [Object] })
  errors!: readonly object[];
}

export class OpenForgeRollbackDryRunDto {
  @ApiProperty({ enum: ['dry-run'] })
  mode!: 'dry-run';

  @ApiProperty()
  rolledBack!: boolean;

  @ApiProperty({ type: Object, required: false })
  manifest?: object;

  @ApiProperty({ type: [Object] })
  entries!: readonly object[];

  @ApiProperty({ type: [Object] })
  warnings!: readonly object[];

  @ApiProperty({ type: [Object] })
  errors!: readonly object[];
}
