import {
  DeleteOutlined,
  PlayCircleOutlined,
  SaveOutlined,
} from '@ant-design/icons';
import type {
  PivotDimension,
  PivotInput,
  PivotReport,
  StudioModule,
  StudioCatalog,
  StudioField,
  StudioQuery,
} from '@opencore/sdk';
import { useAccess } from '@umijs/max';
import {
  Alert,
  Button,
  Divider,
  Drawer,
  Empty,
  Flex,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Tag,
  Typography,
  message,
} from 'antd';
import { useState } from 'react';
import { MonthClose } from './MonthClose';
import { Analysis } from './PivotResult';
import { studio, token } from './client';
import { useExtensionText } from './extension-text';
import { useStudioText } from './messages';
import {
  changeCompanyView,
  defaultPivot,
  groupField,
  makePivotInput,
} from './pivot-state';
import styles from './Extensions.less';

type Props = {
  module: StudioModule;
  catalog: StudioCatalog;
  query: StudioQuery;
  onClose: () => void;
  onSaved: () => void;
};
const options = (fields: StudioField[]) =>
  fields.map((f) => ({ value: f.key, label: f.label }));
function Group({
  value,
  fields,
  label,
  set,
}: {
  value?: PivotDimension;
  fields: StudioField[];
  label: 'row' | 'column';
  set: (value?: PivotDimension) => void;
}) {
  const { t } = useExtensionText();
  const field = fields.find((f) => f.key === value?.field);
  return (
    <Form.Item label={t(label)} required={label === 'row'}>
      <Flex vertical gap="small">
        <Select
          allowClear={label === 'column'}
          aria-label={t(label)}
          value={value?.field}
          data-testid={'studio-pivot-' + label}
          placeholder={t('noColumns')}
          options={options(fields.filter((f) => f.kind !== 'textarea'))}
          onChange={(key) => {
            const target = fields.find((f) => f.key === key);
            set(target ? groupField(target) : undefined);
          }}
        />
        {field?.kind === 'date' && (
          <Select
            aria-label={t(label) + ' ' + t('period')}
            data-testid={'studio-pivot-' + label + '-period'}
            value={value?.period ?? 'day'}
            options={(['day', 'month', 'quarter', 'year'] as const).map(
              (p) => ({ label: t(p), value: p }),
            )}
            onChange={(period) => set({ field: field.key, period })}
          />
        )}
      </Flex>
    </Form.Item>
  );
}
function PivotEditor({
  module,
  catalog,
  query,
  onSaved,
  initial,
}: Props & { initial: PivotReport }) {
  const { t, describe } = useExtensionText(),
    s = useStudioText();
  const { canManageStudio, canInstallStudio } = useAccess();
  const manage = canManageStudio && (!module.extension || canInstallStudio);
  const { fields } = module.definition;
  const numbers = fields.filter((f) => f.kind === 'number'),
    dates = fields.filter((f) => f.kind === 'date');
  const [report, edit] = useState(module.pivots?.[0] ?? initial);
  const [range, changeRange] = useState<PivotInput['date']>();
  const [input, generate] = useState<PivotInput | undefined>(() =>
    makePivotInput(module, query, report),
  );
  const [error, warn] = useState(''),
    [busy, save] = useState(false);
  const [name, changeName] = useState<string>();
  const [saveError, showSaveError] = useState('');
  const existing = module.pivots?.find((p) => p === report);
  const local =
    existing && module.features?.pivots.some((p) => p.name === existing.name);
  function change(patch: Partial<PivotReport>) {
    edit({ ...report, ...patch, name: initial.name });
    warn('');
    generate(undefined);
  }
  function filter(next: PivotInput['date']) {
    changeRange(next);
    warn('');
    generate(undefined);
  }
  function run(target = report) {
    try {
      generate(makePivotInput(module, query, target, range));
      warn('');
    } catch (e) {
      warn(describe(e, s('loadError')));
      generate(undefined);
    }
  }
  async function publish(remove: boolean) {
    if (busy || !manage || module.draft) return;
    save(true);
    showSaveError('');
    warn('');
    try {
      const features = changeCompanyView(
        module,
        { ...report, name: remove ? report.name : (name?.trim() ?? '') },
        remove,
      );
      await studio.setFeatures(token(), module.id, {
        revision: module.revision,
        features,
      });
      message.success(t('savedSettings'));
      onSaved();
    } catch (e) {
      (remove ? warn : showSaveError)(describe(e, t('checkFailure')));
    } finally {
      save(false);
    }
  }
  const onSave = () => publish(false);
  return (
    <Flex vertical gap="middle">
      <MonthClose module={module} report={report} query={query} range={range} />
      <Typography.Text type="secondary">{t('pivotHint')}</Typography.Text>
      {(query.search || query.field || query.assigned || query.status) && (
        <Flex wrap gap={4} className={styles.wrap}>
          {query.search && (
            <Tag className={styles.wrap}>
              {s('search')} · {query.search}
            </Tag>
          )}
          {query.field && (
            <Tag className={styles.wrap}>
              {fields.find((f) => f.key === query.field)?.label} · {query.value}
            </Tag>
          )}
          {query.assigned && <Tag>{s('assigned')}</Tag>}
          {query.status && <Tag>{s(query.status)}</Tag>}
        </Flex>
      )}
      <Form layout="vertical" disabled={busy}>
        <Flex vertical gap="middle">
          <div className={styles.pivotGrid}>
            <Form.Item label={t('companyViews')}>
              <Select
                aria-label={t('companyViews')}
                data-testid="studio-pivot-preset"
                value={existing?.name ?? ''}
                options={[
                  { value: '', label: t('defaultReport') },
                  ...(module.pivots ?? []).map((p) => ({
                    label: p.name,
                    value: p.name,
                  })),
                ]}
                onChange={(value) => {
                  const next =
                    module.pivots?.find((p) => p.name === value) ?? initial;
                  edit(next);
                  run(next);
                }}
              />
            </Form.Item>
            <Group
              fields={fields}
              label="row"
              value={report.row}
              set={(row) => row && change({ row })}
            />
            <Group
              fields={fields}
              label="column"
              value={report.column}
              set={(column) => change({ column })}
            />
            <Form.Item label={t('metric')} required>
              <Select
                aria-label={t('metric')}
                data-testid="studio-pivot-metric"
                value={report.metric}
                options={(['count', 'sum', 'avg', 'min', 'max'] as const).map(
                  (metric) => ({
                    value: metric,
                    label: t(
                      metric === 'min'
                        ? 'minValue'
                        : metric === 'max'
                          ? 'maxValue'
                          : metric,
                    ),
                    disabled: metric !== 'count' && !numbers.length,
                  }),
                )}
                onChange={(metric) =>
                  change({
                    metric,
                    field:
                      metric === 'count'
                        ? undefined
                        : (report.field ?? numbers[0]?.key),
                  })
                }
              />
            </Form.Item>
            {report.metric !== 'count' && (
              <Form.Item label={t('value')} required>
                <Select
                  aria-label={t('value')}
                  data-testid="studio-pivot-measure"
                  value={report.field}
                  options={options(numbers)}
                  onChange={(field) => change({ field })}
                />
              </Form.Item>
            )}
            {dates.length > 0 && (
              <>
                <Form.Item label={t('date')}>
                  <Select
                    aria-label={t('date')}
                    value={range?.field}
                    data-testid="studio-pivot-date"
                    allowClear
                    placeholder={t('date')}
                    options={options(dates)}
                    onChange={(field) =>
                      filter(
                        field
                          ? {
                              field,
                              from: range?.from ?? '',
                              to: range?.to ?? '',
                            }
                          : undefined,
                      )
                    }
                  />
                </Form.Item>
                {range &&
                  (['from', 'to'] as const).map((key) => (
                    <Form.Item
                      key={key}
                      label={t(key === 'from' ? 'fromDate' : 'toDate')}
                      required
                    >
                      <Input
                        type="date"
                        aria-label={t(key === 'from' ? 'fromDate' : 'toDate')}
                        value={range[key]}
                        data-testid={'studio-pivot-' + key}
                        onChange={(e) =>
                          filter({ ...range, [key]: e.target.value })
                        }
                      />
                    </Form.Item>
                  ))}
              </>
            )}
          </div>
          <Flex align="center" wrap gap="small">
            <Button
              type="primary"
              data-testid="studio-pivot-run"
              icon={<PlayCircleOutlined />}
              onClick={() => run()}
            >
              {s('run')}
            </Button>
            {manage && (
              <>
                <Button
                  icon={<SaveOutlined />}
                  title={module.draft ? t('draftFirst') : t('saveReport')}
                  disabled={!input || !!module.draft}
                  data-testid="studio-pivot-save"
                  onClick={() => {
                    changeName('');
                    showSaveError('');
                  }}
                >
                  {t('saveReport')}
                </Button>
                {local && (
                  <Popconfirm
                    title={t('removeConfirm')}
                    okText={s('confirm')}
                    cancelText={s('cancel')}
                    onConfirm={() => publish(true)}
                  >
                    <Button
                      danger
                      disabled={!!module.draft}
                      loading={busy}
                      icon={<DeleteOutlined />}
                      data-testid="studio-pivot-remove"
                    >
                      {t('deleteReport')}
                    </Button>
                  </Popconfirm>
                )}
              </>
            )}
          </Flex>
        </Flex>
      </Form>
      {error && <Alert showIcon type="error" title={error} />}
      {input ? (
        <>
          <Divider style={{ margin: 0 }} />
          <Analysis
            key={JSON.stringify(input)}
            input={input}
            module={module}
            catalog={catalog}
          />
        </>
      ) : (
        !error && (
          <Typography.Text type="secondary">{t('stale')}</Typography.Text>
        )
      )}
      {name !== undefined && (
        <Modal
          open
          title={t('saveReport')}
          onCancel={() => changeName(undefined)}
          keyboard={!busy}
          closable={!busy}
          mask={{ closable: !busy }}
          footer={
            <Flex gap="small" wrap justify="end">
              <Button onClick={() => changeName(undefined)} disabled={busy}>
                {s('cancel')}
              </Button>
              <Button
                type="primary"
                disabled={!name.trim()}
                loading={busy}
                data-testid="studio-pivot-publish"
                onClick={onSave}
              >
                {t('save')}
              </Button>
            </Flex>
          }
        >
          <Flex vertical gap="middle">
            <Typography.Text>{t('saveReportHint')}</Typography.Text>
            <Input
              aria-label={t('name')}
              placeholder={t('name')}
              value={name}
              onChange={(e) => {
                changeName(e.target.value);
                showSaveError('');
              }}
              data-testid="studio-pivot-name"
              maxLength={80}
            />
            {!!saveError && <Alert type="error" showIcon title={saveError} />}
          </Flex>
        </Modal>
      )}
    </Flex>
  );
}
export function Pivot(props: Props) {
  const { t } = useExtensionText();
  const { module, onClose } = props;
  const initial = defaultPivot(module.definition.fields, t('defaultReport'));
  return (
    <Drawer
      open
      size={960}
      title={t('pivot') + ' · ' + module.definition.name}
      onClose={onClose}
    >
      {initial ? (
        <PivotEditor {...props} initial={initial} />
      ) : (
        <Empty description={t('noDimensions')} />
      )}
    </Drawer>
  );
}
