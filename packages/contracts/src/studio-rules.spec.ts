import type {
  StudioAction,
  StudioDefinition,
  StudioRecord,
  StudioValues,
} from './studio';
import {
  StudioRuleError,
  assertCompatible,
  assertUnique,
  createUniqueCheck,
  parseDefinition,
  parseReport,
  parseValues,
  transition,
} from './studio-rules';

const definition: StudioDefinition = {
  code: 'assets',
  name: '设备',
  scope: 'all',
  readRoles: ['auditor'],
  writeRoles: ['operator'],
  dependencies: ['suppliers'],
  fields: [
    {
      key: 'serial',
      kind: 'text',
      label: '序列号',
      required: true,
      unique: true,
    },
    { key: 'price', kind: 'number', label: '价格', min: 0, max: 1000 },
    {
      key: 'category',
      kind: 'select',
      label: '分类',
      options: ['主机', '屏幕'],
    },
    { key: 'received', kind: 'date', label: '签收日期' },
    { key: 'active', kind: 'boolean', label: '启用', required: true },
    { key: 'memo', kind: 'textarea', label: '备注' },
  ],
  steps: [
    { name: '负责人', approverId: 'lead' },
    {
      name: '财务',
      approverId: 'cashier',
      condition: { field: 'price', op: 'gte', value: 500 },
    },
  ],
  reports: [{ name: '分类总额', groupBy: 'category', sumField: 'price' }],
};
const values: StudioValues = {
  serial: 'A-01',
  price: 500,
  active: false,
  category: '主机',
  received: '2024-02-29',
  memo: '一\n二',
};
const row: StudioRecord = {
  id: 'r',
  moduleId: 'assets',
  version: 1,
  revision: 3,
  createdBy: 'staff',
  createdAt: '2026-12-01',
  updatedAt: '2026-12-01',
  values,
  steps: [],
  status: 'draft',
  stepIndex: 0,
  history: [],
};

function rejected(run: () => unknown, path?: string) {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(StudioRuleError);
    expect(error).toMatchObject({
      message: expect.stringMatching(/[a-z]/i),
      zh: expect.stringMatching(/[\u4e00-\u9fff]/u),
      ...(path === undefined ? {} : { path }),
    });
    return;
  }
  throw new Error('Expected validation to reject this input');
}

describe('studio definitions', () => {
  it('normalizes a complete definition without mutating input and accepts a zero threshold', () => {
    const raw = {
      ...definition,
      name: '  设备 ',
      fields: definition.fields.map((f) => ({ ...f, label: ' ' + f.label })),
    };
    expect(parseDefinition(raw)).toEqual(definition);
    expect(raw.fields[0].label).toBe(' 序列号');
    expect(
      parseDefinition({
        ...definition,
        steps: [
          {
            name: '审批',
            approverId: 'a',
            condition: { field: 'price', op: 'gt', value: 0 },
          },
        ],
      }).steps,
    ).toHaveLength(1);
  });
  it.each([
    ['bad code', { code: 'A-2' }],
    ['malformed Unicode in the name', { name: 'bad\ud800' }],
    ['reserved name', { code: 'constructor' }],
    ['unknown input', { tenantId: 'B' }],
    ['bad scope', { scope: 'none' }],
    ['empty fields', { fields: [] }],
    [
      'excess fields',
      {
        fields: [
          ...definition.fields,
          ...Array.from({ length: 55 }, (_, index) => ({
            key: 'f' + index,
            label: 'F' + index,
            kind: 'text',
          })),
        ],
      },
    ],
    ['extra role syntax', { readRoles: ['*'] }],
    ['duplicate roles', { writeRoles: ['a', 'a'] }],
    ['self dependency', { dependencies: ['assets'] }],
    [
      'unknown approval reference',
      {
        steps: [
          {
            name: 'check',
            approverId: 'u',
            condition: { field: 'gone', op: 'eq', value: 1 },
          },
        ],
      },
    ],
    ['empty approver', { steps: [{ name: 'check', approverId: ' ' }] }],
    [
      'duplicate report names',
      { reports: [...definition.reports, ...definition.reports] },
    ],
    [
      'excess steps',
      {
        steps: Array.from({ length: 13 }, (_, index) => ({
          name: 'S' + index,
          approverId: 'u',
        })),
      },
    ],
    ['wrong field shape', { fields: ['x'] }],
    ['invalid draft description', { description: 'x'.repeat(501) }],
  ] as const)('rejects %s', (_, patch) => {
    rejected(() => parseDefinition({ ...definition, ...patch }));
  });
  it.each([
    { key: 'prototype' },
    { key: 'constructor' },
    { key: 'x.y' },
    { kind: 'custom' },
    { kind: 'number', min: 2, max: 1 },
    { kind: 'number', min: NaN },
    { label: ' ' },
    { label: 'A\u0001Z' },
    { kind: 'select', options: [] },
    { kind: 'select', options: ['a', ' a '] },
    { required: 'false' },
    { options: ['a'] },
    { min: 1 },
  ])('rejects invalid field %j', (patch) => {
    rejected(() =>
      parseDefinition({
        ...definition,
        fields: [
          { ...definition.fields[0], ...patch },
          ...definition.fields.slice(1),
        ],
      }),
    );
  });
  it('points to the conflicting field, including duplicate Excel labels', () => {
    rejected(
      () =>
        parseDefinition({
          ...definition,
          fields: [
            ...definition.fields,
            { key: 'serial', kind: 'text', label: 'another' },
          ],
        }),
      'fields.6.key',
    );
    rejected(
      () =>
        parseDefinition({
          ...definition,
          fields: [
            ...definition.fields,
            { key: 'other', kind: 'text', label: ' 价格' },
          ],
        }),
      'fields.6.label',
    );
  });
  it.each([
    { field: 'price', op: 'gte', value: '99' },
    { field: 'price', op: 'expression', value: 99 },
    { field: 'category', op: 'eq', value: 'none' },
    { field: 'active', op: 'lte', value: false },
  ])('validates condition %j against field type', (condition) => {
    rejected(() =>
      parseDefinition({
        ...definition,
        steps: [{ ...definition.steps[0], condition }],
      }),
    );
  });
  it('validates ad-hoc and stored report fields', () => {
    expect(
      parseReport(definition, { name: '明细', groupBy: 'category' }),
    ).toEqual({ name: '明细', groupBy: 'category' });
    rejected(
      () => parseReport(definition, { name: 'r', groupBy: 'gone' }),
      'groupBy',
    );
    rejected(
      () =>
        parseDefinition({
          ...definition,
          reports: [{ name: 'r', groupBy: 'serial', sumField: 'active' }],
        }),
      'reports.0.sumField',
    );
  });
});

