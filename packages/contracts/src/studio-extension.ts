import type {
  StudioDefinition,
  StudioField,
  StudioModule,
  StudioQuery,
  StudioStep,
  StudioValue,
} from './studio';

export type StudioCondition = NonNullable<StudioStep['condition']>;
export type ReviewMode = 'sequential' | 'all' | 'any' | 'quorum';
// Names in a portable workflow are slots. A local workflow or running task
// contains resolved member IDs, never expressions to be evaluated.
export type ReviewStage = {
  name: string;
  mode: ReviewMode;
  reviewers: string[];
  required?: number;
  when?: { match: 'all' | 'any'; conditions: StudioCondition[] };
};
export type StudioWorkflow = { stages: ReviewStage[] };
export type ReviewBallot = {
  mode: ReviewMode;
  reviewers: string[];
  required: number;
  approved: string[];
};
export type StudioReassign = {
  revision: number;
  from: string;
  to: string;
  reason: string;
};
export type PivotDimension = {
  field: string;
  period?: 'day' | 'month' | 'quarter' | 'year';
};
export type PivotMetric = 'count' | 'sum' | 'avg' | 'min' | 'max';
export type PivotReport = {
  name: string;
  row: PivotDimension;
  column?: PivotDimension;
  metric: PivotMetric;
  field?: string;
};
export type StudioFeatures = {
  workflow?: StudioWorkflow;
  pivots: PivotReport[];
};
export type StudioFeatureUpdate = {
  revision: number;
  features: StudioFeatures;
};
export type PivotInput = {
  version: number;
  report: PivotReport;
  query: StudioQuery;
  date?: { field: string; from: string; to: string };
};
export type PivotValue = StudioValue | null;
export type PivotSelection = { row?: PivotValue; column?: PivotValue };
export type PivotDrill = PivotInput & {
  selection: PivotSelection;
  page: number;
  pageSize: number;
};
// Decimal strings preserve totals beyond JS safe integer range.
export type PivotCell = {
  count: number;
  samples: number;
  value: string | null;
};
export type PivotResult = {
  rows: { label: PivotValue; cells: PivotCell[]; total: PivotCell }[];
  columns: { label: PivotValue; total: PivotCell }[];
  total: PivotCell;
};
export type ExtensionRange = { min: string; maxExclusive: string };
export type ExtensionIdentity = {
  publisher: string;
  code: string;
  version: string;
};
export type ExtensionDependency = {
  publisher: string;
  code: string;
  range: ExtensionRange;
};
export type ExtensionRule = {
  when: StudioCondition;
  require: string[];
  message: string;
};
export const signalKinds = [
  'created',
  'updated',
  'submitted',
  'reviewed',
  'returned',
  'rejected',
  'approved',
  'withdrawn',
  'reassigned',
] as const;
export type SignalKind = (typeof signalKinds)[number];
export type ExtensionManifest = ExtensionIdentity & {
  format: 'opencore.extension/v1';
  engine: ExtensionRange;
  name: string;
  description?: string;
  requires: ExtensionDependency[];
  fields: StudioField[];
  rules: ExtensionRule[];
  workflow?: StudioWorkflow;
  pivots: PivotReport[];
  events: SignalKind[];
};
export type ExtensionBinding = { slot: string; userId: string };
export type ExtensionInstall = {
  manifest: ExtensionManifest;
  revision: number;
  bindings: ExtensionBinding[];
} & Pick<StudioDefinition, 'readRoles' | 'writeRoles' | 'scope'>;
export type ExtensionRebind = Omit<ExtensionInstall, 'manifest'>;
export type ExtensionInstallation = Pick<
  ExtensionInstall,
  'manifest' | 'bindings'
>;
export type ExtensionEntry = ExtensionInstallation & {
  moduleId: string;
  status: StudioModule['status'];
  revision: number;
  issues: string[];
};
export type ExtensionInventory = {
  engine: string;
  items: ExtensionEntry[];
  starter: ExtensionManifest;
};
export type ReviewPlan = {
  version: number;
  revision: number;
  stages: {
    name: string;
    mode: ReviewMode;
    required: number;
    reviewers: { id: string; name: string }[];
  }[];
};
export type ExtensionPreview = {
  code: string;
  version: string;
  previous?: string;
  added: string[];
  changed: string[];
  removed: string[];
  records: number;
  pending: number;
  localWorkflow: boolean;
};
export type SignalQuery = { after: string; limit: number };
export type StudioSignal = {
  sequence: string;
  kind: SignalKind;
  recordId: string;
  revision: number;
  release: string;
  at: string;
};
export type SignalPage = {
  items: StudioSignal[];
  cursor: string;
  more: boolean;
};
