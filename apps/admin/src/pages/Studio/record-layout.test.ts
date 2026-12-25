import { describe, expect, it } from 'vitest';
import { queueFields, recordLayout } from './record-layout';

const fields = Array.from({ length: 7 }, (_, i) => ({
  kind: 'text' as const,
  key: 'item_' + i,
  label: 'Item ' + i,
}));
describe('workspace record layout', () => {
  it('shows only whole business columns in the space left by review status and actions', () => {
    const result = recordLayout(803, fields, true);
    expect(result.mode).toBe('summary');
    expect(result.count).toBe(3);
    expect(recordLayout(803, fields, false).count).toBe(4);
  });
  it('switches to a card on a phone and retains every column if they fit', () => {
    expect(recordLayout(280, fields, true).mode).toBe('stacked');
    expect(recordLayout(530, fields, true)).toMatchObject({
      mode: 'summary',
      count: 1,
    });
    expect(recordLayout(1800, fields, true)).toMatchObject({
      mode: 'all',
      count: 7,
    });
    expect(recordLayout(645, fields.slice(0, 1), false).mode).toBe('all');
    expect(recordLayout(0, fields, true).mode).toBe('all');
  });
  it('uses the width of numeric fields and respects boundaries for any ledger size', () => {
    expect(
      recordLayout(630, [fields[0], { ...fields[1], kind: 'number' }], true)
        .count,
    ).toBe(2);
    for (const approval of [true, false])
      for (let width = 530; width < 1810; width += 7) {
        const { sizes, mode, count, actions, status, creator, updated } =
          recordLayout(width, fields, approval);
        const used =
          sizes.slice(0, count).reduce((a, b) => a + b, 0) +
          actions +
          (approval ? status : 0);
        expect(count).toBeGreaterThanOrEqual(1);
        expect(used).toBeLessThanOrEqual(width);
        if (mode === 'all')
          expect(used + creator + updated).toBeLessThanOrEqual(width);
        if (count < fields.length)
          expect(used + sizes[count]).toBeGreaterThan(width);
      }
  });
});

it('keeps a numeric measure beside the identifier in compact approval queues only', () => {
  const form = [
    ...fields,
    { kind: 'number' as const, key: 'total', label: 'Amount' },
  ];
  expect(queueFields(form, true).map((f) => f.key)).toEqual([
    'item_0',
    'total',
    ...fields.slice(1).map((f) => f.key),
  ]);
  expect(queueFields(form)).toBe(form);
  expect(queueFields(fields, true)).toBe(fields);
  expect(form[1].key).toBe('item_1');
});
