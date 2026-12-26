import type { Prisma, StudioArchive, StudioModule } from '@prisma/client';
import type { PrismaTransactionClient as Tx } from '@opencore/database';
import {
  parseDefinition,
  parsePivotRange,
  type ArchivePage,
  type ArchiveQuery,
  type ArchiveSummary,
  type ArchiveView,
  type PivotCell,
  type PivotInput,
  type PivotResult,
  type StudioDefinition,
} from '@opencore/contracts';
import {
  canRead,
  forbidden,
  invalid,
  missing,
  validateBody,
  type Actor,
} from './studio-policy';
import { makePivot, pivotSource, pivotWorkbook } from './studio-pivot';

function authorize(u: Actor, row: StudioModule) {
  const def = parseDefinition(row.published);
  if (
    row.tenantId !== u.tenantId ||
    row.status !== 'enabled' ||
    !canRead(u, def) ||
    !u.permissions.includes('tool:studio:archive') ||
    !u.permissions.includes('tool:studio:export') ||
    (!u.manager && def.scope !== 'all')
  )
    forbidden();
  return def;
}

export function closeMonth(input: PivotInput, def: StudioDefinition) {
  const range = parsePivotRange(input.date, def.fields);
  if (!range || input.query?.assigned)
    return invalid(
      'Select a date field and a full month without personal task filters.',
      '请选择日期字段和完整自然月，取消仅看本人待办。',
    );
  const month = range.from.slice(0, 7);
  const last = new Date(range.from + 'T00:00:00Z');
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  if (
    range.from !== month + '-01' ||
    range.to !== last.toISOString().slice(0, 10)
  )
    invalid(
      'Choose the first and last days of one calendar month.',
      '请使用同一自然月的第一天到最后一天。',
    );
  return month;
}

type Header = Pick<
  StudioArchive,
  'id' | 'month' | 'reportName' | 'version' | 'createdAt'
>;
function summary(row: Header, total: PivotCell): ArchiveSummary {
  return {
    id: row.id,
    month: row.month,
    reportName: row.reportName,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    total,
  };
}
function view(row: StudioArchive, def: StudioDefinition): ArchiveView {
  const input = row.input as unknown as PivotInput;
  const result = row.result as unknown as PivotResult;
  return { ...summary(row, result.total), input, result, fields: def.fields };
}

export async function archivePivot(
  tx: Tx,
  u: Actor,
  row: StudioModule,
  body: PivotInput,
) {
  if (!u.manager) forbidden();
  const def = authorize(u, row);
  validateBody(body, ['version', 'report', 'query', 'date']);
  const month = closeMonth(body, def);
  // Recompute from authorized rows in the same transaction. Never accept the
  // displayed totals or exported bytes from an untrusted browser.
  const { report, rows } = await pivotSource(tx, u, row, def, body);
  const key = {
    tenantId: u.tenantId,
    moduleId: row.id,
    month,
    reportName: report.name,
  };
  const duplicate = await tx.studioArchive.findUnique({
    where: { tenantId_moduleId_month_reportName: key },
    select: { id: true },
  });
  if (duplicate)
    invalid(
      'This report is already closed for that month. Open the existing archive or use another report name.',
      '该月份的同名报表已归档。请查看已有存档，其他口径请更换报表名称。',
    );
  const result = makePivot(
    report,
    rows.map((r) => r.values),
  );
  const input = {
    version: row.version,
    report,
    query: body.query,
    date: parsePivotRange(body.date, def.fields),
  };
  const saved = await tx.studioArchive.create({
    data: {
      ...key,
      version: row.version,
      authorId: u.id,
      input: input as Prisma.InputJsonValue,
      result: result as Prisma.InputJsonValue,
    },
  });
  return view(saved, def);
}

