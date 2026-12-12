import type {
  StudioCatalog,
  StudioDefinition,
  StudioField,
} from '@opencore/sdk';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { Form } from 'antd';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Designer } from './Designer';
import { FieldForm } from './FieldForm';
import {
  beginDesign,
  checkDefinition,
  normalizeDefinition,
  reorder,
} from './design-schema';

let locale = 'en-US';
vi.mock('@umijs/max', () => ({ useIntl: () => ({ locale }) }));

const catalog: StudioCatalog = {
  userId: 'u1',
  people: [{ id: 'u1', name: 'Rae' }],
  roles: [{ name: 'Operator', code: 'operator' }],
  modules: [],
};
const def: StudioDefinition = {
  code: 'equipment',
  name: 'Equipment',
  scope: 'all',
  fields: [
    {
      key: 'ref',
      label: 'Reference',
      kind: 'text',
      required: true,
      unique: true,
    },
    { key: 'cost', label: 'Cost', kind: 'number', min: 0, max: 100 },
    { key: 'site', label: 'Site', kind: 'select', options: ['Front', 'Back'] },
  ],
  steps: [
    {
      name: 'Review',
      approverId: 'u1',
      condition: { field: 'cost', op: 'gt', value: 0 },
    },
  ],
  reports: [{ name: 'By site', groupBy: 'site', sumField: 'cost' }],
  readRoles: [],
  writeRoles: [],
  dependencies: [],
};
const props = { initial: def, catalog, onSave: vi.fn(), onCancel: vi.fn() };
const test = (id: string) => screen.getByTestId(`studio-${id}`);
function input(id: string, value: string) {
  fireEvent.change(test(id), { target: { value } });
}
function click(id: string) {
  fireEvent.click(test(id));
}
afterEach(() => {
  cleanup();
  locale = 'en-US';
  vi.clearAllMocks();
});

