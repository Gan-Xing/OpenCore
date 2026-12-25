import { ForbiddenException } from '@nestjs/common';
import type { StudioModule as ModuleRow } from '@prisma/client';
import type { PrismaTransactionClient as Tx } from '@opencore/database';
import {
  expenseStarter,
  extensionDefinition,
  extensionSlots,
  parseExtension,
} from '@opencore/contracts';
import {
  compatible,
  moduleExtras,
  recordSignals,
  readSignals,
  requireInstaller,
} from './studio-extensions';
import type { Actor } from './studio-policy';

const manifest = parseExtension(expenseStarter);
const def = extensionDefinition(manifest, {
  scope: 'own',
  readRoles: ['staff'],
  writeRoles: ['staff'],
});
const extension = {
  manifest,
  bindings: extensionSlots(manifest).map((slot) => ({
    slot,
    userId: 'local-' + slot,
  })),
};
const updatedAt = new Date('2026-12-01T00:00:00.000Z');
const m = {
  id: 'expenses-id',
  tenantId: 'company',
  extension,
  updatedAt,
} as unknown as ModuleRow;
const user: Actor = {
  id: 'member',
  tenantId: 'company',
  roles: ['staff'],
  manager: false,
  permissions: [
    'tool:studio:read',
    'tool:studio:export',
    'tool:studio:subscribe',
  ],
};
const fixture = () => {
  const update = jest
    .fn()
    .mockResolvedValue({ eventSequence: 9007199254741001n });
  const createMany = jest.fn(),
    findMany = jest.fn();
  const tx = {
    studioModule: { update },
    studioSignal: { createMany, findMany },
  } as unknown as Tx;
  return { tx, update, createMany, findMany };
};

describe('extension presentation and lifecycle', () => {
  it('checks the installation role separately from configuration and event access', () => {
    expect(() => requireInstaller({ ...user, manager: true })).toThrow(
      ForbiddenException,
    );
    const installer = { ...user, permissions: ['tool:studio:install'] };
    expect(() => requireInstaller(installer)).toThrow(ForbiddenException);
    expect(() =>
      requireInstaller({ ...installer, manager: true }),
    ).not.toThrow();
  });
  it('preserves legacy output and never exposes reviewer bindings to ordinary staff', () => {
    expect(
      moduleExtras({ features: null, extension: null }, def, false),
    ).toEqual({});
    const features = {
      workflow: {
        stages: [{ name: 'Final', mode: 'any', reviewers: ['hidden-member'] }],
      },
      pivots: [],
    };
    const row = { extension: m.extension, features };
    const staff = moduleExtras(row, def, false);
    expect(staff).toMatchObject({
      advanced: true,
      customWorkflow: true,
      pivots: manifest.pivots,
      rules: manifest.rules,
    });
    expect(JSON.stringify(staff)).not.toMatch(
      /hidden-member|local-lead|bindings|features/,
    );
    expect(moduleExtras(row, def, true)).toMatchObject({ features });
    expect(() =>
      moduleExtras(
        { ...row, features: { pivots: manifest.pivots } },
        def,
        false,
      ),
    ).toThrow(/same name/);
  });
  it('removes incompatible extensions from navigation without suppressing legacy modules', () => {
    expect(compatible(m)).toBe(true);
    expect(compatible({ extension: null })).toBe(true);
    expect(compatible({ extension: { bad: true } })).toBe(false);
    const future = {
      ...extension,
      manifest: {
        ...manifest,
        engine: { min: '2.0.0', maxExclusive: '3.0.0' },
      },
    };
    expect(compatible({ extension: JSON.parse(JSON.stringify(future)) })).toBe(
      false,
    );
  });
});

describe('extension event cursor and scope', () => {
  it('allocates an exact range for a batch and skips undeclared events', async () => {
    const { tx, update, createMany } = fixture();
    const batch = [
      { id: 'first', revision: 4 },
      { id: 'second', revision: 6 },
    ];
    await recordSignals(tx, m, 'created', batch);
    await recordSignals(tx, m, 'approved', []);
    await recordSignals(tx, { ...m, extension: null }, 'approved', batch);
    expect(update).not.toHaveBeenCalled();
    await recordSignals(tx, m, 'approved', batch);
    expect(update).toHaveBeenCalledWith({
      where: { tenantId_id: { tenantId: 'company', id: m.id } },
      data: { eventSequence: { increment: 2 }, updatedAt },
      select: { eventSequence: true },
    });
    expect(createMany).toHaveBeenCalledWith({
      data: batch.map((r, i) => ({
        tenantId: 'company',
        moduleId: m.id,
        recordId: r.id,
        revision: r.revision,
        kind: 'approved',
        release: manifest.version,
        sequence: 9007199254741000n + BigInt(i),
      })),
    });
  });
  it('enforces export and subscribe independently and rejects invalid cursors before querying', async () => {
    const { tx, findMany } = fixture();
    for (const permissions of [
      ['tool:studio:export'],
      ['tool:studio:subscribe'],
    ])
      await expect(
        readSignals(tx, { ...user, permissions }, m, def, {
          after: '0',
          limit: 1,
        }),
      ).rejects.toThrow(ForbiddenException);
    for (const after of ['-1', '1.5', '01', '9223372036854775808', '1e8', ' 1'])
      await expect(
        readSignals(tx, user, m, def, { after, limit: 1 }),
      ).rejects.toThrow(/cursor/);
    expect(findMany).not.toHaveBeenCalled();
  });
  it('filters by the current record permissions, never returning the extra row or private user data', async () => {
    const { tx, findMany } = fixture();
    const first = {
      kind: 'approved',
      release: '1.0.0',
      recordId: 'visible',
      revision: 4,
      createdAt: updatedAt,
      sequence: 9007199254741000n,
      tenantId: 'private',
    };
    findMany
      .mockResolvedValueOnce([
        first,
        { ...first, recordId: 'later', sequence: first.sequence + 1n },
      ])
      .mockResolvedValueOnce([]);
    const result = await readSignals(tx, user, m, def, {
      after: '9007199254740999',
      limit: 1,
    });
    expect(findMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'company',
        moduleId: m.id,
        sequence: { gt: 9007199254740999n },
        kind: { in: manifest.events },
        record: {
          is: { tenantId: 'company', moduleId: m.id, createdBy: 'member' },
        },
      },
      orderBy: { sequence: 'asc' },
      take: 2,
    });
    expect(result).toEqual({
      items: [
        {
          sequence: '9007199254741000',
          kind: 'approved',
          release: '1.0.0',
          recordId: 'visible',
          revision: 4,
          at: updatedAt.toISOString(),
        },
      ],
      cursor: '9007199254741000',
      more: true,
    });
    expect(
      await readSignals(tx, user, m, def, { after: result.cursor, limit: 100 }),
    ).toEqual({ items: [], cursor: result.cursor, more: false });
  });
});
