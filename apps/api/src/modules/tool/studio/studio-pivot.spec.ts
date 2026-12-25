import { unzipSync, strFromU8 } from 'fflate';
import {
  parseDefinition,
  type PivotReport,
  type StudioValues,
} from '@opencore/contracts';
import { makePivot, pivotWorkbook } from './studio-pivot';

const report: PivotReport = {
  name: 'Costs',
  metric: 'avg',
  field: 'amount',
  row: { field: 'day', period: 'month' },
  column: { field: 'team' },
};
const rows: StudioValues[] = [
  { day: '2026-04-01', team: 'A', amount: 0.1 },
  { day: '2026-04-02', team: 'A', amount: 0.2 },
  { day: '2026-04-10', team: 'B', amount: 10 },
  { day: '2026-05-01', team: 'B', amount: 0 },
  { day: '2026-05-02', team: 'A' },
  { day: '2026-05-03', amount: -1 },
];
describe('enterprise pivot', () => {
  it('computes weighted totals from contributing samples and distinguishes blanks from zero', () => {
    const result = makePivot(report, rows);
    expect(result.columns.map((c) => c.label)).toEqual(['A', 'B', null]);
    expect(result.rows[0].total).toEqual({
      count: 3,
      samples: 3,
      value: '3.433333',
    });
    expect(result.rows[0].cells[0].value).toBe('0.15');
    expect(result.rows[0].cells[2]).toEqual({
      count: 0,
      samples: 0,
      value: null,
    });
    expect(result.rows[1].cells[0]).toEqual({
      count: 1,
      samples: 0,
      value: null,
    });
    expect(result.rows[1].cells[1].value).toBe('0');
    expect(result.columns[1].total.value).toBe('5');
    expect(result.total).toEqual({ count: 6, samples: 5, value: '1.86' });
  });
  it.each([
    ['min', '-1'],
    ['max', '10'],
    ['sum', '9.3'],
    ['count', '6'],
  ] as const)(
    'computes %s across all rows without a second dimension',
    (metric, value) => {
      const r = makePivot(
        {
          ...report,
          metric,
          field: metric === 'count' ? undefined : 'amount',
          column: undefined,
        },
        rows,
      );
      expect(r.total.value).toBe(value);
      expect(r.columns).toEqual([]);
    },
  );
  it('supports exact fractional sums, independent duplicate labels, calendar order and empty queries', () => {
    const r = makePivot({ ...report, metric: 'sum' }, [
      { amount: 9007199254740991 },
      { amount: 0.000001 },
      { amount: -9007199254740991 },
    ]);
    expect(r.total.value).toBe('0.000001');
    expect(makePivot(report, [])).toMatchObject({
      columns: [],
      rows: [],
      total: { value: null },
    });
    expect(
      makePivot({ ...report, row: { field: 'rank' } }, [
        { rank: 10 },
        { rank: 1 },
        { rank: -1 },
        { rank: 2 },
      ]).rows.map((r) => r.label),
    ).toEqual([-1, 1, 2, 10]);
    expect(() => makePivot(report, [{ amount: 'text' }])).toThrow();
  });
  it('bounds both dimensions instead of omitting high-cardinality labels', () => {
    expect(() =>
      makePivot(
        report,
        Array.from({ length: 41 }, (_, team) => ({ team })),
      ),
    ).toThrow();
    expect(() =>
      makePivot(
        { ...report, row: { field: 'n' } },
        Array.from({ length: 251 }, (_, n) => ({ n })),
      ),
    ).toThrow();
  });
  it('writes a static workbook and preserves exact long amounts as text', () => {
    const def = parseDefinition({
      code: 'orders',
      name: 'Orders',
      fields: [{ key: 'amount', kind: 'number', label: 'Amount' }],
      scope: 'own',
      readRoles: [],
      writeRoles: [],
      reports: [],
      dependencies: [],
      steps: [],
    });
    const r: PivotReport = { ...report, metric: 'sum' };
    const values = [
      { day: '2026-01-01', team: '=A1+1', amount: 9007199254740991 },
      { day: '2026-01-01', team: '=A1+1', amount: 0.01 },
    ];
    const file = pivotWorkbook(def, r, makePivot(r, values));
    const xml = strFromU8(
      unzipSync(Buffer.from(file.contentBase64, 'base64'))[
        'xl/worksheets/sheet1.xml'
      ],
    );
    expect(xml).not.toContain('<f>');
    expect(xml).toContain('=A1+1');
    expect(xml).toContain('9007199254740991.01');
    expect(xml).toContain('2026-01');
  });
});