describe('definition checks', () => {
  it('preserves typed steps and report dimensions while trimming labels', () => {
    const copy = normalizeDefinition(
      beginDesign({
        ...def,
        name: '  Asset Form ',
        fields: [
          ...def.fields,
          {
            key: 'serial',
            kind: 'select',
            label: '  Serial ',
            options: [' A ', 'B', ''],
          },
        ],
      }),
    );
    expect(copy.name).toBe('Asset Form');
    expect(copy.fields[3]).toEqual({
      key: 'serial',
      kind: 'select',
      label: 'Serial',
      options: ['A', 'B'],
    });
    expect(copy.steps[0].condition?.value).toBe(0);
    expect(checkDefinition(copy)).toBeUndefined();
    expect(checkDefinition({ ...def, code: 'a_2' })).toBeUndefined();
    for (const name of [
      '9',
      'field key',
      'constructor',
      'prototype',
      '__proto__',
      '<script>',
      'a'.repeat(49),
    ])
      expect(checkDefinition({ ...def, code: name })).toBeDefined();
  });
  it('rejects invalid keys, ranges, duplicate options, stale conditions and incomplete reports', () => {
    const invalid: StudioField[] = [
      { key: 'toString', label: 'Id', kind: 'text' },
      { key: 'ref', label: 'Identifier', kind: 'text' },
      { key: 'level', label: 'Site', kind: 'text' },
      { key: 'level', label: 'Level', kind: 'number', min: 2, max: 1 },
      { key: 'other', label: 'Other', kind: 'select', options: ['A', 'A'] },
    ];
    for (const field of invalid)
      expect(
        checkDefinition({ ...def, fields: [...def.fields, field] })?.area,
      ).toBe('fields');
    expect(checkDefinition({ ...def, fields: [] })?.area).toBe('fields');
    expect(checkDefinition({ ...def, dependencies: ['equipment'] })?.area).toBe(
      'access',
    );
    for (const condition of [
      { field: 'cost', op: 'gt', value: '0' },
      { field: 'site', op: 'gt', value: 'Front' },
      { field: 'unknown', op: 'eq', value: 1 },
    ] as const) {
      expect(
        checkDefinition({ ...def, steps: [{ ...def.steps[0], condition }] })
          ?.area,
      ).toBe('steps');
    }
    expect(
      checkDefinition({
        ...def,
        reports: [{ ...def.reports[0], sumField: 'ref' }],
      })?.area,
    ).toBe('reports');
    expect(reorder([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    expect(reorder([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
  });
});

describe('Studio designer', () => {
  it('builds a new definition, normalizes its options, and saves without editing the input', async () => {
    const initial = {
      ...def,
      code: '',
      name: '',
      fields: [],
      steps: [],
      reports: [],
    };
    render(<Designer {...props} initial={initial} />);
    click('save-draft');
    expect(props.onSave).not.toHaveBeenCalled();
    input('code', 'assets');
    input('name', 'Assets');
    click('add-select');
    input('field-label', 'Condition');
    input('field-key', 'state');
    input('field-options', 'Good\n Repair ');
    click('field-required');
    click('field-unique');
    click('save-draft');
    await waitFor(() => expect(props.onSave).toHaveBeenCalledOnce());
    expect(props.onSave.mock.calls[0][0]).toMatchObject({
      code: 'assets',
      name: 'Assets',
      fields: [
        {
          key: 'state',
          kind: 'select',
          label: 'Condition',
          options: ['Good', 'Repair'],
          required: true,
          unique: true,
        },
      ],
    });
    expect(initial.fields).toEqual([]);
  });
  it('supports keyboard ordering, drag ordering, previews, and revisiting the draft', async () => {
    render(<Designer {...props} />);
    expect(test('code')).toBeDisabled();
    click('field-down-0');
    const dataTransfer = { setData: vi.fn(), effectAllowed: '' };
    fireEvent.dragStart(test('field-row-2'), { dataTransfer });
    fireEvent.drop(test('field-row-0'), { dataTransfer });
    click('tab-preview');
    expect(test('value-ref')).toBeVisible();
    click('test-form');
    await screen.findByText(/required/i);
    input('value-ref', 'Q6');
    click('test-form');
    expect(await screen.findByText(/Validation passed/)).toBeVisible();
    expect(props.onSave).not.toHaveBeenCalled();
    click('tab-fields');
    click('save-draft');
    await waitFor(() => expect(props.onSave).toHaveBeenCalledOnce());
    expect(
      props.onSave.mock.calls[0][0].fields.map((f: StudioField) => f.key),
    ).toEqual(['site', 'cost', 'ref']);
    expect(def.fields.map((f) => f.key)).toEqual(['ref', 'cost', 'site']);
  });
  it('prevents deleting fields used by a report or approval and directs errors to the affected field', async () => {
    render(<Designer {...props} />);
    click('delete-field-1');
    expect(screen.getByText(/Remove that reference first/)).toBeVisible();
    expect(test('field-row-2')).toBeVisible();
    click('select-field-2');
    input('field-options', 'A\n A');
    click('tab-access');
    click('save-draft');
    expect(props.onSave).not.toHaveBeenCalled();
    expect(test('field-label')).toHaveValue('Site');
    expect(screen.getByText(/Form fields 3/)).toBeVisible();
    input('field-options', 'Front\nBack');
    click('tab-access');
    fireEvent.click(screen.getByText('Created by me'));
    click('save-draft');
    await waitFor(() => expect(props.onSave).toHaveBeenCalledOnce());
    expect(props.onSave.mock.calls[0][0].scope).toBe('own');
  });
  it('keeps fields in sync with approval and report references after renaming', async () => {
    render(<Designer {...props} lockedCode={false} />);
    expect(test('code')).toBeEnabled();
    click('select-field-1');
    input('field-key', 'price');
    click('tab-steps');
    expect(test('step-name-0')).toHaveValue('Review');
    click('add-step');
    click('save-draft');
    expect(props.onSave).not.toHaveBeenCalled();
    click('delete-step-1');
    click('tab-reports');
    click('add-report');
    click('save-draft');
    expect(props.onSave).not.toHaveBeenCalled();
    click('delete-report-1');
    click('save-draft');
    await waitFor(() => expect(props.onSave).toHaveBeenCalledOnce());
    expect(props.onSave.mock.calls[0][0].steps[0].condition.field).toBe(
      'price',
    );
    expect(props.onSave.mock.calls[0][0].reports[0].sumField).toBe('price');
  });
  it('warns about inactive references in a loaded draft without silently broadening access', async () => {
    const initial = {
      ...def,
      readRoles: ['operator'],
      writeRoles: ['operator'],
      dependencies: ['stock'],
    };
    const unavailable = { ...catalog, people: [], roles: [] };
    const view = render(
      <Designer {...props} initial={initial} catalog={unavailable} />,
    );
    expect(test('unavailable')).toHaveTextContent('Review');
    expect(test('unavailable')).toHaveTextContent('operator');
    expect(test('unavailable')).toHaveTextContent('stock');
    click('save-draft');
    await waitFor(() => expect(props.onSave).toHaveBeenCalledOnce());
    expect(props.onSave.mock.calls[0][0]).toEqual(initial);
    view.rerender(<Designer {...props} initial={initial} catalog={catalog} />);
    expect(test('unavailable')).not.toHaveTextContent('operator');
    expect(test('unavailable')).not.toHaveTextContent('Review');
    expect(test('unavailable')).toHaveTextContent('stock');
  });
  it('localizes the editor and preserves edits after save rejection', async () => {
    locale = 'zh-CN';
    const onSave = vi.fn().mockRejectedValueOnce(new Error('server'));
    render(<Designer {...props} onSave={onSave} />);
    input('name', '设备登记');
    click('save-draft');
    expect(await screen.findByText(/草稿保存失败/)).toBeVisible();
    expect(test('name')).toHaveValue('设备登记');
    expect(test('tab-access')).toHaveTextContent('权限');
    click('cancel-design');
    expect(props.onCancel).toHaveBeenCalledOnce();
  });
});

describe('runtime field controls', () => {
  it('uses the same field rules as the contract for whitespace and numeric limits', async () => {
    const finish = vi.fn();
    render(
      <Form onFinish={finish}>
        <FieldForm fields={def.fields} />
        <button type="submit">Send</button>
      </Form>,
    );
    input('value-ref', '  ');
    input('value-cost', '101');
    fireEvent.click(screen.getByText('Send'));
    await waitFor(() => {
      expect(screen.getByText(/ref is required/)).toBeVisible();
      expect(screen.getByText(/outside permitted range/)).toBeVisible();
    });
    expect(finish).not.toHaveBeenCalled();
    input('value-ref', 'X');
    input('value-cost', '35.1');
    fireEvent.click(screen.getByText('Send'));
    await waitFor(() => expect(finish).toHaveBeenCalledOnce());
    expect(finish.mock.calls[0][0].values.cost).toBe(35.1);
  });

  it('binds six field kinds to typed values, including false and zero', async () => {
    const fields: StudioField[] = [
      ...def.fields,
      { key: 'usable', kind: 'boolean', label: 'Usable', required: true },
      { key: 'date', kind: 'date', label: 'Date' },
      { key: 'note', kind: 'textarea', label: 'Note' },
    ];
    const finish = vi.fn();
    render(
      <Form
        onFinish={finish}
        initialValues={{ values: { usable: false, site: 'Back' } }}
      >
        <FieldForm fields={fields} />
        <button type="submit">Submit</button>
      </Form>,
    );
    input('value-ref', 'A2');
    input('value-cost', '0');
    input('value-date', '2026-12-12');
    input('value-note', 'Service needed');
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() =>
      expect(finish).toHaveBeenCalledWith({
        values: {
          ref: 'A2',
          cost: 0,
          site: 'Back',
          usable: false,
          date: '2026-12-12',
          note: 'Service needed',
        },
      }),
    );
  });
});
