import {
  BarChartOutlined,
  TableOutlined,
  DotChartOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { pendingReviewers } from '@opencore/sdk';
import type {
  StudioAction,
  StudioCatalog,
  StudioField,
  StudioModule,
  StudioQuery,
  StudioRecord,
  StudioRecordStatus,
} from '@opencore/sdk';
import { useAccess, useIntl } from '@umijs/max';
import {
  Button,
  Checkbox,
  Empty,
  Flex,
  Grid,
  Input,
  message,
  Popconfirm,
  Select,
  Table,
  type TableColumnsType,
  Typography,
} from 'antd';
import { useCallback, useEffect, useState, useRef } from 'react';
import { studio, token } from './client';
import { type StudioText, useStudioText } from './messages';
import {
  Detail,
  Reassign,
  display,
  Editor,
  person,
  Review,
  ReviewStatus,
} from './RecordDialogs';
import { queueFields, recordLayout } from './record-layout';
import { Report } from './Report';
import { Pivot } from './Pivot';
import { useExtensionText } from './extension-text';
import { LoadFailure, useResource } from './resource';
import { Sheets } from './Sheets';
import styles from './studio.less';
import { canChange, filterQuery } from './workspace';

const statuses: StudioRecordStatus[] = [
  'draft',
  'pending',
  'approved',
  'returned',
  'rejected',
];
type Props = {
  module: StudioModule;
  catalog: StudioCatalog;
  onChange: () => void;
};
type Dialog =
  | { kind: 'pivot' }
  | { kind: 'reassign'; row: StudioRecord }
  | { kind: 'edit'; row?: StudioRecord }
  | { kind: 'detail'; id: string }
  | { kind: 'review'; row: StudioRecord; action: StudioAction };

function fieldOptions(f: StudioField, t: StudioText) {
  if (f.kind === 'boolean')
    return [
      { label: t('yes'), value: 'true' },
      { label: t('no'), value: 'false' },
    ];
  if (f.kind === 'select')
    return f.options?.map((value) => ({ label: value, value }));
  return undefined;
}

function Filters({
  fields,
  hasApproval,
  apply,
}: {
  fields: StudioField[];
  hasApproval: boolean;
  apply: (q: StudioQuery) => void;
}) {
  const t = useStudioText();
  const { canApproveStudio } = useAccess();
  const [filters, change] = useState<StudioQuery>({});
  const field = fields.find((f) => f.key === filters.field);
  const options = field && fieldOptions(field, t);
  const missing = !!field && !filters.value?.trim();
  const [attempted, attempt] = useState(false);
  const run = (q: StudioQuery) => {
    if (q.field && !q.value?.trim()) {
      attempt(true);
      return;
    }
    attempt(false);
    apply(filterQuery(q));
  };
  const reset = () => {
    change({});
    run({});
  };
  return (
    <Flex vertical gap="small">
      <div className={styles.filters}>
        <Input
          allowClear
          prefix={<SearchOutlined />}
          aria-label={t('search')}
          placeholder={t('search')}
          maxLength={200}
          data-testid="studio-filter-search"
          value={filters.search ?? ''}
          onChange={(e) => change({ ...filters, search: e.target.value })}
          onPressEnter={() => run(filters)}
        />
        <Select
          data-testid="studio-filter-field"
          allowClear
          aria-label={t('matchField')}
          placeholder={t('matchField')}
          value={filters.field}
          options={fields.map((f) => ({ value: f.key, label: f.label }))}
          onChange={(key) => {
            attempt(false);
            change({ ...filters, field: key, value: undefined });
          }}
        />
        {options ? (
          <Select
            aria-label={t('exactValue')}
            placeholder={t('exactValue')}
            data-testid="studio-filter-value"
            value={filters.value}
            onChange={(value) => change({ ...filters, value })}
            options={options}
          />
        ) : (
          <Input
            type={
              field?.kind === 'date'
                ? 'date'
                : field?.kind === 'number'
                  ? 'number'
                  : 'text'
            }
            data-testid="studio-filter-value"
            aria-label={t('exactValue')}
            placeholder={t('exactValue')}
            maxLength={5000}
            allowClear
            disabled={!field}
            value={filters.value ?? ''}
            onChange={(e) => change({ ...filters, value: e.target.value })}
            onPressEnter={() => run(filters)}
          />
        )}
        {hasApproval && (
          <Select
            allowClear
            aria-label={t('status')}
            placeholder={t('anyStatus')}
            value={filters.status}
            data-testid="studio-filter-status"
            options={statuses.map((s) => ({ value: s, label: t(s) }))}
            disabled={filters.assigned}
            onChange={(status) => change({ ...filters, status })}
          />
        )}
        <Flex wrap align="center" gap="small">
          <Button
            type="primary"
            data-testid="studio-filter-apply"
            onClick={() => run(filters)}
          >
            {t('apply')}
          </Button>
          <Button data-testid="studio-filter-reset" onClick={reset}>
            {t('reset')}
          </Button>
        </Flex>
      </div>
      {attempted && missing && (
        <Typography.Text type="danger">{t('requiredValue')}</Typography.Text>
      )}
      {canApproveStudio && hasApproval && (
        <Checkbox
          data-testid="studio-filter-assigned"
          checked={!!filters.assigned}
          onChange={(e) => {
            const q = {
              ...filters,
              assigned: e.target.checked,
              status: undefined,
            };
            change(q);
            run(q);
          }}
        >
          {t('assigned')}
        </Checkbox>
      )}
    </Flex>
  );
}

export function Records({ module, catalog, onChange }: Props) {
  const { t: ext } = useExtensionText();
  const { locale } = useIntl();
  const access = useAccess();
  const t = useStudioText();
  const { lg } = Grid.useBreakpoint();
  const [dialog, open] = useState<Dialog>();
  const [showReport, setReport] = useState(false);
  const [allColumns, expand] = useState(false);
  const [width, measure] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!panel.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) measure(Math.floor(entry.contentRect.width));
    });
    observer.observe(panel.current);
    return () => observer.disconnect();
  }, []);
  const [removing, setRemoving] = useState<string>();
  const [query, search] = useState<StudioQuery>({ page: 1, pageSize: 20 });
  const { fields, steps, scope } = module.definition;
  const { data, loading, failed, retry } = useResource(
    useCallback(
      () => studio.list(token(), module.id, query),
      [module.id, query],
    ),
  );
  const endPage = Math.max(
    1,
    Math.ceil((data?.total ?? 0) / (query.pageSize ?? 20)),
  );
  useEffect(() => {
    if (data && query.page && query.page > endPage)
      search({ ...query, page: endPage });
  }, [query, data, endPage]);
  const reload = (first = false) => {
    open(undefined);
    search((q) => ({ ...q, page: first ? 1 : q.page }));
  };
  const remove = async (row: StudioRecord) => {
    if (removing) return;
    setRemoving(row.id);
    try {
      await studio.remove(token(), module.id, row.id, row.revision);
      message.success(t('updated'));
    } catch {
      // The shared request handler shows the error. Refresh stale revisions as well.
    } finally {
      setRemoving(undefined);
      reload();
    }
  };
  const hasWorkflow = !!module.advanced || steps.length > 0;
  const hasApproval =
    hasWorkflow ||
    !!query.status ||
    query.assigned === true ||
    !!data?.items.some((r) => r.status !== 'draft');
  const operations = (row: StudioRecord) => {
    const owner = row.createdBy === catalog.userId;
    const writable =
      module.canWrite && (owner || scope === 'all' || access.canManageStudio);
    const editable = writable && canChange(row.status);
    const pending = row.status === 'pending';
    const decision =
      pending &&
      access.canApproveStudio &&
      pendingReviewers(row.steps[row.stepIndex]).includes(catalog.userId);
    const review = (action: StudioAction) => (
      <Button
        key={action}
        type="link"
        danger={action === 'reject'}
        data-testid={`studio-${action}`}
        onClick={() => open({ kind: 'review', action, row })}
      >
        {t(action)}
      </Button>
    );
    return (
      <div className={styles.actions}>
        <Button
          type="link"
          data-testid="studio-row-detail"
          onClick={() => open({ kind: 'detail', id: row.id })}
        >
          {t('detail')}
        </Button>
        {editable && access.canUpdateStudioRecord && (
          <Button
            type="link"
            data-testid="studio-row-edit"
            onClick={() => open({ kind: 'edit', row })}
          >
            {t('edit')}
          </Button>
        )}
        {editable &&
          access.canUpdateStudioRecord &&
          owner &&
          hasWorkflow &&
          review('submit')}
        {pending &&
          writable &&
          access.canUpdateStudioRecord &&
          owner &&
          review('withdraw')}
        {pending &&
          access.canManageStudio &&
          row.steps[row.stepIndex]?.ballot && (
            <Button
              type="link"
              data-testid="studio-reassign"
              onClick={() => open({ kind: 'reassign', row })}
            >
              {t('reassign')}
            </Button>
          )}
        {decision && (['approve', 'return', 'reject'] as const).map(review)}
        {editable && access.canDeleteStudioRecord && (
          <Popconfirm
            title={t('deleteConfirm')}
            onConfirm={() => remove(row)}
            okText={t('confirm')}
            cancelText={t('cancel')}
          >
            <Button
              data-testid="studio-row-delete"
              type="link"
              disabled={!!removing}
              loading={removing === row.id}
              danger
            >
              {t('delete')}
            </Button>
          </Popconfirm>
        )}
      </div>
    );
  };
  // Keep the approval state beside the record identifier even on wide forms.
  const compactFields = queueFields(fields, module.advanced);
  const layout = recordLayout(width, compactFields, hasApproval);
  const view = allColumns ? 'all' : layout.mode;
  const ordered = view === 'all' ? fields : compactFields;
  const sizes =
    view === 'all'
      ? recordLayout(width, fields, hasApproval).sizes
      : layout.sizes;
  const fieldColumns = ordered.map((f, i) => ({
    key: `field-${f.key}`,
    title: f.label,
    ellipsis: true,
    width: sizes[i],
    render: (_: unknown, row: StudioRecord) =>
      i === 0 ? (
        <Button
          type="link"
          style={{ padding: 0, maxWidth: '100%' }}
          onClick={() => open({ kind: 'detail', id: row.id })}
        >
          <Typography.Text ellipsis style={{ color: 'inherit' }}>
            {display(row.values[f.key], t)}
          </Typography.Text>
        </Button>
      ) : (
        display(row.values[f.key], t)
      ),
  }));
  const columns: TableColumnsType<StudioRecord> =
    view === 'stacked'
      ? [
          {
            key: 'summary',
            render: (_, row) => (
              <Flex vertical gap="small" data-testid="studio-record-card">
                {ordered.slice(0, module.advanced ? 3 : 2).map((f) => (
                  <div key={f.key} className={styles.wrap}>
                    <Typography.Text type="secondary">
                      {f.label}{' '}
                    </Typography.Text>
                    <strong>{display(row.values[f.key], t)}</strong>
                  </div>
                ))}
                {hasApproval && <ReviewStatus row={row} catalog={catalog} />}
                <Typography.Text type="secondary" className={styles.wrap}>
                  {t('createdBy')} {person(catalog, row, row.createdBy, t)}
                </Typography.Text>
                {operations(row)}
              </Flex>
            ),
          },
        ]
      : [
          fieldColumns[0],
          ...(hasApproval
            ? [
                {
                  key: 'status',
                  title: t('status'),
                  width: layout.status,
                  render: (_: unknown, row: StudioRecord) => (
                    <ReviewStatus row={row} catalog={catalog} />
                  ),
                },
              ]
            : []),
          ...fieldColumns.slice(1, view === 'all' ? undefined : layout.count),
          ...(view === 'all'
            ? [
                {
                  key: 'creator',
                  title: t('createdBy'),
                  width: layout.creator,
                  ellipsis: true,
                  render: (_: unknown, row: StudioRecord) =>
                    person(catalog, row, row.createdBy, t),
                },
                {
                  key: 'updated',
                  title: t('updatedAt'),
                  width: layout.updated,
                  render: (_: unknown, row: StudioRecord) =>
                    new Date(row.updatedAt).toLocaleString(locale),
                },
              ]
            : []),
          {
            key: 'actions',
            title: t('actions'),
            width: layout.actions,
            fixed: view === 'all' && lg ? 'right' : undefined,
            render: (_, row) => operations(row),
          },
        ];
  return (
    <>
      <Flex vertical ref={panel} gap="middle">
        <Flex wrap justify="space-between" align="center" gap="small">
          <Flex wrap align="center" gap="small">
            <Typography.Text strong>
              {t('records')} {data && ` · ${data.total}`}
            </Typography.Text>
            <Button
              size="small"
              type="text"
              aria-label={t('refresh')}
              title={t('refresh')}
              icon={<ReloadOutlined />}
              onClick={() => reload()}
            />
            {layout.mode !== 'all' && (
              <Button
                type="text"
                size="small"
                icon={<TableOutlined />}
                data-testid="studio-show-columns"
                aria-pressed={allColumns}
                onClick={() => expand((value) => !value)}
              >
                {t(allColumns ? 'compactList' : 'allColumns')}
              </Button>
            )}
          </Flex>
          <Flex wrap align="center" gap="small">
            <Button
              data-testid="studio-report"
              icon={<BarChartOutlined />}
              aria-pressed={showReport}
              type={showReport ? 'primary' : 'default'}
              onClick={() => setReport((s) => !s)}
            >
              {t('report')}
            </Button>
            <Button
              data-testid="studio-pivot"
              icon={<DotChartOutlined />}
              onClick={() => open({ kind: 'pivot' })}
            >
              {ext('pivot')}
            </Button>
            <Sheets
              module={module}
              query={query}
              onImported={() => reload(true)}
            />
            {module.canWrite && access.canCreateStudioRecord && (
              <Button
                data-testid="studio-row-new"
                icon={<PlusOutlined />}
                type="primary"
                onClick={() => open({ kind: 'edit' })}
              >
                {t('newRow')}
              </Button>
            )}
          </Flex>
        </Flex>
        <Filters
          fields={fields}
          hasApproval={hasApproval}
          apply={(next) =>
            search({ ...next, page: 1, pageSize: query.pageSize })
          }
        />
        {showReport && <Report module={module} query={query} />}
        {failed ? (
          <LoadFailure retry={retry} />
        ) : (
          <Table<StudioRecord>
            size="small"
            data-testid="studio-records"
            loading={loading}
            rowKey="id"
            dataSource={data?.items ?? []}
            scroll={view === 'all' ? { x: 'max-content' } : undefined}
            tableLayout={view === 'all' ? undefined : 'fixed'}
            locale={{
              emptyText: (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={t('noRecords')}
                />
              ),
            }}
            pagination={{
              current: query.page,
              pageSize: query.pageSize,
              total: data?.total ?? 0,
              showSizeChanger: true,
              pageSizeOptions: [10, 20, 50, 100],
              hideOnSinglePage: false,
              onChange: (page, pageSize) =>
                search({
                  ...query,
                  page: query.pageSize === pageSize ? page : 1,
                  pageSize,
                }),
            }}
            columns={columns}
            showHeader={view !== 'stacked'}
            data-view={view}
          />
        )}
      </Flex>
      {dialog?.kind === 'pivot' && (
        <Pivot
          module={module}
          catalog={catalog}
          query={query}
          onSaved={onChange}
          onClose={() => open(undefined)}
        />
      )}
      {dialog?.kind === 'reassign' && (
        <Reassign
          module={module}
          catalog={catalog}
          row={dialog.row}
          onCancel={() => open(undefined)}
          onChanged={() => reload()}
        />
      )}
      {dialog?.kind === 'detail' && (
        <Detail
          module={module}
          catalog={catalog}
          id={dialog.id}
          onClose={() => open(undefined)}
        />
      )}
      {dialog?.kind === 'edit' && (
        <Editor
          module={module}
          row={dialog.row}
          onCancel={() => open(undefined)}
          onChanged={() => reload(!dialog.row)}
        />
      )}
      {dialog?.kind === 'review' && (
        <Review
          module={module}
          action={dialog.action}
          row={dialog.row}
          onCancel={() => open(undefined)}
          onChanged={() => reload()}
        />
      )}
    </>
  );
}
