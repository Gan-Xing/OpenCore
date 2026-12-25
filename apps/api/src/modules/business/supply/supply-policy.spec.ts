import {
  BadRequestException as Invalid,
  ConflictException as Conflict,
} from '@nestjs/common';
import { Prisma } from '@opencore/database';
import {
  asDay,
  day,
  decimal,
  id,
  keys,
  lineItems,
  paging,
  revision,
  text,
} from './supply-policy';
import { nextBalance, nextFulfilled } from './supply-stock';
import { settlement } from './supply-orders';
import { requestProof } from './supply-events';

const d = (n: string) => new Prisma.Decimal(n);
describe('Supply input and consistency rules', () => {
  it('uses calendar dates and an exclusive upper bound regardless of server time zone', () => {
    expect(asDay(day('2028-02-29'))).toBe('2028-02-29');
    const range = paging(
      {
        from: '2027-12-31',
        to: '2027-12-31',
        page: 3,
        pageSize: 10,
        search: '  Ax ',
      },
      { filters: ['from', 'to'] },
    );
    expect(range).toMatchObject({
      skip: 20,
      take: 10,
      match: { contains: 'Ax', mode: 'insensitive' },
      createdAt: {
        gte: new Date('2027-12-31T00:00:00Z'),
        lt: new Date('2028-01-01T00:00:00Z'),
      },
    });
    for (const input of [
      '2027-02-29',
      '2028-01-31T00:00Z',
      '1899-12-31',
      '2027-13-03',
    ])
      expect(() => day(input)).toThrow(Invalid);
    expect(() =>
      paging(
        { from: '2027-02-01', to: '2027-01-31' },
        { filters: ['from', 'to'] },
      ),
    ).toThrow(Invalid);
  });
  it('rejects field smuggling, invalid filters and unbounded page sizes', () => {
    expect(() => keys({ actorId: 'other' }, ['note'])).toThrow(Invalid);
    expect(() => id('a/b')).toThrow(Invalid);
    expect(() => text('  ')).toThrow(Invalid);
    expect(() => text('invalid\0reference')).toThrow(Invalid);
    expect(() => paging({ pageSize: 101 }, { filters: [] })).toThrow(Invalid);
    expect(() =>
      paging(
        { status: 'secret' },
        { filters: ['status'], statuses: ['ordered'] },
      ),
    ).toThrow(Invalid);
    expect(paging({ page: 2 }, { filters: [], exporting: true })).toMatchObject(
      { skip: 0, take: 1001 },
    );
  });
  it('validates exact decimal strings and revisions before posting', () => {
    for (const n of [
      '-1',
      '0',
      '0.00',
      '00.1',
      '1.999',
      '1e6',
      '1000000000000',
      '0x100',
      NaN,
      2,
      null,
    ])
      expect(() => decimal(n)).toThrow(Invalid);
    expect(decimal('0', true).isZero()).toBe(true);
    expect(decimal('999999999999.99').toFixed(2)).toBe('999999999999.99');
    expect(() => revision('4', 4)).toThrow(Invalid);
    expect(() => revision(4, 5)).toThrow(Conflict);
    expect(() => revision(4, 4)).not.toThrow();
  });
  it('checks SKU uniqueness, line count and purchase prices', () => {
    const item = { productId: 'AX1', quantity: '0.5' };
    const price = { ...item, unitPrice: '0.01' };
    expect(lineItems([price], true)[0].unitPrice?.toFixed(2)).toBe('0.01');
    for (const items of [
      [],
      [item, item],
      [price],
      Array.from({ length: 51 }, (_, i) => ({ ...item, productId: 'AX' + i })),
    ])
      expect(() => lineItems(items)).toThrow(Invalid);
    const belowCent = { ...price, quantity: '0.49' };
    expect(() => lineItems([belowCent], true)).toThrow(Invalid);
    expect(() => lineItems([item], true)).toThrow(Invalid);
  });
  it('refuses negative stock, empty postings and receiving more than ordered', () => {
    expect(nextBalance(d('0.30'), d('-0.30')).isZero()).toBe(true);
    expect(() => nextBalance(d('0.30'), d('-0.31'))).toThrow(Conflict);
    expect(() => nextBalance(d('999999999999.99'), d('0.01'))).toThrow(Invalid);
    expect(() => nextBalance(d('2'), d('0'))).toThrow(Invalid);
    expect(nextFulfilled(d('3.35'), d('0.35'), d('6'), true).toFixed(2)).toBe(
      '3.00',
    );
    expect(() => nextFulfilled(d('2'), d('2.01'), d('4'), true)).toThrow(
      Invalid,
    );
    expect(() => nextFulfilled(d('2'), d('2.01'), d('4'), false)).toThrow(
      Invalid,
    );
  });
  it('only settles outstanding receipts and only refunds overpayments', () => {
    expect(settlement(d('2.34'), d('3'), d('0.66'), false).toFixed(2)).toBe(
      '3.00',
    );
    expect(settlement(d('3'), d('2.34'), d('0.66'), true).toFixed(2)).toBe(
      '2.34',
    );
    for (const [paid, received, amount, refund] of [
      ['3', '2.34', '0.67', true],
      ['3', '2.34', '0.01', false],
      ['2.34', '3', '0.67', false],
      ['2.34', '3', '0.01', true],
      ['2', '3', '0', false],
    ] as const)
      expect(() => settlement(d(paid), d(received), d(amount), refund)).toThrow(
        Invalid,
      );
  });
  it('binds retries to the posting, actor and order while ignoring JSON property order', () => {
    const commandKey = 'browser-123456',
      lines = [{ quantity: '1', productId: 'ax' }];
    const body = { commandKey, lines };
    const same = { lines: [{ productId: 'ax', quantity: '1' }], commandKey };
    const result = requestProof('store', 'ship:o1', body);
    expect(requestProof('store', 'ship:o1', same)).toEqual(result);
    expect(requestProof('store', 'ship:o2', body)).not.toEqual(result);
    expect(requestProof('other', 'ship:o1', body)).not.toEqual(result);
    same.lines[0].quantity = '2';
    expect(requestProof('store', 'ship:o1', same)).not.toEqual(result);
    expect(() =>
      requestProof('store', 'ship:o1', { commandKey: 'short' }),
    ).toThrow(Invalid);
  });
});
