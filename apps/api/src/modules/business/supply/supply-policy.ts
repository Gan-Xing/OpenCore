import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { createApiErrorBody } from '@opencore/common';
import { Prisma, type PrismaTransactionClient as Tx } from '@opencore/database';
import type {
  SupplyArea,
  SupplyItem,
  SupplyPrice,
  SupplyQuery,
} from '@opencore/contracts';

export type Session = {
  tx: Tx;
  tenantId: string;
  userId: string;
  username: string;
  roles: readonly string[];
  permissions: readonly string[];
  modules: ReadonlySet<string>;
  area: SupplyArea;
};

export function denied(): never {
  throw new ForbiddenException(
    createApiErrorBody({
      code: 'SUPPLY_FORBIDDEN',
      message: 'Your role or plan does not allow this operation.',
      details: { zh: '当前角色或套餐不允许此操作。' },
    }),
  );
}
export function missing(): never {
  throw new NotFoundException(
    createApiErrorBody({
      code: 'SUPPLY_NOT_FOUND',
      message: 'This record is not available.',
      details: { zh: '记录不存在或不可见。' },
    }),
  );
}
export function invalid(message: string, zh: string): never {
  throw new BadRequestException(
    createApiErrorBody({ code: 'SUPPLY_INVALID', message, details: { zh } }),
  );
}
export function conflict(
  message = 'The record changed. Refresh and try again.',
  zh = '记录已变更，请刷新后重试。',
): never {
  throw new ConflictException(
    createApiErrorBody({ code: 'SUPPLY_CONFLICT', message, details: { zh } }),
  );
}
export function has(s: Session, area: SupplyArea, action: string) {
  return s.permissions.includes(`business:${area}:${action}`);
}
export function requireModule(s: Session, name: string) {
  if (!s.modules.has(name)) denied();
}
export function keys(input: unknown, allowed: readonly string[]) {
  if (
    !input ||
    Array.isArray(input) ||
    typeof input !== 'object' ||
    Object.keys(input).some((k) => !allowed.includes(k))
  )
    invalid(
      'Unexpected fields. Check the submitted form.',
      '表单包含无效字段。',
    );
}
export function text(value: unknown, limit = 120): string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > limit ||
    value.includes('\0')
  )
    invalid(
      'Enter a non-empty value within the field limit.',
      '请填写有效内容，注意字数限制。',
    );
  return value.trim();
}
export function optional(value: unknown, limit = 120) {
  return value === undefined || value === '' ? undefined : text(value, limit);
}
export function id(value: unknown): string {
  if (typeof value !== 'string' || !/^[\w-]{1,128}$/.test(value))
    invalid('Choose a valid record.', '请选择有效记录。');
  return value;
}
export function day(value: unknown) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d\d-\d\d$/.test(value) ||
    value < '1900-01-01' ||
    value > '9999-12-31' ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  )
    invalid('Enter a valid calendar date.', '请输入有效的日期。');
  return new Date(value);
}
export function asDay(d: Date) {
  return d.toISOString().slice(0, 10);
}
export function revision(expected: unknown, current: number) {
  if (!Number.isSafeInteger(expected) || Number(expected) < 0)
    invalid('Revision required.', '缺少有效的版本号。');
  if (expected !== current) conflict();
}
export function decimal(value: unknown, allowZero = false) {
  if (
    typeof value !== 'string' ||
    !/^(0|[1-9][0-9]{0,11})([.][0-9]{1,2})?$/.test(value)
  )
    invalid(
      'Use up to 12 digits and 2 decimal places.',
      '请输入最多 12 位整数、2 位小数的数值。',
    );
  const result = new Prisma.Decimal(value);
  if (!allowZero && result.isZero())
    invalid(
      'Amounts and quantities must be positive.',
      '金额和数量必须大于零。',
    );
  return result;
}
export function lineItems(lines: SupplyItem[], priced = false) {
  if (!Array.isArray(lines) || !lines.length || lines.length > 50)
    invalid('Provide 1 to 50 items.', '请提供 1 至 50 行明细。');
  const seen = new Set<string>();
  return lines.map((line) => {
    keys(
      line,
      priced
        ? ['productId', 'quantity', 'unitPrice']
        : ['productId', 'quantity'],
    );
    const productId = id(line.productId);
    if (seen.has(productId))
      invalid(
        'Combine identical products into one line.',
        '同一商品请合并到一行。',
      );
    seen.add(productId);
    const quantity = decimal(line.quantity);
    const unitPrice = priced ? decimal((line as SupplyPrice).unitPrice) : null;
    if (unitPrice && unitPrice.mul(quantity).lt('0.005'))
      invalid(
        'Each line must be worth at least one cent after rounding.',
        '每行四舍五入后的金额不得小于 0.01 元。',
      );
    return { productId, quantity, unitPrice };
  });
}

export function paging(
  q: SupplyQuery,
  options: {
    filters: string[];
    statuses?: readonly string[];
    exporting?: boolean;
  },
) {
  keys(q, ['page', 'pageSize', 'search', ...options.filters]);
  const { page = 1, pageSize = 20 } = q;
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 1000000 ||
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 100
  )
    invalid('Invalid page or page size.', '页码或每页条数无效。');
  for (const key of ['id', 'warehouseId', 'productId', 'contractId'] as const)
    if (q[key] !== undefined) id(q[key]);
  if (q.status !== undefined && !options.statuses?.includes(q.status))
    invalid('Invalid status filter.', '状态筛选值无效。');
  if (q.kind !== undefined && !['purchase', 'sale'].includes(q.kind))
    invalid('Invalid order type.', '单据类别无效。');
  const from = q.from === undefined ? undefined : day(q.from);
  const to = q.to === undefined ? undefined : day(q.to);
  if (from && to && from > to)
    invalid('Invalid date range.', '开始日期不得晚于结束日期。');
  if (to) to.setUTCDate(to.getUTCDate() + 1);
  const search = optional(q.search, 100);
  return {
    page,
    pageSize,
    skip: options.exporting ? 0 : (page - 1) * pageSize,
    take: options.exporting ? 1001 : pageSize,
    createdAt: from || to ? { gte: from, lt: to } : undefined,
    match: search
      ? { contains: search, mode: 'insensitive' as const }
      : undefined,
  };
}
