import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  FileTextOutlined,
  InboxOutlined,
  PlusOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import type { ProColumns } from '@ant-design/pro-components';
import {
  supplyStatuses,
  type SupplyArea,
  type SupplyOrder,
} from '@opencore/sdk';
import { history, useLocation } from '@umijs/max';
import {
  Alert,
  Button,
  Card,
  Flex,
  Modal,
  Select,
  Spin,
  Tag,
  Typography,
} from 'antd';
import { useCallback, useEffect, useState } from 'react';
import { useResource } from '../../shared/useResource';
import { api, token } from './client';
import { Failed, Filters, Ledger, Stats, useFilters } from './Shared';
import { Balance, Badge, listFor, OrderDetail } from './OrderDetail';
import { OrderEditor, type StartOrder } from './OrderEditor';
import { Actions, OrderAction, type PendingAction } from './OrderAction';
import { amount, overdue, quantity, stage, useSupply } from './presentation';
import styles from './supply.less';

const sheets = {
  procurement: api.exportPurchases,
  fulfillment: api.exportSales,
  inventory: api.exportTasks,
  payables: api.exportPayables,
};
export function Orders({ area }: { area: SupplyArea }) {
  const { t, can, permissions } = useSupply();
  const purchase = area === 'procurement',
    sales = area === 'fulfillment',
    tasks = area === 'inventory',
    pay = area === 'payables';
  const canCreate =
    can(area, 'create') &&
    (purchase
      ? permissions.includes('collaboration:approval-lite:create') &&
        permissions.includes('collaboration:approval-lite:read')
      : sales && permissions.includes('business:commerce:read'));
  const { search, pathname } = useLocation();
  const contractId = sales
    ? (new URLSearchParams(search).get('contractId') ?? undefined)
    : undefined;
  const [detail, show] = useState<string>();
  const [action, act] = useState<PendingAction>();
  const [draft, edit] = useState<StartOrder>();
  const filters = useFilters();
  const { query, update } = filters;
  const load = useCallback(
    () => listFor[area](token(), { ...query, contractId }),
    [area, query, contractId],
  );
  const result = useResource(load);
  const { data } = result;
  const stats = data?.totals;
  useEffect(() => {
    const params = new URLSearchParams(search);
    const id = params.get('order');
    if (id) show(id);
    const demand = params.get('demand');
    if (demand && purchase && canCreate) edit({ demandId: demand });
  }, [search, purchase, canCreate]);
  const close = () => {
    act(undefined);
    edit(undefined);
    show(undefined);
    if (search && !contractId) history.replace(pathname);
  };
  const done = () => {
    close();
    result.retry();
  };
  const reapply = (r: SupplyOrder) => {
    show(undefined);
    edit({ original: r });
  };
  const create = sales
    ? t('新建发货单', 'Create shipment')
    : t('发起采购', 'Request purchase');
  const statuses = pay
    ? [
        { label: t('待付款', 'Due'), value: 'owed' },
        { label: t('待退款', 'Refund due'), value: 'refund' },
        { label: t('已结清', 'Settled'), value: 'paid' },
      ]
    : supplyStatuses
        .filter((v) =>
          purchase
            ? v !== 'shipped'
            : sales
              ? [
                  'ordered',
                  'partial',
                  'shipped',
                  'cancelled',
                  'closed',
                ].includes(v)
              : [
                  'ordered',
                  'partial',
                  'received',
                  'shipped',
                  'closed',
                ].includes(v),
        )
        .map((value) => ({
          value,
          label: stage(
            t,
            value,
            purchase ? 'purchase' : sales ? 'sale' : undefined,
          ).label,
        }));
  const subject = (r: SupplyOrder) => (
    <div>
      <Button
        data-testid="supply-detail"
        type="link"
        size="small"
        onClick={() => show(r.id)}
        className={styles.mono}
      >
        {r.number}
      </Button>
      <div className={styles.sub}>{r.partner}</div>
    </div>
  );
  const goods = (r: SupplyOrder) => {
    const first = r.lines[0];
    const gap = r.lines.filter((l) => Number(l.shortage) > 0);
    return (
      <div>
        {first?.name}
        {r.lines.length > 1
          ? t(' 等 ' + r.lines.length + ' 项', ' + ' + (r.lines.length - 1))
          : ' × ' + quantity(first?.quantity) + ' ' + first?.unit}
        <div className={styles.sub}>
          {r.warehouse}
          {sales &&
            gap.length > 0 &&
            ['ordered', 'partial'].includes(r.status) && (
              <Typography.Text type="warning">
                {' '}
                · {t('缺货 ', 'Short ')}
                {gap.length === 1
                  ? quantity(gap[0].shortage) + ' ' + gap[0].unit
                  : gap.length + t(' 项', ' items')}
              </Typography.Text>
            )}
        </div>
      </div>
    );
  };
  const actions = (r: SupplyOrder) => (
    <Flex wrap gap={6}>
      <Button
        type="link"
        size="small"
        data-testid="supply-view"
        onClick={() => show(r.id)}
      >
        {r.approvals.some((a) => a.canDecide)
          ? t('去审批', 'Review')
          : t('详情', 'Details')}
      </Button>
      <Actions area={area} row={r} act={act} retry={reapply} />
    </Flex>
  );
  const orderColumns: ProColumns<SupplyOrder>[] = [
    {
      title: t('单号 / 往来单位', 'Order / Partner'),
      width: 218,
      render: (_, r) => subject(r),
    },
    {
      title: t('商品 / 仓库', 'Items / Warehouse'),
      width: 190,
      render: (_, r) => goods(r),
    },
    ...(pay
      ? []
      : [
          {
            title: t('交付日', 'Due date'),
            width: 120,
            render: (_: unknown, r: SupplyOrder) => (
              <Typography.Text type={overdue(r) ? 'danger' : undefined}>
                {r.dueDate}
              </Typography.Text>
            ),
          },
        ]),
    ...(!tasks && !pay
      ? [
          {
            title: t('单据金额', 'Order value'),
            width: 145,
            render: (_: unknown, r: SupplyOrder) => (
              <div>
                {amount(r.amount, r.currency)}
                {sales && r.collected && (
                  <div className={styles.sub}>
                    {t('回款 ', 'Paid ') + amount(r.collected, r.currency)}
                  </div>
                )}
              </div>
            ),
          },
        ]
      : []),
    ...(pay
      ? [
          {
            title: t('净入库 / 净付款', 'Received / Paid'),
            width: 168,
            render: (_: unknown, r: SupplyOrder) => (
              <div>
                {amount(r.receivedValue)}
                <div className={styles.sub}>{amount(r.paid)}</div>
              </div>
            ),
          },
        ]
      : []),
    {
      title: t('状态', 'Status'),
      width: 145,
      render: (_, r) => (pay ? <Balance row={r} /> : <Badge row={r} />),
    },
    {
      title: t('操作', 'Actions'),
      width: tasks ? 232 : 168,
      fixed: 'right',
      render: (_, r) => actions(r),
    },
  ];
  return (
    <>
      <Stats
        items={
          pay
            ? [
                {
                  label: t('净入库额', 'Net received'),
                  value: amount(stats?.received),
                  icon: <InboxOutlined />,
                },
                {
                  label: t('净付款', 'Net paid'),
                  value: amount(stats?.paid),
                  icon: <WalletOutlined />,
                },
                {
                  label: t('待付款', 'Outstanding'),
                  value: amount(stats?.outstanding),
                  icon: <ClockCircleOutlined />,
                  accent: Number(stats?.outstanding) > 0,
                },
                {
                  label: t('待退款', 'Refunds due'),
                  value: amount(stats?.refund),
                  icon: <FileTextOutlined />,
                },
              ]
            : [
                {
                  label: t('匹配单据', 'Matching orders'),
                  value: data?.total,
                  icon: <FileTextOutlined />,
                },
                ...(purchase
                  ? [
                      {
                        label: t('审批中', 'In review'),
                        value: stats?.waiting,
                        icon: <ClockCircleOutlined />,
                      },
                    ]
                  : []),
                {
                  label: tasks
                    ? t('待收发', 'In progress')
                    : sales
                      ? t('待发货', 'Awaiting shipment')
                      : t('待到货', 'Awaiting goods'),
                  value: stats?.open,
                  icon: <InboxOutlined />,
                  accent: !!stats?.open,
                },
                {
                  label: t('已完成或结单', 'Fulfilled or closed'),
                  value: stats?.complete,
                  icon: <CheckCircleOutlined />,
                },
              ]
        }
      />
      <Card>
        {contractId && (
          <Tag
            closable
            onClose={() => history.replace(pathname)}
            style={{ marginBottom: 12 }}
          >
            {t('当前合同', 'Selected contract')}
          </Tag>
        )}
        <Filters
          {...filters}
          reload={result.retry}
          area={area}
          statuses={statuses}
          exporter={(auth, q) => sheets[area](auth, { ...q, contractId })}
          placeholder={
            pay
              ? t('搜索单号、供应商或凭证号', 'Order, supplier or voucher')
              : t('搜索单号、往来单位或商品', 'Order, partner or product')
          }
          warehouse={!pay}
        >
          {tasks && (
            <Select
              data-testid="supply-direction"
              className={styles.filter}
              value={query.kind}
              onChange={(kind) => update({ kind })}
              allowClear
              placeholder={t('单据类型', 'Order type')}
              options={[
                { value: 'purchase', label: t('采购单', 'Purchases') },
                { value: 'sale', label: t('销售单', 'Sales') },
              ]}
            />
          )}
          {canCreate &&
            (!contractId ||
              (data &&
                data.total === data.items.length &&
                data.items.every((row) => row.status === 'cancelled'))) && (
              <Button
                icon={<PlusOutlined />}
                type="primary"
                data-testid="supply-new"
                onClick={() => edit({ contractId })}
              >
                {create}
              </Button>
            )}
        </Filters>
        {result.failed ? (
          <Failed retry={result.retry} />
        ) : (
          <Ledger
            {...filters}
            data={data}
            columns={orderColumns}
            loading={result.loading}
            width={tasks ? 905 : 960}
            empty={t('暂无匹配单据', 'No matching orders')}
            mobile={(row) => (
              <>
                <Flex align="center" justify="space-between" wrap>
                  {subject(row)}
                  {pay ? <Balance row={row} /> : <Badge row={row} />}
                </Flex>
                {goods(row)}
                <Flex justify="space-between" wrap>
                  <Typography.Text type="secondary">
                    {t('交付日 ', 'Due ')}
                    {row.dueDate}
                  </Typography.Text>
                  {!tasks && (
                    <b>
                      {amount(
                        pay ? row.receivedValue : row.amount,
                        row.currency,
                      )}
                    </b>
                  )}
                </Flex>
                {actions(row)}
              </>
            )}
          />
        )}
      </Card>
      {detail && (
        <OrderDetail
          id={detail}
          area={area}
          close={close}
          act={act}
          retry={reapply}
        />
      )}
      {action && (
        <CurrentAction
          area={area}
          item={action}
          close={() => act(undefined)}
          done={done}
        />
      )}
      {draft && (area === 'procurement' || area === 'fulfillment') && (
        <OrderEditor area={area} start={draft} close={close} done={done} />
      )}
    </>
  );
}

