import type { PrismaTransactionClient as Tx } from '@opencore/database';
import { Prisma } from '@prisma/client';
import {
  parsePivot,
  parsePivotRange,
  parseSelection,
  pivotLabel,
  type StudioDefinition,
  type StudioValues,
  type StudioFile,
  type PivotCell,
  type PivotDrill,
  type PivotInput,
  type PivotReport,
  type PivotResult,
  type PivotValue,
} from '@opencore/contracts';
import { createOpenCoreXlsxWorkbookBase64 } from '@opencore/system';
import {
  assertCurrent,
  filterFor,
  invalid,
  validateBody,
  type Actor,
} from './studio-policy';
import { recordsWithIds } from './studio-scan';

// Accumulate independently in each bucket and subtotal. Never average a set
// of rounded averages. Cover the exponent range of every accepted JS number.
const Decimal = Prisma.Decimal.clone({ precision: 370 });
class Bucket {
  count = 0;
  samples = 0;
  sum = new Decimal(0);
  min?: number;
  max?: number;

  add(field: string | undefined, values: StudioValues) {
    this.count++;
    if (!field) {
      this.samples++;
      return;
    }
    const v = values[field];
    if (v === undefined) return;
    if (typeof v !== 'number' || !Number.isFinite(v))
      invalid('Invalid metric value.', '指标值无效。');
    this.sum = this.sum.plus(v);
    this.min = this.min === undefined ? v : Math.min(this.min, v);
    this.max = this.max === undefined ? v : Math.max(this.max, v);
    this.samples++;
  }

  cell({ metric }: PivotReport): PivotCell {
    let value: string | null = null;
    if (metric === 'count') value = String(this.count);
    else if (this.samples) {
      if (metric === 'sum') value = this.sum.toFixed();
      else if (metric === 'avg')
        value = this.sum
          .dividedBy(this.samples)
          .toDecimalPlaces(6, Decimal.ROUND_HALF_UP)
          .toFixed();
      else
        value = new Decimal(
          metric === 'min' ? (this.min ?? 0) : (this.max ?? 0),
        ).toFixed();
    }
    return { count: this.count, samples: this.samples, value };
  }
}

function sortLabels(a: PivotValue, b: PivotValue) {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'zh-CN') || (a < b ? -1 : 1);
}
function bucket(map: Map<PivotValue, Bucket>, label: PivotValue) {
  const found = map.get(label);
  if (found) return found;
  const created = new Bucket();
  map.set(label, created);
  return created;
}

export function makePivot(
  report: PivotReport,
  data: StudioValues[],
): PivotResult {
  const rows = new Map<PivotValue, Bucket>(),
    columns = new Map<PivotValue, Bucket>();
  const cells = new Map<PivotValue, Map<PivotValue, Bucket>>();
  const grand = new Bucket();
  for (const values of data) {
    const row = pivotLabel(report.row, values);
    bucket(rows, row).add(report.field, values);
    grand.add(report.field, values);
    if (report.column) {
      const col = pivotLabel(report.column, values);
      bucket(columns, col).add(report.field, values);
      const group = cells.get(row) ?? new Map<PivotValue, Bucket>();
      cells.set(row, group);
      bucket(group, col).add(report.field, values);
    }
    if (rows.size > 250 || columns.size > 40)
      invalid(
        'Use at most 250 rows and 40 columns. Narrow the filter or change the grouping.',
        '分组过多，请将范围缩小到 250 行、40 列以内。',
      );
  }
  const labels = [...columns.keys()].sort(sortLabels);
  const empty = new Bucket();
  return {
    rows: [...rows.keys()].sort(sortLabels).map((label) => ({
      label,
      cells: labels.map((c) =>
        (cells.get(label)?.get(c) ?? empty).cell(report),
      ),
      total: (rows.get(label) ?? empty).cell(report),
    })),
    columns: labels.map((label) => ({
      label,
      total: (columns.get(label) ?? empty).cell(report),
    })),
    total: grand.cell(report),
  };
}

