import type { StudioDefinition } from '@opencore/sdk';
import { describe, it, expect } from 'vitest';
import {
  readDefinition,
  blankDefinition,
  filterQuery,
  canChange,
  recordValues,
} from './workspace';

describe('Business studio client inputs', () => {
  const def: StudioDefinition = {
    ...blankDefinition(),
    code: 'asset',
    name: 'Asset',
    fields: [
      { key: 'serial', label: 'Serial', kind: 'text' },
      { key: 'cost', label: 'Cost', kind: 'number' },
      { key: 'active', label: 'Active', kind: 'boolean' },
    ],
    reports: [{ name: 'Current cost', groupBy: 'active', sumField: 'cost' }],
    steps: [
      {
        name: 'Review',
        approverId: 'operator',
        condition: { field: 'cost', op: 'gt', value: 500 },
      },
    ],
  };
  it('loads reusable module JSON including reporting and conditional routing', () => {
    expect(readDefinition(JSON.stringify(def))).toEqual(def);
    const a = blankDefinition();
    a.fields.push(def.fields[1]);
    expect(blankDefinition().fields).toEqual([]);
  });
  it('will not open an unsafe key, malformed controls or invalid metadata in the designer', () => {
    for (const patch of [
      { steps: [{ name: 'bad', condition: {} }] },
      { fields: [{ ...def.fields[0], key: 'constructor' }] },
      { fields: [null] },
      { fields: [{ ...def.fields[0], options: [{}] }] },
      { readRoles: [{ name: 'CEO' }] },
      { dependencies: 1 },
      { reports: [{ name: 'N' }] },
      { name: {} },
    ]) {
      expect(() =>
        readDefinition(JSON.stringify({ ...def, ...patch })),
      ).toThrow();
    }
    expect(() => readDefinition('not json')).toThrow();
    expect(() => readDefinition('null')).toThrow();
  });
  it('only submits current fields and keeps zero, false and valid input', () => {
    expect(
      recordValues(def.fields, {
        serial: '   ',
        cost: 0,
        active: false,
        legacy: 2,
      }),
    ).toEqual({ cost: 0, active: false });
    expect(
      recordValues(def.fields, { serial: '  09   ', cost: undefined }),
    ).toEqual({ serial: '09' });
  });
  it('does not propagate pagination limits into reports and exports', () => {
    expect(
      filterQuery({
        page: 5,
        pageSize: 20,
        search: ' x ',
        status: 'returned',
        field: 'cost',
        value: '0',
      }),
    ).toEqual({ search: 'x', status: 'returned', field: 'cost', value: '0' });
    expect(filterQuery({ search: '  ', field: 'cost', value: ' ' })).toEqual(
      {},
    );
    expect(filterQuery({ assigned: true })).toEqual({ assigned: true });
  });
  it('prohibits changes to completed and active approvals', () => {
    expect((['draft', 'rejected', 'returned'] as const).every(canChange)).toBe(
      true,
    );
    expect(canChange('approved') || canChange('pending')).toBe(false);
  });
});
