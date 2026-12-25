import { requiredReviewerRights } from './supply-sources';
import { Prisma } from '@opencore/database';
import {
  supplyStatuses,
  type SupplyAction,
  type SupplyKind,
  type SupplyOrder,
  type SupplyOrderPage,
  type SupplyStatus,
  type SupplyStage,
  type SupplyQuery,
  type SupplyTotals,
  type SupplyWarehousePage,
  type SupplySupplierPage,
  type SupplyStockPage,
  type SupplyMovementPage,
} from '@opencore/contracts';
import { warehouseView, supplierView, openStatuses } from './supply-directory';
import {
  asDay,
  has,
  invalid,
  missing,
  paging,
  type Session,
} from './supply-policy';

function limits(q: SupplyQuery, exporting: boolean) {
  const p = paging(q, {
    filters: ['status', 'id'],
    statuses: ['enabled', 'disabled'],
    exporting,
  });
  const enabled = q.status ? q.status === 'enabled' : undefined;
  return {
    ...p,
    filter: {
      id: q.id,
      enabled,
      ...(p.match && { OR: [{ name: p.match }, { code: p.match }] }),
    },
  };
}

export async function suppliers(
  s: Session,
  q: SupplyQuery,
  exporting = false,
): Promise<SupplySupplierPage> {
  const { page, pageSize, skip, take, filter } = limits(q, exporting);
  const where = { tenantId: s.tenantId, ...filter };
  const rows = await s.tx.businessSupplier.findMany({
    where,
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    take,
    skip,
  });
  const total = await s.tx.businessSupplier.count({ where });
  if (q.id && !total) missing();
  return {
    items: rows.map((r) => {
      const v = supplierView(r);
      // The purchasing directory is useful to applicants. Contacts are buyer-only.
      if (has(s, 'procurement', 'manage')) return v;
      return {
        id: v.id,
        code: v.code,
        name: v.name,
        enabled: v.enabled,
        revision: v.revision,
        expires: v.expires,
      };
    }),
    page,
    pageSize,
    total,
    totals: {},
  };
}
export async function warehouses(
  s: Session,
  q: SupplyQuery,
  exporting = false,
): Promise<SupplyWarehousePage> {
  const { page, pageSize, skip, take, filter } = limits(q, exporting);
  const where = { tenantId: s.tenantId, ...filter };
  const rows = await s.tx.businessWarehouse.findMany({
    where,
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    take,
    skip,
  });
  const total = await s.tx.businessWarehouse.count({ where });
  if (q.id && !total) missing();
  return { items: rows.map(warehouseView), page, pageSize, total, totals: {} };
}

export async function stocks(
  s: Session,
  q: SupplyQuery,
  exporting = false,
): Promise<SupplyStockPage> {
  const { page, pageSize, skip, take, match } = paging(q, {
    exporting,
    filters: ['status', 'warehouseId', 'productId', 'id'],
    statuses: ['low', 'normal'],
  });
  const where: Prisma.BusinessStockWhereInput = {
    tenantId: s.tenantId,
    productId: q.productId,
    warehouseId: q.warehouseId,
    id: q.id,
    ...(match && {
      OR: [
        { warehouse: { name: match } },
        { product: { sku: match } },
        { product: { name: match } },
      ],
    }),
  };
  const low = { lt: s.tx.businessStock.fields.minimum };
  if (q.status)
    where.onHand =
      q.status === 'low' ? low : { gte: s.tx.businessStock.fields.minimum };
  const total = await s.tx.businessStock.count({ where });
  if (q.id && !total) missing();
  const rows = await s.tx.businessStock.findMany({
    where,
    skip,
    take,
    include: { warehouse: true, product: true },
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
  });
  return {
    items: rows.map((r) => ({
      id: r.id,
      warehouseId: r.warehouseId,
      warehouse: r.warehouse.name,
      productId: r.productId,
      sku: r.product.sku,
      name: r.product.name,
      unit: r.product.unit,
      onHand: r.onHand.toFixed(2),
      minimum: r.minimum.toFixed(2),
      low: r.onHand.lt(r.minimum),
      revision: r.revision,
      updatedAt: r.updatedAt.toISOString(),
    })),
    page,
    pageSize,
    total,
    totals: {
      low:
        q.status === 'normal'
          ? 0
          : await s.tx.businessStock.count({
              where: { ...where, onHand: low },
            }),
    },
  };
}
const motion = [
  'receive',
  'returnPurchase',
  'ship',
  'returnSale',
  'count',
  'transfer',
];

