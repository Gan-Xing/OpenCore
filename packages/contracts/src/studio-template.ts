import type { StudioDefinition, StudioStep } from './studio';

// A portable template contains schema only. Account IDs, role codes, records and
// the installation identity are deliberately outside this format.
export type StudioTemplateDefinition = Omit<
  StudioDefinition,
  'steps' | 'readRoles' | 'writeRoles'
> & {
  steps: Omit<StudioStep, 'approverId'>[];
};
export type StudioTemplateFile = {
  format: 'opencore.studio/v1';
  version: number;
  definition: StudioTemplateDefinition;
};
export type StudioTemplateSource = 'builtin' | 'company';
export type StudioTemplateRef = {
  source: StudioTemplateSource;
  code: string;
  version: number;
};
export type StudioTemplateItem = {
  source: StudioTemplateSource;
  template: StudioTemplateFile;
};
export type StudioPublishTemplate = {
  revision: number;
  code: string;
  previousVersion: number;
};
export type StudioBindings = {
  readRoles: string[];
  writeRoles: string[];
  approverIds: string[];
  dependencies: string[];
};
export type StudioInstallTemplate = {
  ref: StudioTemplateRef;
  code: string;
  name: string;
  scope: 'own' | 'all';
  bindings: StudioBindings;
};
export type StudioUpgradeTemplate = {
  revision: number;
  ref: StudioTemplateRef;
  approverIds: string[];
  dependencies: string[];
};
export type StudioNavigationItem = { code: string; name: string };

export type StudioTemplateListing = StudioTemplateItem & { versions: number[] };
