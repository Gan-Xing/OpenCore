import {
  PageContainer,
  ProTable,
  type ProColumns,
} from '@ant-design/pro-components';
import type {
  ReportDefinitionSummary,
  ReportDefinitionPage,
} from '@opencore/sdk';
import { useAccess, useIntl } from '@umijs/max';
import {
  Alert,
  Button,
  Pagination,
  Tabs,
  Tag,
  Typography,
  message,
} from 'antd';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getOpenCoreReportDefinition,
  getOpenCoreReportDefinitionPage,
} from '@/services/opencore/platform';
import { TicketStatusReport } from './TicketStatusReport';
import {
  CurrentPageExportButton,
  type CurrentPageExportColumn,
} from '../shared/CurrentPageExportButton';
import {
  createCurrentPageFilterOptions,
  useCurrentPageFilters,
  type CurrentPageFilterOption,
  type CurrentPageSearchField,
} from '../shared/CurrentPageFilters';
import { ReadOnlyDetailDrawer } from '../shared/ReadOnlyDetailDrawer';

const noReports: readonly ReportDefinitionSummary[] = [];
const searchFields: CurrentPageSearchField<ReportDefinitionSummary>[] = [
  'tenantId',
  'code',
  'name',
  'owner',
  'description',
];

type FormatMessage = (
  id: string,
  defaultMessage: string,
  values?: Record<string, number | string>,
) => string;

export default function ReportsPage() {
  const intl = useIntl();
  const access = useAccess();
  const definitions = <ReportDefinitions />;
  return (
    <PageContainer
      title={intl.formatMessage({
        id: 'pages.optional.reports.title',
        defaultMessage: 'Reports',
      })}
    >
      {access.canReadTickets ? (
        <Tabs
          items={[
            {
              key: 'tickets',
              label: intl.formatMessage({
                id: 'pages.optional.reports.tickets',
                defaultMessage: 'Ticket report',
              }),
              children: <TicketStatusReport />,
            },
            {
              key: 'definitions',
              label: intl.formatMessage({
                id: 'pages.optional.reports.definitions',
                defaultMessage: 'Report definitions',
              }),
              children: definitions,
            },
          ]}
        />
      ) : (
        definitions
      )}
    </PageContainer>
  );
}