export async function movements(
  s: Session,
  q: SupplyQuery,
  exporting = false,
): Promise<SupplyMovementPage> {
  const { page, pageSize, take, skip, match, createdAt } = paging(q, {
    exporting,
    filters: ['id', 'status', 'warehouseId', 'productId', 'from', 'to'],
    statuses: motion,
  });
  const where: Prisma.BusinessMovementWhereInput = {
    tenantId: s.tenantId,
    id: q.id,
    stock: { warehouseId: q.warehouseId, productId: q.productId },
    event: { action: q.status },
    createdAt,
    ...(match && {
      OR: [
        { stock: { warehouse: { name: match } } },
        { stock: { product: { sku: match } } },
        { stock: { product: { name: match } } },
        { event: { number: match } },
        { event: { order: { number: match } } },
      ],
    }),
  };
  const rows = await s.tx.businessMovement.findMany({
    where,
    skip,
    take,
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    include: {
      stock: { include: { warehouse: true, product: true } },
      event: { include: { order: { select: { number: true } } } },
    },
  });
  const total = await s.tx.businessMovement.count({ where });
  if (q.id && !total) missing();
  return {
    items: rows.map(
      ({ id, stock, event, before, change, after, createdAt }) => ({
        id,
        number: event.number,
        action: event.action as SupplyAction,
        warehouse: stock.warehouse.name,
        sku: stock.product.sku,
        name: stock.product.name,
        unit: stock.product.unit,
        before: before.toFixed(2),
        change: change.toFixed(2),
        after: after.toFixed(2),
        actor: event.actor,
        orderNumber: event.order?.number,
        createdAt: createdAt.toISOString(),
        note: event.note ?? undefined,
      }),
    ),
    page,
    pageSize,
    total,
    totals: {},
  };
}

function orderFilter(s: Session, q: SupplyQuery, exporting: boolean) {
  const { tx, area, userId, tenantId } = s;
  const payable = area === 'payables',
    tasks = area === 'inventory',
    purchase = area === 'procurement';
  const p = paging(q, {
    exporting,
    filters: [
      'id',
      'status',
      'warehouseId',
      'productId',
      'from',
      'to',
      ...(tasks ? ['kind'] : []),
      ...(area === 'fulfillment' ? ['contractId'] : []),
    ],
    statuses: payable ? ['owed', 'paid', 'refund'] : supplyStatuses,
  });
  const match = p.match;
  const where: Prisma.BusinessOrderWhereInput = {
    tenantId,
    id: q.id,
    warehouseId: q.warehouseId,
    kind: tasks ? q.kind : area === 'fulfillment' ? 'sale' : 'purchase',
    contractId: q.contractId,
    createdAt: p.createdAt,
    ...(q.productId && { lines: { some: { productId: q.productId } } }),
  };
  const filters: Prisma.BusinessOrderWhereInput[] = [];
  if (purchase && !has(s, 'procurement', 'manage')) {
    filters.push({
      OR: [
        { creatorId: userId },
        { approvals: { some: { supplyReviewerId: userId } } },
      ],
    });
  }
  if (match)
    filters.push({
      OR: [
        { number: match },
        { partner: match },
        { lines: { some: { OR: [{ sku: match }, { name: match }] } } },
        ...(!tasks ? [{ sourceNumber: match }] : []),
        ...(payable ? [{ events: { some: { reference: match } } }] : []),
      ],
    });
  if (tasks || payable)
    filters.push({
      status: { in: ['ordered', 'partial', 'received', 'shipped', 'closed'] },
    });
  if (payable) {
    filters.push({ events: { some: { action: 'receive' } } });
    const value = tx.businessOrder.fields.receivedValue;
    if (q.status)
      where.paid =
        q.status === 'owed'
          ? { lt: value }
          : q.status === 'refund'
            ? { gt: value }
            : { equals: value };
  } else if (q.status) where.status = q.status;
  where.AND = filters;
  return { ...p, where };
}

