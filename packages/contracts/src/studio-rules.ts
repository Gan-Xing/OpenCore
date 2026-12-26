import { matches, parseCondition, parseCell } from './studio-condition';
import { beginWorkflow, pendingReviewers, castVote } from './studio-workflow';
import type { StudioWorkflow } from './studio-extension';
import type {
  StudioAction,
  StudioDefinition,
  StudioEvent,
  StudioField,
  StudioRecord,
  StudioReport,
  StudioStep,
  StudioValue,
  StudioValues,
} from './studio';

import {
  check,
  shape,
  list,
  oneOf,
  text,
  identifier,
  numeric,
  distinct,
} from './studio-validation';
export { StudioRuleError } from './studio-validation';

function parseField(input: unknown, index: number): StudioField {
  const path = 'fields.' + index;
  const f = shape(input, path, [
    'key',
    'label',
    'kind',
    'required',
    'unique',
    'options',
    'min',
    'max',
  ]);
  const field: StudioField = {
    key: identifier(f.key, path + '.key'),
    label: text(f.label, path + '.label'),
    kind: oneOf(
      f.kind,
      ['text', 'textarea', 'number', 'date', 'select', 'boolean'],
      path + '.kind',
    ),
  };
  for (const flag of ['required', 'unique'] as const) {
    if (f[flag] === undefined) continue;
    check(
      typeof f[flag] === 'boolean',
      path + '.' + flag,
      'Expected true or false.',
      '布尔选项必须为真或假。',
    );
    field[flag] = f[flag];
  }
  if (field.kind === 'select') {
    const key = path + '.options';
    field.options = list(f.options, key, 100, 1).map((v, i) =>
      text(v, key + '.' + i, 100),
    );
    distinct(field.options, key);
  } else
    check(
      f.options === undefined,
      path + '.options',
      'Options require a select field.',
      '仅选择字段支持选项。',
    );
  for (const bound of ['min', 'max'] as const) {
    const value = f[bound];
    if (value === undefined) continue;
    check(
      field.kind === 'number' && numeric(value),
      path + '.' + bound,
      'Provide a valid numeric bound on a number field.',
      '仅数字字段支持设置有效的数值范围。',
    );
    field[bound] = value;
  }
  check(
    field.min === undefined ||
      field.max === undefined ||
      field.min <= field.max,
    path + '.max',
    'Maximum is below the minimum.',
    '最大值不能小于最小值。',
  );
  return field;
}

function parseStep(
  input: unknown,
  index: number,
  fields: StudioField[],
): StudioStep {
  const path = 'steps.' + index;
  const s = shape(input, path, ['name', 'approverId', 'condition']);
  const step: StudioStep = {
    name: text(s.name, path + '.name'),
    approverId: text(s.approverId, path + '.approverId', 128),
  };
  if (s.condition === undefined) return step;
  step.condition = parseCondition(s.condition, fields, path + '.condition');
  return step;
}

export function parseReport(
  def: Pick<StudioDefinition, 'fields'>,
  input: unknown,
  path = '',
): StudioReport {
  const r = shape(input, path, ['name', 'groupBy', 'sumField']);
  const p = path ? path + '.' : '';
  const group = def.fields.find((f) => f.key === r.groupBy);
  check(group, p + 'groupBy', 'Unknown grouping field.', '分组字段不存在。');
  const report: StudioReport = {
    name: text(r.name, p + 'name'),
    groupBy: group.key,
  };
  if (r.sumField !== undefined) {
    const field = def.fields.find((f) => f.key === r.sumField);
    check(
      field?.kind === 'number',
      p + 'sumField',
      'Choose a numeric field for the sum.',
      '请使用数字字段求和。',
    );
    report.sumField = field.key;
  }
  return report;
}

