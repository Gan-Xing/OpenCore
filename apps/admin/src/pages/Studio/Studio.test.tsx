import { createStudioTemplate } from '@opencore/sdk';
import type {
  StudioCatalog,
  StudioDefinition,
  StudioModule,
  StudioPage,
  StudioRecord,
} from '@opencore/sdk';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { ConfigProvider, message } from 'antd';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import StudioPageView from './index';
import Extensions from './Extensions';
import { blankDefinition } from './workspace';

const mocks = vi.hoisted(() => ({
  studio: {
    catalog: vi.fn(),
    extensions: vi.fn(),
    reviewPlan: vi.fn(),
    reassign: vi.fn(),
    pivot: vi.fn(),
    pivotDrill: vi.fn(),
    templates: vi.fn(),
    installTemplate: vi.fn(),
    importTemplate: vi.fn(),
    publishTemplate: vi.fn(),
    upgradeTemplate: vi.fn(),
    list: vi.fn(),
    lifecycle: vi.fn(),
    versions: vi.fn(),
    save: vi.fn(),
    get: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    transition: vi.fn(),
    importSheet: vi.fn(),
    exportSheet: vi.fn(),
    report: vi.fn(),
  },
  download: vi.fn(),
  access: {
    canManageStudio: true,
    canInstallStudio: false,
    canReadStudio: true,
    canCreateStudioRecord: true,
    canUpdateStudioRecord: true,
    canDeleteStudioRecord: true,
    canImportStudio: true,
    canExportStudio: true,
    canApproveStudio: true,
  },
  search: '',
  locale: 'en-US',
}));
// Static notifications create a separate React root that outlives cleanup().
vi.mock('antd', async (importOriginal) => {
  const antd = await importOriginal<typeof import('antd')>();
  return {
    ...antd,
    message: { ...antd.message, success: vi.fn(), error: vi.fn() },
  };
});
vi.mock('@umijs/max', () => ({
  useIntl: () => ({ locale: mocks.locale }),
  useAccess: () => mocks.access,
  useLocation: () => ({ search: mocks.search }),
}));
vi.mock('@ant-design/pro-components', () => ({
  PageContainer: ({ children }: { children: ReactNode }) => (
    <ConfigProvider theme={{ zeroRuntime: true, token: { motion: false } }}>
      {children}
    </ConfigProvider>
  ),
}));
vi.mock('./client', () => ({
  studio: mocks.studio,
  token: () => 'test-token',
}));
vi.mock('../shared/downloadBase64File', () => ({
  downloadBase64File: mocks.download,
}));

const { studio } = mocks;
const definition: StudioDefinition = {
  ...blankDefinition(),
  code: 'asset',
  name: 'Equipment',
  fields: [
    { key: 'serial', label: 'Equipment code', kind: 'text', required: true },
    { key: 'cost', label: 'Cost', kind: 'number' },
  ],
  steps: [{ name: 'Review', approverId: 'lead' }],
  reports: [{ name: 'By equipment code', groupBy: 'serial', sumField: 'cost' }],
};
const asset: StudioModule = {
  id: 'm',
  revision: 7,
  status: 'enabled',
  definition,
  code: 'asset',
  version: 3,
  updatedAt: '2026-08-01',
  canWrite: true,
};
const other: StudioModule = {
  ...asset,
  id: 's',
  code: 'supplier',
  definition: { ...definition, code: 'supplier', name: 'Suppliers' },
};
const catalog: StudioCatalog = {
  modules: [asset],
  people: [
    { id: 'user', name: 'Lou' },
    { id: 'lead', name: 'Sam' },
  ],
  roles: [],
  userId: 'user',
};
const row: StudioRecord = {
  id: 'r',
  moduleId: 'm',
  revision: 9,
  version: 3,
  createdBy: 'user',
  createdAt: '2026-08-01',
  updatedAt: '2026-08-02',
  stepIndex: 0,
  status: 'draft',
  steps: [],
  history: [],
  values: { serial: 'EQ-042', cost: 20 },
};
const page: StudioPage = { items: [row], total: 1, page: 1, pageSize: 20 };
const id = (name: string) => screen.getByTestId(`studio-${name}`);
const query = (name: string) => screen.queryByTestId(`studio-${name}`);
const click = (name: string) => fireEvent.click(id(name));
const change = (name: string, value: string) =>
  fireEvent.change(id(name), { target: { value } });