async function totalsFor(
  s: Session,
  where: Prisma.BusinessOrderWhereInput,
): Promise<{ total: number; totals: SupplyTotals }> {
  const db = s.tx.businessOrder;
  if (s.area === 'payables') {
    async function sums(filtered: Prisma.BusinessOrderWhereInput) {
      const data = await db.aggregate({
        where: filtered,
        _sum: { paid: true, receivedValue: true },
        _count: true,
      });
      return {
        paid: data._sum.paid ?? new Prisma.Decimal(0),
        received: data._sum.receivedValue ?? new Prisma.Decimal(0),
        total: data._count,
      };
    }
    const all = await sums(where);
    const over = await sums({
      AND: [where, { paid: { gt: db.fields.receivedValue } }],
    });
    const refund = over.paid.minus(over.received);
    return {
      total: all.total,
      totals: {
        paid: all.paid.toFixed(2),
        received: all.received.toFixed(2),
        refund: refund.toFixed(2),
        outstanding: all.received.minus(all.paid).plus(refund).toFixed(2),
      },
    };
  }
  const groups = await db.groupBy({ where, by: ['status'], _count: true });
  const count = (statuses: string[]) =>
    groups.reduce(
      (sum, g) => sum + (statuses.includes(g.status) ? g._count : 0),
      0,
    );
  return {
    total: groups.reduce((v, g) => v + g._count, 0),
    totals: {
      waiting: count(['pending', 'review']),
      open: count(['ordered', 'partial']),
      complete: count(['received', 'shipped', 'closed']),
    },
  };
}

