import { Prisma } from '@opencore/database';
import {
  purchaseAmount,
  supplyPostingKinds,
  supplyStockKinds,
  type SupplyAdjustment,
  type SupplyKind,
  type SupplyPosting,
} from '@opencore/contracts';
import type { BusinessStock } from '@prisma/client';
import {
  conflict,
  decimal,
  denied,
  id,
  invalid,
  keys,
  lineItems,
  missing,
  optional,
  revision,
  text,
  type Session,
} from './supply-policy';
import { products, warehouse } from './supply-directory';
import { documentNumber, event, loadOrder, once } from './supply-events';

async function balance(s: Session, warehouseId: string, productId: string) {
  const scope = { tenantId: s.tenantId, warehouseId, productId };
  return s.tx.businessStock.upsert({
    where: { tenantId_warehouseId_productId: scope },
    create: scope,
    update: {},
  });
}
export function nextBalance(before: Prisma.Decimal, change: Prisma.Decimal) {
  const after = before.plus(change);
  if (after.lt(0))
    conflict(
      'Insufficient stock in this warehouse.',
      '当前仓库库存不足，不能出库。',
    );
  if (after.gt('999999999999.99'))
    invalid(
      'The balance exceeds the supported quantity.',
      '库存超出支持的数量范围。',
    );
  if (change.eq(0)) invalid('No change to post.', '数量未发生变化。');
  return after;
}
async function move(
  s: Session,
  row: BusinessStock,
  change: Prisma.Decimal,
  eventId: string,
  lineId?: string,
) {
  const after = nextBalance(row.onHand, change);
  await s.tx.businessStock.update({
    where: { id: row.id, tenantId: s.tenantId, revision: row.revision },
    data: { onHand: after, revision: { increment: 1 } },
  });
  await s.tx.businessMovement.create({
    data: {
      tenantId: s.tenantId,
      stockId: row.id,
      eventId,
      lineId,
      before: row.onHand,
      change,
      after,
    },
  });
}
export function adjust(s: Session, b: SupplyAdjustment) {
  keys(b, [
    'commandKey',
    'revision',
    'action',
    'warehouseId',
    'productId',
    'quantity',
    'destinationId',
    'note',
  ]);
  if (
    !supplyStockKinds.includes(b.action) ||
    (b.action !== 'transfer' && b.destinationId !== undefined)
  )
    invalid('Invalid inventory operation.', '库存操作无效。');
  return once(s, 'adjust', b, async (proof) => {
    const qty = decimal(b.quantity, b.action !== 'transfer');
    const origin = await warehouse(s, b.warehouseId);
    await products(s, [id(b.productId)]);
    const row = await balance(s, origin.id, b.productId);
    revision(b.revision, row.revision);
    const note = text(b.note, 500);
    const entry = await event(
      s,
      {
        action: b.action,
        number: documentNumber(
          { count: 'CNT', minimum: 'MIN', transfer: 'TR' }[b.action],
        ),
        note:
          b.action === 'minimum'
            ? `[${row.id}] ${row.minimum.toFixed(2)} → ${qty.toFixed(2)} · ${note}`
            : note,
      },
      proof,
    );
    if (b.action === 'minimum') {
      if (qty.eq(row.minimum))
        invalid('The safety level is unchanged.', '安全库存没有变化。');
      await s.tx.businessStock.update({
        where: { id: row.id, tenantId: s.tenantId, revision: row.revision },
        data: { minimum: qty, revision: { increment: 1 } },
      });
    } else if (b.action === 'count') {
      await move(s, row, qty.minus(row.onHand), entry.id);
    } else {
      const target = await warehouse(s, id(b.destinationId));
      if (origin.id === target.id)
        invalid(
          'Choose a different destination warehouse.',
          '调入和调出仓库不能相同。',
        );
      await move(s, row, qty.negated(), entry.id);
      await move(s, await balance(s, target.id, row.productId), qty, entry.id);
    }
    return entry;
  });
}

