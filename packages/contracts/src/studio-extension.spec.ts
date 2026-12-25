import type { StudioRecord, StudioValues } from './studio';
import type {
  ExtensionManifest,
  ReviewMode,
  StudioWorkflow,
} from './studio-extension';
import {
  assertDependencies,
  assertEngine,
  boundWorkflow,
  compareExtensions,
  compareReleases,
  extensionDefinition,
  extensionSlots,
  parseExtension,
  parseInstallation,
  validateExtensionRecord,
} from './studio-extension-rules';
import {
  parseFeatures,
  parsePivot,
  parsePivotRange,
  parseSelection,
  pivotLabel,
} from './studio-pivot';
import { transition, StudioRuleError } from './studio-rules';
import {
  parseWorkflow,
  pendingReviewers,
  reassignReview,
  workflowPath,
} from './studio-workflow';

const people = ['alice', 'bob', 'carol'];
const raw: ExtensionManifest = {
  format: 'opencore.extension/v1',
  code: 'claims',
  publisher: 'field_ops',
  name: 'Claims',
  version: '1.9.0',
  engine: { min: '1.0.0', maxExclusive: '2.0.0' },
  requires: [],
  fields: [
    { key: 'cost', label: 'Cost', kind: 'number', min: 0, required: true },
    { key: 'date', label: 'Date', kind: 'date' },
    { key: 'vat', label: 'Tax', kind: 'boolean' },
    { key: 'note', label: 'Note', kind: 'textarea' },
  ],
  rules: [
    {
      when: { field: 'cost', op: 'gte', value: 500 },
      require: ['vat'],
      message: 'Confirm tax',
    },
  ],
  workflow: {
    stages: [
      { name: 'Operations', mode: 'all', reviewers: ['lead', 'deputy'] },
      {
        name: 'Accounting',
        mode: 'any',
        reviewers: ['finance'],
        when: {
          match: 'any',
          conditions: [
            { field: 'cost', op: 'gte', value: 500 },
            { field: 'vat', op: 'eq', value: true },
          ],
        },
      },
    ],
  },
  pivots: [
    {
      name: 'Trend',
      metric: 'avg',
      row: { field: 'date', period: 'quarter' },
      column: { field: 'vat' },
      field: 'cost',
    },
  ],
  events: ['created', 'approved'],
};
const file = parseExtension(raw);
const bindings = extensionSlots(file).map((slot, i) => ({
  slot,
  userId: people[i],
}));
const definition = extensionDefinition(file, {
  readRoles: ['read', 'staff'],
  writeRoles: ['staff'],
  scope: 'own',
});
const draft: StudioRecord = {
  id: 'r1',
  moduleId: 'm1',
  createdBy: 'staff1',
  createdAt: '2026-02-01',
  updatedAt: '2026-02-01',
  version: 1,
  revision: 1,
  values: { cost: 500, vat: false },
  steps: [],
  stepIndex: 0,
  status: 'draft',
  history: [],
};

