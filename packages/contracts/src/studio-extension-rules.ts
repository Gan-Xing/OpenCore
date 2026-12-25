import type { StudioDefinition, StudioValues } from './studio';
import type {
  ExtensionIdentity,
  ExtensionManifest,
  ExtensionRange,
  ExtensionInstallation,
  ExtensionInstall,
  StudioWorkflow,
  StudioFeatures,
} from './studio-extension';
import { signalKinds } from './studio-extension';
import { parseDefinition, parseValues } from './studio-rules';
import { parseCondition, matches } from './studio-condition';
import { parseFeatures } from './studio-pivot';
import { parseWorkflow } from './studio-workflow';
import {
  check,
  distinct,
  list,
  oneOf,
  shape,
  text,
  identifier,
} from './studio-validation';

import { extensionEngine } from './extension-engine';
export { extensionEngine } from './extension-engine';
export const extensionFormat = 'opencore.extension/v1' as const;
export const extensionBytes = 512 * 1024;

function version(raw: unknown, path: string) {
  check(
    typeof raw === 'string' &&
      /^(0|[1-9][0-9]{0,5})(\.(0|[1-9][0-9]{0,5})){2}$/.test(raw),
    path,
    'Expected a stable major.minor.patch version.',
    '使用三段稳定版本号，每段最多 6 位数字。',
  );
  return raw;
}
export function compareReleases(a: string, b: string) {
  const left = version(a, 'version').split('.').map(Number),
    right = version(b, 'version').split('.').map(Number);
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}
function parseRange(raw: unknown, path: string): ExtensionRange {
  const d = shape(raw, path, ['min', 'maxExclusive']);
  const min = version(d.min, path + '.min'),
    maxExclusive = version(d.maxExclusive, path + '.maxExclusive');
  check(
    compareReleases(min, maxExclusive) < 0,
    path,
    'Empty compatibility range.',
    '兼容区间的上限必须大于下限。',
  );
  return { min, maxExclusive };
}
export function supportsRelease(range: ExtensionRange, candidate: string) {
  return (
    compareReleases(candidate, range.min) >= 0 &&
    compareReleases(candidate, range.maxExclusive) < 0
  );
}
export function extensionIdentity({
  publisher,
  code,
  version,
}: ExtensionIdentity): ExtensionIdentity {
  return { publisher, code, version };
}
export function assertEngine(
  manifest: ExtensionManifest,
  engine: string = extensionEngine,
) {
  const { min, maxExclusive } = manifest.engine;
  check(
    supportsRelease(manifest.engine, engine),
    'engine',
    'Extension API ' +
      engine +
      ' is outside [' +
      min +
      ', ' +
      maxExclusive +
      ').',
    '当前扩展接口 ' +
      engine +
      ' 不在兼容区间 [' +
      min +
      ', ' +
      maxExclusive +
      ') 内。',
  );
}

export function extensionSlots(manifest: ExtensionManifest) {
  return [
    ...new Set(manifest.workflow?.stages.flatMap((s) => s.reviewers) ?? []),
  ];
}

export function parseExtension(input: unknown): ExtensionManifest {
  const raw = shape(input, 'manifest', [
    'format',
    'publisher',
    'code',
    'version',
    'engine',
    'name',
    'description',
    'requires',
    'fields',
    'rules',
    'workflow',
    'pivots',
    'events',
  ]);
  check(
    raw.format === extensionFormat,
    'format',
    'Unsupported extension format.',
    '请选择有效的 OpenCore 扩展包。',
  );
  check(
    new TextEncoder().encode(JSON.stringify(raw)).length <= extensionBytes,
    'manifest',
    'Extension exceeds 512 KiB.',
    '扩展包不能超过 512 KiB。',
  );
  const code = identifier(raw.code, 'code');
  const requires = list(raw.requires, 'requires', 20).map((v, i) => {
    const path = 'requires.' + i;
    const dep = shape(v, path, ['publisher', 'code', 'range']);
    return {
      publisher: identifier(dep.publisher, path + '.publisher'),
      code: identifier(dep.code, path + '.code'),
      range: parseRange(dep.range, path + '.range'),
    };
  });
  const def = parseDefinition({
    code,
    name: raw.name,
    description: raw.description,
    fields: raw.fields,
    dependencies: requires.map((r) => r.code),
    scope: 'own',
    steps: [],
    reports: [],
    readRoles: [],
    writeRoles: [],
  });
  const rules = list(raw.rules, 'rules', 30).map((v, i) => {
    const path = 'rules.' + i;
    const rule = shape(v, path, ['when', 'require', 'message']);
    const required = list(rule.require, path + '.require', 20, 1).map(
      (k, j) => {
        const key = identifier(k, path + '.require.' + j);
        check(
          def.fields.some((f) => f.key === key),
          path + '.require.' + j,
          'Unknown required field.',
          '条件必填规则引用了不存在的字段。',
        );
        return key;
      },
    );
    distinct(required, path + '.require');
    return {
      when: parseCondition(rule.when, def.fields, path + '.when'),
      require: required,
      message: text(rule.message, path + '.message', 200),
    };
  });
  const features = parseFeatures(
    { workflow: raw.workflow, pivots: raw.pivots },
    def.fields,
  );
  const events = list(raw.events, 'events', signalKinds.length).map((v, i) =>
    oneOf(v, signalKinds, 'events.' + i),
  );
  distinct(events, 'events');
  const manifest: ExtensionManifest = {
    format: extensionFormat,
    publisher: identifier(raw.publisher, 'publisher'),
    code,
    version: version(raw.version, 'version'),
    engine: parseRange(raw.engine, 'engine'),
    name: def.name,
    ...(def.description !== undefined && { description: def.description }),
    requires,
    fields: def.fields,
    rules,
    ...features,
    events,
  };
  for (const slot of extensionSlots(manifest))
    identifier(slot, 'workflow.slots');
  return manifest;
}

