import {
  supplyLookupKinds,
  type SupplyContract,
  type SupplyLookup,
  type SupplyOptionPage,
  type SupplySaveSupplier,
  type SupplySaveWarehouse,
  type SupplySupplier,
  type SupplyWarehouse,
} from '@opencore/contracts';
import { Prisma } from '@opencore/database';
import type { BusinessSupplier, BusinessWarehouse } from '@prisma/client';
import {
  asDay,
  conflict,
  day,
  denied,
  has,
  id,
  invalid,
  keys,
  missing,
  optional,
  requireModule,
  revision,
  text,
  type Session,
} from './supply-policy';
import {
  approved,
  choices,
  reviewers,
  shortages,
  sourceRecord,
} from './supply-sources';

export function warehouseView(r: BusinessWarehouse): SupplyWarehouse {
  return {
    id: r.id,
    name: r.name,
    code: r.code,
    location: r.location ?? undefined,
    enabled: r.enabled,
    revision: r.revision,
  };
}
export function supplierView(r: BusinessSupplier): SupplySupplier {
  return {
    id: r.id,
    name: r.name,
    code: r.code,
    contact: r.contact ?? undefined,
    phone: r.phone ?? undefined,
    enabled: r.enabled,
    revision: r.revision,
    sourceRecordId: r.sourceRecordId ?? undefined,
    expires: r.expires ? asDay(r.expires) : undefined,
  };
}
function fields(body: SupplySaveSupplier | SupplySaveWarehouse) {
  if (
    typeof body.enabled !== 'boolean' ||
    (!body.id && body.revision !== undefined) ||
    body.id === ''
  )
    invalid('Check the status and revision.', '请检查启用状态及版本。');
  const code = text(body.code, 40).toUpperCase();
  if (!/^[\p{L}\p{N}][\p{L}\p{N}_.-]{0,39}$/u.test(code))
    invalid(
      'Use letters, digits, dashes or dots in the code.',
      '编码可含中英文、数字、点、下划线和短横线。',
    );
  return { code, name: text(body.name), enabled: body.enabled };
}
export const openStatuses = [
  'pending',
  'review',
  'approved',
  'ordered',
  'partial',
];
export async function saveWarehouse(s: Session, b: SupplySaveWarehouse) {
  keys(b, ['id', 'revision', 'code', 'name', 'enabled', 'location']);
  const data = { ...fields(b), location: optional(b.location, 240) ?? null };
  const { tx, tenantId } = s;
  if (b.id === undefined)
    return warehouseView(
      await tx.businessWarehouse.create({ data: { tenantId, ...data } }),
    );
  const where = { tenantId, id: id(b.id) };
  const old = await tx.businessWarehouse.findFirst({ where });
  if (!old) missing();
  revision(b.revision, old.revision);
  if (old.code !== data.code)
    invalid('Warehouse codes are permanent.', '仓库编码不可更改。');
  if (
    !data.enabled &&
    ((await tx.businessStock.count({
      where: { tenantId, warehouseId: b.id, onHand: { gt: 0 } },
    })) ||
      (await tx.businessOrder.count({
        where: { tenantId, warehouseId: b.id, status: { in: openStatuses } },
      })))
  )
    conflict(
      'Clear stock and finish open orders before disabling the warehouse.',
      '仓库还有库存或未结单据，暂不能停用。',
    );
  return warehouseView(
    await tx.businessWarehouse.update({
      where: { tenantId_id: where },
      data: { ...data, revision: { increment: 1 } },
    }),
  );
}
export async function saveSupplier(s: Session, b: SupplySaveSupplier) {
  keys(b, [
    'id',
    'revision',
    'code',
    'name',
    'enabled',
    'contact',
    'phone',
    'expires',
    'sourceRecordId',
  ]);
  const data = {
    ...fields(b),
    contact: optional(b.contact, 80) ?? null,
    phone: optional(b.phone, 60) ?? null,
    expires: b.expires !== undefined ? day(b.expires) : null,
  };
  const { tx, tenantId } = s;
  if (b.id === undefined) {
    const sourceRecordId =
      b.sourceRecordId !== undefined ? id(b.sourceRecordId) : undefined;
    if (sourceRecordId) {
      const ref = await sourceRecord(s, 'supplier', sourceRecordId);
      if (
        ref.code?.trim().toUpperCase() !== data.code ||
        ref.name?.trim() !== data.name ||
        (ref.date || undefined) !== b.expires
      )
        invalid(
          'Keep the approved supplier name, code and expiry date.',
          '供应商名称、编号和资质到期日须与准入记录一致。',
        );
    }
    return supplierView(
      await tx.businessSupplier.create({
        data: { tenantId, sourceRecordId, ...data },
      }),
    );
  }
  const where = { tenantId, id: id(b.id) };
  const old = await tx.businessSupplier.findFirst({ where });
  if (!old) missing();
  revision(b.revision, old.revision);
  if (
    data.code !== old.code ||
    (b.sourceRecordId !== undefined &&
      b.sourceRecordId !== old.sourceRecordId) ||
    (old.sourceRecordId &&
      (data.name !== old.name ||
        data.expires?.getTime() !== old.expires?.getTime()))
  )
    invalid(
      'Keep the original code and the approved supplier identity.',
      '不能修改供应商编号及准入记录已确认的身份信息。',
    );
  if (
    (!data.enabled || old.name !== data.name) &&
    (await tx.businessOrder.count({
      where: { tenantId, supplierId: b.id, status: { in: openStatuses } },
    }))
  )
    conflict(
      'Finish pending purchases before renaming or disabling the supplier.',
      '供应商有未结采购，暂不能更名或停用。',
    );
  return supplierView(
    await tx.businessSupplier.update({
      where: { tenantId_id: where },
      data: { ...data, revision: { increment: 1 } },
    }),
  );
}
export async function warehouse(s: Session, warehouseId: string) {
  return (
    (await s.tx.businessWarehouse.findFirst({
      where: { tenantId: s.tenantId, id: id(warehouseId), enabled: true },
    })) ?? missing()
  );
}
export async function supplier(s: Session, supplierId: string) {
  const item = await s.tx.businessSupplier.findFirst({
    where: { tenantId: s.tenantId, id: id(supplierId), enabled: true },
  });
  if (!item) missing();
  if (item.expires && asDay(item.expires) < asDay(new Date()))
    invalid('Supplier authorization expired.', '供应商资质已过期。');
  return item;
}
export async function products(s: Session, ids: string[]) {
  const items = await s.tx.businessProduct.findMany({
    where: {
      tenantId: s.tenantId,
      id: { in: ids },
      archivedAt: null,
      status: 'active',
    },
  });
  if (items.length !== ids.length) missing();
  return new Map(
    items.map((p) => [p.id, { sku: p.sku, name: p.name, unit: p.unit }]),
  );
}

