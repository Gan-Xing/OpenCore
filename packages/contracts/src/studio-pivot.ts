import type {
  PivotReport,
  PivotDimension,
  PivotValue,
  PivotSelection,
  PivotInput,
  StudioFeatures,
} from './studio-extension';
import type { StudioField, StudioValues } from './studio';
import {
  check,
  distinct,
  list,
  oneOf,
  shape,
  text,
  numeric,
  validCharacters,
} from './studio-validation';
import { parseCell } from './studio-condition';
import { parseWorkflow } from './studio-workflow';

function dimension(
  input: unknown,
  path: string,
  fields: StudioField[],
): PivotDimension {
  const dim = shape(input, path, ['field', 'period']);
  const field = fields.find((f) => f.key === dim.field);
  check(
    field && field.kind !== 'textarea',
    path,
    'Choose a groupable field.',
    '分组字段无效，请使用长文本以外的字段。',
  );
  const result: PivotDimension = { field: field.key };
  if (dim.period !== undefined) {
    check(
      field.kind === 'date',
      path + '.period',
      'Choose a date field for periods.',
      '按周期分组仅适用于日期字段。',
    );
    result.period = oneOf(
      dim.period,
      ['day', 'month', 'quarter', 'year'],
      path + '.period',
    );
  }
  return result;
}

export function parsePivot(
  input: unknown,
  fields: StudioField[],
  path = 'report',
): PivotReport {
  const raw = shape(input, path, ['name', 'metric', 'field', 'row', 'column']);
  const metric = oneOf(
    raw.metric,
    ['count', 'sum', 'avg', 'min', 'max'],
    path + '.metric',
  );
  const report: PivotReport = {
    name: text(raw.name, path + '.name'),
    row: dimension(raw.row, path + '.row', fields),
    metric,
  };
  if (raw.column !== undefined) {
    report.column = dimension(raw.column, path + '.column', fields);
    check(
      report.row.field !== report.column.field ||
        (report.row.period ?? 'day') !== (report.column.period ?? 'day'),
      path + '.column',
      'Choose different dimensions.',
      '行和列不能使用相同的分组。',
    );
  }
  if (metric !== 'count') {
    const field = fields.find((f) => f.key === raw.field);
    check(
      field?.kind === 'number',
      path + '.field',
      'Choose a numeric value field.',
      '请指定数字字段。',
    );
    report.field = field.key;
  } else
    check(
      raw.field === undefined,
      path + '.field',
      'Record count does not take a field.',
      '计数按记录统计，无需指标字段。',
    );
  return report;
}

export function parsePivotRange(
  input: unknown,
  fields: StudioField[],
): PivotInput['date'] {
  if (input === undefined) return;
  const d = shape(input, 'date', ['field', 'from', 'to']);
  const field = fields.find((f) => d.field === f.key);
  check(
    field?.kind === 'date',
    'date',
    'Select a valid date field.',
    '请选择有效的日期字段。',
  );
  const from = String(parseCell(field, d.from, 'date.from')),
    to = String(parseCell(field, d.to, 'date.to'));
  check(
    from <= to,
    'date',
    'Start must not exceed end.',
    '开始日期不能晚于结束日期。',
  );
  return { field: field.key, from, to };
}

function validLabel(v: unknown): v is PivotValue {
  return (
    v === null ||
    typeof v === 'boolean' ||
    numeric(v) ||
    (typeof v === 'string' && v.length <= 500 && validCharacters(v))
  );
}

export function parseSelection(
  input: unknown,
  report: PivotReport,
): PivotSelection {
  const s = shape(input, 'selection', ['row', 'column']);
  const result: PivotSelection = {};
  for (const k of ['row', 'column'] as const) {
    const v = s[k];
    if (v === undefined) continue;
    check(
      report[k] && validLabel(v),
      'selection.' + k,
      'Invalid drill-down value.',
      '下钻参数无效。',
    );
    result[k] = v;
  }
  return result;
}

export function pivotLabel(
  dim: PivotDimension,
  values: StudioValues,
): PivotValue {
  const value = values[dim.field] ?? null;
  if (!dim.period || value === null || typeof value !== 'string') return value;
  switch (dim.period) {
    case 'year':
      return value.slice(0, 4);
    case 'quarter':
      return (
        value.slice(0, 4) + '-Q' + Math.ceil(Number(value.slice(5, 7)) / 3)
      );
    case 'month':
      return value.slice(0, 7);
    case 'day':
      return value;
  }
}

export function parseFeatures(
  input: unknown,
  fields: StudioField[],
): StudioFeatures {
  const f = shape(input, 'features', ['workflow', 'pivots']);
  const pivots = list(f.pivots, 'pivots', 20).map((p, i) =>
    parsePivot(p, fields, 'pivots.' + i),
  );
  distinct(
    pivots.map((p) => p.name),
    'pivots',
    '.name',
  );
  return {
    ...(f.workflow !== undefined && {
      workflow: parseWorkflow(f.workflow, fields),
    }),
    pivots,
  };
}
