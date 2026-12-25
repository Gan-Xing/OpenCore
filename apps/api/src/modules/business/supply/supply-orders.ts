import {
  purchaseAmount,
  requiresFinance,
  supplyPaymentKinds,
  supplySteps,
  type SupplyKind,
  type SupplyPurchase,
  type SupplySale,
  type SupplySettlement,
  type SupplyTransition,
} from '@opencore/contracts';
import { Prisma } from '@opencore/database';
import { protectFulfillmentBilling } from '../trading-constraints';
import {
  conflict,
  day,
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
import {
  contractPreview,
  products,
  supplier,
  warehouse,
} from './supply-directory';
import { reviewer, shortages, sourceRecord } from './supply-sources';
import { documentNumber, event, loadOrder, once } from './supply-events';
import { routeApproval, withdrawApproval } from './supply-approval';

async function linesFor(s: Session, lines: ReturnType<typeof lineItems>) {
  const directory = await products(
    s,
    lines.map((l) => l.productId),
  );
  return lines.map((l) => ({
    ...l,
    ...(directory.get(l.productId) ?? missing()),
  }));
}

export function createPurchase(s: Session, b: SupplyPurchase) {
  keys(b, [
    'commandKey',
    'warehouseId',
    'supplierId',
    'reviewerId',
    'financeId',
    'note',
    'dueDate',
    'demandId',
    'sourceRecordId',
    'lines',
  ]);
  return once(s, 'purchase', b, async (proof) => {
    const lines = lineItems(b.lines, true);
    let amount: string;
    try {
      amount = purchaseAmount(b.lines);
    } catch {
      return invalid('Purchase amount is too large.', '采购金额超出核算范围。');
    }
    const needsFinance = requiresFinance(amount);
    const reviewerId = id(b.reviewerId);
    if (
      reviewerId === s.userId ||
      b.financeId === s.userId ||
      b.financeId === reviewerId
    )
      invalid(
        'Choose different people for submission and review.',
        '申请人、主管与财务须为不同人员。',
      );
    if (needsFinance !== (b.financeId !== undefined))
      invalid(
        'A separate finance reviewer is required at CNY 10,000 or above.',
        '采购金额满一万元时须指定独立财务复核人，低于一万元无需指定。',
      );
    if (needsFinance) await reviewer(s, true, id(b.financeId));
    const receiver = await warehouse(s, b.warehouseId);
    const vendor = await supplier(s, b.supplierId);
    let sourceNumber: string | undefined;
    if (b.sourceRecordId !== undefined) {
      const source = await sourceRecord(
        s,
        'purchase_request',
        id(b.sourceRecordId),
      );
      const quantity = lines.reduce(
        (total, l) => total.add(l.quantity),
        new Prisma.Decimal(0),
      );
      if (
        quantity.gt(source.quantity ?? missing()) ||
        new Prisma.Decimal(amount).gt(source.amount ?? missing())
      )
        invalid(
          'The order exceeds the approved quantity or budget.',
          '超出申请已批数量或预算。',
        );
      sourceNumber = source.code;
    }
    if (b.demandId !== undefined) {
      const demand = (
        await shortages(s, { id: id(b.demandId), skip: 0, take: 1 })
      ).items[0];
      if (!demand) missing();
      if (
        receiver.id !== demand.warehouseId ||
        lines.some((l) => {
          const gap = demand.suggestions?.find(
            (a) => a.productId === l.productId,
          );
          return !gap || l.quantity.gt(gap.quantity);
        })
      )
        conflict(
          'Use the sales warehouse and its remaining shortage.',
          '请使用销售单的仓库，采购量不能超过仍需补货的数量。',
        );
    }
    const number = documentNumber('PO');
    const values = await linesFor(s, lines);
    const order = await s.tx.businessOrder.create({
      data: {
        tenantId: s.tenantId,
        kind: 'purchase',
        number,
        status: 'pending',
        creatorId: s.userId,
        creator: s.username,
        reviewerId,
        financeId: b.financeId,
        amount,
        currency: 'CNY',
        partner: vendor.name,
        supplierId: vendor.id,
        warehouseId: receiver.id,
        dueDate: day(b.dueDate),
        note: text(b.note, 500),
        sourceRecordId: b.sourceRecordId,
        sourceNumber,
        demandId: b.demandId,
        lines: { createMany: { data: values } },
      },
    });
    await routeApproval(s, order, 'pending');
    return event(s, { action: 'submit', number, orderId: order.id }, proof);
  });
}

export function createSale(s: Session, b: SupplySale) {
  keys(b, [
    'commandKey',
    'contractId',
    'warehouseId',
    'dueDate',
    'note',
    'lines',
  ]);
  return once(s, 'sale', b, async (proof) => {
    const lines = lineItems(b.lines);
    const contract = await contractPreview(s, b.contractId);
    await protectFulfillmentBilling(s.tx, s.tenantId, contract.id);
    if (
      contract.quoteNumber &&
      (lines.length !== contract.lines.length ||
        lines.some((l) => {
          const match = contract.lines.find((c) => c.productId === l.productId);
          return !match || !l.quantity.equals(match.quantity);
        }))
    )
      invalid(
        'The products and quantities must match the accepted quote.',
        '商品和数量必须与已接受的报价一致。',
      );
    const target = await warehouse(s, b.warehouseId);
    const number = documentNumber('SO');
    const values = await linesFor(s, lines);
    const order = await s.tx.businessOrder.create({
      data: {
        tenantId: s.tenantId,
        kind: 'sale',
        number,
        status: 'ordered',
        creatorId: s.userId,
        creator: s.username,
        contractId: contract.id,
        sourceNumber: contract.number,
        amount: contract.amount,
        currency: contract.currency,
        partner: contract.customer,
        warehouseId: target.id,
        dueDate: day(b.dueDate),
        note: optional(b.note, 500),
        lines: { createMany: { data: values } },
      },
    });
    return event(s, { action: 'submit', number, orderId: order.id }, proof);
  });
}

export function transition(
  s: Session,
  orderId: string,
  b: SupplyTransition,
  kind: SupplyKind,
  withdraw = false,
) {
  keys(b, ['commandKey', 'revision', 'action', 'note']);
  if (!supplySteps.includes(b.action))
    invalid('Invalid transition.', '单据操作无效。');
  if (withdraw && b.action !== 'cancel') denied();
  return once(
    s,
    (withdraw ? 'withdraw' : kind) + ':' + id(orderId),
    b,
    async (proof) => {
      const o = await loadOrder(s, orderId, kind);
      if (withdraw && o.creatorId !== s.userId) denied();
      revision(b.revision, o.revision);
      const note =
        b.action === 'place' ? optional(b.note, 500) : text(b.note, 500);
      let status: string;
      if (b.action === 'place') {
        if (kind !== 'purchase' || o.status !== 'approved')
          conflict(
            'Approve the purchase before placing an order.',
            '只有审批通过的采购单才能下单。',
          );
        await supplier(s, o.supplierId ?? missing());
        await warehouse(s, o.warehouseId);
        await products(
          s,
          o.lines.map((l) => l.productId),
        );
        status = 'ordered';
      } else if (b.action === 'cancel') {
        if (
          !['pending', 'review', 'approved', 'ordered'].includes(o.status) ||
          (withdraw && o.status === 'ordered') ||
          o.lines.some((l) => !l.fulfilled.isZero()) ||
          !o.paid.isZero()
        )
          conflict(
            'Only unfulfilled orders without payments can be cancelled.',
            '只有未收发且无付款余额的单据才可撤销。',
          );
        if (
          await s.tx.businessMovement.count({
            where: { tenantId: s.tenantId, event: { orderId } },
          })
        )
          conflict(
            'Close the order to keep the existing movements.',
            '已有收发流水，请改用结单。',
          );
        if (['pending', 'review'].includes(o.status))
          await withdrawApproval(s, o, note ?? missing());
        status = 'cancelled';
      } else {
        if (!['ordered', 'partial', 'received', 'shipped'].includes(o.status))
          conflict('This order cannot be closed.', '该单据当前不可结单。');
        status = 'closed';
      }
      if (
        kind === 'sale' &&
        (await s.tx.businessOrder.count({
          where: {
            tenantId: s.tenantId,
            demandId: o.id,
            status: {
              in: ['pending', 'review', 'approved', 'ordered', 'partial'],
            },
          },
        }))
      )
        conflict(
          'Finish linked purchases first.',
          '请先处理关联的未结采购单。',
        );
      await s.tx.businessOrder.update({
        where: { id: o.id, tenantId: s.tenantId, revision: o.revision },
        data: { status, revision: { increment: 1 } },
      });
      return event(s, { orderId: o.id, action: b.action, note }, proof);
    },
  );
}

export function settlement(
  paid: Prisma.Decimal,
  receivedValue: Prisma.Decimal,
  amount: Prisma.Decimal,
  refund: boolean,
) {
  const delta = receivedValue.minus(paid);
  if (!amount.gt(0) || (refund ? amount.gt(delta.negated()) : amount.gt(delta)))
    invalid(
      'Payment or refund exceeds the net balance.',
      '付款或退款金额超过当前可结算余额。',
    );
  return refund ? paid.minus(amount) : paid.plus(amount);
}

export function settle(s: Session, orderId: string, b: SupplySettlement) {
  keys(b, ['commandKey', 'revision', 'action', 'amount', 'reference', 'note']);
  if (!supplyPaymentKinds.includes(b.action))
    invalid('Invalid settlement type.', '结算方式无效。');
  return once(s, 'settlement:' + id(orderId), b, async (proof) => {
    const o = await loadOrder(s, orderId, 'purchase');
    revision(b.revision, o.revision);
    if (!['ordered', 'partial', 'received', 'closed'].includes(o.status))
      conflict(
        'Only posted receipts can be settled.',
        '只能结算实际入库的采购。',
      );
    const amount = decimal(b.amount);
    const paid = settlement(
      o.paid,
      o.receivedValue,
      amount,
      b.action === 'refund',
    );
    const reference = text(b.reference, 80).toUpperCase();
    await s.tx.businessOrder.update({
      where: { id: o.id, tenantId: s.tenantId, revision: o.revision },
      data: { paid, revision: { increment: 1 } },
    });
    return event(
      s,
      {
        orderId: o.id,
        number: documentNumber(b.action === 'pay' ? 'PAY' : 'REF'),
        action: b.action,
        reference,
        amount: amount.toFixed(2),
        note: optional(b.note, 500),
      },
      proof,
    );
  });
}
