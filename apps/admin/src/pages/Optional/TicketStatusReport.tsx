import { DownloadOutlined, ReloadOutlined } from '@ant-design/icons';
import type {
  TicketDashboardSummary,
  TicketPage,
  TicketStatus,
} from '@opencore/sdk';
import { useIntl } from '@umijs/max';
import { Alert, Button, Card, Flex, Table, message } from 'antd';
import { useEffect, useState } from 'react';
import {
  getOpenCoreTicketDashboardSummary,
  getOpenCoreTicketPage,
} from '@/services/opencore/platform';
import {
  buildCurrentPageCsv,
  downloadCsv,
} from '../shared/CurrentPageExportButton';
import {
  collectTicketReport,
  ticketCount,
  type TicketReportRow,
} from './ticketReport';

const ticketStatuses: TicketStatus[] = [
  'new',
  'processing',
  'pending_confirmation',
  'resolved',
  'closed',
  'canceled',
];

export function TicketStatusReport() {
  const intl = useIntl();
  const [status, setStatus] = useState<TicketStatus>();
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [report, setReport] = useState<{
    summary: TicketDashboardSummary;
    details: TicketPage;
  }>();
  const [failed, setFailed] = useState(false);
  const [exporting, setExporting] = useState(false);
  const loading = !report && !failed;
  const t = (id: string, defaultMessage: string) =>
    intl.formatMessage({ id, defaultMessage });
  const statusLabels: Record<TicketStatus, string> = {
    new: t('pages.collaboration.tickets.status.new', 'New'),
    processing: t(
      'pages.collaboration.tickets.status.processing',
      'Processing',
    ),
    pending_confirmation: t(
      'pages.collaboration.tickets.status.pendingConfirmation',
      'Pending confirmation',
    ),
    resolved: t('pages.collaboration.tickets.status.resolved', 'Resolved'),
    closed: t('pages.collaboration.tickets.status.closed', 'Closed'),
    canceled: t('pages.collaboration.tickets.status.canceled', 'Canceled'),
  };

  useEffect(() => {
    let active = true;
    setReport(undefined);
    setFailed(false);
    Promise.all([
      getOpenCoreTicketDashboardSummary(),
      getOpenCoreTicketPage({ status, page, pageSize: 20 }),
    ])
      .then(([summary, details]) => {
        if (!active) return;
        if (ticketCount(summary, status) !== details.total) {
          setFailed(true);
        } else if (details.totalPages < page && page > 1) {
          setPage(1);
        } else {
          setReport({ summary, details });
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [status, page, version]);

  const select = (value?: TicketStatus) => {
    setStatus(value);
    setPage(1);
  };

  const columns = [
    {
      title: t('pages.collaboration.tickets.fields.number', 'Number'),
      dataIndex: 'number',
    },
    {
      title: t('pages.collaboration.tickets.fields.title', 'Title'),
      dataIndex: 'title',
    },
    {
      title: t('pages.collaboration.common.fields.status', 'Status'),
      dataIndex: 'status',
      renderText: (row: TicketReportRow) => statusLabels[row.status],
    },
    {
      title: t('pages.collaboration.tickets.fields.assignee', 'Assignee'),
      dataIndex: 'assignee',
    },
    {
      title: t('pages.optional.reports.createdAt', 'Created at'),
      dataIndex: 'createdAt',
      renderText: (row: TicketReportRow) =>
        new Date(row.createdAt).toLocaleString(intl.locale),
    },
  ];

  const exportMatching = async () => {
    if (!report || exporting) return;
    setExporting(true);
    try {
      const rows = await collectTicketReport(
        getOpenCoreTicketPage,
        report.details.total,
        status,
      );
      downloadCsv(
        `opencore-tickets-${status ?? 'all'}.csv`,
        `\uFEFF${buildCurrentPageCsv(rows, columns)}`,
      );
    } catch {
      message.error(
        t(
          'pages.optional.reports.exportFailure',
          'Unable to export a consistent result. Refresh the report and retry.',
        ),
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <Card>
      <Flex vertical gap="middle">
        <Flex gap="small" wrap align="center" justify="space-between">
          <Flex gap="small" wrap>
            {[undefined, ...ticketStatuses].map((value) => (
              <Button
                key={value ?? 'all'}
                data-report-status={value ?? 'all'}
                type={status === value ? 'primary' : 'default'}
                aria-pressed={status === value}
                disabled={!report || exporting}
                onClick={() => select(value)}
              >
                {value
                  ? statusLabels[value]
                  : t('pages.optional.reports.all', 'All')}{' '}
                {report ? ticketCount(report.summary, value) : '—'}
              </Button>
            ))}
          </Flex>
          <Flex gap="small" wrap>
            <Button
              icon={<ReloadOutlined />}
              loading={loading}
              disabled={exporting}
              onClick={() => setVersion((v) => v + 1)}
            >
              {t('pages.optional.reports.refresh', 'Refresh')}
            </Button>
            <Button
              icon={<DownloadOutlined />}
              disabled={!report?.details.total}
              loading={exporting}
              onClick={() => void exportMatching()}
            >
              {intl.formatMessage(
                {
                  id: 'pages.optional.reports.export',
                  defaultMessage: 'Export all {count} matches',
                },
                { count: report?.details.total ?? 0 },
              )}
            </Button>
          </Flex>
        </Flex>
        {failed ? (
          <Alert
            type="error"
            showIcon
            message={t(
              'pages.optional.reports.failure',
              'Could not load the report. Please try again.',
            )}
          />
        ) : (
          <Table<TicketReportRow>
            rowKey="number"
            loading={loading}
            dataSource={report?.details.items}
            columns={columns.map(({ renderText, ...column }) => ({
              ...column,
              render: renderText ? (_, row) => renderText(row) : undefined,
            }))}
            pagination={{
              current: page,
              total: report?.details.total,
              pageSize: 20,
              showSizeChanger: false,
              hideOnSinglePage: true,
              disabled: exporting,
              onChange: setPage,
            }}
            scroll={{ x: 760 }}
          />
        )}
      </Flex>
    </Card>
  );
}