const shown = (name: string) =>
  screen.findByTestId(`studio-${name}`, {}, { timeout: 10000 });

const shownText = (text: string) =>
  screen.findByText(text, {}, { timeout: 10000 });

describe('Business studio', { timeout: 30000 }, () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.locale = 'en-US';
    mocks.search = '';
    mocks.access.canManageStudio = true;
    mocks.access.canInstallStudio = false;
    mocks.access.canReadStudio = true;
    mocks.access.canApproveStudio = true;
    mocks.access.canExportStudio = true;
    studio.catalog.mockResolvedValue(catalog);
    studio.list.mockResolvedValue(page);
  });
  afterEach(cleanup);
  it('does not substitute the first module for an unavailable deep link', async () => {
    mocks.search = '?code=unavailable';
    mocks.locale = 'zh-CN';
    render(<StudioPageView />);
    await shownText('模块未安装或你没有访问权限。');
    expect(studio.list).not.toHaveBeenCalled();
    click('module-asset');
    await shown('row-detail');
    expect(studio.list).toHaveBeenCalledWith('test-token', 'm', {
      page: 1,
      pageSize: 20,
    });
  });
  it('retries loading and hides restricted writes and downloads on read-only modules', async () => {
    mocks.access.canManageStudio = false;
    mocks.access.canExportStudio = false;
    studio.catalog
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue({
        ...catalog,
        modules: [asset, { ...other, canWrite: false }],
      });
    render(<StudioPageView initialCode="supplier" />);
    fireEvent.click(await shownText('Retry'));
    await shown('row-detail');
    expect(studio.list).toHaveBeenCalledWith('test-token', 's', {
      page: 1,
      pageSize: 20,
    });
    for (const button of [
      'new',
      'templates',
      'template-create',
      'edit',
      'row-new',
      'row-edit',
      'submit',
      'row-delete',
      'export-xlsx',
      'export-csv',
      'import',
    ])
      expect(query(button)).toBeNull();
    expect(id('report')).toBeEnabled();
  });
  it('publishes the selected module as a new private template edition after review', async () => {
    const template = createStudioTemplate(definition, asset.code, 2);
    studio.templates.mockResolvedValue([
      { source: 'company', template, versions: [2, 1] },
    ]);
    studio.publishTemplate.mockResolvedValue({
      source: 'company',
      template: { ...template, version: 3 },
    });
    render(<StudioPageView />);
    fireEvent.click(await shown('template-create'));
    const save = await shown('template-publish-confirm');
    expect(studio.publishTemplate).not.toHaveBeenCalled();
    expect(id('template-publish-code')).toHaveValue('asset');
    fireEvent.click(save);
    await waitFor(() =>
      expect(studio.publishTemplate).toHaveBeenCalledWith('test-token', 'm', {
        revision: 7,
        code: 'asset',
        previousVersion: 2,
      }),
    );
    expect(studio.save).not.toHaveBeenCalled();
    expect(studio.lifecycle).not.toHaveBeenCalled();
  });
  it('retries library loading and requires explicit local bindings before installation', async () => {
    const template = createStudioTemplate(definition, asset.code, 1);
    studio.templates
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue([{ source: 'builtin', template, versions: [1] }]);
    render(<StudioPageView />);
    fireEvent.click(await shown('templates'));
    fireEvent.click(await shownText('Retry'));
    fireEvent.click(await shown('template-install-builtin-asset'));
    expect(await shown('template-apply')).toBeDisabled();
    expect(id('template-code')).toHaveValue('asset_2');
    expect(
      await shownText(
        'First grant a company role Studio read, create and update permissions.',
      ),
    ).toBeDefined();
    expect(studio.installTemplate).not.toHaveBeenCalled();
  });
  it('rejects duplicate imported editions before submitting the file', async () => {
    const template = createStudioTemplate(definition, asset.code, 1);
    studio.templates.mockResolvedValue([
      { source: 'company', template, versions: [1] },
    ]);
    render(<StudioPageView />);
    fireEvent.click(await shown('templates'));
    const file = await shown('template-file');
    fireEvent.change(file, {
      target: {
        files: [{ size: 128, text: async () => JSON.stringify(template) }],
      },
    });
    expect(await shown('template-import-confirm')).toBeDisabled();
    expect(studio.importTemplate).not.toHaveBeenCalled();
  });
  it('shows constraints and aggregation details when reviewing a file without importing it', async () => {
    const template = createStudioTemplate(
      {
        ...definition,
        fields: [
          { ...definition.fields[0], unique: true },
          { ...definition.fields[1], min: 0, max: 200 },
          {
            kind: 'select',
            label: 'Area',
            key: 'area',
            options: ['East', 'West'],
          },
        ],
      },
      'review_asset',
      1,
    );
    studio.templates.mockResolvedValue([]);
    render(<StudioPageView />);
    fireEvent.click(await shown('templates'));
    fireEvent.change(await shown('template-file'), {
      target: {
        files: [{ size: 1024, text: async () => JSON.stringify(template) }],
      },
    });
    expect(await shown('template-import-confirm')).toBeEnabled();
    expect(screen.getByText('Short text · Required · Unique')).toBeDefined();
    expect(screen.getByText('Number · ≥ 0 · ≤ 200')).toBeDefined();
    expect(screen.getByText('Dropdown · East / West')).toBeDefined();
    expect(
      screen.getByText('Group by Equipment code · Sum field Cost'),
    ).toBeDefined();
    expect(studio.importTemplate).not.toHaveBeenCalled();
  });
  it('blocks an upgrade when a previously authorized contributor has lost write permission', async () => {
    const template = createStudioTemplate(definition, asset.code, 1);
    const local = {
      ...definition,
      readRoles: ['staff'],
      writeRoles: ['staff'],
    };
    studio.templates.mockResolvedValue([
      {
        source: 'company',
        template: { ...template, version: 2 },
        versions: [2, 1],
      },
    ]);
    studio.catalog.mockResolvedValue({
      ...catalog,
      modules: [
        {
          ...asset,
          template: { source: 'company', template },
          definition: local,
        },
      ],
      roles: [{ code: 'staff', name: 'Staff', canRead: true, canWrite: false }],
      approvers: [{ id: 'lead', name: 'Sam', manager: true, roles: [] }],
    });
    render(<StudioPageView />);
    expect(await shownText('Module v3')).toBeDefined();
    fireEvent.click(await shown('templates'));
    fireEvent.click(await shown('template-upgrade-asset'));
    expect(await shown('template-apply')).toBeDisabled();
    expect(
      await shownText(
        'Check the module’s reader and contributor roles in the designer first.',
      ),
    ).toBeDefined();
    expect(studio.upgradeTemplate).not.toHaveBeenCalled();
  });
  it('shows an upgrade conflict before submitting any mutation', async () => {
    const template = createStudioTemplate(definition, asset.code, 1);
    const changed = (label: string) => ({
      ...definition,
      fields: [{ ...definition.fields[0], label }, definition.fields[1]],
    });
    studio.templates.mockResolvedValue([
      {
        source: 'company',
        template: createStudioTemplate(changed('Vendor number'), asset.code, 2),
        versions: [2, 1],
      },
    ]);
    studio.catalog.mockResolvedValue({
      ...catalog,
      modules: [
        {
          ...asset,
          template: { source: 'company', template },
          definition: changed('Local number'),
        },
      ],
    });
    render(<StudioPageView />);
    fireEvent.click(await shown('templates'));
    fireEvent.click(await shown('template-upgrade-asset'));
    expect(
      await screen.findByText(/changes conflict at fields.serial/),
    ).toBeDefined();
    expect(query('template-apply')).toBeNull();
    expect(studio.upgradeTemplate).not.toHaveBeenCalled();
  });
  it('leaves inactive data offline and requires confirmation with the current revision before publication', async () => {
    studio.catalog.mockResolvedValueOnce({
      ...catalog,
      modules: [{ ...asset, version: 0, status: 'draft', draft: definition }],
    });
    studio.lifecycle.mockResolvedValue(asset);
    render(<StudioPageView />);
    await shown('publish');
    expect(studio.list).not.toHaveBeenCalled();
    click('publish');
    expect(studio.lifecycle).not.toHaveBeenCalled();
    fireEvent.click(await shownText('Confirm'));
    await shown('row-detail');
    expect(studio.lifecycle).toHaveBeenCalledWith(
      'test-token',
      'm',
      'publish',
      7,
    );
  });
  it('restores a historical definition as a draft while keeping the active version in use', async () => {
    const old = { ...definition, name: 'Old asset registry' };
    studio.versions.mockResolvedValue([
      {
        version: 2,
        publishedAt: '2026-07-01',
        publishedBy: 'user',
        definition: old,
      },
    ]);
    studio.catalog.mockResolvedValueOnce(catalog).mockResolvedValue({
      ...catalog,
      modules: [{ ...asset, draft: old, revision: 8 }],
    });
    render(<StudioPageView />);
    await shown('row-detail');
    click('versions');
    fireEvent.click(await shownText(old.name));
    await shown('restore-2');
    click('restore-2');
    expect(studio.save).not.toHaveBeenCalled();
    fireEvent.click(await shownText('Confirm'));
    await shown('publish');
    expect(studio.save).toHaveBeenCalledWith('test-token', {
      definition: old,
      revision: asset.revision,
    });
    expect(studio.lifecycle).not.toHaveBeenCalled();
    await shown('row-detail');
    expect(screen.queryByText(old.name)).toBeNull();
  });
  it('ignores an old list response after switching to another module', async () => {
    let finish!: (page: StudioPage) => void;
    const pending = new Promise<StudioPage>((resolve) => {
      finish = resolve;
    });
    studio.catalog.mockResolvedValue({ ...catalog, modules: [asset, other] });
    studio.list.mockReturnValueOnce(pending).mockResolvedValue({
      ...page,
      items: [{ ...row, moduleId: other.id, values: { serial: 'SUP-1' } }],
    });
    render(<StudioPageView />);
    await waitFor(() => expect(studio.list).toHaveBeenCalledOnce());
    click('module-supplier');
    await shown('row-detail');
    expect(screen.getByText('SUP-1')).toBeVisible();
    await act(async () => finish(page));
    expect(screen.queryByText('EQ-042')).toBeNull();
    expect(screen.getByText('SUP-1')).toBeVisible();
  });
  it('refreshes after a delete conflict without replaying the deletion', async () => {
    studio.remove.mockRejectedValueOnce(new Error('This record changed'));
    studio.list.mockResolvedValueOnce(page).mockResolvedValue({
      ...page,
      items: [{ ...row, revision: 10, status: 'approved' }],
    });
    render(<StudioPageView />);
    await shown('row-delete');
    click('row-delete');
    expect(studio.remove).not.toHaveBeenCalled();
    fireEvent.click(await shownText('Confirm'));
    await shownText('Approved');
    expect(studio.remove).toHaveBeenCalledTimes(1);
    expect(studio.remove).toHaveBeenCalledWith(
      'test-token',
      asset.id,
      row.id,
      row.revision,
    );
    expect(query('row-delete')).toBeNull();
    expect(query('row-edit')).toBeNull();
  });
  it('creates a record and sends both record revision and module version when updating', async () => {
    render(<StudioPageView />);
    await shown('row-detail');
    click('row-new');
    await shown('value-serial');
    change('value-serial', '  EQ-043  ');
    click('row-save');
    await waitFor(
      () =>
        expect(studio.create).toHaveBeenCalledWith('test-token', 'm', {
          version: 3,
          values: { serial: 'EQ-043' },
        }),
      { timeout: 10000 },
    );
    await waitFor(() => expect(query('row-save')).toBeNull());
    await shown('row-edit');
    click('row-edit');
    await shown('value-serial');
    expect(id('value-serial')).toHaveValue('EQ-042');
    change('value-serial', 'EQ-044');
    click('row-save');
    await waitFor(
      () =>
        expect(studio.update).toHaveBeenCalledWith('test-token', 'm', 'r', {
          version: 3,
          revision: 9,
          values: { serial: 'EQ-044', cost: 20 },
        }),
      { timeout: 10000 },
    );
  });
  it('shows only the people attached to a visible record when the company directory is unavailable', async () => {
    mocks.access.canManageStudio = false;
    const current: StudioRecord = {
      ...row,
      status: 'pending',
      steps: definition.steps,
      people: [
        { id: 'user', name: 'Applicant' },
        { id: 'lead', name: 'Current reviewer' },
        { id: 'finance', name: 'Previous reviewer' },
      ],
      history: [
        {
          action: 'approve',
          actorId: 'finance',
          at: '2026-08-02',
          comment: 'Amount verified',
        },
      ],
    };
    studio.catalog.mockResolvedValue({ ...catalog, people: [] });
    studio.list.mockResolvedValue({ ...page, items: [current] });
    studio.get.mockResolvedValue(current);
    render(<StudioPageView />);
    await shown('row-detail');
    expect(
      screen
        .getAllByRole('columnheader')
        .slice(0, 3)
        .map((h) => h.textContent),
    ).toEqual(['Equipment code', 'Approval status', 'Cost']);
    expect(screen.getByText('Applicant')).toBeVisible();
    expect(screen.getByText('Review · Current reviewer')).toBeVisible();
    expect(query('approve')).toBeNull();
    expect(id('withdraw')).toBeEnabled();
    click('row-detail');
    const details = await shown('details');
    expect(details).toHaveTextContent('Applicant');
    expect(details).toHaveTextContent('Current reviewer');
    expect(details).toHaveTextContent('Previous reviewer');
    expect(details).toHaveTextContent('Amount verified');
  });
  it('only offers the current reviewer a decision and refreshes the list after the decision', async () => {
    mocks.access.canManageStudio = false;
    studio.catalog.mockResolvedValue({
      ...catalog,
      userId: 'lead',
      modules: [{ ...asset, canWrite: false }],
    });
    studio.list
      .mockResolvedValueOnce({
        ...page,
        items: [{ ...row, status: 'pending', steps: definition.steps }],
      })
      .mockResolvedValue({ ...page, total: 0, items: [] });
    render(<StudioPageView />);
    await shown('approve');
    expect(query('row-edit')).toBeNull();
    expect(query('withdraw')).toBeNull();
    click('return');
    await shown('comment');
    change('comment', '  Missing serial number  ');
    click('transition-save');
    await waitFor(() =>
      expect(studio.transition).toHaveBeenCalledWith('test-token', 'm', 'r', {
        action: 'return',
        revision: 9,
        comment: 'Missing serial number',
      }),
    );
    await waitFor(() => expect(studio.list).toHaveBeenCalledTimes(2));
    expect(query('approve')).toBeNull();
  });
  it('does not request the installation catalog until all three permissions are present', async () => {
    for (const key of [
      'canReadStudio',
      'canManageStudio',
      'canInstallStudio',
    ] as const) {
      mocks.access.canInstallStudio = true;
      mocks.access[key] = false;
      const result = render(<Extensions />);
      expect(screen.getByText(/Installation also requires/)).toBeVisible();
      expect(studio.extensions).not.toHaveBeenCalled();
      expect(studio.catalog).not.toHaveBeenCalled();
      result.unmount();
      mocks.access[key] = true;
    }
    studio.extensions.mockRejectedValueOnce(Error('network'));
    render(<Extensions />);
    expect(await shownText('Loading failed. Please try again.')).toBeVisible();
    expect(studio.extensions).toHaveBeenCalledTimes(1);
  });
  it('never submits a stale or incomplete approval preview', async () => {
    const advanced = {
      ...asset,
      advanced: true,
      definition: { ...definition, steps: [] },
    };
    studio.catalog.mockResolvedValue({ ...catalog, modules: [advanced] });
    studio.reviewPlan.mockResolvedValue({
      version: 4,
      revision: 9,
      stages: [],
    });
    render(<StudioPageView />);
    await shown('submit');
    click('submit');
    await shownText(
      'The record or module has changed. Close and refresh before submitting.',
    );
    expect(id('transition-save')).toBeDisabled();
    click('transition-save');
    expect(studio.transition).not.toHaveBeenCalled();
  });
  it('checks the precise module and row at submission and reloads the plan after a conflict', async () => {
    studio.catalog.mockResolvedValue({
      ...catalog,
      modules: [{ ...asset, advanced: true }],
    });
    studio.reviewPlan
      .mockResolvedValueOnce({
        version: 3,
        revision: 9,
        stages: [
          {
            name: 'Review',
            mode: 'all',
            required: 2,
            reviewers: [
              { id: 'p', name: 'Lee' },
              { id: 'q', name: 'Wang' },
            ],
          },
        ],
      })
      .mockResolvedValueOnce({ version: 3, revision: 10, stages: [] });
    studio.transition.mockRejectedValueOnce(Error('Conflict'));
    render(<StudioPageView />);
    await shown('submit');
    click('submit');
    expect(await shown('review-plan')).toHaveTextContent('Lee / Wang');
    click('transition-save');
    await waitFor(() =>
      expect(studio.transition).toHaveBeenCalledWith('test-token', 'm', 'r', {
        action: 'submit',
        moduleVersion: 3,
        revision: 9,
      }),
    );
    await waitFor(() => expect(studio.reviewPlan).toHaveBeenCalledTimes(2));
    await shownText(
      'The record or module has changed. Close and refresh before submitting.',
    );
    expect(id('transition-save')).toBeDisabled();
  });
  it('lets a secondary member review but requires a reason and hides admin reassignment', async () => {
    mocks.access.canManageStudio = false;
    studio.catalog.mockResolvedValue({
      ...catalog,
      userId: 'other',
      modules: [{ ...asset, advanced: true, canWrite: false }],
    });
    studio.list.mockResolvedValue({
      ...page,
      items: [
        {
          ...row,
          status: 'pending',
          steps: [
            {
              name: 'Finance',
              approverId: 'lead',
              ballot: {
                mode: 'all',
                reviewers: ['lead', 'other'],
                approved: [],
                required: 2,
              },
            },
          ],
        },
      ],
    });
    render(<StudioPageView />);
    await shown('reject');
    expect(query('reassign')).toBeNull();
    click('reject');
    await shown('comment');
    change('comment', '   ');
    expect(id('transition-save')).toBeDisabled();
    change('comment', 'Duplicate claim');
    click('transition-save');
    await waitFor(() =>
      expect(studio.transition).toHaveBeenCalledWith('test-token', 'm', 'r', {
        action: 'reject',
        revision: 9,
        comment: 'Duplicate claim',
      }),
    );
    expect(studio.reviewPlan).not.toHaveBeenCalled();
  });
  it('passes typed blank labels to drill-down and withholds export and saving controls from a reader', async () => {
    mocks.access.canManageStudio = false;
    mocks.access.canExportStudio = false;
    studio.catalog.mockResolvedValue({
      ...catalog,
      modules: [
        {
          ...asset,
          pivots: [
            { name: 'Costs', row: { field: 'serial' }, metric: 'count' },
          ],
        },
      ],
    });
    const cell = { count: 1, samples: 1, value: '1' };
    studio.pivot.mockResolvedValue({
      rows: [{ label: null, total: cell, cells: [] }],
      columns: [],
      total: cell,
    });
    studio.pivotDrill.mockResolvedValue(page);
    render(<StudioPageView />);
    await shown('pivot');
    click('pivot');
    await shown('pivot-cell-0-total');
    expect(query('pivot-export')).toBeNull();
    expect(query('pivot-save')).toBeNull();
    click('pivot-cell-0-total');
    await shown('drill-detail');
    expect(studio.pivotDrill).toHaveBeenCalledWith(
      'test-token',
      'm',
      expect.objectContaining({
        query: {},
        selection: { row: null },
        version: 3,
        page: 1,
        pageSize: 10,
      }),
    );
  });
  it('uses the applied filters for a full report and a full XLSX download', async () => {
    studio.report.mockResolvedValue({
      groups: [{ label: 'EQ-042', count: 1, sum: 20 }],
      count: 1,
      sum: 20,
    });
    studio.exportSheet.mockResolvedValue({
      fileName: 'asset.xlsx',
      contentBase64: 'QQ==',
    });
    render(<StudioPageView />);
    await shown('row-detail');
    change('filter-search', '  EQ  ');
    click('filter-apply');
    await waitFor(() =>
      expect(studio.list).toHaveBeenLastCalledWith('test-token', 'm', {
        page: 1,
        pageSize: 20,
        search: 'EQ',
      }),
    );
    click('report');
    await shown('report-result');
    expect(studio.report).toHaveBeenCalledWith('test-token', 'm', {
      query: { search: 'EQ' },
      report: definition.reports[0],
    });
    click('export-xlsx');
    await waitFor(() => expect(mocks.download).toHaveBeenCalledOnce());
    expect(studio.exportSheet).toHaveBeenCalledWith('test-token', 'm', {
      query: { search: 'EQ' },
      format: 'xlsx',
    });
  });
  it('does not retry a workbook when delivery of the commit response is uncertain', async () => {
    studio.importSheet
      .mockResolvedValueOnce({
        valid: 1,
        preview: [row.values],
        inserted: 0,
        errors: [],
      })
      .mockRejectedValueOnce(new Error('Network interruption'));
    render(<StudioPageView />);
    await shown('row-detail');
    click('import');
    await shown('import-file');
    fireEvent.change(id('import-file'), {
      target: { files: [new File(['valid'], 'records.xlsx')] },
    });
    await waitFor(() => expect(id('import-confirm')).toBeEnabled());
    click('import-confirm');
    await shownText(
      'The import was not confirmed. Refresh and check existing records before importing again.',
    );
    expect(id('import-confirm')).toBeDisabled();
    expect(studio.importSheet).toHaveBeenCalledTimes(2);
  });
  it('blocks a workbook with errors and commits only the checked bytes on confirmation', async () => {
    const preview = {
      valid: 1,
      preview: [row.values],
      inserted: 0,
      errors: [],
    };
    studio.importSheet
      .mockResolvedValueOnce({
        ...preview,
        errors: [{ row: 3, message: 'Missing serial' }],
      })
      .mockResolvedValueOnce(preview)
      .mockResolvedValueOnce({ ...preview, inserted: 1 });
    render(<StudioPageView />);
    await shown('row-detail');
    click('import');
    await shown('import-file');
    const upload = (text: string) =>
      fireEvent.change(id('import-file'), {
        target: { files: [new File([text], 'records.xlsx')] },
      });
    upload('bad');
    await shownText('Missing serial');
    expect(id('import-confirm')).toBeDisabled();
    upload('fixed');
    await waitFor(() => expect(id('import-confirm')).toBeEnabled());
    expect(studio.importSheet).toHaveBeenCalledTimes(2);
    click('import-confirm');
    await waitFor(() =>
      expect(studio.importSheet).toHaveBeenLastCalledWith('test-token', 'm', {
        version: 3,
        contentBase64: btoa('fixed'),
        commit: true,
      }),
    );
    await waitFor(() => expect(query('import-confirm')).toBeNull());
    expect(message.success).toHaveBeenCalledWith('Imported records · 1');
    expect(studio.list).toHaveBeenCalledTimes(2);
  });
});
