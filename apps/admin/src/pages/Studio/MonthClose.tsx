import {
  ArrowLeftOutlined,
  CalendarOutlined,
  DownloadOutlined,
  PlusOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import type {
  ArchiveView,
  PivotInput,
  PivotReport,
  PivotResult,
  StudioField,
  StudioModule,
  StudioQuery,
} from '@opencore/sdk';
import { useAccess } from '@umijs/max';
import {
  Alert,
  Button,
  Card,
  Drawer,
  Empty,
  Flex,
  Form,
  Input,
  Pagination,
  Popconfirm,
  Select,
  Skeleton,
  Spin,
  Tag,
  Typography,
  message,
} from 'antd';
import { useCallback, useState } from 'react';
import { downloadBase64File } from '../shared/downloadBase64File';
import { Matrix } from './PivotResult';
import { display } from './RecordDialogs';
import { studio, token } from './client';
import { monthInput } from './delivery-state';
import { useDeliveryText } from './delivery-text';
import { useExtensionText } from './extension-text';
import { useStudioText } from './messages';
import { amountText } from './pivot-state';
import { LoadFailure, useResource } from './resource';
import styles from './Extensions.less';

type Props = {
  module: StudioModule;
  report: PivotReport;
  query: StudioQuery;
  range?: PivotInput['date'];
};
type Return = { back: () => void };
function Back({ back }: Return) {
  const t = useDeliveryText();
  return (
    <Button
      type="text"
      data-testid="studio-archive-back"
      icon={<ArrowLeftOutlined />}
      onClick={back}
    >
      {t('back')}
    </Button>
  );
}
function Criteria({
  input,
  fields,
}: {
  input: PivotInput;
  fields: StudioField[];
}) {
  const { report, date, query } = input;
  const s = useStudioText(),
    { t: e } = useExtensionText();
  const field = (k?: string) => fields.find((f) => f.key === k)?.label ?? k;
  const metric = e(
    report.metric === 'min'
      ? 'minValue'
      : report.metric === 'max'
        ? 'maxValue'
        : report.metric,
  );
  return (
    <Flex vertical gap={5} className={styles.wrap}>
      <Flex wrap gap={6}>
        <Tag>v{input.version}</Tag>
        {date && (
          <Typography.Text>
            {field(date.field)} · {date.from} – {date.to}
          </Typography.Text>
        )}
      </Flex>
      <Flex wrap gap={6}>
        <Tag color="blue">
          {query.status ? s(query.status) : s('anyStatus')}
        </Tag>
        {query.search && (
          <Tag className={styles.wrap}>
            {s('search')} · {query.search}
          </Tag>
        )}
        {query.field && (
          <Tag className={styles.wrap}>
            {field(query.field)} · {query.value}
          </Tag>
        )}
      </Flex>
      <Typography.Text type="secondary">
        {e('row')} · {field(report.row.field)}{' '}
        {report.row.period && e(report.row.period)}
        {report.column &&
          '　' +
            e('column') +
            ' · ' +
            field(report.column.field) +
            ' ' +
            (report.column.period ? e(report.column.period) : '')}
        {'　' + metric + (report.field ? ' · ' + field(report.field) : '')}
      </Typography.Text>
    </Flex>
  );
}
function Metric({
  data,
  label,
  test,
}: {
  data: PivotResult;
  label: string;
  test: string;
}) {
  const { t: e } = useExtensionText();
  return (
    <Card size="small" data-testid={test}>
      <Flex vertical gap={3}>
        <Typography.Text type="secondary">{label}</Typography.Text>
        <Typography.Title
          level={4}
          className={styles.wrap}
          style={{ margin: 0, fontVariantNumeric: 'tabular-nums' }}
        >
          {amountText(data.total.value)}
        </Typography.Title>
        <Typography.Text type="secondary">
          {e('count')} · {data.total.count}　{e('samples')} ·{' '}
          {data.total.samples}
        </Typography.Text>
      </Flex>
    </Card>
  );
}
function Preview({
  moduleId,
  input,
  done,
  back,
}: {
  moduleId: string;
  input: PivotInput;
  done: (id: string) => void;
} & Return) {
  const t = useDeliveryText(),
    s = useStudioText();
  const { data, loading, failed, retry } = useResource(
    useCallback(
      () => studio.pivot(token(), moduleId, input),
      [moduleId, input],
    ),
  );
  const [saving, save] = useState(false);
  async function commit() {
    if (saving) return;
    save(true);
    try {
      const item = await studio.archivePivot(token(), moduleId, input);
      message.success(t('saved'));
      done(item.id);
    } catch {
      save(false);
      back();
    }
  }
  if (failed) return <LoadFailure retry={retry} />;
  if (loading || !data) return <Spin />;
  return (
    <>
      <Metric data={data} test="studio-archive-preview" label={t('closing')} />
      <Flex gap="small" wrap>
        <Popconfirm
          title={t('archiveConfirm')}
          okText={s('confirm')}
          cancelText={s('cancel')}
          onConfirm={commit}
        >
          <Button
            type="primary"
            loading={saving}
            data-testid="studio-archive-confirm"
          >
            {t('archive')}
          </Button>
        </Popconfirm>
        <Button disabled={saving} onClick={back}>
          {s('edit')}
        </Button>
      </Flex>
    </>
  );
}
function CloseForm({
  module: m,
  query,
  report,
  range,
  back,
  done,
}: Props & Return & { done: (id: string) => void }) {
  const t = useDeliveryText(),
    s = useStudioText(),
    { t: e, describe } = useExtensionText();
  const dates = m.definition.fields.filter((f) => f.kind === 'date');
  const [name, rename] = useState(report.name);
  const [field, pick] = useState(range?.field ?? dates[0]?.key);
  const [month, select] = useState(range?.from?.slice(0, 7) ?? '');
  const [input, preview] = useState<PivotInput>();
  const [error, warn] = useState('');
  function inspect() {
    try {
      const draft = monthInput(m, query, { ...report, name }, month, field);
      if (!draft) return warn(t('monthHint'));
      warn('');
      preview(draft);
    } catch (err) {
      warn(describe(err, t('error')));
    }
  }
  return (
    <Flex vertical gap="middle" data-testid="studio-archive-new">
      <div className={styles.line}>
        <Back back={back} />
        <Typography.Text strong>{t('closing')}</Typography.Text>
      </div>
      {!dates.length || query.assigned ? (
        <Alert
          type="warning"
          title={t(query.assigned ? 'assignedHint' : 'unavailableDate')}
          showIcon
        />
      ) : (
        <>
          <Typography.Text type="secondary">{t('monthHint')}</Typography.Text>
          <Form layout="vertical" disabled={!!input}>
            <Form.Item label={t('reportName')} required>
              <Input
                data-testid="studio-archive-name"
                value={name}
                maxLength={80}
                onChange={(event) => rename(event.target.value)}
              />
            </Form.Item>
            <div className={styles.fieldGrid}>
              <Form.Item label={e('date')} required>
                <Select
                  aria-label={e('date')}
                  data-testid="studio-archive-date"
                  options={dates.map((f) => ({ value: f.key, label: f.label }))}
                  value={field}
                  onChange={pick}
                />
              </Form.Item>
              <Form.Item label={t('month')} required>
                <Input
                  type="month"
                  data-testid="studio-archive-month"
                  value={month}
                  onChange={(event) => select(event.target.value)}
                />
              </Form.Item>
            </div>
          </Form>
          {error && <Alert title={error} showIcon type="error" />}
          <Criteria
            input={input ?? { version: m.version, report, query }}
            fields={m.definition.fields}
          />
          {input ? (
            <Preview
              moduleId={m.id}
              input={input}
              done={done}
              back={() => preview(undefined)}
            />
          ) : (
            <Button
              type="primary"
              data-testid="studio-archive-run"
              disabled={!month || !name.trim()}
              onClick={inspect}
            >
              {s('run')}
            </Button>
          )}
        </>
      )}
    </Flex>
  );
}
function Document({
  item,
  back,
  moduleId,
}: Return & { item: ArchiveView; moduleId: string }) {
  const t = useDeliveryText(),
    s = useStudioText(),
    { t: e } = useExtensionText();
  const [busy, run] = useState<'export' | 'live'>();
  const [current, show] = useState<PivotResult>();
  const [failed, warn] = useState(false);
  const { id, input, fields, result } = item;
  const calculate = async (op: 'export' | 'live') => {
    if (busy) return;
    run(op);
    try {
      if (op === 'live')
        show(await studio.recalculateArchive(token(), moduleId, id));
      else {
        const file = await studio.exportArchive(token(), moduleId, id);
        downloadBase64File(
          file.fileName,
          file.contentBase64,
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        );
      }
    } catch {
      warn(true);
    } finally {
      run(undefined);
    }
  };
  const heading = [input.report.row.field, input.report.column?.field]
    .map((k) => fields.find((f) => f.key === k)?.label)
    .filter(Boolean)
    .join(' / ');
  const table = (matrix: PivotResult) => (
    <Matrix
      matrix={matrix}
      heading={heading}
      label={(v) => (v === null ? e('blank') : String(display(v, s)))}
    />
  );
  if (failed)
    return (
      <Flex vertical gap="middle">
        <Back back={back} />
        <Alert type="error" showIcon title={t('error')} />
      </Flex>
    );
  return (
    <Flex vertical gap="middle" data-testid="studio-archive-detail">
      <div className={styles.line}>
        <Back back={back} />
        <Flex wrap gap="small">
          <Button
            data-testid="studio-archive-recalculate"
            disabled={!!busy}
            loading={busy === 'live'}
            icon={<ReloadOutlined />}
            onClick={() => calculate('live')}
          >
            {t('live')}
          </Button>
          <Button
            type="primary"
            data-testid="studio-archive-export"
            disabled={!!busy}
            loading={busy === 'export'}
            icon={<DownloadOutlined />}
            onClick={() => calculate('export')}
          >
            {s('exportXlsx')}
          </Button>
        </Flex>
      </div>
      <Typography.Title level={4} style={{ margin: 0 }} className={styles.wrap}>
        {item.reportName}
      </Typography.Title>
      <Typography.Text type="secondary">
        {t('archivedAt')} · {new Date(item.createdAt).toLocaleString()}
      </Typography.Text>
      <Criteria input={input} fields={fields} />
      <div className={styles.fieldGrid}>
        <Metric
          data={result}
          label={t('frozen')}
          test="studio-archive-frozen"
        />
        {current && (
          <Metric
            data={current}
            label={t('fresh')}
            test="studio-archive-live"
          />
        )}
      </div>
      <Typography.Text type="secondary">{t('historical')}</Typography.Text>
      <Typography.Text strong>{t('frozen')}</Typography.Text>
      {table(result)}
      {current && (
        <>
          <Typography.Text strong>{t('fresh')}</Typography.Text>
          {table(current)}
        </>
      )}
    </Flex>
  );
}
function Detail({
  id,
  moduleId,
  back,
}: Return & { id: string; moduleId: string }) {
  const { data, failed, retry } = useResource(
    useCallback(() => studio.archive(token(), moduleId, id), [id, moduleId]),
  );
  if (failed)
    return (
      <>
        <Back back={back} />
        <LoadFailure retry={retry} />
      </>
    );
  return data ? (
    <Document moduleId={moduleId} item={data} back={back} />
  ) : (
    <Skeleton active />
  );
}
function Library(props: Props) {
  const t = useDeliveryText(),
    s = useStudioText();
  const { canManageStudio } = useAccess();
  const [editing, edit] = useState(false),
    [id, open] = useState<string>();
  const [page, turn] = useState(1);
  const moduleId = props.module.id;
  const { data, loading, failed, retry } = useResource(
    useCallback(
      () => studio.archives(token(), moduleId, { page, pageSize: 10 }),
      [moduleId, page],
    ),
  );
  if (id)
    return (
      <Detail
        id={id}
        moduleId={moduleId}
        back={() => {
          open(undefined);
          retry();
        }}
      />
    );
  if (editing)
    return (
      <CloseForm
        {...props}
        back={() => edit(false)}
        done={(target) => {
          turn(1);
          edit(false);
          open(target);
        }}
      />
    );
  if (failed) return <LoadFailure retry={retry} />;
  if (loading || !data) return <Skeleton active />;
  return (
    <Flex vertical gap="middle" data-testid="studio-archive-list">
      <div className={styles.line}>
        <Button
          icon={<ReloadOutlined />}
          aria-label={s('refresh')}
          onClick={retry}
        />
        {canManageStudio && (
          <Button
            type="primary"
            data-testid="studio-archive-add"
            icon={<PlusOutlined />}
            onClick={() => edit(true)}
          >
            {t('closing')}
          </Button>
        )}
      </div>
      {!data.items.length && <Empty description={t('archiveEmpty')} />}
      {data.items.map((item, i) => (
        <Card key={item.id} size="small">
          <div className={styles.line}>
            <Flex vertical gap={4} className={styles.wrap}>
              <Typography.Text strong>
                {item.month} · {item.reportName}
              </Typography.Text>
              <Typography.Text type="secondary">
                v{item.version} · {new Date(item.createdAt).toLocaleString()}
              </Typography.Text>
            </Flex>
            <Flex align="center" gap="small" wrap>
              <Typography.Text strong>
                {amountText(item.total.value)}
              </Typography.Text>
              <Button
                data-testid={'studio-archive-open-' + i}
                onClick={() => open(item.id)}
              >
                {t('view')}
              </Button>
            </Flex>
          </div>
        </Card>
      ))}
      <Pagination
        hideOnSinglePage
        current={page}
        total={data.total}
        pageSize={10}
        showSizeChanger={false}
        onChange={turn}
      />
    </Flex>
  );
}
export function MonthClose(props: Props) {
  const { canManageStudio, canExportStudio, canArchiveStudio } = useAccess();
  const [shown, show] = useState(false);
  const t = useDeliveryText();
  if (
    !canExportStudio ||
    !canArchiveStudio ||
    (!canManageStudio && props.module.definition.scope !== 'all')
  )
    return null;
  return (
    <div>
      <Button
        icon={<CalendarOutlined />}
        data-testid="studio-archives"
        onClick={() => show(true)}
      >
        {t('history')}
      </Button>
      {shown && (
        <Drawer
          open
          size={820}
          title={t('history') + ' · ' + props.module.definition.name}
          onClose={() => show(false)}
        >
          <Library {...props} />
        </Drawer>
      )}
    </div>
  );
}