function ReportDefinitions() {
  const intl = useIntl();
  const access = useAccess();
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<ReportDefinitionPage>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<ReportDefinitionSummary>();
  const [opening, setOpening] = useState<string>();
  const rows = result?.items ?? noReports;
  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed(false);
    setResult(undefined);
    getOpenCoreReportDefinitionPage({ page, pageSize: 20 })
      .then((data) => {
        if (active) setResult(data);
      })
      .catch(() => {
        if (active) setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, revision]);
  const formatMessage: FormatMessage = useCallback(
    (id, defaultMessage, values) =>
      values
        ? intl.formatMessage({ id, defaultMessage }, values)
        : intl.formatMessage({ id, defaultMessage }),
    [intl],
  );
  const statusLabels = useMemo(
    () => ({
      disabled: formatMessage(
        'pages.optional.reports.status.disabled',
        'disabled',
      ),
      enabled: formatMessage(
        'pages.optional.reports.status.enabled',
        'enabled',
      ),
    }),
    [formatMessage],
  );
  const exportColumns: CurrentPageExportColumn<ReportDefinitionSummary>[] =
    useMemo(
      () => [
        {
          title: formatMessage('pages.optional.common.fields.id', 'ID'),
          dataIndex: 'id',
        },
        {
          title: formatMessage(
            'pages.optional.reports.fields.tenantId',
            'Tenant ID',
          ),
          dataIndex: 'tenantId',
        },
        {
          title: formatMessage('pages.optional.reports.fields.code', 'Code'),
          dataIndex: 'code',
        },
        {
          title: formatMessage('pages.optional.reports.fields.name', 'Name'),
          dataIndex: 'name',
        },
        {
          title: formatMessage('pages.optional.reports.fields.owner', 'Owner'),
          dataIndex: 'owner',
        },
        {
          title: formatMessage(
            'pages.optional.reports.fields.enabled',
            'Enabled',
          ),
          dataIndex: 'enabled',
        },
        {
          title: formatMessage(
            'pages.optional.reports.fields.description',
            'Description',
          ),
          dataIndex: 'description',
        },
        {
          title: formatMessage(
            'pages.optional.reports.fields.querySchema',
            'Query Schema',
          ),
          dataIndex: 'querySchema',
          sensitive: true,
        },
      ],
      [formatMessage],
    );
  const filterOptions: CurrentPageFilterOption<ReportDefinitionSummary>[] =
    useMemo(
      () => [
        {
          key: 'enabled',
          options: [
            { label: statusLabels.enabled, value: 'true' },
            { label: statusLabels.disabled, value: 'false' },
          ],
          placeholder: formatMessage(
            'pages.optional.reports.fields.enabled',
            'Enabled',
          ),
          predicate: (record, value) => record.enabled === (value === 'true'),
        },
        {
          key: 'owner',
          options: createCurrentPageFilterOptions(rows, 'owner'),
          placeholder: formatMessage(
            'pages.optional.reports.fields.owner',
            'Owner',
          ),
          predicate: (record, value) => record.owner === value,
        },
      ],
      [formatMessage, rows, statusLabels],
    );
  const { filteredRows, toolbar: filterToolbar } =
    useCurrentPageFilters<ReportDefinitionSummary>({
      rows,
      searchFields,
      searchPlaceholder: formatMessage(
        'pages.optional.reports.search.placeholder',
        'Search reports',
      ),
      selectFilters: filterOptions,
    });

  const openDetail = async (code: string) => {
    if (opening) return;
    setOpening(code);
    try {
      setSelected(await getOpenCoreReportDefinition(code));
    } catch {
      message.error(
        formatMessage(
          'pages.optional.reports.failure',
          'Could not load the report. Please try again.',
        ),
      );
    } finally {
      setOpening(undefined);
    }
  };

  const columns: ProColumns<ReportDefinitionSummary>[] = [
    {
      title: formatMessage(
        'pages.optional.reports.fields.tenantId',
        'Tenant ID',
      ),
      dataIndex: 'tenantId',
      width: 160,
    },
    {
      title: formatMessage('pages.optional.reports.fields.code', 'Code'),
      dataIndex: 'code',
      render: (_, record) => (
        <Typography.Link onClick={() => void openDetail(record.code)}>
          {record.code}
        </Typography.Link>
      ),
    },
    {
      title: formatMessage('pages.optional.reports.fields.name', 'Name'),
      dataIndex: 'name',
    },
    {
      title: formatMessage('pages.optional.reports.fields.owner', 'Owner'),
      dataIndex: 'owner',
    },
    {
      title: formatMessage('pages.optional.reports.fields.enabled', 'Enabled'),
      render: (_, record) => (
        <Tag color={record.enabled ? 'green' : 'default'}>
          {record.enabled ? statusLabels.enabled : statusLabels.disabled}
        </Tag>
      ),
    },
    {
      title: formatMessage('pages.optional.common.actions.column', 'Action'),
      valueType: 'option',
      render: (_, record) => (
        <Button
          type="link"
          loading={opening === record.code}
          onClick={() => void openDetail(record.code)}
        >
          {formatMessage('pages.optional.common.actions.detail', 'Detail')}
        </Button>
      ),
    },
  ];

  return (
    <>
      {failed && (
        <Alert
          showIcon
          type="error"
          message={formatMessage(
            'pages.optional.reports.failure',
            'Could not load the report. Please try again.',
          )}
        />
      )}
      <ProTable<ReportDefinitionSummary>
        loading={loading}
        scroll={{ x: 830 }}
        rowKey="code"
        search={false}
        options={false}
        toolBarRender={() => [
          filterToolbar,
          <Button
            key="refresh"
            disabled={loading}
            onClick={() => setRevision((value) => value + 1)}
          >
            {formatMessage('pages.optional.reports.refresh', 'Refresh')}
          </Button>,
          access.canReadExportTools && (
            <CurrentPageExportButton<ReportDefinitionSummary>
              key="export"
              columns={exportColumns}
              resource="optional-reports"
              rows={filteredRows}
            />
          ),
        ]}
        pagination={false}
        dataSource={filteredRows}
        columns={columns}
      />
      {result && result.total > result.pageSize && (
        <Pagination
          current={page}
          total={result.total}
          pageSize={result.pageSize}
          showSizeChanger={false}
          onChange={setPage}
        />
      )}
      <ReadOnlyDetailDrawer
        fields={[
          {
            label: formatMessage(
              'pages.optional.reports.fields.tenantId',
              'Tenant ID',
            ),
            value: selected?.tenantId,
          },
          {
            label: formatMessage('pages.optional.reports.fields.code', 'Code'),
            value: selected?.code,
          },
          {
            label: formatMessage('pages.optional.reports.fields.name', 'Name'),
            value: selected?.name,
          },
          {
            label: formatMessage(
              'pages.optional.reports.fields.owner',
              'Owner',
            ),
            value: selected?.owner,
          },
          {
            label: formatMessage(
              'pages.optional.reports.fields.enabled',
              'Enabled',
            ),
            value:
              selected?.enabled === undefined
                ? undefined
                : selected.enabled
                  ? statusLabels.enabled
                  : statusLabels.disabled,
          },
          {
            label: formatMessage(
              'pages.optional.reports.fields.description',
              'Description',
            ),
            value: selected?.description,
          },
        ]}
        jsonSections={[
          {
            title: formatMessage(
              'pages.optional.reports.fields.querySchema',
              'Query Schema',
            ),
            value: selected?.querySchema ?? {},
          },
        ]}
        onClose={() => setSelected(undefined)}
        open={Boolean(selected)}
        title={
          selected?.name ??
          formatMessage('pages.optional.reports.detail.title', 'Report Detail')
        }
      />
    </>
  );
}
