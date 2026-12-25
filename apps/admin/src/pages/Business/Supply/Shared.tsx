import {
  DownloadOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { ProTable, type ProColumns } from '@ant-design/pro-components';
import type {
  SupplyArea,
  SupplyChoice,
  SupplyFile,
  SupplyLookupKind,
  SupplyQuery,
} from '@opencore/sdk';
import {
  Alert,
  Button,
  Card,
  Empty,
  Flex,
  Form,
  Grid,
  Input,
  Modal,
  Pagination,
  Select,
  Spin,
  Tooltip,
  Typography,
  message,
  type FormInstance,
} from 'antd';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { formatRequestErrorMessage } from '@/requestErrorConfig';
import { downloadBase64File } from '../../shared/downloadBase64File';
import { api, token } from './client';
import { keyForCommand, useSupply } from './presentation';
import styles from './supply.less';

export function Failed({ retry }: { retry: () => void }) {
  const { t } = useSupply();
  return (
    <Alert
      type="error"
      showIcon
      title={t('暂时无法读取数据', 'Unable to load data')}
      action={<Button onClick={retry}>{t('重试', 'Retry')}</Button>}
    />
  );
}
export function Stats({
  items,
}: {
  items: {
    label: string;
    value?: ReactNode;
    accent?: boolean;
    icon: ReactNode;
  }[];
}) {
  return (
    <Card size="small" className={styles.stats}>
      <div className={styles.statGrid}>
        {items.map((item) => (
          <div key={item.label} className={styles.stat}>
            <span className={styles.statIcon}>{item.icon}</span>
            <div>
              <Typography.Text type="secondary">{item.label}</Typography.Text>
              <div className={item.accent ? styles.attention : styles.value}>
                {item.value ?? '—'}
              </div>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

type PopupProps<T extends object> = {
  title: ReactNode;
  label: string;
  form: FormInstance<T>;
  initial?: Partial<T>;
  close: () => void;
  done: () => void;
  submit: (values: T, commandKey: string) => Promise<unknown>;
  children: ReactNode;
  width?: number;
  disabled?: boolean;
};
export function Popup<T extends object>({
  title,
  label,
  form,
  initial,
  close,
  done,
  submit,
  children,
  width,
  disabled,
}: PopupProps<T>) {
  const { t } = useSupply();
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState<string>();
  const gate = useRef(false);
  const [requestKey] = useState(keyForCommand);
  const finish = async (values: T) => {
    if (gate.current || disabled) return;
    gate.current = true;
    setBusy(true);
    fail(undefined);
    try {
      await submit(values, requestKey);
      message.success(t('已保存', 'Saved'));
      done();
    } catch (e) {
      fail(
        e instanceof Error && e.name === 'FormRule'
          ? e.message
          : formatRequestErrorMessage(e),
      );
    } finally {
      gate.current = false;
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      title={title}
      width={width ?? 600}
      closable={!busy}
      mask={{ closable: false }}
      onCancel={() => {
        if (!busy) close();
      }}
      cancelButtonProps={{ disabled: busy }}
      onOk={() => form.submit()}
      okText={label}
      cancelText={t('取消', 'Cancel')}
      okButtonProps={
        { disabled, 'data-testid': 'supply-save' } as React.ComponentProps<
          typeof Button
        >
      }
      confirmLoading={busy}
      styles={{
        body: { maxHeight: '68dvh', overflowY: 'auto', padding: '8px 4px' },
      }}
    >
      <Form
        form={form}
        disabled={busy}
        layout="vertical"
        initialValues={initial}
        onFinish={finish}
        scrollToFirstError
        autoComplete="off"
      >
        {children}
        {error && <Alert showIcon type="error" title={error} />}
      </Form>
    </Modal>
  );
}
export function ruleFailure(text: string): never {
  const e = new Error(text);
  e.name = 'FormRule';
  throw e;
}
type LookupProps = {
  resource: SupplyLookupKind;
  area: SupplyArea;
  placeholder?: string;
  value?: string;
  initialLabel?: string;
  onChange?: (v?: string) => void;
  onPick?: (choice?: SupplyChoice) => void;
  disabled?: boolean;
  exclude?: string;
  clear?: boolean;
  id?: string;
  test?: string;
};
export function Lookup({
  resource,
  area,
  placeholder,
  value,
  initialLabel,
  onChange,
  onPick,
  disabled,
  exclude,
  clear = true,
  id,
  test,
}: LookupProps) {
  const { t } = useSupply();
  const [term, search] = useState('');
  const [page, setPage] = useState(1);
  const [options, setOptions] = useState<SupplyChoice[]>([]);
  const [picked, pick] = useState<SupplyChoice>();
  const [loading, busy] = useState(true);
  const [more, setMore] = useState(false);
  const [error, fail] = useState(false);
  const [refresh, reload] = useState(0);
  const method =
    area === 'procurement'
      ? api.purchaseOptions
      : area === 'fulfillment'
        ? api.saleOptions
        : api.inventoryOptions;
  useEffect(() => {
    let active = true;
    if (disabled) {
      busy(false);
      return;
    }
    busy(true);
    fail(false);
    const timer = window.setTimeout(
      () => {
        method(token(), { resource, page, search: term.trim() || undefined })
          .then((data) => {
            if (!active) return;
            setOptions((old) =>
              page === 1
                ? data.items
                : [
                    ...old,
                    ...data.items.filter(
                      (o) => !old.some((prev) => prev.id === o.id),
                    ),
                  ],
            );
            setMore(data.more);
          })
          .catch(() => {
            if (active) fail(true);
          })
          .finally(() => {
            if (active) busy(false);
          });
      },
      term ? 230 : 0,
    );
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [resource, method, term, page, disabled, refresh]);
  const reset = (v = '') => {
    if (term !== v || page !== 1) {
      setOptions([]);
      setMore(false);
      search(v);
      setPage(1);
    }
  };
  const display =
    options.find((o) => o.id === value)?.label ??
    (picked?.id === value ? picked?.label : undefined) ??
    initialLabel;
  return (
    <Select
      id={id}
      style={{ width: '100%', minWidth: 0 }}
      data-testid={'supply-' + (test ?? resource)}
      disabled={disabled}
      showSearch={{ filterOption: false, onSearch: reset }}
      placeholder={placeholder ?? t('请选择或搜索', 'Select or search')}
      allowClear={clear}
      value={value}
      loading={loading}
      labelRender={({ label }) => display ?? label}
      options={options
        .filter((o) => o.id !== exclude)
        .map((o) => ({ value: o.id, label: o.label }))}
      onChange={(v) => {
        const choice = options.find((o) => o.id === v);
        pick(choice);
        onChange?.(v);
        onPick?.(choice);
        reset();
      }}
      notFoundContent={
        loading ? (
          <Spin size="small" />
        ) : error ? null : (
          t('没有可选记录', 'No matching records')
        )
      }
      popupRender={(content) => (
        <>
          {content}
          {(error || more) && (
            <Button
              type="text"
              block
              loading={loading}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() =>
                error ? reload((n) => n + 1) : setPage((n) => n + 1)
              }
            >
              {error ? t('重试', 'Retry') : t('加载更多', 'Load more')}
            </Button>
          )}
        </>
      )}
    />
  );
}

export function useFilters(initial: SupplyQuery = {}) {
  const [query, set] = useState<SupplyQuery>({
    page: 1,
    pageSize: 10,
    ...initial,
  });
  const update = useCallback(
    (patch: SupplyQuery) => set((q) => ({ ...q, page: 1, ...patch })),
    [],
  );
  return { query, update };
}
type FilterProps = ReturnType<typeof useFilters> & {
  reload: () => void;
  placeholder: string;
  statuses?: { value: string; label: string }[];
  area: SupplyArea;
  children?: ReactNode;
  exporter?: (token: string, query: SupplyQuery) => Promise<SupplyFile>;
  warehouse?: boolean;
};
export function Filters({
  query,
  update,
  reload,
  placeholder,
  statuses,
  area,
  children,
  exporter,
  warehouse,
}: FilterProps) {
  const { t, can } = useSupply();
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState(query.search ?? '');
  useEffect(() => {
    if (text.trim() === (query.search ?? '')) return;
    const timer = window.setTimeout(
      () => update({ search: text.trim() || undefined }),
      300,
    );
    return () => window.clearTimeout(timer);
  }, [text, query.search, update]);
  async function download() {
    if (!exporter || busy) return;
    setBusy(true);
    try {
      const f = await exporter(token(), query);
      downloadBase64File(
        f.fileName,
        f.contentBase64,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
    } catch (e) {
      message.error(formatRequestErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const refresh = t('刷新', 'Refresh');
  return (
    <Flex gap={8} wrap align="center" className={styles.filters}>
      <Input
        className={styles.search}
        value={text}
        maxLength={100}
        onChange={(e) => setText(e.target.value)}
        data-testid="supply-search"
        prefix={<SearchOutlined />}
        placeholder={placeholder}
        allowClear
      />
      {warehouse && (
        <div className={styles.filter}>
          <Lookup
            area={area}
            resource="warehouse"
            test="filter-warehouse"
            value={query.warehouseId}
            placeholder={t('全部仓库', 'All warehouses')}
            onChange={(v) => update({ warehouseId: v })}
          />
        </div>
      )}
      {statuses && (
        <Select
          data-testid="supply-filter-status"
          className={styles.filter}
          value={query.status}
          allowClear
          options={statuses}
          placeholder={t('全部状态', 'All statuses')}
          onChange={(v) => update({ status: v })}
        />
      )}
      {children}
      <Flex className={styles.tools} gap={6}>
        <Tooltip title={refresh}>
          <Button
            aria-label={refresh}
            data-testid="supply-refresh"
            onClick={reload}
            icon={<ReloadOutlined />}
          />
        </Tooltip>
        {can(area, 'export') && exporter && (
          <Button
            data-testid="supply-export"
            disabled={text.trim() !== (query.search ?? '')}
            icon={<DownloadOutlined />}
            loading={busy}
            onClick={download}
          >
            {t('导出 Excel', 'Export Excel')}
          </Button>
        )}
      </Flex>
    </Flex>
  );
}

type Page<T> = { items: T[]; total: number };
export function Ledger<T extends { id: string }>({
  columns,
  data,
  loading,
  empty,
  query,
  update,
  mobile,
  width = 890,
}: {
  columns: ProColumns<T>[];
  data?: Page<T>;
  loading: boolean;
  empty: ReactNode;
  query: SupplyQuery;
  update: (p: SupplyQuery) => void;
  mobile: (row: T) => ReactNode;
  width?: number;
}) {
  const { t } = useSupply();
  const { md } = Grid.useBreakpoint();
  const noRows = (
    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={empty} />
  );
  const compact = md === false;
  return (
    <div className={styles.ledger}>
      {compact ? (
        <Spin spinning={loading}>
          {data?.items.length
            ? data.items.map((row) => (
                <div className={styles.mobile} key={row.id}>
                  {mobile(row)}
                </div>
              ))
            : noRows}
        </Spin>
      ) : (
        <ProTable<T>
          rowKey="id"
          columns={columns}
          loading={loading}
          dataSource={data?.items ?? []}
          pagination={false}
          options={false}
          search={false}
          toolBarRender={false}
          ghost
          size="middle"
          tableLayout="fixed"
          scroll={{ x: width }}
          locale={{ emptyText: noRows }}
        />
      )}
      <Flex
        justify="space-between"
        wrap
        align="center"
        gap={8}
        className={styles.pagination}
      >
        <Typography.Text type="secondary">
          {t(
            '共 ' + (data?.total ?? 0) + ' 条',
            (data?.total ?? 0) + ' records',
          )}
        </Typography.Text>
        <Pagination
          current={query.page}
          total={data?.total ?? 0}
          pageSize={query.pageSize}
          size="small"
          showSizeChanger={!compact}
          simple={compact}
          hideOnSinglePage={compact}
          pageSizeOptions={[10, 20, 50]}
          onChange={(page, pageSize) => update({ page, pageSize })}
        />
      </Flex>
    </div>
  );
}
