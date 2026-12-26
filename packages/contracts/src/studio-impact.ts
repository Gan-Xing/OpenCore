import { extensionEngine } from './extension-engine';
import { parseDefinition } from './studio-rules';
import {
  boundWorkflow,
  compareReleases,
  effectiveFeatures,
  extensionDefinition,
  parseInstallation,
  supportsRelease,
} from './studio-extension-rules';
import type { ExtensionDependency, ExtensionRange } from './studio-extension';
import { StudioRuleError } from './studio-validation';

export type ImpactInput = { engine: string };
export const impactActions = {
  engine: {
    zh: '安装支持目标引擎的版本，或在停用依赖方后停用此扩展。',
    en: 'Install a compatible release or disable dependants first, then this extension.',
  },
  dependency: {
    zh: '按依赖清单安装或启用指定发布方和版本的扩展。',
    en: 'Install or enable the required publisher and release in dependency order.',
  },
  upstream: {
    zh: '先解决上游扩展的问题，再重新预演。',
    en: 'Resolve the upstream issues and run the assessment again.',
  },
  cycle: {
    zh: '请发布方解除循环依赖后再检查此依赖链。',
    en: 'Ask the publisher to remove the cycle before retrying this dependency chain.',
  },
  configuration: {
    zh: '在现有版本中检查模块定义、扩展包和本地流程或报表，修复后重新预演。',
    en: 'Repair the definition, package or local workflow and reports in the current release, then retry.',
  },
  bindings: {
    zh: '在当前企业重新绑定有效的读写角色和审批人。',
    en: 'Rebind active reader, writer and approver accounts in this company.',
  },
} as const;
export type ImpactReason = keyof typeof impactActions;
export type ImpactStep = {
  code: string;
  enabled: boolean;
  pending: number;
  publisher?: string;
  version?: string;
  engine?: ExtensionRange;
  requires: ExtensionDependency[];
  issues: ImpactReason[];
  blocking: boolean;
};
export type ImpactReport = {
  engine: string;
  blocked: number;
  pending: number;
  steps: ImpactStep[];
};
export type ImpactDirectory = {
  roles: ReadonlyMap<string, { canRead: boolean; canWrite: boolean }>;
  approvers: ReadonlyMap<string, { roles: string[]; manager: boolean }>;
};
type Source = {
  code: string;
  status: string;
  published: unknown;
  features: unknown;
  extension: unknown;
  pending: number;
};

// Drop full manifests, values, roles and member IDs before keeping any rows
// across database pages. Both the upgrade command and the API use this reader.
export function inspectInstallation(
  row: Source,
  directory?: ImpactDirectory,
): ImpactStep {
  const step: ImpactStep = {
    code: /^[a-z][a-z0-9_]{0,47}$/.test(row.code) ? row.code : '(unknown)',
    enabled: row.status === 'enabled',
    pending: row.pending,
    requires: [],
    issues: [],
    blocking: false,
  };
  try {
    const definition = parseDefinition(row.published);
    const install =
      row.extension === null ? undefined : parseInstallation(row.extension);
    const { workflow } = effectiveFeatures(definition, install, row.features);
    if (install) {
      const { publisher, version, requires, engine } = install.manifest;
      Object.assign(step, { publisher, version, requires, engine });
      boundWorkflow(install);
    }
    if (
      definition.code !== row.code ||
      (install &&
        JSON.stringify(extensionDefinition(install.manifest, definition)) !==
          JSON.stringify(definition))
    ) {
      step.issues.push('configuration');
    }
    if (directory) {
      const reviewers =
        workflow?.stages.flatMap((s) => s.reviewers) ??
        definition.steps.map((s) => s.approverId);
      const { readRoles, writeRoles } = definition;
      if (
        readRoles.some((code) => !directory.roles.get(code)?.canRead) ||
        writeRoles.some((code) => !directory.roles.get(code)?.canWrite) ||
        reviewers.some((id) => {
          const user = directory.approvers.get(id);
          return (
            !user ||
            (!user.manager &&
              readRoles.length &&
              !user.roles.some((code) => readRoles.includes(code)))
          );
        })
      )
        step.issues.push('bindings');
    }
  } catch (error) {
    if (!(error instanceof StudioRuleError)) throw error;
    step.issues.push('configuration');
  }
  return step;
}

// Kahn's algorithm avoids recursion on long customer dependency chains.
// Disabled extensions still get advice, but only unreadable snapshots prevent
// migration of an inactive extension.
export function planImpact(
  input: ImpactStep[],
  engine: string = extensionEngine,
): ImpactReport {
  compareReleases(engine, engine);
  const entries = input
    .map((step) => ({ ...step, issues: [...step.issues] }))
    .sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
  const byCode = new Map(entries.map((item) => [item.code, item]));
  const waiting = new Map<ImpactStep, number>();
  const dependants = new Map<ImpactStep, ImpactStep[]>();
  const ready: ImpactStep[] = [];
  for (const step of entries) {
    if (step.engine && !supportsRelease(step.engine, engine))
      step.issues.push('engine');
    let count = 0;
    for (const need of step.requires) {
      const parent = byCode.get(need.code);
      if (
        !parent?.enabled ||
        !parent.version ||
        parent.publisher !== need.publisher ||
        !supportsRelease(need.range, parent.version)
      ) {
        if (!step.issues.includes('dependency')) step.issues.push('dependency');
      }
      if (parent) {
        const next = dependants.get(parent) ?? [];
        next.push(step);
        dependants.set(parent, next);
        count++;
      }
    }
    if (count) waiting.set(step, count);
    else ready.push(step);
  }
  function conclude(step: ImpactStep) {
    step.blocking =
      step.issues.includes('configuration') ||
      (step.enabled && step.issues.length > 0);
  }
  for (const step of ready) {
    conclude(step);
    for (const child of dependants.get(step) ?? []) {
      if (step.blocking && !child.issues.includes('upstream'))
        child.issues.push('upstream');
      const count = (waiting.get(child) ?? 1) - 1;
      if (count) waiting.set(child, count);
      else {
        waiting.delete(child);
        ready.push(child);
      }
    }
  }
  for (const step of waiting.keys()) {
    step.issues.push('cycle');
    conclude(step);
    ready.push(step);
  }
  return {
    engine,
    blocked: ready.filter((s) => s.blocking).length,
    pending: ready.reduce((sum, s) => sum + s.pending, 0),
    steps: ready,
  };
}
