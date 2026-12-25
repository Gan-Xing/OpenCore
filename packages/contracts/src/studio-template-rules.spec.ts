import {
  bindStudioTemplate,
  createStudioTemplate,
  parseStudioTemplate,
  parseStudioTemplateRef,
  planStudioUpgrade,
  studioTemplateRef,
} from './studio-template-rules';
import { StudioRuleError } from './studio-rules';
import type { StudioDefinition } from './studio';
import type { StudioTemplateItem } from './studio-template';

const def: StudioDefinition = {
  code: 'local',
  name: 'Assets',
  description: 'Line assets',
  fields: [
    { key: 'id', label: 'Number', kind: 'text', required: true, unique: true },
    { key: 'cost', label: 'Cost', kind: 'number', min: 0 },
  ],
  steps: [
    {
      name: 'Review',
      approverId: 'from-A',
      condition: { field: 'cost', op: 'gte', value: 500 },
    },
  ],
  dependencies: ['workshop'],
  readRoles: ['internal'],
  writeRoles: ['internal'],
  reports: [{ name: 'By asset', groupBy: 'id', sumField: 'cost' }],
  scope: 'own',
};
const base = createStudioTemplate(def, 'assets', 1);
const installed: StudioTemplateItem = { source: 'company', template: base };
const binding = {
  readRoles: ['line', 'reviewer'],
  writeRoles: ['line'],
  approverIds: ['in-B'],
  dependencies: ['plant'],
};
const next = (patch: Partial<StudioDefinition> = {}): StudioTemplateItem => ({
  source: 'company',
  template: createStudioTemplate({ ...def, ...patch }, 'assets', 2),
});

