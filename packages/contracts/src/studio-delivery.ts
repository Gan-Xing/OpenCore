import type {
  StudioField,
  StudioModule,
  StudioPerson,
  StudioValues,
} from './studio';
import type {
  PivotCell,
  PivotInput,
  PivotResult,
  ReviewPlan,
  SignalKind,
  SignalPage,
  StudioFeatureUpdate,
} from './studio-extension';

export type ProcurementInstall = {
  readRoles: string[];
  writeRoles: string[];
  supplierReviewer: string;
  purchaseReviewer: string;
  financeReviewer: string;
};
export type ProcurementResult = {
  installed: boolean;
  modules: StudioModule[];
};

export type TrialInput = StudioFeatureUpdate & {
  applicantId: string;
  samples: { label: string; values: StudioValues }[];
};
export type TrialPath = {
  stages: ReviewPlan['stages'];
  error?: { en: string; zh: string; path: string };
};
export const trialOutcomes = [
  'added',
  'reduced',
  'changed',
  'same',
  'blocked',
] as const;
export type TrialResult = {
  version: number;
  revision: number;
  cases: {
    label: string;
    current: TrialPath;
    proposed: TrialPath;
    outcome: (typeof trialOutcomes)[number];
  }[];
};

export type ArchiveSummary = {
  id: string;
  month: string;
  reportName: string;
  version: number;
  createdAt: string;
  total: PivotCell;
};
export type ArchiveView = ArchiveSummary & {
  input: PivotInput;
  fields: StudioField[];
  result: PivotResult;
};
export type ArchivePage = { items: ArchiveSummary[]; total: number };
export type ArchiveQuery = { page: number; pageSize: number };

export type StudioGrant = {
  userId: string;
  revision: number;
  name: string;
  events: SignalKind[];
  expiresAt: string;
};
export type SubscriptionPause = Pick<StudioGrant, 'userId' | 'revision'>;
export type SubscriptionView = StudioGrant & {
  moduleId: string;
  status: 'active' | 'expired' | 'paused' | 'unavailable';
  cursor: string;
};
export type SubscriptionList = {
  items: SubscriptionView[];
  candidates: (StudioPerson & { modules: string[] })[];
};
export type SubscriptionRead = { limit: number };
export type SubscriptionPage = SignalPage & { revision: number };
export type SubscriptionConfirm = { revision: number; cursor: string };
