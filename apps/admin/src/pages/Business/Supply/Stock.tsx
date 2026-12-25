import {
  InboxOutlined,
  SwapOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import type { ProColumns } from '@ant-design/pro-components';
import type {
  SupplyMovement,
  SupplyStock,
  SupplyStockKind,
} from '@opencore/sdk';
import {
  Button,
  Card,
  DatePicker,
  Flex,
  Form,
  Input,
  Tag,
  Typography,
} from 'antd';
import { useCallback, useState } from 'react';
import { useResource } from '../../shared/useResource';
import { api, token } from './client';
import {
  Failed,
  Filters,
  Ledger,
  Lookup,
  Popup,
  Stats,
  useFilters,
} from './Shared';
import { dayText, numberRule, quantity, useSupply, verb } from './presentation';
import styles from './supply.less';
type StockDraft = { action: SupplyStockKind; row?: SupplyStock };
type Values = {
  warehouseId: string;
  productId: string;
  quantity: string;
  destinationId?: string;
  note: string;
};

function StockForm({
  draft,
  close,
  done,
}: {
  draft: StockDraft;
  close: () => void;
  done: () => void;
}) {
  const { t } = useSupply();
  const { row, action } = draft;
  const [form] = Form.useForm<Values>();
  const warehouseId = Form.useWatch('warehouseId', form);
  const productId = Form.useWatch('productId', form);
  const load = useCallback(async () => {
    if (!warehouseId || !productId) return;
    return (await api.listStocks(token(), { warehouseId, productId })).items[0];
  }, [warehouseId, productId]);
  const info = useResource(load);
  const current = info.data;
  const submit = async (v: Values, commandKey: string) => {
    await api.adjust(token(), {
      commandKey,
      action,
      warehouseId: v.warehouseId,
      productId: v.productId,
      destinationId: action === 'transfer' ? v.destinationId : undefined,
      quantity: v.quantity,
      revision: current?.revision ?? 0,
      note: v.note,
    });
  };
  const label =
    action === 'count'
      ? t('实盘数量', 'Counted quantity')
      : action === 'transfer'
        ? t('调拨数量', 'Quantity to transfer')
        : t('安全库存下限', 'Reorder point');
  return (
    <Popup
      title={verb(t, action)}
      form={form}
      submit={submit}
      close={close}
      done={done}
      initial={{ warehouseId: row?.warehouseId, productId: row?.productId }}
      label={t('确认保存', 'Save')}
      disabled={info.loading || info.failed || !productId || !warehouseId}
    >
      <div className={styles.formGrid}>
        <Form.Item
          name="warehouseId"
          label={
            action === 'transfer'
              ? t('调出仓库', 'Source')
              : t('仓库', 'Warehouse')
          }
          rules={[{ required: true }]}
        >
          <Lookup
            area="inventory"
            resource="warehouse"
            initialLabel={row?.warehouse}
            disabled={!!row}
          />
        </Form.Item>
        <Form.Item
          name="productId"
          label={t('商品', 'Product')}
          rules={[{ required: true }]}
        >
          <Lookup
            area="inventory"
            resource="product"
            initialLabel={row ? `${row.sku} · ${row.name}` : undefined}
            disabled={!!row}
          />
        </Form.Item>
      </div>
      {info.failed ? (
        <Failed retry={info.retry} />
      ) : (
        warehouseId &&
        productId &&
        !info.loading && (
          <Flex className={styles.total}>
            <span>
              {t('账面数量 ', 'On hand ')}
              <strong>{quantity(current?.onHand ?? '0')}</strong>{' '}
              {current?.unit}
            </span>
            <span>
              {t('安全库存 ', 'Safety stock ')}
              <strong>{quantity(current?.minimum ?? '0')}</strong>
            </span>
          </Flex>
        )
      )}
      <div className={styles.formGrid}>
        {action === 'transfer' && (
          <Form.Item
            name="destinationId"
            label={t('调入仓库', 'Destination')}
            rules={[{ required: true }]}
          >
            <Lookup
              area="inventory"
              resource="warehouse"
              test="destination"
              exclude={warehouseId}
            />
          </Form.Item>
        )}
        <Form.Item
          label={label}
          name="quantity"
          rules={[{ required: true }, numberRule(t, action !== 'transfer')]}
          extra={
            action === 'count'
              ? t(
                  '填写盘点后的实际总数。',
                  'Enter the physical total after counting.',
                )
              : undefined
          }
        >
          <Input
            data-testid="supply-stock-quantity"
            inputMode="decimal"
            maxLength={15}
            suffix={current?.unit}
          />
        </Form.Item>
      </div>
      <Form.Item
        label={t('原因', 'Reason')}
        name="note"
        rules={[{ required: true, whitespace: true }]}
      >
        <Input.TextArea
          data-testid="supply-stock-note"
          rows={2}
          maxLength={500}
        />
      </Form.Item>
    </Popup>
  );
}

export function Balances() {
  const { t, can } = useSupply();
  const manage = can('inventory', 'manage');
  const [draft, edit] = useState<StockDraft>();
  const filters = useFilters();
  const load = useCallback(
    () => api.listStocks(token(), filters.query),
    [filters.query],
  );
  const { data, loading, failed, retry } = useResource(load);
  const status = (r: SupplyStock) =>
    r.low ? (
      <Tag color="orange">{t('需补货', 'Low stock')}</Tag>
    ) : (
      <Tag color="green">{t('正常', 'Normal')}</Tag>
    );
  const product = (r: SupplyStock) => (
    <div>
      <b>{r.name}</b>
      <div className={styles.sub}>{r.sku}</div>
    </div>
  );
  const actions = (row: SupplyStock) => (
    <Flex gap={4} wrap>
      {(['count', 'transfer', 'minimum'] as const).map((action) => (
        <Button
          type="link"
          size="small"
          key={action}
          disabled={action === 'transfer' && Number(row.onHand) === 0}
          onClick={() => edit({ row, action })}
          data-testid={`supply-${action}`}
        >
          {verb(t, action)}
        </Button>
      ))}
    </Flex>
  );
  const columns: ProColumns<SupplyStock>[] = [
    {
      title: t('商品 / SKU', 'Product / SKU'),
      render: (_, r) => product(r),
      width: 180,
    },
    { title: t('仓库', 'Warehouse'), dataIndex: 'warehouse', width: 160 },
    {
      title: t('现存量', 'On hand'),
      width: 118,
      render: (_, r) => (
        <strong>
          {quantity(r.onHand)} {r.unit}
        </strong>
      ),
    },
    {
      title: t('安全库存', 'Safety stock'),
      width: 118,
      render: (_, r) => quantity(r.minimum),
    },
    { title: t('状态', 'Status'), width: 106, render: (_, r) => status(r) },
    {
      title: t('最近变动', 'Last change'),
      width: 155,
      render: (_, r) => dayText(r.updatedAt),
    },
    {
      title: t('操作', 'Actions'),
      width: 210,
      fixed: 'right',
      render: (_, r) => actions(r),
      hideInTable: !manage,
    },
  ];
  return (
    <>
      <Stats
        items={[
          {
            label: t('商品与仓库组合', 'Stock positions'),
            value: data?.total,
            icon: <InboxOutlined />,
          },
          {
            label: t('低于安全库存', 'Below safety stock'),
            value: data?.totals.low,
            accent: !!data?.totals.low,
            icon: <WarningOutlined />,
          },
        ]}
      />
      <Card>
        <Filters
          {...filters}
          area="inventory"
          reload={retry}
          warehouse
          exporter={api.exportStocks}
          placeholder={t(
            '搜索 SKU、商品或仓库',
            'Search SKU, product or warehouse',
          )}
          statuses={[
            { label: t('需补货', 'Low stock'), value: 'low' },
            { label: t('正常', 'Normal'), value: 'normal' },
          ]}
        >
          {manage && (
            <Button
              type="primary"
              data-testid="supply-start-count"
              icon={<SwapOutlined />}
              onClick={() => edit({ action: 'count' })}
            >
              {t('库存盘点', 'Count stock')}
            </Button>
          )}
        </Filters>
        {failed ? (
          <Failed retry={retry} />
        ) : (
          <Ledger
            {...filters}
            data={data}
            columns={columns}
            loading={loading}
            width={manage ? 1047 : 840}
            empty={t(
              '暂无库存记录。首次收货或盘点后会显示余额。',
              'No balances yet. Receive goods or post a count first.',
            )}
            mobile={(r) => (
              <>
                <Flex align="center" justify="space-between" gap="small">
                  {product(r)}
                  {status(r)}
                </Flex>
                <Flex justify="space-between">
                  <span>{r.warehouse}</span>
                  <strong>
                    {quantity(r.onHand)} {r.unit}
                  </strong>
                </Flex>
                <Typography.Text type="secondary">
                  {t('安全库存 ', 'Safety stock ')}
                  {quantity(r.minimum)} · {dayText(r.updatedAt)}
                </Typography.Text>
                {manage && actions(r)}
              </>
            )}
          />
        )}
        {draft && (
          <StockForm
            draft={draft}
            close={() => edit(undefined)}
            done={() => {
              edit(undefined);
              retry();
            }}
          />
        )}
      </Card>
    </>
  );
}

export function MovementBook() {
  const { t } = useSupply();
  const filters = useFilters();
  const load = useCallback(
    () => api.listMovements(token(), filters.query),
    [filters.query],
  );
  const data = useResource(load);
  const delta = (r: SupplyMovement) => (
    <Typography.Text strong type={Number(r.change) > 0 ? 'success' : 'warning'}>
      {Number(r.change) > 0 ? '+' : ''}
      {quantity(r.change)} {r.unit}
    </Typography.Text>
  );
  const source = (r: SupplyMovement) => (
    <div>
      {verb(t, r.action)}
      <div className={styles.sub}>{r.number}</div>
    </div>
  );
  const changed = (r: SupplyMovement) => (
    <div>
      {delta(r)}
      <div className={styles.sub}>
        {quantity(r.before)} → {quantity(r.after)}
      </div>
    </div>
  );
  const columns: ProColumns<SupplyMovement>[] = [
    {
      title: t('类型 / 凭单号', 'Type / Document'),
      width: 205,
      render: (_, r) => source(r),
    },
    {
      title: t('商品 / 仓库', 'Item / Warehouse'),
      width: 180,
      render: (_, r) => (
        <div>
          {r.name}
          <div className={styles.sub}>
            {r.sku} · {r.warehouse}
          </div>
        </div>
      ),
    },
    {
      title: t('变动 / 结存', 'Change / Balance'),
      width: 145,
      render: (_, r) => changed(r),
    },
    { title: t('来源单号', 'Order'), width: 200, dataIndex: 'orderNumber' },
    {
      title: t('操作人 / 时间', 'Actor / Date'),
      width: 190,
      render: (_, r) => (
        <div>
          {r.actor}
          <div className={styles.sub}>{dayText(r.createdAt)}</div>
        </div>
      ),
    },
    { title: t('备注', 'Note'), dataIndex: 'note', width: 145, ellipsis: true },
  ];
  return (
    <Card>
      <Filters
        {...filters}
        area="inventory"
        reload={data.retry}
        exporter={api.exportMovements}
        warehouse
        placeholder={t('搜索单号、SKU 或商品', 'Order, SKU or product')}
        statuses={(
          [
            'receive',
            'ship',
            'returnPurchase',
            'returnSale',
            'count',
            'transfer',
          ] as const
        ).map((a) => ({ value: a, label: verb(t, a) }))}
      >
        <DatePicker.RangePicker
          onChange={(v) =>
            filters.update({
              from: v?.[0]?.format('YYYY-MM-DD'),
              to: v?.[1]?.format('YYYY-MM-DD'),
            })
          }
        />
      </Filters>
      {data.failed ? (
        <Failed retry={data.retry} />
      ) : (
        <Ledger
          {...filters}
          data={data.data}
          columns={columns}
          width={1065}
          loading={data.loading}
          empty={t('暂无库存流水', 'No movements found')}
          mobile={(r) => (
            <>
              <Flex align="center" justify="space-between">
                {source(r)}
                {changed(r)}
              </Flex>
              <span>
                {r.name} · {r.warehouse}
              </span>
              <Typography.Text type="secondary">
                {[r.orderNumber, r.actor, dayText(r.createdAt), r.note]
                  .filter(Boolean)
                  .join(' · ')}
              </Typography.Text>
            </>
          )}
        />
      )}
    </Card>
  );
}
