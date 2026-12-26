import type {
  BusinessCommerceSummary,
  BusinessCurrencyAmount,
  ReceivableAgingBucket,
} from '@opencore/sdk';
import { Card, Col, Row, Typography } from 'antd';
import dayjs from 'dayjs';

export const agingBuckets = [
  'current',
  'days1To30',
  'days31To60',
  'days61To90',
  'over90',
] as const satisfies readonly ReceivableAgingBucket[];

// Keep the decimal strings from the API. Converting a large balance to a
// JavaScript number can lose cents even before passing it to Statistic.
export function currencyAmounts(
  groups?: readonly BusinessCurrencyAmount[],
  legacy?: string | null,
) {
  if (!groups?.length) return legacy ?? '—';
  return groups.map(({ currency, amount }) => (
    <div
      key={currency}
      style={{
        fontSize: 18,
        fontVariantNumeric: 'tabular-nums',
        overflowWrap: 'anywhere',
      }}
    >
      {currency} {amount}
    </div>
  ));
}

export function ReceivableAging({
  summary,
  formatMessage,
}: {
  summary: BusinessCommerceSummary;
  formatMessage: (
    id: string,
    fallback: string,
    values?: Record<string, string | number>,
  ) => string;
}) {
  if (!summary.receivableBalances?.length) return null;
  return (
    <Card
      size="small"
      style={{ marginBottom: 16 }}
      data-testid="receivable-aging"
    >
      <Typography.Text strong>
        {formatMessage(
          'pages.business.commerce.aging.title',
          'All open receivables · {count} overdue · as of {time}',
          {
            count: summary.overdueReceivables,
            time: dayjs(summary.receivablesAsOf).format('YYYY-MM-DD HH:mm'),
          },
        )}
      </Typography.Text>
      {summary.receivableBalances.map((group) => (
        <Row
          key={group.currency}
          gutter={[12, 8]}
          style={{
            marginTop: 12,
            fontVariantNumeric: 'tabular-nums',
            overflowWrap: 'anywhere',
          }}
        >
          <Col xs={12} sm={8} lg={4}>
            <Typography.Text type="secondary">
              {group.currency} ·{' '}
              {formatMessage(
                'pages.business.commerce.aging.overdue',
                'Overdue balance',
              )}
            </Typography.Text>
            <div>
              <Typography.Text
                strong
                type={group.overdueCount ? 'danger' : undefined}
              >
                {group.overdueAmount}
              </Typography.Text>
            </div>
          </Col>
          {agingBuckets.map((bucket) => (
            <Col key={bucket} xs={12} sm={8} lg={4}>
              <Typography.Text type="secondary">
                {formatMessage(
                  'pages.business.commerce.aging.' + bucket,
                  bucket,
                )}
              </Typography.Text>
              <div>{group[bucket]}</div>
            </Col>
          ))}
        </Row>
      ))}
    </Card>
  );
}