describe('studio dynamic values and schema upgrades', () => {
  it('validates a single field without requiring unrelated fields or a full definition', () => {
    const fields = [definition.fields[0]];
    expect(parseValues({ fields }, { serial: ' A-01 ' })).toEqual({
      serial: 'A-01',
    });
    rejected(() => parseValues({ fields }, { serial: '' }));
  });
  it('preserves zero, false, leap dates and line breaks, omitting cleared optionals', () => {
    expect(
      parseValues(definition, { ...values, serial: ' A-01 ', price: 0 }),
    ).toEqual({ ...values, price: 0 });
    expect(
      parseValues(definition, {
        serial: ' a ',
        active: false,
        price: null,
        received: '',
        memo: '  ',
      }),
    ).toEqual({ serial: 'a', active: false });
  });
  it.each([
    { serial: '' },
    { active: null },
    { price: -1 },
    { price: 1001 },
    { price: '0' },
    { price: Infinity },
    { active: 'false' },
    { received: '2025-02-29' },
    { received: '2026-99-01' },
    { received: '2026-1-1' },
    { category: 'unknown' },
    { memo: 'x'.repeat(5001) },
    { serial: { x: 1 } },
    { roleId: 'sys' },
  ])('rejects invalid values %j', (patch) => {
    rejected(() => parseValues(definition, { ...values, ...patch }));
  });
  it('rejects non-object values and unknown object keys', () => {
    for (const input of [
      null,
      [],
      new Date(),
      Object.create({ serial: 's' }),
      JSON.parse('{"__proto__":true}'),
    ])
      rejected(() => parseValues(definition, input));
  });
  it('round trips multiline text and supplementary Unicode, rejecting malformed strings before persistence', () => {
    const memo = '设备\t📦\n状态';
    expect(parseValues(definition, { ...values, memo }).memo).toBe(memo);
    for (const invalid of [
      'one\u0000two',
      'bad\udc00',
      'one\u001ftwo',
      '\uffff',
    ]) {
      rejected(
        () => parseValues(definition, { ...values, memo: invalid }),
        'memo',
      );
    }
  });
  it('checks optional unique fields atomically for each row including an import batch', () => {
    const unique = {
      ...definition,
      fields: definition.fields.map((f) => ({
        ...f,
        unique: ['serial', 'price'].includes(f.key),
      })),
    };
    const check = createUniqueCheck(unique, [{ serial: 'A', price: 0 }]);
    rejected(() => check({ serial: 'B', price: 0 }), 'price');
    check({ serial: 'B', price: 10 });
    rejected(() => check({ serial: ' B ', price: 20 }), 'serial');
    check({ serial: 'C', price: 20 });
    check({ serial: 'd' });
    check({ serial: 'D' });
    rejected(
      () => assertUnique(unique, [{ price: 10 }, { price: 10 }]),
      'price',
    );
  });
  it('accepts a renamed label or new optional field and prevents incompatible publication', () => {
    const extra = { kind: 'text' as const, key: 'owner', label: '负责人' };
    const rows = [values, { ...values, serial: 'A-02' }];
    const changed = (key: string, patch: object) => ({
      ...definition,
      fields: definition.fields.map((f) =>
        f.key === key ? { ...f, ...patch } : f,
      ),
    });
    assertCompatible(definition, changed('serial', { label: '编码' }), rows);
    assertCompatible(
      definition,
      { ...definition, fields: [extra, ...definition.fields] },
      rows,
    );
    const noMemo = {
      ...definition,
      fields: definition.fields.filter((f) => f.key !== 'memo'),
    };
    assertCompatible(definition, noMemo, [{ serial: 'S', active: false }]);
    for (const next of [
      noMemo,
      changed('memo', { kind: 'text' }),
      changed('price', { unique: true }),
      changed('price', { min: 510 }),
      changed('category', { options: ['屏幕'] }),
      {
        ...definition,
        fields: [...definition.fields, { ...extra, required: true }],
      },
    ])
      rejected(() => assertCompatible(definition, next, rows));
  });
});