export async function listArchives(
  tx: Tx,
  u: Actor,
  row: StudioModule,
  body: ArchiveQuery,
): Promise<ArchivePage> {
  authorize(u, row);
  validateBody(body, ['page', 'pageSize']);
  const { page, pageSize } = body;
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    page > 1000000 ||
    !Number.isInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 50
  )
    invalid('Invalid archive page.', '存档分页参数无效。');
  const total = await tx.studioArchive.count({
    where: { tenantId: u.tenantId, moduleId: row.id },
  });
  // Project only the grand total. A full page of 250 × 40 matrices would
  // otherwise be loaded in memory just to populate a short index.
  const rows = await tx.$queryRaw<(Header & { total: PivotCell })[]>`
    SELECT id,month,"reportName",version,"createdAt",result->'total' AS total
    FROM "StudioArchive" WHERE "tenantId"=${u.tenantId} AND "moduleId"=${row.id}
    ORDER BY month DESC,"reportName" DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`;
  return { total, items: rows.map((r) => summary(r, r.total)) };
}

async function lookup(tx: Tx, u: Actor, row: StudioModule, id: string) {
  const current = authorize(u, row);
  const archive = await tx.studioArchive.findUnique({
    where: {
      tenantId_moduleId_id: { tenantId: u.tenantId, moduleId: row.id, id },
    },
    include: { schemaVersion: { select: { definition: true } } },
  });
  if (!archive) return missing();
  const original = parseDefinition(archive.schemaVersion.definition);
  return { current, original, document: view(archive, original) };
}
export async function readArchive(
  tx: Tx,
  u: Actor,
  row: StudioModule,
  id: string,
) {
  return (await lookup(tx, u, row, id)).document;
}
export async function exportArchive(
  tx: Tx,
  u: Actor,
  row: StudioModule,
  id: string,
) {
  const { original, document } = await lookup(tx, u, row, id);
  const { input, createdAt, result, month, version } = document;
  const { query, date, report } = input;
  const file = pivotWorkbook(original, report, result, {
    generatedAt: createdAt,
    notes: [
      [
        '口径 / Parameter',
        '取值 / Value',
        '补充 / Detail',
        '起始 / From',
        '结束 / To',
      ],
      ['报表 / Report', report.name],
      ['归档时间 / Archived', createdAt, 'v' + version],
      [
        '月份 / Month',
        month,
        date?.field ?? '',
        date?.from ?? '',
        date?.to ?? '',
      ],
      ['审批状态 / Status', query.status ?? '全部 / All'],
      ['搜索 / Search', query.search ?? ''],
      ['筛选 / Filter', query.field ?? '', query.value ?? ''],
      [
        '维度 / Dimensions',
        report.row.field,
        report.row.period ?? '',
        report.column?.field ?? '',
        report.column?.period ?? '',
      ],
      ['指标 / Metric', report.metric, report.field ?? ''],
      [
        '记录数 / Records',
        String(result.total.count),
        '有值 / Samples',
        String(result.total.samples),
      ],
    ],
  });
  return { ...file, fileName: original.code + '-' + month + '-archive.xlsx' };
}
export async function recalculateArchive(
  tx: Tx,
  u: Actor,
  row: StudioModule,
  id: string,
) {
  const {
    current,
    original,
    document: { input },
  } = await lookup(tx, u, row, id);
  const { report, query, date } = input;
  const keys = [
    report.row.field,
    report.column?.field,
    report.field,
    date?.field,
    query.field,
  ];
  // A removed field or changed type must never silently change the measure.
  if (
    keys.some(
      (key) =>
        key &&
        current.fields.find((f) => f.key === key)?.kind !==
          original.fields.find((f) => f.key === key)?.kind,
    )
  )
    invalid(
      'The original fields are no longer compatible.',
      '原报表使用的字段已移除或类型发生变化。',
    );
  const { rows } = await pivotSource(tx, u, row, current, {
    ...input,
    version: row.version,
  });
  return makePivot(
    report,
    rows.map((r) => r.values),
  );
}
