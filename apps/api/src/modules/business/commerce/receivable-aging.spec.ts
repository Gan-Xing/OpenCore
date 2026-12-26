import { BadRequestException } from '@nestjs/common';
import type { PrismaService } from '@opencore/database';
import { Prisma } from '@prisma/client';
import {
  receivableTiming,
  receivableFilter,
  singleAmount,
} from './receivable-aging';

const asOf = new Date('2026-01-15T14:59:30.000Z');
const day = 86_400_000;
const row = {
  status: 'pending',
  amount: new Prisma.Decimal('1234567890123456.78'),
  paidAmount: new Prisma.Decimal(0),
  dueAt: asOf,
};
const amountField = Symbol('amount');
const prisma = {
  businessReceivable: { fields: { amount: amountField } },
} as unknown as PrismaService;

describe('live receivable aging', () => {
  it('never adds unlike currencies or rounds large decimal strings', () => {
    const cny = { currency: 'CNY', amount: '1234567890123456.78' };
    expect(singleAmount([])).toBe('0.00');
    expect(singleAmount([cny])).toBe(cny.amount);
    expect(
      singleAmount([cny, { currency: 'USD', amount: '100.00' }]),
    ).toBeNull();
  });
  it('updates at the deadline without a write and preserves the payment state', () => {
    expect(receivableTiming(row, asOf)).toEqual({
      status: 'pending',
      balance: '1234567890123456.78',
      overdueDays: 0,
      isOverdue: false,
    });
    const next = new Date(+asOf + 1);
    expect(receivableTiming(row, next)).toMatchObject({
      status: 'overdue',
      isOverdue: true,
      overdueDays: 1,
    });
    const partial = {
      ...row,
      status: 'partial',
      paidAmount: new Prisma.Decimal('0.79'),
    };
    expect(receivableTiming(partial, next)).toEqual({
      status: 'partial',
      isOverdue: true,
      overdueDays: 1,
      balance: '1234567890123455.99',
    });
    expect(
      receivableTiming({ ...partial, paidAmount: row.amount }, next),
    ).toMatchObject({ status: 'paid', balance: '0.00', isOverdue: false });
    expect(
      receivableTiming({ ...row, status: 'canceled' }, next),
    ).toMatchObject({ status: 'canceled', balance: '0.00', isOverdue: false });
  });
  it.each([1, 30, 60, 90])(
    'counts an exact %i day interval only once',
    (days) => {
      expect(
        receivableTiming(row, new Date(+asOf + days * day)).overdueDays,
      ).toBe(days);
      expect(
        receivableTiming(row, new Date(+asOf + days * day + 1)).overdueDays,
      ).toBe(days + 1);
    },
  );
  it('intersects the age range with the payment filter and a positive open balance', () => {
    expect(receivableFilter(prisma, asOf, 'partial', 'days31To60').AND).toEqual(
      [
        {
          status: { in: ['pending', 'partial', 'overdue'] },
          canceledAt: null,
          paidAmount: { lt: amountField },
        },
        {
          dueAt: {
            gte: new Date(+asOf - 60 * day),
            lt: new Date(+asOf - 30 * day),
          },
        },
        { paidAmount: { gt: 0 } },
      ],
    );
    expect(receivableFilter(prisma, asOf, 'overdue').AND).toContainEqual({
      dueAt: { lt: asOf },
    });
    expect(receivableFilter(prisma, asOf, 'pending').AND).toContainEqual({
      paidAmount: 0,
      dueAt: { gte: asOf },
    });
    expect(() =>
      receivableFilter(prisma, asOf, undefined, 'unknown' as never),
    ).toThrow(BadRequestException);
  });
});
