import type { StudioDefinition } from './studio';
import { parseDefinition } from './studio-rules';
import type {
  StudioBindings,
  StudioTemplateDefinition,
  StudioTemplateFile,
  StudioTemplateItem,
  StudioTemplateRef,
} from './studio-template';
import {
  check,
  identifier,
  list,
  oneOf,
  shape,
  text,
} from './studio-validation';

export const studioTemplateFormat = 'opencore.studio/v1' as const;

function releaseNumber(input: unknown) {
  check(
    typeof input === 'number' &&
      Number.isInteger(input) &&
      input > 0 &&
      input <= 2147483647,
    'version',
    'Invalid template version.',
    '模板版本号应为正整数。',
  );
  return input;
}

export function parseStudioTemplateRef(input: unknown): StudioTemplateRef {
  const value = shape(input, 'ref', ['source', 'code', 'version']);
  return {
    source: oneOf(value.source, ['builtin', 'company'], 'source'),
    code: identifier(value.code, 'code'),
    version: releaseNumber(value.version),
  };
}

export function studioTemplateRef(item: StudioTemplateItem): StudioTemplateRef {
  return {
    source: item.source,
    code: item.template.definition.code,
    version: item.template.version,
  };
}

// Whitelist even on export. Never copy runtime values, user IDs, roles or
// instance-specific settings from the module row into a customer file.
function portable(def: StudioDefinition): StudioTemplateDefinition {
  return {
    code: def.code,
    name: def.name,
    ...(def.description !== undefined && { description: def.description }),
    fields: def.fields,
    steps: def.steps.map(({ name, condition }) => ({
      name,
      ...(condition && { condition }),
    })),
    reports: def.reports,
    dependencies: def.dependencies,
    scope: def.scope,
  };
}

export function createStudioTemplate(
  definition: StudioDefinition,
  code: string,
  version: number,
): StudioTemplateFile {
  return {
    format: studioTemplateFormat,
    version: releaseNumber(version),
    definition: portable(parseDefinition({ ...definition, code })),
  };
}

// Use exactly the same field, workflow, report and dependency rules as Studio.
// Reject embedded identities rather than quietly ignoring them on import.
export function parseStudioTemplate(input: unknown): StudioTemplateFile {
  const file = shape(input, '', ['format', 'version', 'definition']);
  check(
    file.format === studioTemplateFormat,
    'format',
    'Unsupported template format.',
    '模板格式不受支持，请选择业务模板文件。',
  );
  const def = shape(file.definition, 'definition', [
    'code',
    'name',
    'description',
    'fields',
    'steps',
    'reports',
    'dependencies',
    'scope',
  ]);
  const steps = list(def.steps, 'steps', 12).map((step, i) => ({
    ...shape(step, 'steps.' + i, ['name', 'condition']),
    approverId: 'unbound',
  }));
  const checked = parseDefinition({
    ...def,
    steps,
    readRoles: [],
    writeRoles: [],
  });
  return {
    format: studioTemplateFormat,
    version: releaseNumber(file.version),
    definition: portable(checked),
  };
}

export function bindStudioTemplate(
  definition: StudioTemplateDefinition,
  input: StudioBindings,
): StudioDefinition {
  const b = shape(input, 'bindings', [
    'approverIds',
    'readRoles',
    'writeRoles',
    'dependencies',
  ]);
  const approvers = list(
    b.approverIds,
    'approverIds',
    definition.steps.length,
    definition.steps.length,
  );
  const dependencies = list(
    b.dependencies,
    'dependencies',
    definition.dependencies.length,
    definition.dependencies.length,
  );
  const result = parseDefinition({
    ...definition,
    steps: definition.steps.map((s, i) => ({
      ...s,
      approverId: text(approvers[i], 'approverIds.' + i, 128),
    })),
    dependencies,
    readRoles: b.readRoles,
    writeRoles: b.writeRoles,
  });
  check(
    result.readRoles.length &&
      result.writeRoles.length &&
      result.writeRoles.every((r) => result.readRoles.includes(r)),
    'readRoles',
    'Choose at least one reader and writer. Writers must be readers.',
    '请指定读取与写入角色，写入角色必须同时可读。',
  );
  return result;
}

// Inputs below are normalized by parseDefinition/parseStudioTemplate, including
// after a JSONB round trip. Do not compare the database's key order directly.
function equal(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}
function merge<T>(base: T, current: T, incoming: T, path: string): T {
  if (equal(base, current)) return incoming;
  if (equal(incoming, base) || equal(incoming, current)) return current;
  check(
    false,
    path,
    'Local and template changes conflict at ' +
      path +
      '. Review before upgrading.',
    '本地修改与新模板冲突（' + path + '），请先在设计器中核对。',
  );
}

// Apply upstream ordering if the local keys were untouched. Otherwise keep
// local order and append new upstream keys. Never discard a conflicting edit.
function mergeKeyed<T>(
  base: T[],
  current: T[],
  incoming: T[],
  key: (value: T) => string,
  path: string,
) {
  const index = (items: T[]) => new Map(items.map((item) => [key(item), item]));
  const old = index(base),
    local = index(current),
    next = index(incoming);
  const keys = equal([...old.keys()], [...local.keys()])
    ? new Set([...next.keys(), ...local.keys()])
    : new Set([...local.keys(), ...next.keys()]);
  return [...keys].flatMap((k) => {
    const result = merge(old.get(k), local.get(k), next.get(k), path + '.' + k);
    return result === undefined ? [] : [result];
  });
}

export function planStudioUpgrade(
  installed: StudioTemplateItem,
  local: StudioDefinition,
  next: StudioTemplateItem,
): StudioTemplateDefinition {
  const old = parseStudioTemplate(installed.template);
  const release = parseStudioTemplate(next.template);
  const base = old.definition,
    incoming = release.definition;
  check(
    installed.source === next.source &&
      base.code === incoming.code &&
      release.version > old.version,
    'version',
    'Select a newer release of the same template.',
    '请选择同一来源、同一编码的更高版本模板。',
  );
  const current = portable(parseDefinition(local));
  // Preserve the local module's identity, data scope and access policy.
  // Ordered approval steps and dependencies are merged as whole sequences.
  const description = merge(
    base.description,
    current.description,
    incoming.description,
    'description',
  );
  const candidate = {
    code: current.code,
    name: current.name,
    scope: current.scope,
    description,
    fields: mergeKeyed(
      base.fields,
      current.fields,
      incoming.fields,
      (f) => f.key,
      'fields',
    ),
    reports: mergeKeyed(
      base.reports,
      current.reports,
      incoming.reports,
      (r) => r.name,
      'reports',
    ),
    steps: merge(base.steps, current.steps, incoming.steps, 'steps'),
    dependencies: merge(
      base.dependencies,
      current.dependencies,
      incoming.dependencies,
      'dependencies',
    ),
  };
  return parseStudioTemplate({ ...release, definition: candidate }).definition;
}