function roles(input: unknown, path: string): string[] {
  const codes = list(input, path, 100).map((code, i) => {
    check(
      typeof code === 'string' && /^[a-z][a-z0-9_.-]{0,127}$/.test(code),
      path + '.' + i,
      'Invalid role code.',
      '角色编码无效。',
    );
    return code;
  });
  distinct(codes, path);
  return codes;
}

export function parseDefinition(input: unknown): StudioDefinition {
  const d = shape(input, '', [
    'code',
    'name',
    'description',
    'fields',
    'steps',
    'reports',
    'dependencies',
    'readRoles',
    'writeRoles',
    'scope',
  ]);
  const code = identifier(d.code, 'code');
  const name = text(d.name, 'name');
  const fields = list(d.fields, 'fields', 60, 1).map(parseField);
  distinct(
    fields.map((f) => f.key),
    'fields',
    '.key',
  );
  distinct(
    fields.map((f) => f.label),
    'fields',
    '.label',
  );
  const steps = list(d.steps, 'steps', 12).map((s, i) =>
    parseStep(s, i, fields),
  );
  distinct(
    steps.map((s) => s.name),
    'steps',
    '.name',
  );
  const reports = list(d.reports, 'reports', 20).map((r, i) =>
    parseReport({ fields }, r, 'reports.' + i),
  );
  distinct(
    reports.map((r) => r.name),
    'reports',
    '.name',
  );
  const dependencies = list(d.dependencies, 'dependencies', 20).map((dep, i) =>
    identifier(dep, 'dependencies.' + i),
  );
  check(
    !dependencies.includes(code),
    'dependencies',
    'A module cannot depend on itself.',
    '模块不能依赖自身。',
  );
  distinct(dependencies, 'dependencies');
  return {
    code,
    name,
    ...(d.description === undefined
      ? {}
      : { description: text(d.description, 'description', 500, true) }),
    fields,
    steps,
    reports,
    dependencies,
    readRoles: roles(d.readRoles, 'readRoles'),
    writeRoles: roles(d.writeRoles, 'writeRoles'),
    scope: oneOf(d.scope, ['all', 'own'], 'scope'),
  };
}

function isBlank(value: unknown) {
  return (
    value === undefined ||
    value === null ||
    (typeof value === 'string' && !value.trim())
  );
}

export function parseValues(
  def: Pick<StudioDefinition, 'fields'>,
  input: unknown,
): StudioValues {
  const data = shape(
    input,
    '',
    def.fields.map((f) => f.key),
  );
  const result: StudioValues = {};
  for (const field of def.fields) {
    const raw = data[field.key];
    if (isBlank(raw)) {
      check(
        !field.required,
        field.key,
        field.key + ' is required.',
        '请填写必填字段「' + field.label + '」。',
      );
    } else result[field.key] = parseCell(field, raw, field.key);
  }
  return result;
}

// Validate a whole row before updating any index so a failed import does not
// reserve the non-conflicting columns of a rejected row.
export function createUniqueCheck(
  def: StudioDefinition,
  rows: StudioValues[] = [],
) {
  const columns = def.fields
    .filter((f) => f.unique)
    .map((f) => ({ field: f, seen: new Set<StudioValue>() }));
  const add = (row: StudioValues) => {
    const pending = columns.map(({ field, seen }) => {
      const raw = row[field.key];
      if (isBlank(raw)) return;
      const value = typeof raw === 'string' ? raw.trim() : raw;
      check(
        !seen.has(value),
        field.key,
        field.key + ' must be unique.',
        '字段「' + field.label + '」的值必须唯一。',
      );
      return { seen, value };
    });
    for (const entry of pending) if (entry) entry.seen.add(entry.value);
  };
  for (const row of rows) add(row);
  return add;
}

export function assertUnique(
  def: StudioDefinition,
  rows: StudioValues[],
): void {
  createUniqueCheck(def, rows);
}