describe('portable business templates', () => {
  it('round trips only portable fields and binds fresh people, roles and dependencies', () => {
    const encoded = JSON.stringify(base);
    expect(encoded).not.toMatch(
      /approverId|readRoles|writeRoles|from-A|internal/,
    );
    const restored = parseStudioTemplate(JSON.parse(encoded));
    expect(restored).toEqual(base);
    expect(studioTemplateRef(installed)).toEqual({
      source: 'company',
      code: 'assets',
      version: 1,
    });
    expect(bindStudioTemplate(restored.definition, binding)).toEqual({
      ...def,
      code: 'assets',
      readRoles: binding.readRoles,
      writeRoles: binding.writeRoles,
      dependencies: ['plant'],
      steps: [{ ...def.steps[0], approverId: 'in-B' }],
    });
    expect(def.steps[0].approverId).toBe('from-A');
  });
  it.each([
    null,
    {},
    { ...base, format: 'unknown' },
    { ...base, records: [] },
    { ...base, version: 0 },
    { ...base, version: 3.1 },
    { ...base, version: 2147483648 },
    ...[
      { steps: def.steps },
      { roles: ['admin'] },
      { readRoles: [] },
      { writeRoles: ['r'] },
      { tenantId: 'original' },
      { records: [] },
      { fields: [] },
      { fields: [{ key: 'constructor', kind: 'text', label: 'Bad' }] },
      { dependencies: ['assets'] },
      {
        steps: [
          {
            name: 'Bad',
            condition: { field: 'none', op: 'eq', value: 'test' },
          },
        ],
      },
    ].map((patch) => ({
      ...base,
      definition: { ...base.definition, ...patch },
    })),
  ])('rejects malformed or tenant-bearing file %#', (input) => {
    expect(() => parseStudioTemplate(input)).toThrow(StudioRuleError);
  });
  it.each([
    { readRoles: [] },
    { writeRoles: [] },
    { writeRoles: ['outside'] },
    { approverIds: [] },
    { approverIds: [' '] },
    { approverIds: ['a', 'b'] },
    { dependencies: [] },
    { dependencies: ['assets'] },
    { unknown: 'x' },
  ])('rejects missing or inconsistent bindings %#', (patch) => {
    expect(() =>
      bindStudioTemplate(base.definition, { ...binding, ...patch }),
    ).toThrow(StudioRuleError);
  });
  it.each([
    { source: 'other' },
    { code: '../x' },
    { version: -1 },
    { source: 'builtin', tenantId: 'a' },
  ])('rejects invalid lookups %#', (patch) => {
    expect(() =>
      parseStudioTemplateRef({ ...studioTemplateRef(installed), ...patch }),
    ).toThrow(StudioRuleError);
  });
  it('keeps local identity, scope, mappings and extra fields when upstream adds a field', () => {
    const added = { key: 'expires', label: 'End', kind: 'date' } as const;
    const extra = { key: 'line', label: 'Line', kind: 'text' } as const;
    const local: StudioDefinition = {
      ...def,
      name: 'My module',
      scope: 'all',
      fields: [...def.fields, extra],
      dependencies: ['plant'],
    };
    const result = planStudioUpgrade(
      installed,
      local,
      next({ fields: [...def.fields, added] }),
    );
    expect(result).toMatchObject({
      code: 'local',
      name: 'My module',
      scope: 'all',
      dependencies: ['plant'],
      fields: [...def.fields, extra, added],
    });
    expect(JSON.stringify(result)).not.toContain('from-A');
  });
  it('preserves local removals, applies unmodified upstream changes and respects locally added reports', () => {
    const local = {
      ...def,
      description: 'A',
      steps: [],
      reports: [...def.reports, { name: 'Local', groupBy: 'id' }],
    };
    const result = planStudioUpgrade(
      installed,
      local,
      next({
        reports: [],
        fields: [def.fields[0], { ...def.fields[1], min: 10 }],
      }),
    );
    expect(result).toMatchObject({
      description: 'A',
      steps: [],
      reports: [{ name: 'Local', groupBy: 'id' }],
    });
    expect(result.fields[1].min).toBe(10);
  });
  it('adopts upstream field order if only labels changed locally and preserves explicit local order', () => {
    const [id, cost] = def.fields;
    const renamed = { ...id, label: 'Local ID' };
    const note = { kind: 'text' as const, key: 'note', label: 'Note' };
    const incoming = next({ fields: [cost, note, id] });
    expect(
      planStudioUpgrade(
        installed,
        { ...def, fields: [renamed, cost] },
        incoming,
      ).fields,
    ).toEqual([cost, note, renamed]);
    expect(
      planStudioUpgrade(
        installed,
        { ...def, fields: [cost, id] },
        next({ fields: [id, note, cost] }),
      ).fields,
    ).toEqual([cost, id, note]);
    expect(
      planStudioUpgrade(
        installed,
        def,
        next({ fields: [id], reports: [], steps: [] }),
      ).fields,
    ).toEqual([id]);
  });
  it('blocks conflicting edits, removals, or competing workflow changes', () => {
    const local = {
      ...def,
      fields: [{ ...def.fields[0], label: 'Local ID' }, def.fields[1]],
    };
    expect(() =>
      planStudioUpgrade(
        installed,
        local,
        next({
          fields: [{ ...def.fields[0], label: 'New ID' }, def.fields[1]],
        }),
      ),
    ).toThrow(/fields.id/);
    expect(() =>
      planStudioUpgrade(
        installed,
        local,
        next({ fields: [def.fields[1]], reports: [] }),
      ),
    ).toThrow(/fields.id/);
    expect(() =>
      planStudioUpgrade(
        installed,
        { ...def, steps: [] },
        next({ steps: [{ name: 'Extra', approverId: 'b' }] }),
      ),
    ).toThrow(/steps/);
  });
  it('requires a newer edition of the same origin and template code', () => {
    for (const other of [
      installed,
      { ...next(), source: 'builtin' as const },
      { ...next(), template: createStudioTemplate(def, 'other', 2) },
    ]) {
      expect(() => planStudioUpgrade(installed, def, other)).toThrow(
        StudioRuleError,
      );
    }
  });
});
