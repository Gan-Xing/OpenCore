import { ArrowDownOutlined, ArrowUpOutlined } from '@ant-design/icons';
import type { SupplyArea, SupplyOrder } from '@opencore/sdk';
import {
  Descriptions,
  Drawer,
  Flex,
  Spin,
  Tag,
  Timeline,
  Typography,
} from 'antd';
import { useCallback } from 'react';
import { useResource } from '../../shared/useResource';
import { Failed } from './Shared';
import { api, token } from './client';
import { Actions, type PendingAction } from './OrderAction';
import {
  amount,
  dayText,
  quantity,
  stage,
  useSupply,
  verb,
} from './presentation';
import styles from './supply.less';

export const listFor = {
  procurement: api.listPurchases,
  fulfillment: api.listSales,
  payables: api.listPayables,
  inventory: api.listTasks,
};
export function Badge({ row }: { row: SupplyOrder }) {
  const { t } = useSupply();
  const status = stage(t, row.status, row.kind);
  return <Tag color={status.color}>{status.label}</Tag>;
}
export function Balance({ row }: { row: SupplyOrder }) {
  const { t } = useSupply();
  const n = Number(row.balance);
  return (
    <Tag color={n === 0 ? 'green' : n < 0 ? 'purple' : 'orange'}>
      {n === 0
        ? t('已结清', 'Settled')
        : n < 0
          ? t('待退 ', 'Refund ') + amount(row.balance?.slice(1))
          : t('待付 ', 'Due ') + amount(row.balance)}
    </Tag>
  );
}
function Overview({ row, area }: { row: SupplyOrder; area: SupplyArea }) {
  const { t } = useSupply();
  const financial = area === 'payables';
  const field = (label: string, value?: string) =>
    value && (
      <Descriptions.Item key={label} label={label}>
        {value}
      </Descriptions.Item>
    );
  return (
    <div className={styles.detail}>
      <Flex justify="space-between" gap="small" wrap>
        <div className={styles.detailTitle}>{row.partner}</div>
        <span>{financial ? <Balance row={row} /> : <Badge row={row} />}</span>
      </Flex>
      <Descriptions
        size="small"
        column={{ xs: 1, sm: 2, md: 2 }}
        style={{ marginTop: 16 }}
      >
        {field(t('仓库', 'Warehouse'), row.warehouse)}
        {field(t('交付日', 'Due'), row.dueDate)}
        {field(t('制单人', 'Created by'), row.creator)}
        {field(t('创建时间', 'Created'), dayText(row.createdAt))}
        {field(
          row.kind === 'sale' ? t('合同', 'Contract') : t('申请单', 'Request'),
          row.sourceNumber,
        )}
        {field(t('关联销售单', 'Sales order'), row.demandNumber)}
        {field(t('说明', 'Note'), row.note)}
      </Descriptions>
      {row.amount && (
        <div className={styles.total}>
          <span>{t('单据金额', 'Order value')}</span>
          <strong>{amount(row.amount, row.currency)}</strong>
        </div>
      )}
      {financial && (
        <Descriptions column={2} size="small">
          {field(t('净入库', 'Received'), amount(row.receivedValue))}
          {field(t('净付款', 'Paid'), amount(row.paid))}
        </Descriptions>
      )}
      {row.receivable && (
        <Descriptions column={2} size="small">
          {field(
            t('已登记应收', 'Receivables'),
            amount(row.receivable, row.currency),
          )}
          {field(t('已回款', 'Collected'), amount(row.collected, row.currency))}
        </Descriptions>
      )}
      <Typography.Title level={5}>{t('商品明细', 'Items')}</Typography.Title>
      {row.lines.map((l) => (
        <div className={styles.itemRow} key={l.productId}>
          <div>
            <b>{l.name}</b>
            <div className={styles.sub}>
              {l.sku}
              {l.unitPrice && ' · ' + amount(l.unitPrice) + ' / ' + l.unit}
            </div>
            {l.available !== undefined && (
              <div className={styles.sub}>
                {t('现存 ', 'On hand ') + quantity(l.available)}
                {l.incoming !== undefined &&
                  t(' · 在途 ', ' · Incoming ') + quantity(l.incoming)}
              </div>
            )}
          </div>
          <div style={{ textAlign: 'end' }}>
            <strong>
              {quantity(l.quantity)} {l.unit}
            </strong>
            <div className={styles.sub}>
              {row.kind === 'sale'
                ? t('已发 ', 'Shipped ')
                : t('已收 ', 'Received ')}
              {quantity(l.fulfilled)}
            </div>
            {Number(l.shortage) > 0 && (
              <Typography.Text type="warning">
                {t('缺货 ', 'Short ') + quantity(l.shortage)}
              </Typography.Text>
            )}
          </div>
        </div>
      ))}
      {row.approvals.length > 0 && (
        <>
          <Typography.Title level={5}>
            {t('审批进度', 'Reviews')}
          </Typography.Title>
          {row.approvals.map((a) => (
            <div className={styles.itemRow} key={a.id}>
              <div>
                {a.stage === 'review'
                  ? t('财务复核', 'Finance')
                  : t('主管审核', 'Manager')}{' '}
                · {a.approver}
                {a.comment && <div className={styles.sub}>{a.comment}</div>}
              </div>
              <Tag
                color={
                  a.status === 'pending'
                    ? 'gold'
                    : a.status === 'approved'
                      ? 'green'
                      : 'default'
                }
              >
                {a.status === 'approved'
                  ? t('通过', 'Approved')
                  : a.status === 'rejected'
                    ? t('驳回', 'Rejected')
                    : a.status === 'withdrawn'
                      ? t('撤回', 'Withdrawn')
                      : t('待审核', 'Pending')}
              </Tag>
            </div>
          ))}
        </>
      )}
      <Typography.Title level={5}>{t('单据记录', 'History')}</Typography.Title>
      <Timeline
        style={{ marginTop: 20 }}
        items={row.history
          .slice()
          .reverse()
          .map((e) => ({
            color: e.action === 'reject' ? 'red' : 'blue',
            icon:
              e.action === 'receive' ? (
                <ArrowDownOutlined />
              ) : e.action === 'ship' ? (
                <ArrowUpOutlined />
              ) : undefined,
            content: (
              <div>
                <strong>
                  {verb(t, e.action)}
                  {e.amount && ' · ' + amount(e.amount)}
                </strong>{' '}
                · {e.actor}
                <div className={styles.sub}>
                  {dayText(e.createdAt)} · {e.number}
                </div>
                {e.reference && (
                  <div>{t('凭证号 ', 'Voucher ') + e.reference}</div>
                )}
                {e.items.map((q) => {
                  const line = row.lines.find(
                    (l) => l.productId === q.productId,
                  );
                  return (
                    <div key={q.productId}>
                      {line?.name} × {quantity(q.quantity)} {line?.unit}
                    </div>
                  );
                })}
                {e.note && (
                  <Typography.Text type="secondary">{e.note}</Typography.Text>
                )}
              </div>
            ),
          }))}
      />
      {!row.history.length && (
        <Typography.Text type="secondary">
          {t('尚无收发记录', 'No warehouse movements yet')}
        </Typography.Text>
      )}
    </div>
  );
}
export function OrderDetail({
  area,
  id,
  close,
  act,
  retry,
}: {
  area: SupplyArea;
  id: string;
  close: () => void;
  act: (item: PendingAction) => void;
  retry?: (row: SupplyOrder) => void;
}) {
  const { t } = useSupply();
  const request = useCallback(
    async () => (await listFor[area](token(), { id })).items[0],
    [id, area],
  );
  const { data, loading, failed, retry: reload } = useResource(request);
  return (
    <Drawer
      open
      size={640}
      title={data?.number ?? t('单据详情', 'Order details')}
      onClose={close}
      footer={
        data && (
          <Actions area={area} row={data} act={act} retry={retry} detail />
        )
      }
    >
      {loading ? (
        <Spin />
      ) : failed || !data ? (
        <Failed retry={reload} />
      ) : (
        <Overview row={data} area={area} />
      )}
    </Drawer>
  );
}