describe('portable extension contract', () => {
  it('binds portable slots and treats false and zero as present', () => {
    const loaded = parseInstallation({
      manifest: JSON.parse(JSON.stringify(file)),
      bindings,
    });
    expect(extensionSlots(file)).toEqual(['lead', 'deputy', 'finance']);
    expect(boundWorkflow(loaded)?.stages[0].reviewers).toEqual(
      people.slice(0, 2),
    );
    expect(validateExtensionRecord(file, { cost: 0 })).toEqual({ cost: 0 });
    expect(validateExtensionRecord(file, { cost: 500, vat: false })).toEqual({
      cost: 500,
      vat: false,
    });
    expect(() => validateExtensionRecord(file, { cost: 500 })).toThrow(
      'Confirm tax',
    );
    expect(() =>
      parseInstallation({ manifest: file, bindings: bindings.slice(1) }),
    ).toThrow();
    expect(() =>
      parseInstallation({
        manifest: file,
        bindings: [bindings[0], bindings[1], bindings[0]],
      }),
    ).toThrow();
    expect(() =>
      boundWorkflow({
        manifest: file,
        bindings: bindings.map((b) => ({ ...b, userId: 'duplicate' })),
      }),
    ).toThrow();
    expect(() =>
      extensionDefinition(file, {
        readRoles: ['audit'],
        writeRoles: ['x'],
        scope: 'own',
      }),
    ).toThrow();
  });
  it.each([
    { format: 'opencore.studio/v1' },
    { publisher: 'constructor' },
    { version: '01.0.0' },
    { version: '1.0.0-beta' },
    { engine: { min: '1.0.0', maxExclusive: '1.0.0' } },
    { code: 'x-y' },
    { readRoles: ['root'] },
    { steps: [] },
    { events: ['approved', 'approved'] },
    { events: ['custom'] },
    { bindings: [] },
    { script: 'anything' },
    { rules: [{ ...raw.rules[0], require: ['missing'] }] },
    {
      rules: [
        { ...raw.rules[0], when: { field: 'vat', op: 'gt', value: true } },
      ],
    },
    { requires: [{ publisher: 'x', code: 'claims', range: raw.engine }] },
    {
      requires: [
        { publisher: 'x', code: 'other', range: raw.engine, url: 'ignored' },
      ],
    },
    { fields: [{ ...raw.fields[0], value: 0 }] },
    { fields: [{ ...raw.fields[0], label: 'a'.repeat(524289) }] },
    {
      workflow: {
        stages: [
          { name: 'Review', mode: 'any', reviewers: ['external@address'] },
        ],
      },
    },
  ])('rejects invalid or non-portable input %#', (part) => {
    expect(() => parseExtension({ ...raw, ...part })).toThrow(StudioRuleError);
  });
  it('uses stable integer components and an exclusive upper boundary even on another engine', () => {
    expect(compareReleases('1.10.0', '1.9.20')).toBeGreaterThan(0);
    expect(() => assertEngine(file, '2.0.0')).toThrow();
    expect(() => assertEngine(file, '0.9.9')).toThrow();
    expect(() => assertEngine(file, '1.9.0')).not.toThrow();
    const next = parseExtension({
      ...raw,
      version: '1.10.0',
      fields: [
        { ...raw.fields[0], min: 1 },
        ...raw.fields.slice(1, 3),
        { key: 'ref', label: 'Ref', kind: 'text' },
      ],
    });
    expect(compareExtensions(file, next)).toEqual({
      added: ['ref'],
      removed: ['note'],
      changed: ['cost'],
    });
    expect(() => compareExtensions(next, file)).toThrow();
    expect(() => compareExtensions(file, file)).toThrow();
    expect(() =>
      compareExtensions(file, { ...next, publisher: 'other' }),
    ).toThrow();
    const dependent = {
      ...file,
      requires: [{ publisher: 'field_ops', code: 'ref', range: file.engine }],
    };
    expect(() => assertDependencies(dependent, [])).toThrow();
    expect(() =>
      assertDependencies(dependent, [
        { ...file, code: 'ref', publisher: 'other' },
      ]),
    ).toThrow();
    expect(() =>
      assertDependencies(dependent, [
        { ...file, code: 'ref', version: '2.0.0' },
      ]),
    ).toThrow();
    assertDependencies(dependent, [{ ...file, code: 'ref' }]);
  });
});

const route = boundWorkflow({ manifest: file, bindings }) as StudioWorkflow;
const submit = (w: StudioWorkflow) =>
  transition(draft, definition, 'submit', 'staff1', '', w);
const vote = (r: StudioRecord, id: string) =>
  transition(r, definition, 'approve', id);
function flow(mode: ReviewMode, required?: number) {
  return parseWorkflow(
    { stages: [{ mode, reviewers: people, name: 'Review', required }] },
    file.fields,
  );
}

