import { ConflictException } from '@nestjs/common';
import { createApiErrorBody } from '@opencore/common';
import { Prisma, type PrismaTransactionClient as Tx } from '@opencore/database';

export async function lockBusinessWrites(tx: Tx, tenantId: string) {
  await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id=${tenantId} FOR NO KEY UPDATE`;
}

function linked(): never {
  throw new ConflictException(
    createApiErrorBody({
      code: 'BUSINESS_SUPPLY_LINKED',
      message:
        'Stock or a linked document requires the original record. Finish the operation first.',
      details: {
        zh: '存在库存或关联单据，请先完成业务处理，保留已入账的原始信息。',
      },
    }),
  );
}

export async function protectProduct(
  tx: Tx,
  tenantId: string,
  productId: string,
  changeIdentity: boolean,
  deactivate: boolean,
) {
  if (
    changeIdentity &&
    ((await tx.businessStock.findFirst({
      where: { tenantId, productId },
      select: { id: true },
    })) ||
      (await tx.businessOrderLine.findFirst({
        where: { tenantId, productId },
        select: { id: true },
      })))
  )
    linked();
  if (
    deactivate &&
    ((await tx.businessStock.findFirst({
      where: { tenantId, productId, onHand: { gt: 0 } },
      select: { id: true },
    })) ||
      (await tx.businessOrderLine.findFirst({
        where: {
          tenantId,
          productId,
          order: { status: { notIn: ['rejected', 'cancelled', 'closed'] } },
        },
        select: { id: true },
      })))
  )
    linked();
}

export async function protectContract(
  tx: Tx,
  tenantId: string,
  contractId: string,
  edit = false,
) {
  if (
    await tx.businessOrder.findFirst({
      where: {
        tenantId,
        contractId,
        status: edit ? { not: 'cancelled' } : { in: ['partial', 'ordered'] },
      },
      select: { id: true },
    })
  )
    linked();
}
export async function protectCustomer(
  tx: Tx,
  tenantId: string,
  customerId: string,
) {
  if (
    await tx.businessOrder.findFirst({
      where: {
        tenantId,
        contract: { customerId },
        status: { in: ['partial', 'ordered'] },
      },
      select: { id: true },
    })
  )
    linked();
}

// This cap applies to contracts used for physical fulfillment. Prior CRM-only
// records can still be corrected before a shipment is created. All operations
// that introduce exposure run under the same tenant lock as createSale.
export async function protectFulfillmentBilling(
  tx: Tx,
  tenantId: string,
  contractId: string,
  change?: { amount: Prisma.Decimal; replaceId?: string },
) {
  const contract = await tx.businessContract.findFirst({
    where: {
      tenantId,
      id: contractId,
      ...(change
        ? {
            supplyOrders: {
              some: { kind: 'sale', status: { not: 'cancelled' } },
            },
          }
        : {}),
    },
    select: { customerId: true, currency: true, amount: true },
  });
  if (!contract) {
    if (change) return;
    linked();
  }
  const groups = await tx.businessReceivable.groupBy({
    by: ['customerId', 'currency'],
    where: {
      tenantId,
      contractId,
      status: { not: 'canceled' },
      ...(change?.replaceId ? { id: { not: change.replaceId } } : {}),
    },
    _sum: { amount: true },
  });
  const total = groups.reduce(
    (sum, r) => sum.add(r._sum.amount ?? 0),
    change?.amount ?? new Prisma.Decimal(0),
  );
  if (
    change?.amount.lte(0) ||
    total.gt(contract.amount) ||
    groups.some(
      (r) =>
        r.customerId !== contract.customerId ||
        r.currency !== contract.currency,
    )
  )
    throw new ConflictException(
      createApiErrorBody({
        code: 'SUPPLY_RECEIVABLE_LIMIT',
        message:
          'Use the contract customer and currency. Positive receivables may not exceed the contract amount in total.',
        details: {
          zh: '请核对合同客户、币种和剩余额度。登记应收须大于零，未取消的应收合计不能超过合同金额。',
        },
      }),
    );
}