export function pivotWorkbook(
  def: StudioDefinition,
  report: PivotReport,
  matrix: PivotResult,
  archive?: { generatedAt: string; notes: string[][] },
): StudioFile {
  const label = (value: PivotValue) => value ?? '（空白） / Blank';
  const cell = ({ value }: PivotCell) => {
    if (value === null) return '';
    // Spreadsheets retain at most 15 significant digits. Preserve longer
    // amounts as text even when a JS conversion would silently round them.
    const n = Number(value);
    return Number.isFinite(n) && new Decimal(n.toPrecision(15)).eq(value)
      ? n
      : value;
  };
  const field = (key?: string) => def.fields.find((f) => f.key === key)?.label;
  const total = '合计 / Total';
  const title = [
    report.name,
    field(report.row.field),
    field(report.column?.field),
    report.metric,
    field(report.field),
  ]
    .filter(Boolean)
    .join(' · ');
  return {
    fileName: def.code + '-pivot.xlsx',
    contentBase64: createOpenCoreXlsxWorkbookBase64({
      sheetName: report.name,
      generatedAt: archive?.generatedAt ?? new Date().toISOString(),
      worksheetRows: [
        [title, ...matrix.columns.map((c) => label(c.label)), total],
        ...matrix.rows.map((r) => [
          label(r.label),
          ...r.cells.map(cell),
          cell(r.total),
        ]),
        [
          total,
          ...matrix.columns.map((c) => cell(c.total)),
          cell(matrix.total),
        ],
      ],
      notes: archive?.notes,
    }),
  };
}

export async function pivotSource(
  tx: Tx,
  u: Actor,
  m: { id: string; version: number },
  def: StudioDefinition,
  body: PivotInput,
  drill = false,
) {
  validateBody(body, [
    'version',
    'report',
    'query',
    'date',
    ...(drill ? ['selection', 'page', 'pageSize'] : []),
  ]);
  assertCurrent(m.version, body.version);
  const report = parsePivot(body.report, def.fields);
  const date = parsePivotRange(body.date, def.fields);
  const base = filterFor(u, m.id, def, body.query);
  if (body.query.page !== undefined || body.query.pageSize !== undefined)
    invalid(
      'Use the full filtered range without pagination.',
      '透视表使用全部筛选结果，请勿传入分页参数。',
    );
  const where: Prisma.StudioRecordWhereInput = date
    ? {
        tenantId: u.tenantId,
        moduleId: m.id,
        AND: [
          base,
          { values: { path: [date.field], gte: date.from, lte: date.to } },
        ],
      }
    : base;
  const rows = await recordsWithIds(tx, where);
  return { where, report, rows };
}

export async function drillRecords(
  tx: Tx,
  u: Actor,
  m: { id: string; version: number },
  def: StudioDefinition,
  body: PivotDrill,
) {
  validateBody(body, [
    'version',
    'report',
    'query',
    'date',
    'selection',
    'page',
    'pageSize',
  ]);
  const { page, pageSize } = body;
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    page > 10000 ||
    !Number.isInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 100
  )
    invalid('Invalid drill-down page.', '明细页码或每页条数无效。');
  const { where, report, rows } = await pivotSource(tx, u, m, def, body, true);
  const selection = parseSelection(body.selection, report);
  const matched = rows.filter(
    ({ values }) =>
      (selection.row === undefined ||
        pivotLabel(report.row, values) === selection.row) &&
      (selection.column === undefined ||
        (report.column &&
          pivotLabel(report.column, values) === selection.column)),
  );
  const ids = matched
    .slice((page - 1) * pageSize, page * pageSize)
    .map((r) => r.id);
  const items = await tx.studioRecord.findMany({
    where: { ...where, id: { in: ids } },
    orderBy: { id: 'asc' },
  });
  return { items, total: matched.length, page, pageSize };
}
