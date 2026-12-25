import { BadRequestException } from '@nestjs/common';
import { runWithRequestContext } from '@opencore/core';
import type { PrismaService } from '@opencore/database';
import { Prisma } from '@prisma/client';
import { PrismaCommerceRepository } from './prisma-commerce.repository';

function setup() {
  const existing = {
    id: 'rec-a',
    tenantId: 'company-a',
    amount: new Prisma.Decimal('100.00'),
    paidAmount: new Prisma.Decimal('31.25'),
    status: 'partial',
    dueAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
    contract: { name: 'Sale', owner: 'owner' },
    customer: { name: 'Customer' },
  };
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([existing]),
    businessReceivable: {
      findUnique: jest.fn().mockResolvedValue(existing),
      update: jest
        .fn()
        .mockImplementation(async ({ data }) => ({ ...existing, ...data })),
    },
    businessAuditEvent: { create: jest.fn() },
  };
  const transaction = jest.fn().mockImplementation((work) => work(tx));
  const repository = new PrismaCommerceRepository({
    $transaction: transaction,
  } as unknown as PrismaService);
  const pay = (amount: string, expectedPaidAmount = '31.25') =>
    runWithRequestContext(
      {
        tenantId: 'company-a',
        actorUserId: 'staff-a',
        actorUsername: 'cashier',
        requestId: 'request',
        traceId: 'trace',
      },
      () =>
        repository.recordReceivablePayment(existing.id, {
          amount,
          expectedPaidAmount,
          actor: 'admin',
        }),
    );
  return { tx, pay, transaction };
}

describe('receivable payments', () => {
  it('locks only the current tenant row and audits the exact paid total in the transaction', async () => {
    const { tx, pay, transaction } = setup();
    await expect(pay('68.75')).resolves.toMatchObject({
      paidAmount: '100.00',
      status: 'paid',
      paidAt: expect.any(String),
    });
    expect(transaction).toHaveBeenCalledTimes(1);
    const [sql, tenantId, id] = tx.$queryRaw.mock.calls[0];
    expect(sql.join('?')).toMatch(
      /WHERE "tenantId" = \? AND "id" = \?\s+FOR UPDATE/,
    );
    expect([tenantId, id]).toEqual(['company-a', 'rec-a']);
    expect(tx.businessAuditEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 'company-a',
        targetId: 'rec-a',
        action: 'record-receivable-payment',
        actor: 'cashier',
        detail: expect.objectContaining({
          paymentAmount: '68.75',
          paidAmount: '100.00',
          previousPaidAmount: '31.25',
        }),
      }),
    });
  });

  it('rejects a stale partial payment without charging again', async () => {
    const { tx, pay } = setup();
    await expect(pay('31.25', '0.00')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(tx.businessReceivable.update).not.toHaveBeenCalled();
    expect(tx.businessAuditEvent.create).not.toHaveBeenCalled();
  });

  it.each(['0.00', '-1', '68.76', '2.999', 'unknown'])(
    'rejects invalid or excessive payment %s',
    async (amount) => {
      const { tx, pay } = setup();
      await expect(pay(amount)).rejects.toBeInstanceOf(BadRequestException);
      expect(tx.businessReceivable.update).not.toHaveBeenCalled();
      expect(tx.businessAuditEvent.create).not.toHaveBeenCalled();
    },
  );

  it('rejects the transaction when the payment audit fails', async () => {
    const { tx, pay, transaction } = setup();
    tx.businessAuditEvent.create.mockRejectedValue(
      new Error('audit unavailable'),
    );
    await expect(pay('21.30')).rejects.toThrow('audit unavailable');
    await expect(transaction.mock.results[0].value).rejects.toThrow(
      'audit unavailable',
    );
  });
});

it('records the session identity for ordinary commerce actions as well as payments', async () => {
  const tx = {
    $queryRaw: jest.fn(),
    businessStock: { findFirst: jest.fn().mockResolvedValue(null) },
    businessOrderLine: { findFirst: jest.fn().mockResolvedValue(null) },
    businessProduct: {
      findUnique: jest
        .fn()
        .mockResolvedValue({ id: 'product-a', status: 'active' }),
      update: jest.fn(),
    },
    businessAuditEvent: { create: jest.fn() },
  };
  const transaction = jest.fn().mockImplementation((work) => work(tx));
  const repository = new PrismaCommerceRepository({
    $transaction: transaction,
  } as unknown as PrismaService);
  await runWithRequestContext(
    {
      tenantId: 'company-a',
      actorUsername: 'sales',
      actorUserId: 'staff-b',
      requestId: 'req',
      traceId: 'trace',
    },
    () => repository.archiveProduct('product-a'),
  );
  expect(transaction).toHaveBeenCalledTimes(1);
  expect(tx.$queryRaw).toHaveBeenCalledWith(expect.anything(), 'company-a');
  expect(tx.businessStock.findFirst).toHaveBeenCalledWith(
    expect.objectContaining({
      where: {
        tenantId: 'company-a',
        productId: 'product-a',
        onHand: { gt: 0 },
      },
    }),
  );
  expect(tx.businessOrderLine.findFirst).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({
        tenantId: 'company-a',
        productId: 'product-a',
      }),
    }),
  );
  expect(tx.businessAuditEvent.create).toHaveBeenCalledWith({
    data: expect.objectContaining({
      action: 'archive-product',
      actor: 'sales',
      tenantId: 'company-a',
    }),
  });
});
