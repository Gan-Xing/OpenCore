import { describe, it, expect, vi } from 'vitest';
import { createHash, webcrypto } from 'node:crypto';
import {
  parseExtension,
  type StudioCatalog,
  type StudioModule,
  type ExtensionInventory,
  type ExtensionEntry,
} from '@opencore/sdk';
import sample from '../../../../../packages/contracts/src/extension-examples/expenses-1.0.0.json';
import update from '../../../../../packages/contracts/src/extension-examples/expenses-1.1.0.json';
import { blankDefinition } from './workspace';
import {
  readPackage,
  checkPackage,
  installDefaults,
  chooseRoles,
  readyToCheck,
  reviewCandidates,
} from './extension-state';
import {
  amountText,
  chartScale,
  defaultPivot,
  changeCompanyView,
  makePivotInput,
} from './pivot-state';

const initial = parseExtension(sample),
  next = parseExtension(update);
const record: StudioModule = {
  id: 'm',
  status: 'enabled',
  revision: 2,
  code: initial.code,
  version: 1,
  canWrite: true,
  updatedAt: '2026-10-10',
  definition: {
    ...blankDefinition(),
    code: initial.code,
    name: initial.name,
    fields: initial.fields,
    readRoles: ['author', 'review'],
    writeRoles: ['author'],
    scope: 'own',
  },
  extension: {
    code: initial.code,
    version: initial.version,
    publisher: initial.publisher,
  },
  pivots: initial.pivots,
  features: {
    pivots: [],
    workflow: {
      stages: [{ mode: 'all', name: 'Review', reviewers: ['A', 'B'] }],
    },
  },
};
const directory: StudioCatalog = {
  userId: 'owner',
  people: [],
  modules: [record],
  roles: [
    { code: 'author', name: 'Maker', canRead: true, canWrite: true },
    { code: 'review', name: 'Auditor', canRead: true, canWrite: false },
  ],
  approvers: ['A', 'B', 'C', 'owner'].map((id) => ({
    id,
    name: id,
    manager: id === 'owner',
    roles: id === 'owner' ? [] : ['review'],
  })),
};
const entry: ExtensionEntry = {
  manifest: initial,
  status: 'enabled',
  revision: 2,
  moduleId: 'm',
  issues: [],
  bindings: [
    { slot: 'finance', userId: 'A' },
    { slot: 'audit', userId: 'B' },
    { slot: 'lead', userId: 'C' },
  ],
};
const inventory: ExtensionInventory = {
  items: [entry],
  engine: '1.1.0',
  starter: next,
};

