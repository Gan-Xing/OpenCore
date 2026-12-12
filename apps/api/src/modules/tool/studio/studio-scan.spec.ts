import type { StudioDefinition, StudioValues } from '@opencore/contracts';
import type { PrismaTransactionClient as Tx } from '@opencore/database';
import type { Prisma, StudioModule } from '@prisma/client';
import { StudioRuleError } from './studio-rules';
import { assertUpgrade, existingCheck, recordsFor } from './studio-scan';
import { exportSheet, importSheet } from './studio-sheets';

const mod = { id: 'm1', tenantId: 't1' } as StudioModule;
const scope = { tenantId: mod.tenantId, moduleId: mod.id };
const def: StudioDefinition = {
  code: 'device_list',
  name: '设备清单',
  fields: [{ key: 'sn', label: '编号', kind: 'text', required: true }],
  steps: [],
  reports: [],
  dependencies: [],
  readRoles: ['staff', 'admin'],
  writeRoles: ['admin', 'editor'],
  scope: 'all',
};
const unique = { ...def, fields: [{ ...def.fields[0], unique: true }] };
function data(count: number): StudioValues[] {
  return Array.from({ length: count }, (_, i) => ({ sn: String(i + 1) }));
}

// Model Prisma's exclusive continuation after a tenant/module-scoped cursor.
function fixture(values: StudioValues[], pending = false) {
  const findMany = jest.fn(async (args: Prisma.StudioRecordFindManyArgs) => {
    const { cursor, skip, take } = args;
    const first = cursor ? Number(cursor.tenantId_moduleId_id?.id) : 0;
    if (cursor) {
      expect(cursor.tenantId_moduleId_id).toMatchObject(scope);
      expect(skip).toBe(1);
    }
    if (!take || take > 500 || !Number.isInteger(first))
      throw new Error('Unbounded scan');
    return values.slice(first, first + take).map((row, i) => ({
      id: String(first + i + 1).padStart(6, '0'),
      values: row,
    }));
  });
  const findFirst = jest.fn(async () =>
    pending ? { id: 'pending-row' } : null,
  );
  const tx = { studioRecord: { findMany, findFirst } } as unknown as Tx;
  return { tx, findMany, findFirst };
}
describe('Studio record scanning', () => {
  it('keeps every visibility and search filter on all pages and accepts exactly 10,000 results', async () => {
    const rows = data(10000);
    const { tx, findMany } = fixture(rows);
    const where = {
      ...scope,
      OR: [{ createdBy: 'me' }, { approverId: 'me' }],
      status: 'pending',
      values: { path: ['sn'], equals: '001' },
    };
    expect(await recordsFor(tx, where)).toEqual(rows);
    expect(findMany.mock.calls.length).toBeGreaterThan(1);
    for (const [args] of findMany.mock.calls) {
      expect(args.where).toEqual(where);
      expect(args.orderBy).toEqual({ id: 'asc' });
      expect(args.select).toEqual({ id: true, values: true });
    }
  });
  it('refuses unscoped reads before issuing a query', async () => {
    const { tx, findMany } = fixture([]);
    await expect(
      recordsFor(tx, { tenantId: mod.tenantId }),
    ).rejects.toBeInstanceOf(StudioRuleError);
    await expect(recordsFor(tx, { moduleId: mod.id })).rejects.toBeInstanceOf(
      StudioRuleError,
    );
    expect(findMany).not.toHaveBeenCalled();
  });
  it('fails reports and exports instead of silently truncating', async () => {
    await expect(recordsFor(fixture(data(10001)).tx, scope)).rejects.toThrow(
      /10000/,
    );
  });
  it('counts UTF-8 JSON bytes cumulatively across pages, including keys and quotes', async () => {
    // 4096 bytes per row, exactly 16 MiB before appending one more row.
    const row = { notes: '设'.repeat(1361) + '!' };
    expect(Buffer.byteLength(JSON.stringify(row))).toBe(4096);
    const rows = Array<StudioValues>(4096).fill(row);
    await expect(recordsFor(fixture(rows).tx, scope)).resolves.toHaveLength(
      rows.length,
    );
    await expect(recordsFor(fixture([...rows, {}]).tx, scope)).rejects.toThrow(
      /16 MiB/,
    );
  });
  it('upgrades more than 10,000 records, detecting new unique conflicts across batches', async () => {
    const rows = data(10001);
    const { tx, findMany } = fixture(rows);
    await expect(assertUpgrade(tx, mod, def, unique)).resolves.toBeUndefined();
    for (const [args] of findMany.mock.calls) expect(args.where).toEqual(scope);
    rows[10000].sn = ' 1 ';
    await expect(assertUpgrade(tx, mod, def, unique)).rejects.toThrow(/unique/);
  });
  it('validates schema compatibility even for empty modules and late batches', async () => {
    await expect(
      assertUpgrade(fixture([]).tx, mod, def, { ...def, code: 'other' }),
    ).rejects.toThrow(/code/);
    const before: StudioDefinition = {
      ...def,
      fields: [...def.fields, { key: 'cost', label: '金额', kind: 'number' }],
    };
    const rows = data(10001);
    rows[10000].cost = 0;
    await expect(
      assertUpgrade(fixture(rows).tx, mod, before, def),
    ).rejects.toThrow(/cost/);
  });
  it.each([
    { readRoles: [] },
    { writeRoles: ['admin'] },
    { scope: 'own' as const },
  ])('protects pending approvals on policy change %p', async (change) => {
    const { tx, findFirst, findMany } = fixture([], true);
    await expect(
      assertUpgrade(tx, mod, def, { ...def, ...change }),
    ).rejects.toThrow(/pending/);
    expect(findFirst).toHaveBeenCalledWith({
      where: { ...scope, status: 'pending' },
      select: { id: true },
    });
    expect(findMany).not.toHaveBeenCalled();
    await expect(
      assertUpgrade(fixture([]).tx, mod, def, { ...def, ...change }),
    ).resolves.toBeUndefined();
  });
  it('allows role reordering and unrelated edits during approval', async () => {
    const { tx, findFirst } = fixture(data(1), true);
    await expect(
      assertUpgrade(tx, mod, def, {
        ...def,
        name: '设备',
        readRoles: [...def.readRoles].reverse(),
        writeRoles: [...def.writeRoles].reverse(),
      }),
    ).resolves.toBeUndefined();
    expect(findFirst).not.toHaveBeenCalled();
  });
  it('checks the first and last stored rows and the entire incoming sheet with one index', async () => {
    const rows = data(10001);
    rows[10000].sn = 'private-serial';
    const { tx, findMany } = fixture(rows);
    const check = await existingCheck(tx, mod, unique);
    for (const [args] of findMany.mock.calls) expect(args.where).toEqual(scope);
    const content = exportSheet(
      unique,
      [{ sn: '1' }, { sn: 'private-serial' }, { sn: 'new' }, { sn: 'new' }],
      'xlsx',
    ).contentBase64;
    const result = importSheet(unique, content, check);
    expect(result.rows).toEqual([{ sn: 'new' }]);
    expect(result.result.errors.map((e) => e.row)).toEqual([2, 3, 5]);
    expect(JSON.stringify(result)).not.toContain('private-serial');
  });
  it('skips scanning during import if there are no unique fields', async () => {
    const { tx, findMany } = fixture(data(1));
    const check = await existingCheck(tx, mod, def);
    expect(findMany).not.toHaveBeenCalled();
    expect(() => check({ sn: '1' })).not.toThrow();
  });
});
