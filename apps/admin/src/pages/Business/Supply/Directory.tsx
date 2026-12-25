import { PlusOutlined } from '@ant-design/icons';
import type { ProColumns } from '@ant-design/pro-components';
import type {
  SupplySupplier,
  SupplyWarehouse,
  SupplyArea,
} from '@opencore/sdk';
import {
  Button,
  Card,
  DatePicker,
  Flex,
  Form,
  Input,
  Switch,
  Tag,
  Typography,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useCallback, useState } from 'react';
import { useResource } from '../../shared/useResource';
import { api, token } from './client';
import { Failed, Filters, Ledger, Lookup, Popup, useFilters } from './Shared';
import { today, useSupply } from './presentation';
import styles from './supply.less';

type Entry = SupplySupplier & Pick<SupplyWarehouse, 'location'>;
type DirectoryArea = Extract<SupplyArea, 'procurement' | 'inventory'>;
type EditorValues = {
  code: string;
  name: string;
  enabled: boolean;
  location?: string;
  phone?: string;
  contact?: string;
  expires?: Dayjs;
  sourceRecordId?: string;
};

function Editor({
  area,
  item,
  close,
  done,
}: {
  area: DirectoryArea;
  item?: Entry;
  close: () => void;
  done: () => void;
}) {
  const [form] = Form.useForm<EditorValues>();
  const { t, permissions } = useSupply();
  const supplier = area === 'procurement';
  const source = Form.useWatch('sourceRecordId', form);
  const locked = !!(source || item?.sourceRecordId);
  const initial = {
    ...item,
    enabled: item?.enabled ?? true,
    expires: item?.expires ? dayjs(item.expires) : undefined,
  };
  const submit = async (v: EditorValues) => {
    const common = {
      id: item?.id,
      revision: item?.revision,
      code: v.code,
      name: v.name,
      enabled: v.enabled,
    };
    if (supplier)
      await api.saveSupplier(token(), {
        ...common,
        phone: v.phone,
        contact: v.contact,
        expires: v.expires?.format('YYYY-MM-DD'),
        sourceRecordId: v.sourceRecordId,
      });
    else await api.saveWarehouse(token(), { ...common, location: v.location });
  };
  const title = supplier
    ? item
      ? t('编辑供应商', 'Edit supplier')
      : t('新增供应商', 'Add supplier')
    : item
      ? t('编辑仓库', 'Edit warehouse')
      : t('新增仓库', 'Add warehouse');
  return (
    <Popup
      form={form}
      title={title}
      label={t('保存', 'Save')}
      close={close}
      done={done}
      initial={initial}
      submit={submit}
    >
      {supplier && !item && permissions.includes('tool:studio:read') && (
        <Form.Item
          label={t('引用已准入的供应商', 'Approved Studio supplier')}
          name="sourceRecordId"
        >
          <Lookup
            area={area}
            resource="sourceSupplier"
            placeholder={t(
              '可选，也可直接填写下方资料',
              'Optional. Or enter the details below',
            )}
            onPick={(v) =>
              form.setFieldsValue({
                code: v?.code ?? '',
                name: v?.name ?? '',
                expires: v?.date ? dayjs(v.date) : undefined,
              })
            }
          />
        </Form.Item>
      )}
      <div className={styles.formGrid}>
        <Form.Item
          label={t('编码', 'Code')}
          name="code"
          rules={[{ required: true, whitespace: true }]}
        >
          <Input
            data-testid="supply-code"
            maxLength={40}
            disabled={!!item || locked}
          />
        </Form.Item>
        <Form.Item
          label={t('名称', 'Name')}
          name="name"
          rules={[{ required: true, whitespace: true }]}
        >
          <Input data-testid="supply-name" maxLength={120} disabled={locked} />
        </Form.Item>
        {supplier && (
          <>
            <Form.Item label={t('联系人', 'Contact')} name="contact">
              <Input maxLength={80} />
            </Form.Item>
            <Form.Item label={t('联系电话', 'Phone')} name="phone">
              <Input maxLength={60} />
            </Form.Item>
            <Form.Item label={t('资质到期日', 'Valid until')} name="expires">
              <DatePicker disabled={locked} />
            </Form.Item>
          </>
        )}
        {!supplier && (
          <Form.Item label={t('库区位置', 'Location')} name="location">
            <Input maxLength={240} />
          </Form.Item>
        )}
        <Form.Item
          valuePropName="checked"
          label={t('启用', 'Active')}
          name="enabled"
        >
          <Switch />
        </Form.Item>
      </div>
    </Popup>
  );
}