export function nextFulfilled(
  fulfilled: Prisma.Decimal,
  qty: Prisma.Decimal,
  limit: Prisma.Decimal,
  returning: boolean,
) {
  const after = returning ? fulfilled.minus(qty) : fulfilled.plus(qty);
  if (after.lt(0) || after.gt(limit))
    invalid(
      'The quantity exceeds the remaining amount.',
      '收发或退货数量超过单据剩余可操作数量。',
    );
  return after;
}
export function post(
  s: Session,
  orderId: string,
  b: SupplyPosting,
  kind: SupplyKind,
) {
  keys(b, ['commandKey', 'revision', 'action', 'lines', 'note']);
  if (!supplyPostingKinds.includes(b.action))
    invalid('Invalid posting type.', '收发类型无效。');
  const purchase = kind === 'purchase';
  if (purchase !== ['receive', 'returnPurchase'].includes(b.action)) denied();
  const returning = b.action === 'returnPurchase' || b.action === 'returnSale';
  return once(s, 'post:' + kind + ':' + id(orderId), b, async (proof) => {
    const o = await loadOrder(s, orderId, kind);
    revision(b.revision, o.revision);
    if (
      !(
        returning
          ? ['partial', 'received', 'shipped', 'closed']
          : ['ordered', 'partial']
      ).includes(o.status)
    )
      conflict(
        'This order does not allow this action.',
        '单据当前状态不可执行此操作。',
      );
    const inactiveContract =
      !purchase &&
      !(await s.tx.businessContract.findFirst({
        where: {
          tenantId: s.tenantId,
          id: o.contractId ?? missing(),
          status: 'active',
          archivedAt: null,
          customer: { archivedAt: null },
        },
        select: { id: true },
      }));
    if (inactiveContract && !returning)
      conflict(
        'The sales contract is no longer active.',
        '销售合同已失效，不可发货。',
      );
    const note = returning ? text(b.note, 500) : optional(b.note, 500);
    const lines = lineItems(b.lines);
    await warehouse(s, o.warehouseId);
    await products(
      s,
      lines.map((l) => l.productId),
    );
    const prefix = {
      receive: 'GR',
      returnPurchase: 'PR',
      ship: 'GI',
      returnSale: 'SR',
    }[b.action];
    const entry = await event(
      s,
      { action: b.action, orderId, number: documentNumber(prefix), note },
      proof,
    );
    for (const part of lines) {
      const line = o.lines.find((l) => l.productId === part.productId);
      if (!line) missing();
      line.fulfilled = nextFulfilled(
        line.fulfilled,
        part.quantity,
        line.quantity,
        returning,
      );
      const row = await balance(s, o.warehouseId, part.productId);
      const change =
        purchase !== returning ? part.quantity : part.quantity.negated();
      await move(s, row, change, entry.id, line.id);
      await s.tx.businessOrderLine.update({
        where: { tenantId: s.tenantId, id: line.id, orderId },
        data: { fulfilled: line.fulfilled },
      });
    }
    // A completed or archived contract can accept a physical return but
    // must not re-open an order that can no longer ship.
    const status =
      o.status === 'closed' || inactiveContract
        ? 'closed'
        : o.lines.every((l) => l.fulfilled.eq(l.quantity))
          ? purchase
            ? 'received'
            : 'shipped'
          : o.lines.some((l) => l.fulfilled.gt(0))
            ? 'partial'
            : 'ordered';
    const receivedValue = purchase
      ? purchaseAmount(
          o.lines.map((l) => ({
            unitPrice: (l.unitPrice ?? missing()).toFixed(2),
            quantity: l.fulfilled.toFixed(2),
          })),
        )
      : undefined;
    await s.tx.businessOrder.update({
      where: { tenantId: s.tenantId, id: orderId, revision: o.revision },
      data: { status, receivedValue, revision: { increment: 1 } },
    });
    return entry;
  });
}