// A payment can change the same order while the warehouse list remains open.
// Load the current limits before showing a form. A later race is still rejected
// by the API. Never retry or commit a changed amount on the operator's behalf.
function CurrentAction({
  area,
  item,
  close,
  done,
}: {
  area: SupplyArea;
  item: PendingAction;
  close: () => void;
  done: () => void;
}) {
  const { t } = useSupply();
  const load = useCallback(
    async () => (await listFor[area](token(), { id: item.row.id })).items[0],
    [area, item.row.id],
  );
  const { data, loading, failed, retry } = useResource(load);
  const changed = data?.revision !== item.row.revision;
  const compatible =
    data &&
    (area === 'inventory'
      ? data.status === item.row.status
      : area === 'payables'
        ? Number(data.balance) !== 0 &&
          Math.sign(Number(data.balance)) ===
            Math.sign(Number(item.row.balance))
        : !changed);
  if (data && compatible)
    return (
      <OrderAction
        item={{ row: data, action: item.action }}
        close={changed ? done : close}
        done={done}
        updated={changed}
      />
    );
  return (
    <Modal
      open
      title={item.row.number}
      onCancel={close}
      footer={
        loading || failed ? null : (
          <Button type="primary" onClick={done}>
            {t('刷新列表', 'Refresh list')}
          </Button>
        )
      }
    >
      {loading ? (
        <Spin />
      ) : failed ? (
        <Failed retry={retry} />
      ) : (
        <Alert
          type="warning"
          showIcon
          title={t(
            '单据状态已变化，请刷新列表后重新核对。',
            'The order changed. Refresh the list before continuing.',
          )}
        />
      )}
    </Modal>
  );
}