export function assertCompatible(
  before: StudioDefinition,
  after: StudioDefinition,
  rows: StudioValues[],
): void {
  check(
    before.code === after.code,
    'code',
    'Module code cannot change.',
    '模块编码不可修改。',
  );
  for (const field of before.fields) {
    const next = after.fields.find((f) => f.key === field.key);
    if (next?.kind === field.kind) continue;
    check(
      !rows.some((r) => !isBlank(r[field.key])),
      field.key,
      'Cannot remove or change the type of populated field ' + field.key + '.',
      '已有记录使用字段「' + field.label + '」，不可删除或改变其类型。',
    );
  }
  const add = createUniqueCheck(after);
  for (const row of rows) add(parseValues(after, row));
}

// Shared by actual submissions and read-only side-by-side simulations.
export function submissionSteps(
  definition: StudioDefinition,
  values: StudioValues,
  actorId: string,
  workflow?: StudioWorkflow,
): StudioRecord['steps'] {
  check(
    workflow || definition.steps.length,
    'steps',
    'No approval workflow configured.',
    '尚未配置审批流程。',
  );
  const data = parseValues(definition, values);
  return workflow
    ? beginWorkflow(workflow, data, actorId)
    : definition.steps
        .filter((s) => matches(s, data))
        .map(({ name, approverId, condition }) => ({
          name,
          approverId,
          ...(condition ? { condition: { ...condition } } : {}),
        }));
}

export function transition(
  record: StudioRecord,
  definition: StudioDefinition,
  action: StudioAction,
  actorId: string,
  comment?: string,
  workflow?: StudioWorkflow,
): StudioRecord {
  oneOf(
    action,
    ['submit', 'withdraw', 'approve', 'reject', 'return'],
    'action',
  );
  check(
    typeof actorId === 'string' && actorId.trim(),
    'actorId',
    'Missing actor.',
    '缺少操作人。',
  );
  const note = comment === undefined ? '' : text(comment, 'comment', 500, true);
  const event: StudioEvent = {
    action,
    actorId,
    at: new Date().toISOString(),
    ...(note ? { comment: note } : {}),
  };
  const next = { ...record, history: [...record.history, event] };
  if (action === 'submit' || action === 'withdraw') {
    check(
      actorId === record.createdBy,
      'actorId',
      'Only the creator may submit or withdraw.',
      '仅创建人可提交或撤回。',
    );
  }
  if (action === 'submit') {
    check(
      ['draft', 'rejected', 'returned'].includes(record.status),
      'status',
      'Record cannot be submitted in this state.',
      '当前状态不能提交审批。',
    );
    // Pending approvals follow this snapshot even after publishing a new version.
    next.steps = submissionSteps(definition, record.values, actorId, workflow);
    next.status = next.steps.length ? 'pending' : 'approved';
    next.stepIndex = 0;
  } else {
    const current = record.steps[record.stepIndex];
    check(
      record.status === 'pending' && current,
      'status',
      'No current approval step.',
      '当前没有待处理的审批。',
    );
    event.step = current.name;
    check(
      action === 'withdraw' || pendingReviewers(current).includes(actorId),
      'actorId',
      'Only the assigned approver may decide.',
      '仅当前审批人可处理。',
    );
    if (current.ballot && (action === 'reject' || action === 'return'))
      check(
        note,
        'comment',
        'Provide a reason for returning or rejecting.',
        '退回或拒绝时需要填写原因。',
      );
    switch (action) {
      case 'withdraw':
        next.status = 'draft';
        break;
      case 'return':
        next.status = 'returned';
        break;
      case 'reject':
        next.status = 'rejected';
        break;
      case 'approve':
        if (current.ballot) {
          const vote = castVote(current, actorId);
          next.steps = record.steps.map((s, i) =>
            i === record.stepIndex ? vote.step : s,
          );
          if (!vote.complete) break;
        }
        next.stepIndex++;
        if (next.stepIndex === next.steps.length) next.status = 'approved';
        break;
    }
  }
  return next;
}