export function Directory({ area }: { area: DirectoryArea }) {
  const { t, can } = useSupply();
  const supplier = area === 'procurement';
  const manage = can(area, 'manage');
  const filters = useFilters();
  const [edit, select] = useState<Entry | 'new'>();
  const request = useCallback(
    async () =>
      supplier
        ? api.listSuppliers(token(), filters.query)
        : api.listWarehouses(token(), filters.query),
    [filters.query, supplier],
  );
  const data = useResource(request);
  const add = supplier
    ? t('新增供应商', 'Add supplier')
    : t('新增仓库', 'Add warehouse');
  const status = (r: Entry) =>
    !r.enabled ? (
      <Tag>{t('停用', 'Disabled')}</Tag>
    ) : r.expires && r.expires < today() ? (
      <Tag color="orange">{t('资质过期', 'Expired')}</Tag>
    ) : (
      <Tag color="green">{t('启用', 'Active')}</Tag>
    );
  const action = (r: Entry) => (
    <Button type="link" size="small" onClick={() => select(r)}>
      {t('编辑', 'Edit')}
    </Button>
  );
  const columns: ProColumns<Entry>[] = [
    { title: t('编码', 'Code'), dataIndex: 'code', width: 142 },
    {
      title: t('名称', 'Name'),
      dataIndex: 'name',
      render: (_, r) => <Typography.Text strong>{r.name}</Typography.Text>,
    },
    ...(supplier
      ? manage
        ? [
            { title: t('联系人', 'Contact'), dataIndex: 'contact' },
            { title: t('电话', 'Phone'), dataIndex: 'phone' },
          ]
        : []
      : [{ title: t('库区位置', 'Location'), dataIndex: 'location' }]),
    ...(supplier
      ? [
          {
            title: t('资质到期日', 'Valid until'),
            dataIndex: 'expires',
            width: 132,
          },
        ]
      : []),
    { title: t('状态', 'Status'), render: (_, r) => status(r), width: 110 },
    {
      title: t('操作', 'Action'),
      hideInTable: !manage,
      width: 88,
      render: (_, r) => action(r),
    },
  ];
  return (
    <Card>
      <Filters
        {...filters}
        area={area}
        reload={data.retry}
        placeholder={t('搜索编码或名称', 'Search code or name')}
        exporter={supplier ? api.exportSuppliers : api.exportWarehouses}
        statuses={[
          { value: 'enabled', label: t('启用', 'Active') },
          { value: 'disabled', label: t('停用', 'Disabled') },
        ]}
      >
        {manage && (
          <Button
            type="primary"
            icon={<PlusOutlined />}
            data-testid="supply-add-directory"
            onClick={() => select('new')}
          >
            {add}
          </Button>
        )}
      </Filters>
      {data.failed ? (
        <Failed retry={data.retry} />
      ) : (
        <Ledger<Entry>
          {...filters}
          loading={data.loading}
          columns={columns}
          data={data.data}
          width={supplier ? 845 : 690}
          empty={t('暂无匹配记录', 'No records found')}
          mobile={(row) => (
            <>
              <Flex justify="space-between">
                <strong>{row.name}</strong>
                {status(row)}
              </Flex>
              <Typography.Text type="secondary">
                {[row.code, row.location, row.contact, row.phone, row.expires]
                  .filter(Boolean)
                  .join(' · ')}
              </Typography.Text>
              {manage && action(row)}
            </>
          )}
        />
      )}
      {edit && (
        <Editor
          item={edit === 'new' ? undefined : edit}
          area={area}
          close={() => select(undefined)}
          done={() => {
            select(undefined);
            data.retry();
          }}
        />
      )}
    </Card>
  );
}
