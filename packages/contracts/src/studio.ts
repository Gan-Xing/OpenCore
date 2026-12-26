import type {
  ReviewBallot,
  StudioFeatures,
  PivotReport,
  ExtensionIdentity,
  ExtensionRule,
} from './studio-extension';
import type { StudioTemplateItem, StudioTemplateRef } from './studio-template';

export type StudioValue = string | number | boolean;
export type StudioValues = Record<string, StudioValue>;
export type StudioField = {
  key: string;
  label: string;
  kind: 'text' | 'textarea' | 'number' | 'date' | 'select' | 'boolean';
  required?: boolean;
  unique?: boolean;
  options?: string[];
  min?: number;
  max?: number;
};
export type StudioStep = {
  name: string;
  approverId: string;
  condition?: {
    field: string;
    op: 'eq' | 'gt' | 'gte' | 'lt' | 'lte';
    value: StudioValue;
  };
};
export type StudioReport = { name: string; groupBy: string; sumField?: string };
export type StudioDefinition = {
  code: string;
  name: string;
  description?: string;
  fields: StudioField[];
  steps: StudioStep[];
  reports: StudioReport[];
  dependencies: string[];
  readRoles: string[];
  writeRoles: string[];
  scope: 'all' | 'own';
};
export type StudioStatus = 'draft' | 'enabled' | 'disabled' | 'uninstalled';
export type StudioModule = {
  extension?: ExtensionIdentity;
  features?: StudioFeatures;
  advanced?: boolean;
  customWorkflow?: boolean;
  rules?: ExtensionRule[];
  pivots?: PivotReport[];
  id: string;
  code: string;
  status: StudioStatus;
  revision: number;
  version: number;
  updatedAt: string;
  definition: StudioDefinition;
  draft?: StudioDefinition;
  canWrite: boolean;
  template?: StudioTemplateItem;
};
export type StudioVersion = {
  extension?: ExtensionIdentity;
  features?: StudioFeatures;
  version: number;
  publishedAt: string;
  publishedBy: string;
  template?: StudioTemplateRef;
  definition: StudioDefinition;
};
export type StudioAction =
  | 'submit'
  | 'withdraw'
  | 'approve'
  | 'reject'
  | 'return';
export type StudioRecordStatus =
  | 'draft'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'returned';
export type StudioEvent = {
  action: StudioAction | 'reassign';
  from?: string;
  to?: string;
  actorId: string;
  at: string;
  comment?: string;
  step?: string;
};
export type StudioRecord = {
  people?: StudioPerson[];
  id: string;
  moduleId: string;
  revision: number;
  version: number;
  values: StudioValues;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  status: StudioRecordStatus;
  steps: (StudioStep & { ballot?: ReviewBallot })[];
  stepIndex: number;
  history: StudioEvent[];
};
export type StudioPerson = { id: string; name: string };
export type StudioApprover = StudioPerson & {
  roles: string[];
  manager: boolean;
};
export type StudioCatalog = {
  userId: string;
  people: StudioPerson[];
  roles: {
    code: string;
    name: string;
    canRead?: boolean;
    canWrite?: boolean;
  }[];
  approvers?: StudioApprover[];
  applicants?: StudioApprover[];
  modules: StudioModule[];
};
export type StudioQuery = {
  search?: string;
  status?: StudioRecordStatus;
  field?: string;
  value?: string;
  page?: number;
  pageSize?: number;
  assigned?: boolean;
};
export type StudioPage = {
  items: StudioRecord[];
  total: number;
  page: number;
  pageSize: number;
};
export type StudioGroup = { label: string; count: number; sum?: number };
export type StudioResult = {
  groups: StudioGroup[];
  count: number;
  sum?: number;
};
export type StudioFile = { fileName: string; contentBase64: string };
export type StudioImport = {
  valid: number;
  errors: { row: number; message: string }[];
  preview: StudioValues[];
  inserted: number;
};
export type StudioLifecycle =
  | 'publish'
  | 'disable'
  | 'enable'
  | 'uninstall'
  | 'install';
export type StudioRevision = { revision: number };
export type StudioSave = { definition: StudioDefinition; revision: number };
export type StudioCreateRow = { values: StudioValues; version: number };
export type StudioUpdateRow = StudioCreateRow & StudioRevision;
export type StudioTransition = StudioRevision & {
  moduleVersion?: number;
  action: StudioAction;
  comment?: string;
};
export type StudioImportInput = {
  version: number;
  contentBase64: string;
  commit: boolean;
};
export type StudioExportInput = {
  query: StudioQuery;
  format: 'xlsx' | 'csv';
  template?: boolean;
};
export type StudioReportInput = { query: StudioQuery; report: StudioReport };
