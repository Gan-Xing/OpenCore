import { describe, expect, it } from 'vitest';
import {
  parseExtension,
  type StudioCatalog,
  type StudioModule,
} from '@opencore/sdk';
import expenses from '../../../../../packages/contracts/src/extension-examples/expenses-1.1.0.json';
import { expenseCases, trialApplicants, monthInput } from './delivery-state';
import { blankDefinition } from './workspace';

const manifest = parseExtension(expenses);
const m: StudioModule = {
  id: 'm',
  code: 'claims',
  version: 5,
  status: 'enabled',
  revision: 7,
  canWrite: true,
  updatedAt: '2026-01-02',
  definition: {
    ...blankDefinition(),
    fields: manifest.fields,
    readRoles: ['sales', 'lead'],
    writeRoles: ['sales'],
  },
};
describe('delivery controls', () => {
  it('keeps examples opt-in and limited to compatible fields', () => {
    const examples = expenseCases(m);
    expect(examples.map((e) => [e.values.amount, e.values.category])).toEqual([
      [4999.99, '差旅'],
      [5000, '差旅'],
      [80, '培训'],
    ]);
    examples[0].values.amount = 1;
    expect(expenseCases(m)[0].values.amount).toBe(4999.99);
    expect(
      expenseCases({
        ...m,
        definition: {
          ...m.definition,
          fields: [
            ...m.definition.fields,
            { kind: 'text', key: 'extra', required: true, label: 'Extra' },
          ],
        },
      }),
    ).toEqual([]);
  });
  it('offers only eligible writers or managers and never guesses a missing directory', () => {
    const catalog: StudioCatalog = {
      modules: [m],
      people: [],
      userId: 'a',
      roles: [],
    };
    expect(trialApplicants(catalog, m)).toEqual([]);
    catalog.applicants = ['lead', 'sales', 'owner'].map((id) => ({
      id,
      name: id,
      manager: id === 'owner',
      roles: [id],
    }));
    expect(trialApplicants(catalog, m).map((p) => p.id)).toEqual([
      'sales',
      'owner',
    ]);
  });
  it('uses the entire selected month, retains status and applies filters without pagination', () => {
    const report = manifest.pivots[0];
    const range = monthInput(
      m,
      { status: 'approved', search: '  Note  ', page: 2, pageSize: 10 },
      report,
      '2028-02',
      'spent_on',
    );
    expect(range).toEqual({
      query: { status: 'approved', search: 'Note' },
      report,
      version: 5,
      date: { field: 'spent_on', from: '2028-02-01', to: '2028-02-29' },
    });
    expect(monthInput(m, {}, report, '2026-13', 'spent_on')).toBeUndefined();
    expect(
      monthInput(m, { assigned: true }, report, '2026-09', 'spent_on'),
    ).toBeUndefined();
    expect(() => monthInput(m, {}, report, '2026-12', 'amount')).toThrow();
  });
});
