import type { StudioDefinition, StudioValues } from '@opencore/contracts';
import type { PrismaTransactionClient as Tx } from '@opencore/database';
import type { Prisma, StudioModule } from '@prisma/client';
import {
  assertCompatible,
  createUniqueCheck,
  StudioRuleError,
} from './studio-rules';

const batchSize = 100;

// Use the same scoped cursor and visibility filters on every page of this
// transaction. Only reports and exports retain complete records across pages.
async function* batches(tx: Tx, where: Prisma.StudioRecordWhereInput) {
  const { tenantId, moduleId } = where;
  if (
    typeof tenantId !== 'string' ||
    !tenantId ||
    typeof moduleId !== 'string' ||
    !moduleId
  ) {
    throw new StudioRuleError(
      'A company and module are required.',
      '请指定企业和模块。',
    );
  }
  let cursor: Prisma.StudioRecordWhereUniqueInput | undefined;
  for (;;) {
    const rows = await tx.studioRecord.findMany({
      where,
      select: { id: true, values: true },
      orderBy: { id: 'asc' },
      take: batchSize,
      ...(cursor && { cursor, skip: 1 }),
    });
    if (!rows.length) return;
    yield rows.map((r) => ({ id: r.id, values: r.values as StudioValues }));
    if (rows.length < batchSize) return;
    cursor = {
      tenantId_moduleId_id: {
        tenantId,
        moduleId,
        id: rows[rows.length - 1].id,
      },
    };
  }
}

export async function recordsFor(
  tx: Tx,
  where: Prisma.StudioRecordWhereInput,
): Promise<StudioValues[]> {
  return (await recordsWithIds(tx, where)).map((r) => r.values);
}

export async function recordsWithIds(
  tx: Tx,
  where: Prisma.StudioRecordWhereInput,
) {
  const result: { id: string; values: StudioValues }[] = [];
  let remaining = 16 * 1024 * 1024;
  for await (const rows of batches(tx, where)) {
    if (result.length + rows.length > 10000) {
      throw new StudioRuleError(
        'Too many records. Narrow your filter to 10000 rows.',
        '请将数据范围缩小到 10000 条以内。',
      );
    }
    for (const row of rows) {
      remaining -= Buffer.byteLength(JSON.stringify(row.values));
      if (remaining < 0) {
        throw new StudioRuleError(
          'Narrow your filter to at most 16 MiB of data.',
          '请将筛选范围缩小到 16 MiB 以内。',
        );
      }
      result.push(row);
    }
  }
  return result;
}

function sameRoles(before: string[], after: string[]) {
  return (
    before.length === after.length &&
    before.every((role) => after.includes(role))
  );
}

export async function assertUpgrade(
  tx: Tx,
  mod: StudioModule,
  before: StudioDefinition,
  after: StudioDefinition,
  validate?: (values: StudioValues) => void,
): Promise<void> {
  assertCompatible(before, after, []);
  const where = { tenantId: mod.tenantId, moduleId: mod.id };
  const policyChanged =
    before.scope !== after.scope ||
    !sameRoles(before.readRoles, after.readRoles) ||
    !sameRoles(before.writeRoles, after.writeRoles);
  if (
    policyChanged &&
    (await tx.studioRecord.findFirst({
      where: { ...where, status: 'pending' },
      select: { id: true },
    }))
  ) {
    throw new StudioRuleError(
      'Complete or withdraw pending approvals before changing roles or data scope.',
      '请先完成或撤回待审批的记录，再更改读写角色或数据范围。',
    );
  }
  // assertCompatible verifies each batch independently. Keep one index over
  // the entire module so adding a unique field cannot miss an older record.
  const check = createUniqueCheck(after);
  for await (const rows of batches(tx, where)) {
    assertCompatible(
      before,
      after,
      rows.map((r) => r.values),
    );
    for (const { values } of rows) {
      check(values);
      validate?.(values);
    }
  }
}

export async function existingCheck(
  tx: Tx,
  mod: StudioModule,
  def: StudioDefinition,
): Promise<ReturnType<typeof createUniqueCheck>> {
  const check = createUniqueCheck(def);
  if (!def.fields.some((field) => field.unique)) return check;
  const where = { tenantId: mod.tenantId, moduleId: mod.id };
  for await (const rows of batches(tx, where)) {
    for (const row of rows) check(row.values);
  }
  return check;
}
