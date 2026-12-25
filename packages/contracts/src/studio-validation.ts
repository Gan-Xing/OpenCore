export class StudioRuleError extends Error {
  constructor(
    message: string,
    readonly zh: string,
    readonly path = '',
  ) {
    super(message);
    this.name = 'StudioRuleError';
  }
}

export function check(
  ok: unknown,
  path: string,
  en: string,
  zh: string,
): asserts ok {
  if (!ok) throw new StudioRuleError(en, zh, path);
}

type Data = Record<string, unknown>;
function object(value: unknown, path: string): Data {
  check(
    value !== null &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      (Object.getPrototypeOf(value) === Object.prototype ||
        Object.getPrototypeOf(value) === null),
    path,
    'Expected an object.',
    '请提供有效的对象。',
  );
  return value as Data;
}

export function shape(input: unknown, path: string, names: string[]): Data {
  const value = object(input, path);
  check(
    Object.keys(value).every((k) => names.includes(k)),
    path,
    'Unexpected property.',
    '存在不支持的属性。',
  );
  return value;
}

export function list(
  value: unknown,
  path: string,
  limit: number,
  min = 0,
): unknown[] {
  check(
    Array.isArray(value) && value.length >= min && value.length <= limit,
    path,
    'Expected a list with ' + min + ' to ' + limit + ' items.',
    '列表项数应在 ' + min + ' 至 ' + limit + ' 之间。',
  );
  return Array.from(value);
}

export function oneOf<const T extends readonly string[]>(
  value: unknown,
  allowed: T,
  path: string,
): T[number] {
  check(
    typeof value === 'string' && (allowed as readonly string[]).includes(value),
    path,
    'Unsupported option.',
    '选项无效。',
  );
  return value;
}

// Keep all strings round-trippable through PostgreSQL JSONB and XLSX XML.
export function validCharacters(value: string) {
  return !/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u.test(
    value,
  );
}

export function text(
  input: unknown,
  path: string,
  max = 80,
  optional = false,
): string {
  check(typeof input === 'string', path, 'Expected text.', '请提供文本。');
  const value = input.trim();
  check(
    validCharacters(value),
    path,
    'Text contains an unsupported character.',
    '文本包含不支持的字符。',
  );
  check(
    (optional || value.length > 0) && value.length <= max,
    path,
    'Enter text up to ' + max + ' characters.',
    '请填写不超过 ' + max + ' 个字符的文本。',
  );
  return value;
}

export function identifier(value: unknown, path: string): string {
  check(
    typeof value === 'string' &&
      /^[a-z][a-z0-9_]{0,47}$/.test(value) &&
      value !== 'prototype' &&
      !Object.hasOwn(Object.prototype, value),
    path,
    'Use a non-reserved lowercase identifier of up to 48 characters.',
    '请使用小写字母开头的非保留标识，限 48 位小写字母、数字或下划线。',
  );
  return value;
}

export function numeric(x: unknown): x is number {
  return (
    typeof x === 'number' &&
    Number.isFinite(x) &&
    Math.abs(x) <= Number.MAX_SAFE_INTEGER
  );
}

export function distinct(values: string[], path: string, property = '') {
  const found = new Set<string>();
  values.forEach((value, i) => {
    check(
      !found.has(value),
      path + '.' + i + property,
      'Duplicate value.',
      '名称、标识或选项不可重复。',
    );
    found.add(value);
  });
}
