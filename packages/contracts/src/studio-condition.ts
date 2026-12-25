import type {
  StudioField,
  StudioValue,
  StudioValues,
  StudioStep,
} from './studio';
import {
  check,
  numeric,
  validCharacters,
  shape,
  oneOf,
} from './studio-validation';

export function parseCell(
  field: StudioField,
  raw: unknown,
  path: string,
): StudioValue {
  const value = typeof raw === 'string' ? raw.trim() : raw;
  const en = 'Invalid value for ' + field.key + '.';
  const zh = '字段「' + field.label + '」的值无效。';
  switch (field.kind) {
    case 'number':
      check(numeric(value), path, en, zh + '请填写有效的数字。');
      check(
        (field.min === undefined || value >= field.min) &&
          (field.max === undefined || value <= field.max),
        path,
        'Number outside permitted range for ' + field.key + '.',
        zh + '数值超出允许范围。',
      );
      return value;
    case 'boolean':
      check(typeof value === 'boolean', path, en, zh + '请使用布尔值。');
      return value;
    case 'date':
      check(
        typeof value === 'string' &&
          /^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value) &&
          Number.isFinite(Date.parse(value)) &&
          new Date(value).toISOString().slice(0, 10) === value,
        path,
        en,
        zh + '请填写有效的 YYYY-MM-DD 日期。',
      );
      return value;
    case 'select':
      check(
        typeof value === 'string' && field.options?.includes(value),
        path,
        en,
        zh + '请选择已配置的选项。',
      );
      return value;
    case 'text':
    case 'textarea': {
      const max = field.kind === 'text' ? 500 : 5000;
      check(typeof value === 'string' && validCharacters(value), path, en, zh);
      check(
        !!value && value.length <= max,
        path,
        'Enter text up to ' + max + ' characters for ' + field.key + '.',
        zh + '请填写不超过 ' + max + ' 个字符的文本。',
      );
      return value;
    }
  }
}

export function parseCondition(
  input: unknown,
  fields: StudioField[],
  base: string,
): NonNullable<StudioStep['condition']> {
  const condition = shape(input, base, ['field', 'op', 'value']);
  const field = fields.find((f) => f.key === condition.field);
  check(
    field,
    base + '.field',
    'Unknown field in condition.',
    '审批条件引用的字段不存在。',
  );
  const op = oneOf(
    condition.op,
    ['eq', 'gt', 'gte', 'lt', 'lte'],
    base + '.op',
  );
  check(
    field.kind === 'number' || op === 'eq',
    base + '.op',
    'Only numbers support range comparisons.',
    '非数字字段只能按相等比较。',
  );
  return {
    field: field.key,
    op,
    value: parseCell(field, condition.value, base + '.value'),
  };
}

export function matches(
  step: Pick<StudioStep, 'condition'>,
  values: StudioValues,
): boolean {
  if (!step.condition) return true;
  const { field, op, value } = step.condition;
  const actual = values[field];
  if (op === 'eq') return actual === value;
  if (typeof actual !== 'number' || typeof value !== 'number') return false;
  switch (op) {
    case 'gt':
      return actual > value;
    case 'gte':
      return actual >= value;
    case 'lt':
      return actual < value;
    case 'lte':
      return actual <= value;
  }
}