export async function lookups(
  s: Session,
  b: SupplyLookup,
): Promise<SupplyOptionPage> {
  keys(b, ['resource', 'search', 'id', 'page']);
  const page = b.page ?? 1;
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 100000 ||
    !supplyLookupKinds.includes(b.resource)
  )
    invalid('Invalid lookup.', '无效的查询条件。');
  const query = optional(b.search, 100);
  const match = query
    ? { contains: query, mode: 'insensitive' as const }
    : undefined;
  const filter = b.id === undefined ? undefined : id(b.id);
  const skip = (page - 1) * 30,
    take = 31;
  const o = { match, id: filter, skip, take };
  const { tx, tenantId } = s;
  const base = { tenantId, id: filter };
  const args = {
    skip,
    take,
    orderBy: [{ name: 'asc' as const }, { id: 'asc' as const }],
  };
  const byName = {
    ...base,
    enabled: true,
    ...(match && { OR: [{ code: match }, { name: match }] }),
  };
  if (b.resource === 'warehouse') {
    const list = await tx.businessWarehouse.findMany({
      ...args,
      where: byName,
    });
    return choices(
      list.map((w) => ({ id: w.id, label: w.code + ' · ' + w.name })),
    );
  }
  if (b.resource === 'product') {
    const list = await tx.businessProduct.findMany({
      ...args,
      where: {
        ...base,
        status: 'active',
        archivedAt: null,
        ...(match && { OR: [{ sku: match }, { name: match }] }),
      },
    });
    return choices(
      list.map((p) => ({
        id: p.id,
        label: p.sku + ' · ' + p.name + ' (' + p.unit + ')',
        unit: p.unit,
        name: p.name,
        code: p.sku,
      })),
    );
  }
  if (s.area === 'fulfillment' && b.resource === 'contract') {
    requireModule(s, 'business.commerce');
    if (
      !s.permissions.includes('business:commerce:read') ||
      !has(s, 'fulfillment', 'create')
    )
      denied();
    const list = await tx.businessContract.findMany({
      ...args,
      where: {
        ...base,
        archivedAt: null,
        status: 'active',
        customer: { archivedAt: null },
        supplyOrders: { none: { status: { not: 'cancelled' } } },
        ...(match && {
          OR: [
            { number: match },
            { name: match },
            { customer: { name: match } },
          ],
        }),
      },
      include: { customer: { select: { name: true } } },
    });
    return choices(
      list.map((c) => ({
        id: c.id,
        label: c.number + ' · ' + c.customer.name + ' · ' + c.name,
      })),
    );
  }
  if (s.area !== 'procurement') denied();
  if (b.resource === 'supplier') {
    const list = await tx.businessSupplier.findMany({
      ...args,
      where: {
        ...byName,
        AND: [
          {
            OR: [
              { expires: null },
              { expires: { gte: day(asDay(new Date())) } },
            ],
          },
        ],
      },
    });
    return choices(
      list.map((w) => ({ id: w.id, label: w.code + ' · ' + w.name })),
    );
  }
  if (b.resource === 'sourceSupplier' && has(s, 'procurement', 'manage'))
    return approved(s, 'supplier', o);
  if (!has(s, 'procurement', 'create')) denied();
  if (b.resource === 'request') return approved(s, 'purchase_request', o);
  if (b.resource === 'reviewer' || b.resource === 'finance')
    return reviewers(s, b.resource === 'finance', o);
  if (b.resource === 'demand') return shortages(s, o);
  return denied();
}