export async function orders(
  s: Session,
  q: SupplyQuery,
  exporting = false,
): Promise<SupplyOrderPage> {
  const { tenantId, tx, area } = s;
  const { where, skip, take, page, pageSize } = orderFilter(s, q, exporting);
  const { total, totals } = await totalsFor(s, where);
  if (q.id && !total) missing();
  if (exporting && total > 1000)
    invalid(
      'Narrow the export to 1,000 documents.',
      '请将导出范围缩小至 1000 张单据以内。',
    );
  const sales = area === 'fulfillment',
    warehouse = area === 'inventory',
    purchase = area === 'procurement',
    finance = area === 'payables';
  const showReceivables =
    sales &&
    s.modules.has('business.commerce') &&
    s.permissions.includes('business:commerce:read');
  const rows = await tx.businessOrder.findMany({
    where,
    skip,
    take,
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    include: {
      lines: { orderBy: { id: 'asc' } },
      warehouse: { select: { name: true } },
      demand: { select: { number: true } },
      contract: {
        select: {
          receivables: {
            where: { status: { not: 'canceled' } },
            select: { amount: true, paidAmount: true, currency: true },
          },
        },
      },
      approvals: { orderBy: { createdAt: 'asc' } },
      purchases: {
        where: { status: { in: openStatuses } },
        select: {
          lines: {
            select: { quantity: true, fulfilled: true, productId: true },
          },
        },
      },
      events: {
        where: q.id ? {} : { id: { in: [] } },
        include: {
          movements: {
            select: { change: true, stock: { select: { productId: true } } },
          },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      },
    },
  });
  const balances =
    (warehouse || sales) && rows.length
      ? await tx.businessStock.findMany({
          where: {
            tenantId,
            warehouseId: { in: [...new Set(rows.map((r) => r.warehouseId))] },
            productId: {
              in: [
                ...new Set(
                  rows.flatMap((r) => r.lines.map((l) => l.productId)),
                ),
              ],
            },
          },
          select: { productId: true, warehouseId: true, onHand: true },
        })
      : [];
  const onHand = new Map(
    balances.map((b) => [b.warehouseId + ':' + b.productId, b.onHand]),
  );
  const items = rows.map((o): SupplyOrder => {
    const receipts =
      o.contract?.receivables.filter((r) => r.currency === o.currency) ?? [];
    const money = !warehouse
      ? { amount: o.amount.toFixed(2), currency: o.currency }
      : undefined;
    return {
      id: o.id,
      number: o.number,
      kind: o.kind as SupplyKind,
      status: o.status as SupplyStatus,
      revision: o.revision,
      warehouseId: o.warehouseId,
      warehouse: o.warehouse.name,
      partner: o.partner,
      dueDate: asDay(o.dueDate),
      createdAt: o.createdAt.toISOString(),
      creator: o.creator,
      mine: o.creatorId === s.userId,
      ...money,
      ...(finance && {
        paid: o.paid.toFixed(2),
        receivedValue: o.receivedValue.toFixed(2),
        balance: o.receivedValue.minus(o.paid).toFixed(2),
      }),
      ...(purchase && {
        supplierId: o.supplierId ?? missing(),
        demandNumber: o.demand?.number,
      }),
      ...(sales && { contractId: o.contractId ?? missing() }),
      ...(showReceivables && {
        receivable: receipts
          .reduce((v, l) => v.add(l.amount), new Prisma.Decimal(0))
          .toFixed(2),
        collected: receipts
          .reduce((v, l) => v.add(l.paidAmount), new Prisma.Decimal(0))
          .toFixed(2),
      }),
      ...(!warehouse && {
        sourceNumber: o.sourceNumber ?? undefined,
        note: o.note ?? undefined,
      }),
      lines: o.lines.map((line) => {
        const available =
          onHand.get(o.warehouseId + ':' + line.productId) ??
          new Prisma.Decimal(0);
        const incoming = o.purchases
          .flatMap((p) => p.lines)
          .filter((l) => l.productId === line.productId)
          .reduce(
            (v, l) => v.plus(l.quantity).minus(l.fulfilled),
            new Prisma.Decimal(0),
          );
        const gap = Prisma.Decimal.max(
          0,
          line.quantity.minus(line.fulfilled).minus(available).minus(incoming),
        );
        return {
          productId: line.productId,
          sku: line.sku,
          name: line.name,
          unit: line.unit,
          quantity: line.quantity.toFixed(2),
          fulfilled: line.fulfilled.toFixed(2),
          ...(!warehouse &&
            line.unitPrice && { unitPrice: line.unitPrice.toFixed(2) }),
          ...((warehouse || sales) && { available: available.toFixed(2) }),
          ...(sales && {
            shortage: gap.toFixed(2),
            incoming: incoming.toFixed(2),
          }),
        };
      }),
      approvals: purchase
        ? o.approvals.map((a) => ({
            id: a.id,
            stage: a.supplyStage as SupplyStage,
            approver: a.approver,
            canDecide:
              a.supplyReviewerId === s.userId &&
              a.status === 'pending' &&
              s.modules.has('collaboration.approval-lite') &&
              requiredReviewerRights(a.supplyStage === 'review').every((p) =>
                s.permissions.includes(p),
              ),
            status: a.status,
            comment: a.comment ?? undefined,
            decidedAt: a.decidedAt?.toISOString(),
          }))
        : [],
      history: o.events
        .filter((e) =>
          warehouse
            ? motion.includes(e.action)
            : finance || !['pay', 'refund'].includes(e.action),
        )
        .map((e) => ({
          id: e.id,
          number: e.number,
          actor: e.actor,
          action: e.action as SupplyAction,
          note: e.note ?? undefined,
          createdAt: e.createdAt.toISOString(),
          ...(finance && {
            reference: e.reference ?? undefined,
            amount: e.amount?.toFixed(2),
          }),
          items: e.movements.map((m) => ({
            productId: m.stock.productId,
            quantity: m.change.abs().toFixed(2),
          })),
        })),
    };
  });
  return { items, page, pageSize, total, totals };
}
