import { DownloadOutlined } from '@ant-design/icons';
import type {
  PivotCell,
  PivotInput,
  PivotResult,
  PivotSelection,
  PivotValue,
  StudioCatalog,
  StudioModule,
  StudioRecord,
} from '@opencore/sdk';
import { useAccess } from '@umijs/max';
import {
  Button,
  Card,
  Drawer,
  Empty,
  Flex,
  Segmented,
  Spin,
  Table,
  Tag,
  Typography,
  message,
  theme,
} from 'antd';
import { type CSSProperties, useCallback, useState } from 'react';
import { downloadBase64File } from '../shared/downloadBase64File';
import { Detail, display } from './RecordDialogs';
import { studio, token } from './client';
import { useExtensionText } from './extension-text';
import { useStudioText } from './messages';
import { amountText, chartScale } from './pivot-state';
import { LoadFailure, useResource } from './resource';
import styles from './Extensions.less';

type Props = {
  module: StudioModule;
  catalog: StudioCatalog;
  input: PivotInput;
};
type ResultProps = {
  matrix: PivotResult;
  label: (value: PivotValue) => string;
  drill: (selection: PivotSelection) => void;
};

export function Matrix({
  matrix,
  label,
  heading,
  drill,
}: Omit<ResultProps, 'drill'> & {
  drill?: ResultProps['drill'];
  heading: string;
}) {
  const { t } = useExtensionText();
  const { token: colors } = theme.useToken();
  const button = (cell: PivotCell, selection: PivotSelection, id: string) =>
    cell.count && drill ? (
      <Button
        type="link"
        style={{
          color: colors.colorLink,
          fontWeight: id.includes('total') ? 600 : 400,
        }}
        aria-label={[
          t('drill'),
          selection.row === undefined ? t('total') : label(selection.row),
          selection.column === undefined ? '' : label(selection.column),
          amountText(cell.value),
        ].join(' ')}
        data-testid={'studio-pivot-cell-' + id}
        title={
          t('count') +
          ' ' +
          cell.count +
          ' · ' +
          t('samples') +
          ' ' +
          cell.samples
        }
        onClick={() => drill(selection)}
      >
        {amountText(cell.value)}
      </Button>
    ) : (
      amountText(cell.value)
    );
  return (
    <Table<PivotResult['rows'][number]>
      className={styles.table}
      size="small"
      rowKey={(r) => JSON.stringify(r.label)}
      data-testid={drill ? 'studio-pivot-table' : 'studio-archive-matrix'}
      dataSource={matrix.rows}
      pagination={{
        pageSize: 12,
        hideOnSinglePage: true,
        showSizeChanger: false,
      }}
      scroll={{ x: 154 + 142 * (1 + matrix.columns.length) }}
      tableLayout="fixed"
      columns={[
        {
          title: heading,
          key: 'row',
          width: 154,
          render: (_, r) => <b>{label(r.label)}</b>,
        },
        ...matrix.columns.map((c, i) => ({
          title: label(c.label),
          key: 'c' + i,
          width: 142,
          align: 'right' as const,
          render: (_: unknown, r: PivotResult['rows'][number], index: number) =>
            button(
              r.cells[i],
              { row: r.label, column: c.label },
              index + '-' + i,
            ),
        })),
        {
          title: t('total'),
          key: 'sum',
          align: 'right',
          width: 142,
          render: (_, r, index) =>
            button(r.total, { row: r.label }, index + '-total'),
        },
      ]}
      summary={() => (
        <Table.Summary.Row>
          <Table.Summary.Cell index={0}>
            <b>{t('total')}</b>
          </Table.Summary.Cell>
          {matrix.columns.map((c, i) => (
            <Table.Summary.Cell
              align="right"
              index={i + 1}
              key={JSON.stringify(c.label)}
            >
              {button(c.total, { column: c.label }, 'total-' + i)}
            </Table.Summary.Cell>
          ))}
          <Table.Summary.Cell index={matrix.columns.length + 1} align="right">
            {button(matrix.total, {}, 'total-total')}
          </Table.Summary.Cell>
        </Table.Summary.Row>
      )}
    />
  );
}
function Bars({ matrix, label, drill }: ResultProps) {
  const { token: c } = theme.useToken(),
    { t } = useExtensionText();
  const scale = chartScale(matrix.rows.map((r) => r.total.value));
  return (
    <Flex vertical gap="small">
      <Typography.Text type="secondary">{t('chartTitle')}</Typography.Text>
      <div
        className={styles.bars}
        data-testid="studio-pivot-bars"
        style={{ '--ext-hover': c.colorFillQuaternary } as CSSProperties}
      >
        {matrix.rows.map((r, i) => (
          <button
            type="button"
            key={JSON.stringify(r.label)}
            onClick={() => drill({ row: r.label })}
          >
            <span>{label(r.label)}</span>
            <span
              className={styles.track}
              style={{ background: c.colorFillTertiary }}
            >
              <i
                style={{
                  left: scale[i].left + '%',
                  width: scale[i].width + '%',
                  background: scale[i].negative ? c.colorError : c.colorPrimary,
                }}
              />
            </span>
            <span>{amountText(r.total.value)}</span>
          </button>
        ))}
      </div>
    </Flex>
  );
}
function Drill({
  module,
  catalog,
  input,
  label,
  selection,
  onClose,
}: Props &
  Pick<ResultProps, 'label'> & {
    selection: PivotSelection;
    onClose: () => void;
  }) {
  const { t } = useExtensionText(),
    s = useStudioText();
  const [page, turn] = useState(1),
    [detail, show] = useState<string>();
  const pageSize = 10;
  const { data, loading, failed, retry } = useResource(
    useCallback(
      () =>
        studio.pivotDrill(token(), module.id, {
          ...input,
          selection,
          page,
          pageSize,
        }),
      [module.id, input, selection, page],
    ),
  );
  const values = [selection.row, selection.column].filter(
    (v): v is PivotValue => v !== undefined,
  );
  const title = values.length ? values.map(label).join(' / ') : t('total');
  const fields = module.definition.fields;
  const keys = [
    ...new Set([
      fields[0].key,
      input.report.field,
      input.report.row.field,
      input.report.column?.field,
    ]),
  ];
  const cols = keys.flatMap((key) => fields.filter((f) => f.key === key));
  return (
    <Drawer
      open
      title={t('drill') + ' · ' + title}
      size={740}
      onClose={onClose}
    >
      {failed ? (
        <LoadFailure retry={retry} />
      ) : (
        <Flex vertical gap="middle" data-testid="studio-pivot-drill">
          <Typography.Text strong>
            {s('records')} · {data?.total ?? '…'}
          </Typography.Text>
          <Table<StudioRecord>
            rowKey="id"
            size="small"
            loading={loading}
            dataSource={data?.items ?? []}
            tableLayout="fixed"
            scroll={{ x: cols.length * 154 + 100 }}
            pagination={{
              current: page,
              pageSize,
              showSizeChanger: false,
              hideOnSinglePage: true,
              total: data?.total ?? 0,
              onChange: turn,
            }}
            columns={[
              ...cols.map((field, i) => ({
                title: field.label,
                key: field.key,
                width: 154,
                ellipsis: true,
                render: (_: unknown, r: StudioRecord) =>
                  i ? (
                    display(r.values[field.key], s)
                  ) : (
                    <Button
                      type="link"
                      data-testid="studio-drill-detail"
                      style={{ padding: 0, maxWidth: '100%' }}
                      onClick={() => show(r.id)}
                    >
                      <Typography.Text ellipsis style={{ color: 'inherit' }}>
                        {display(r.values[field.key], s)}
                      </Typography.Text>
                    </Button>
                  ),
              })),
              {
                title: s('status'),
                key: 'status',
                width: 100,
                render: (_, r) => <Tag>{s(r.status)}</Tag>,
              },
            ]}
          />
          {detail && (
            <Detail
              module={module}
              catalog={catalog}
              id={detail}
              onClose={() => show(undefined)}
            />
          )}
        </Flex>
      )}
    </Drawer>
  );
}
export function Analysis(props: Props) {
  const { module, input } = props;
  const { t } = useExtensionText(),
    s = useStudioText();
  const { canExportStudio } = useAccess();
  const [selection, drill] = useState<PivotSelection>();
  const [view, switchView] = useState<'table' | 'chart'>('table'),
    [busy, save] = useState(false);
  const { data, failed, retry } = useResource(
    useCallback(
      () => studio.pivot(token(), module.id, input),
      [module.id, input],
    ),
  );
  const label = (v: PivotValue) =>
    v === null ? t('blank') : String(display(v, s));
  const { report } = input;
  const field = (key?: string) =>
    module.definition.fields.find((f) => f.key === key)?.label;
  const metric = t(
    report.metric === 'min'
      ? 'minValue'
      : report.metric === 'max'
        ? 'maxValue'
        : report.metric,
  );
  const heading = [field(report.row.field), field(report.column?.field)]
    .filter(Boolean)
    .join(' / ');
  async function download() {
    if (busy) return;
    save(true);
    try {
      const result = await studio.pivotExport(token(), module.id, input);
      downloadBase64File(
        result.fileName,
        result.contentBase64,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
    } catch {
      message.error(s('loadError'));
    } finally {
      save(false);
    }
  }
  if (failed) return <LoadFailure retry={retry} />;
  if (!data) return <Spin />;
  if (!data.rows.length)
    return <Empty description={t('noRows')} data-testid="studio-pivot-empty" />;
  return (
    <Flex vertical gap="middle" data-testid="studio-pivot-result">
      <div className={styles.line}>
        <Typography.Text strong className={styles.wrap}>
          {report.name}
        </Typography.Text>
        <Flex gap="small" wrap>
          <Segmented
            data-testid="studio-pivot-view"
            options={(['table', 'chart'] as const).map((value) => ({
              value,
              label: t(value),
            }))}
            value={view}
            onChange={switchView}
          />
          {canExportStudio && (
            <Button
              icon={<DownloadOutlined />}
              data-testid="studio-pivot-export"
              loading={busy}
              onClick={download}
            >
              {t('export')}
            </Button>
          )}
        </Flex>
      </div>
      <Card size="small">
        <div className={styles.stats}>
          <div>
            <Typography.Text type="secondary">{t('count')}</Typography.Text>
            <Typography.Title
              level={4}
              style={{ margin: 0 }}
              data-testid="studio-pivot-count"
            >
              {data.total.count}
            </Typography.Title>
          </div>
          {report.metric !== 'count' && (
            <>
              <div>
                <Typography.Text type="secondary">
                  {t('samples')}
                </Typography.Text>
                <Typography.Title level={4} style={{ margin: 0 }}>
                  {data.total.samples}
                </Typography.Title>
              </div>
              <div>
                <Typography.Text type="secondary">
                  {field(report.field)} · {metric}
                </Typography.Text>
                <Typography.Title
                  level={4}
                  style={{ margin: 0 }}
                  data-testid="studio-pivot-total"
                >
                  {amountText(data.total.value)}
                </Typography.Title>
              </div>
            </>
          )}
        </div>
      </Card>
      {view === 'chart' ? (
        <Bars matrix={data} label={label} drill={drill} />
      ) : (
        <Matrix matrix={data} label={label} drill={drill} heading={heading} />
      )}
      <Typography.Text type="secondary">{t('live')}</Typography.Text>
      {selection && (
        <Drill
          {...props}
          label={label}
          selection={selection}
          onClose={() => drill(undefined)}
        />
      )}
    </Flex>
  );
}