describe('extension administration', () => {
  it('uses this installation revision and local assignments only', () => {
    const form = installDefaults(
      directory,
      next,
      checkPackage(directory, inventory, next),
    );
    expect(form.revision).toBe(2);
    expect(readyToCheck(directory, form)).toBe(true);
    expect(installDefaults({ ...directory, modules: [] }, next)).toMatchObject({
      revision: 0,
      scope: 'own',
      readRoles: [],
      writeRoles: [],
    });
    const duplicate = {
      ...form,
      bindings: form.bindings.map((b) =>
        b.slot === 'finance' ? { ...b, userId: 'B' } : b,
      ),
    };
    expect(readyToCheck(directory, duplicate)).toBe(false);
    const cleared = chooseRoles(directory, form, ['author'], []);
    expect(cleared.bindings.every((b) => !b.userId)).toBe(true);
    expect(readyToCheck(directory, cleared)).toBe(false);
    expect(
      readyToCheck(directory, chooseRoles(directory, form, ['review'], [])),
    ).toBe(false);
    expect(readyToCheck({ ...directory, approvers: [] }, form)).toBe(false);
    expect(reviewCandidates(directory, ['author']).map((p) => p.id)).toEqual([
      'owner',
    ]);
    expect(reviewCandidates(directory, [])).toHaveLength(4);
  });
  it('stops same versions, foreign packages, occupied codes and unsupported ranges before server preflight', () => {
    expect(() => checkPackage(directory, inventory, initial)).toThrow(/newer/);
    expect(() =>
      checkPackage(directory, inventory, { ...next, publisher: 'elsewhere' }),
    ).toThrow(/identity/);
    expect(() =>
      checkPackage(
        directory,
        { ...inventory, items: [{ ...entry, status: 'uninstalled' }] },
        next,
      ),
    ).toThrow(/Restore/);
    expect(() =>
      checkPackage(
        { ...directory, modules: [{ ...record, extension: undefined }] },
        inventory,
        next,
      ),
    ).toThrow(/Studio module/);
    expect(() =>
      checkPackage(directory, { ...inventory, engine: '2.0.0' }, next),
    ).toThrow(/outside/);
    expect(() =>
      checkPackage(directory, inventory, {
        ...next,
        requires: [
          { code: 'library', publisher: 'org', range: initial.engine },
        ],
      }),
    ).toThrow(/dependency/);
  });
  it('rejects large files before reading and refuses invalid UTF-8, unknown contributions or corrupt JSON', async () => {
    const read = vi.fn();
    const file = (size: number) =>
      ({ size, arrayBuffer: read }) as unknown as File;
    await expect(readPackage(file(524289))).rejects.toThrow(/Large/);
    expect(read).not.toHaveBeenCalled();
    for (const value of [
      new Uint8Array([0xc3, 0x28]),
      new TextEncoder().encode('{'),
      new TextEncoder().encode(JSON.stringify({ ...initial, script: 'test' })),
    ]) {
      read.mockResolvedValueOnce(value.buffer);
      await expect(readPackage(file(value.byteLength))).rejects.toThrow();
    }
    const valid = new TextEncoder().encode(JSON.stringify(initial));
    read.mockResolvedValueOnce(valid.buffer);
    try {
      vi.stubGlobal('crypto', webcrypto);
      expect(await readPackage(file(valid.byteLength))).toEqual({
        manifest: initial,
        digest: createHash('sha256').update(valid).digest('hex'),
      });
      const pretty = new TextEncoder().encode(JSON.stringify(initial, null, 2));
      read.mockResolvedValueOnce(pretty.buffer);
      expect((await readPackage(file(pretty.byteLength))).digest).toBe(
        createHash('sha256').update(pretty).digest('hex'),
      );
      vi.stubGlobal('crypto', undefined);
      read.mockResolvedValueOnce(valid.buffer);
      expect(await readPackage(file(valid.byteLength))).toEqual({
        manifest: initial,
        digest: null,
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
describe('pivot controls', () => {
  it('formats the decimal strings without passing totals through Number', () => {
    expect(amountText('998877665544332211.0010')).toBe(
      '998,877,665,544,332,211.0010',
    );
    expect(amountText('-1078.5')).toBe('-1,078.5');
    expect(amountText('0')).toBe('0');
    expect(amountText(null)).toBe('—');
    expect(chartScale(['-3', '1', '0', null])).toEqual([
      { left: 0, width: 75, negative: true },
      { left: 75, width: 25, negative: false },
      { left: 75, width: 0, negative: false },
      { left: 75, width: 0, negative: false },
    ]);
    expect(chartScale(['0'])[0].width).toBe(0);
  });
  it('keeps explicit date, role visibility filters and version while dropping list pagination', () => {
    const date = { field: 'spent_on', from: '2026-10-01', to: '2026-10-31' };
    const query = { assigned: true, page: 8, pageSize: 50, search: '  team  ' };
    const report = initial.pivots[0];
    expect(makePivotInput(record, query, report, date)).toEqual({
      version: 1,
      report,
      date,
      query: { search: 'team', assigned: true },
    });
    expect(() =>
      makePivotInput(record, query, report, { ...date, from: '2026-11-01' }),
    ).toThrow(/exceed/);
    expect(defaultPivot(initial.fields, 'a')?.row.field).toBe('category');
    expect(
      defaultPivot([{ key: 'at', label: 'At', kind: 'date' }], 'a')?.row,
    ).toEqual({ field: 'at', period: 'month' });
    expect(
      defaultPivot([{ key: 'notes', label: 'Notes', kind: 'textarea' }], 'a'),
    ).toBeUndefined();
  });
  it('adds and removes local reports without changing the workflow or the package', () => {
    const view = { ...initial.pivots[0], name: 'Local' };
    const features = changeCompanyView(record, view, false);
    expect(features).toEqual({ ...record.features, pivots: [view] });
    expect(() => changeCompanyView(record, initial.pivots[0], false)).toThrow(
      /taken/,
    );
    expect(() => changeCompanyView(record, initial.pivots[0], true)).toThrow(
      /Only company/,
    );
    expect(changeCompanyView({ ...record, features }, view, true)).toEqual(
      record.features,
    );
    expect(record.features?.pivots).toHaveLength(0);
  });
});