describe('studio approval transitions', () => {
  const submit = (def = definition) => transition(row, def, 'submit', 'staff');
  it('snapshots only matching steps and honors that route when a newer workflow replaces it', () => {
    const original = parseDefinition(definition);
    const pending = submit(original);
    expect(pending).toMatchObject({
      status: 'pending',
      stepIndex: 0,
      revision: 3,
      steps: definition.steps,
    });
    original.steps[0].approverId = 'replacement';
    const next = transition(pending, original, 'approve', 'lead', ' agreed ');
    expect(next).toMatchObject({ status: 'pending', stepIndex: 1 });
    const result = transition(
      next,
      { ...definition, steps: [] },
      'approve',
      'cashier',
    );
    expect(result.status).toBe('approved');
    expect(result.history.map((e) => e.action)).toEqual([
      'submit',
      'approve',
      'approve',
    ]);
    expect(result.history[1]).toMatchObject({
      actorId: 'lead',
      comment: 'agreed',
      step: '负责人',
    });
    expect(Date.parse(result.history[2].at)).toBeGreaterThan(0);
    expect(row.history).toHaveLength(0);
    expect(pending.stepIndex).toBe(0);
    rejected(() => transition(result, definition, 'approve', 'cashier'));
    rejected(() => transition(result, definition, 'submit', 'staff'));
  });
  it('matches numeric boundaries and boolean conditions exactly, and auto-approves only a configured route with no matches', () => {
    const route = (op: string, value: number | boolean, field = 'price') =>
      parseDefinition({
        ...definition,
        steps: [
          { name: 'A', approverId: 'u', condition: { field, op, value } },
        ],
      });
    for (const op of ['eq', 'gte', 'lte'])
      expect(submit(route(op, 500)).status).toBe('pending');
    for (const op of ['gt', 'lt'])
      expect(submit(route(op, 500)).status).toBe('approved');
    expect(submit(route('eq', false, 'active')).status).toBe('pending');
    rejected(() => submit({ ...definition, steps: [] }));
  });
  it('requires an authorized actor for the exact current action', () => {
    const pending = submit();
    rejected(() => transition(row, definition, 'submit', 'someone'));
    rejected(() => transition(pending, definition, 'withdraw', 'lead'));
    rejected(() => transition(pending, definition, 'submit', 'staff'));
    for (const action of ['approve', 'reject', 'return'] as StudioAction[]) {
      rejected(() => transition(pending, definition, action, 'cashier'));
      rejected(() => transition(row, definition, action, 'lead'));
    }
    rejected(() =>
      transition(pending, definition, 'bad' as StudioAction, 'lead'),
    );
    rejected(() =>
      transition(pending, definition, 'approve', 'lead', 'x'.repeat(501)),
    );
  });
  it.each([
    ['withdraw', 'staff', 'draft'],
    ['reject', 'lead', 'rejected'],
    ['return', 'lead', 'returned'],
  ] as const)(
    'retains history after %s, edit and resubmission',
    (action, actor, status) => {
      const returned = transition(
        submit(),
        definition,
        action,
        actor,
        'revise',
      );
      expect(returned.status).toBe(status);
      const edited = { ...returned, values: { ...returned.values, price: 10 } };
      const resubmitted = transition(edited, definition, 'submit', 'staff');
      expect(resubmitted.steps).toEqual(definition.steps.slice(0, 1));
      expect(resubmitted.history.map((e) => e.action)).toEqual([
        'submit',
        action,
        'submit',
      ]);
    },
  );
});
