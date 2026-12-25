import { purchaseAmount, requiresFinance } from './supply-money';

const line = (quantity: string, unitPrice: string) => ({ quantity, unitPrice });
describe('Amounts used for order preview, approval and cumulative receipts', () => {
  it('rounds half up per line and never rounds the unit price or the summation with binary floats', () => {
    expect(purchaseAmount([line('0.50', '0.01'), line('0.50', '0.01')])).toBe(
      '0.02',
    );
    expect(purchaseAmount([line('0.49', '0.01')])).toBe('0.00');
    expect(purchaseAmount([line('1.25', '3333.33')])).toBe('4166.66');
    expect(purchaseAmount([line('3', '3333.33')])).toBe('9999.99');
    expect(purchaseAmount([line('0.30', '0.10'), line('0.70', '0.10')])).toBe(
      '0.10',
    );
  });
  it('requires independent finance review at the exact threshold', () => {
    expect(requiresFinance('9999.99')).toBe(false);
    expect(requiresFinance('10000')).toBe(true);
    expect(
      requiresFinance(
        purchaseAmount([line('3', '3333.33'), line('0.5', '0.01')]),
      ),
    ).toBe(true);
  });
  it('preserves all cents at the storage limit and refuses overflow', () => {
    const max = line('1', '9999999999999999.99');
    expect(purchaseAmount([max])).toBe(max.unitPrice);
    expect(() => purchaseAmount([max, line('1', '0.01')])).toThrow(RangeError);
    expect(() =>
      purchaseAmount([line('999999999999.99', '999999999999.99')]),
    ).toThrow(RangeError);
  });
  it.each([
    '',
    '-1',
    '1e2',
    '0.009',
    '01.0',
    'NaN',
    ' 2',
    '1.',
    '1,000',
    '1\n',
  ])('rejects malformed decimals %j', (value) => {
    expect(() => purchaseAmount([line('2', value)])).toThrow(RangeError);
    expect(() => requiresFinance(value)).toThrow(RangeError);
  });
});