export async function contractPreview(
  s: Session,
  contractId: string,
): Promise<SupplyContract> {
  requireModule(s, 'business.commerce');
  const { tx, tenantId } = s;
  const contract = await tx.businessContract.findFirst({
    where: {
      tenantId,
      id: id(contractId),
      status: 'active',
      archivedAt: null,
      customer: { archivedAt: null },
    },
    include: { customer: { select: { name: true } } },
  });
  if (!contract) missing();
  const result: SupplyContract = {
    id: contract.id,
    number: contract.number,
    amount: contract.amount.toFixed(2),
    currency: contract.currency,
    customer: contract.customer.name,
    lines: [],
  };
  if (!contract.quoteId) return result;
  const quote = await tx.businessQuote.findFirst({
    where: {
      tenantId,
      id: contract.quoteId,
      customerId: contract.customerId,
      status: 'accepted',
      archivedAt: null,
    },
    include: { lines: true },
  });
  if (!quote || !quote.lines.length)
    invalid(
      'Accept the linked customer quote first.',
      '请先确认合同关联的本客户报价已被接受。',
    );
  result.quoteNumber = quote.number;
  // Older quotes may hold only a SKU or name. Never guess between two products.
  const candidates = await tx.businessProduct.findMany({
    where: {
      tenantId,
      archivedAt: null,
      status: 'active',
      OR: quote.lines.map((l) =>
        l.productId
          ? { id: l.productId }
          : l.productSku
            ? { sku: l.productSku }
            : { name: l.productName },
      ),
    },
  });
  for (const line of quote.lines) {
    const matches = candidates.filter(
      (p) =>
        (line.productId
          ? p.id === line.productId
          : line.productSku
            ? p.sku === line.productSku
            : p.name === line.productName) && p.unit === line.unit,
    );
    if (matches.length !== 1)
      invalid(
        'Map each quote line to one active catalog product with the same unit.',
        '报价明细须能匹配唯一、启用且单位一致的商品。',
      );
    const p = matches[0];
    const existing = result.lines.find((l) => l.productId === p.id);
    if (existing)
      existing.quantity = line.quantity.plus(existing.quantity).toFixed(2);
    else
      result.lines.push({
        productId: p.id,
        name: p.name,
        unit: p.unit,
        sku: p.sku,
        quantity: line.quantity.toFixed(2),
        fulfilled: '0.00',
      });
  }
  if (
    result.lines.length > 50 ||
    result.lines.some((line) =>
      new Prisma.Decimal(line.quantity).gt('999999999999.99'),
    )
  )
    invalid(
      'The quote exceeds the fulfillment limits.',
      '报价超过单笔发货的数量或明细上限。',
    );
  return result;
}