describe('versioned approval paths', () => {
  it.each<[StudioValues, number, number]>([
    [{ cost: 0 }, 1, 1],
    [{ cost: 499, vat: true }, 2, 1],
    [{ cost: 500, vat: false }, 2, 1],
    [{ cost: 500, vat: true }, 2, 2],
  ])('selects by any and all matching conditions %#', (row, any, all) => {
    expect(workflowPath(route, row)).toHaveLength(any);
    const changed = structuredClone(route);
    if (changed.stages[1].when) changed.stages[1].when.match = 'all';
    expect(workflowPath(changed, row)).toHaveLength(all);
  });
  it.each(
    [
      [],
      [route.stages[1]],
      [{ name: 'x', reviewers: [], mode: 'all' }],
      [{ name: 'x', reviewers: ['a', 'a'], mode: 'all' }],
      [{ name: 'x', reviewers: ['a', 'b'], mode: 'quorum', required: 3 }],
      [{ name: 'x', reviewers: ['a', 'b'], mode: 'quorum', required: 1.5 }],
      [{ name: 'x', reviewers: ['a', 'b'], mode: 'any', required: 2 }],
      [route.stages[0], route.stages[0]],
    ].map((stages) => ({ stages })),
  )('blocks unsafe workflow %#', (v) =>
    expect(() => parseWorkflow(v, file.fields)).toThrow(),
  );
  it('completes all votes once and keeps the submitted requirements after a change', () => {
    const original = structuredClone(route),
      record = submit(original);
    original.stages[0].reviewers.length = 0;
    expect(pendingReviewers(record.steps[0])).toEqual(['alice', 'bob']);
    const partial = vote(record, 'bob');
    expect(partial.stepIndex).toBe(0);
    expect(pendingReviewers(partial.steps[0])).toEqual(['alice']);
    expect(record.steps[0].ballot?.approved).toEqual([]);
    expect(() => vote(partial, 'bob')).toThrow();
    expect(() => vote(partial, 'carol')).toThrow();
    const advanced = vote(partial, 'alice');
    expect(advanced.stepIndex).toBe(1);
    expect(pendingReviewers(advanced.steps[0])).toEqual([]);
    expect(vote(advanced, 'carol').status).toBe('approved');
  });
  it('clears unneeded votes immediately and honors sequential order', () => {
    const any = vote(submit(flow('any')), 'carol');
    expect(any.status).toBe('approved');
    expect(() => vote(any, 'alice')).toThrow();
    expect(vote(vote(submit(flow('quorum', 2)), 'bob'), 'alice').status).toBe(
      'approved',
    );
    const sequence = submit(flow('sequential'));
    expect(() => vote(sequence, 'carol')).toThrow();
    expect(vote(vote(vote(sequence, 'alice'), 'bob'), 'carol').status).toBe(
      'approved',
    );
  });
  it('requires an independent decision, reason and a new recipient for a transfer', () => {
    expect(() =>
      transition(
        { ...draft, createdBy: 'alice' },
        definition,
        'submit',
        'alice',
        '',
        route,
      ),
    ).toThrow();
    const partial = vote(submit(route), 'alice');
    const change = {
      revision: 1,
      from: 'bob',
      to: 'delegate',
      reason: 'Holiday',
    };
    for (const part of [
      { from: 'alice' },
      { to: 'staff1' },
      { to: 'alice' },
      { to: 'bob' },
      { reason: ' ' },
    ])
      expect(() =>
        reassignReview(partial, { ...change, ...part }, 'admin'),
      ).toThrow();
    const next = reassignReview(partial, change, 'admin');
    expect(pendingReviewers(next.steps[0])).toEqual(['delegate']);
    expect(next.history.at(-1)).toMatchObject({
      action: 'reassign',
      to: 'delegate',
      from: 'bob',
      comment: 'Holiday',
    });
    expect(vote(next, 'delegate').stepIndex).toBe(1);
    expect(() => transition(next, definition, 'return', 'delegate')).toThrow();
    const returned = transition(
      next,
      definition,
      'return',
      'delegate',
      'Attach receipt',
    );
    expect(
      transition(returned, definition, 'submit', 'staff1', '', route).steps[0]
        .ballot?.approved,
    ).toEqual([]);
    expect(
      transition(next, definition, 'reject', 'delegate', 'Declined').status,
    ).toBe('rejected');
    expect(transition(next, definition, 'withdraw', 'staff1').status).toBe(
      'draft',
    );
  });
});

describe('pivot definitions', () => {
  const rpt = file.pivots[0];
  it.each([
    { row: { field: 'vat', period: 'year' } },
    { row: { field: 'note' } },
    { metric: 'count' },
    { field: 'vat' },
    { column: rpt.row },
    { expression: 'sql' },
    { field: '__proto__' },
  ])('rejects invalid pivot %#', (v) =>
    expect(() => parsePivot({ ...rpt, ...v }, file.fields)).toThrow(),
  );
  it('uses calendar buckets, typed drill labels and validates inclusive periods', () => {
    for (const [period, label] of [
      ['day', '2024-02-29'],
      ['month', '2024-02'],
      ['quarter', '2024-Q1'],
      ['year', '2024'],
    ]) {
      const spec = parsePivot(
        { ...rpt, row: { field: 'date', period } },
        file.fields,
      );
      expect(pivotLabel(spec.row, { date: '2024-02-29' })).toBe(label);
    }
    expect(pivotLabel(rpt.row, {})).toBeNull();
    expect(parseSelection({ column: false, row: null }, rpt)).toEqual({
      column: false,
      row: null,
    });
    expect(() =>
      parseSelection({ column: false }, { ...rpt, column: undefined }),
    ).toThrow();
    const range = { field: 'date', from: '2024-02-29', to: '2024-02-29' };
    expect(parsePivotRange(range, file.fields)).toEqual(range);
    expect(() =>
      parsePivotRange({ ...range, to: '2024-02-28' }, file.fields),
    ).toThrow();
    expect(() =>
      parsePivotRange({ ...range, from: '2023-02-29' }, file.fields),
    ).toThrow();
    expect(() => parseFeatures({ pivots: [rpt, rpt] }, file.fields)).toThrow();
  });
});