export function compareExtensions(
  previous: ExtensionManifest,
  next: ExtensionManifest,
) {
  check(
    previous.publisher === next.publisher && previous.code === next.code,
    'publisher',
    'Extension identity mismatch.',
    '请使用同一发布者、同一编码的扩展。',
  );
  check(
    compareReleases(next.version, previous.version) > 0,
    'version',
    'Only a newer release can be installed.',
    '只能安装更高版本。',
  );
  const before = new Map(previous.fields.map((f) => [f.key, f]));
  const after = new Map(next.fields.map((f) => [f.key, f]));
  return {
    added: [...after.keys()].filter((k) => !before.has(k)),
    changed: [...before.keys()].filter(
      (k) =>
        after.has(k) &&
        JSON.stringify(before.get(k)) !== JSON.stringify(after.get(k)),
    ),
    removed: [...before.keys()].filter((k) => !after.has(k)),
  };
}

export function assertDependencies(
  manifest: ExtensionManifest,
  available: ExtensionIdentity[],
) {
  for (const dep of manifest.requires) {
    const found = available.find(
      (e) => e.code === dep.code && e.publisher === dep.publisher,
    );
    const name =
      dep.publisher +
      '/' +
      dep.code +
      ' [' +
      dep.range.min +
      ', ' +
      dep.range.maxExclusive +
      ')';
    check(
      found && supportsRelease(dep.range, found.version),
      'requires.' + dep.code,
      'Missing or incompatible dependency: ' + name,
      '缺少依赖或版本不兼容，请启用 ' + name + '。',
    );
  }
}

export function parseInstallation(input: unknown): ExtensionInstallation {
  const raw = shape(input, 'installation', ['manifest', 'bindings']);
  const manifest = parseExtension(raw.manifest);
  const slots = extensionSlots(manifest);
  const bindings = list(
    raw.bindings,
    'bindings',
    slots.length,
    slots.length,
  ).map((v, i) => {
    const path = 'bindings.' + i;
    const obj = shape(v, path, ['slot', 'userId']);
    const slot = identifier(obj.slot, path + '.slot');
    check(
      slots.includes(slot),
      path + '.slot',
      'Unknown reviewer slot.',
      '未知的审批岗位。',
    );
    return { slot, userId: text(obj.userId, path + '.userId', 128) };
  });
  distinct(
    bindings.map((b) => b.slot),
    'bindings',
    '.slot',
  );
  return { manifest, bindings };
}

export function boundWorkflow(
  installation: ExtensionInstallation,
): StudioWorkflow | undefined {
  const { manifest, bindings } = installation;
  if (!manifest.workflow) return;
  const bound = new Map(bindings.map((b) => [b.slot, b.userId]));
  return parseWorkflow(
    {
      stages: manifest.workflow.stages.map((s) => ({
        ...s,
        reviewers: s.reviewers.map((slot) => bound.get(slot)),
      })),
    },
    manifest.fields,
  );
}

export function effectiveFeatures(
  def: StudioDefinition,
  installation: ExtensionInstallation | undefined,
  input: unknown,
) {
  const local: StudioFeatures =
    input === null || input === undefined
      ? { pivots: [] }
      : parseFeatures(input, def.fields);
  const workflow =
    local.workflow ?? (installation && boundWorkflow(installation));
  const pivots = [...(installation?.manifest.pivots ?? []), ...local.pivots];
  check(
    new Set(pivots.map((p) => p.name)).size === pivots.length,
    'features.pivots',
    'A local and a packaged report have the same name.',
    '企业报表和扩展提供的报表不能重名。',
  );
  return { local, workflow, pivots };
}

export function extensionDefinition(
  m: ExtensionManifest,
  access: Pick<ExtensionInstall, 'readRoles' | 'writeRoles' | 'scope'>,
): StudioDefinition {
  const def = parseDefinition({
    code: m.code,
    name: m.name,
    description: m.description,
    fields: m.fields,
    dependencies: m.requires.map((d) => d.code),
    steps: [],
    reports: [],
    scope: access.scope,
    readRoles: access.readRoles,
    writeRoles: access.writeRoles,
  });
  check(
    def.readRoles.length &&
      def.writeRoles.length &&
      def.writeRoles.every((r) => def.readRoles.includes(r)),
    'readRoles',
    'Assign writers and readers. Writers must have read access.',
    '请明确指定读写角色，写入者须同时可读。',
  );
  return def;
}

export function activeExtensionRules(
  rules: ExtensionManifest['rules'],
  values: StudioValues,
) {
  return rules.filter((rule) => matches({ condition: rule.when }, values));
}
export function enforceExtensionRules(
  manifest: ExtensionManifest,
  values: StudioValues,
) {
  for (const rule of activeExtensionRules(manifest.rules, values)) {
    for (const field of rule.require) {
      check(
        values[field] !== undefined &&
          values[field] !== null &&
          values[field] !== '',
        field,
        rule.message,
        rule.message,
      );
    }
  }
}

export function validateExtensionRecord(
  manifest: ExtensionManifest,
  raw: unknown,
): StudioValues {
  const values = parseValues(manifest, raw);
  enforceExtensionRules(manifest, values);
  return values;
}
