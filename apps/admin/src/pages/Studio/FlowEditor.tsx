import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import {
  boundWorkflow,
  parseFeatures,
  type ReviewStage,
  type StudioCondition,
  type StudioCatalog,
  type StudioModule,
  type StudioField,
} from '@opencore/sdk';
import {
  Alert,
  Button,
  Drawer,
  Flex,
  Form,
  Input,
  InputNumber,
  Radio,
  Select,
  Spin,
  Tag,
  Typography,
  message,
  theme,
} from 'antd';
import { type CSSProperties, useCallback, useRef, useState } from 'react';
import { MoveButtons } from './DesignerFields';
import { ConditionValue } from './DesignerRules';
import { TrialPanel } from './TrialPanel';
import { studio, token } from './client';
import { useDesignText } from './design-messages';
import { reorder, replace } from './design-schema';
import { reviewCandidates } from './extension-state';
import { useExtensionText } from './extension-text';
import { useStudioText } from './messages';
import { LoadFailure, useResource } from './resource';
import styles from './Extensions.less';

type Props = {
  module: StudioModule;
  catalog: StudioCatalog;
  onClose: () => void;
  onSaved: () => void;
};
const newStage = (): ReviewStage => ({
  name: '',
  mode: 'sequential',
  reviewers: [],
});
const newCondition = (key: string): StudioCondition => ({
  field: key,
  op: 'eq',
  value: '',
});

function Conditions({
  i,
  fields,
  when,
  change,
}: {
  i: number;
  fields: StudioField[];
  when: ReviewStage['when'];
  change: (value: ReviewStage['when']) => void;
}) {
  const { t } = useExtensionText(),
    d = useDesignText();
  const conditions = when?.conditions ?? [];
  function update(list: StudioCondition[]) {
    if (when) change(list.length ? { ...when, conditions: list } : undefined);
  }
  return (
    <>
      <Flex align="center" gap="small" wrap>
        <Typography.Text>{t('condition')}</Typography.Text>
        <Select<'always' | 'all' | 'any'>
          style={{ minWidth: 175 }}
          aria-label={t('condition')}
          value={when?.match ?? 'always'}
          data-testid={'studio-flow-trigger-' + i}
          options={(['always', 'all', 'any'] as const).map((value) => ({
            value,
            label: t(
              value === 'always'
                ? value
                : value === 'all'
                  ? 'whenAll'
                  : 'whenAny',
            ),
          }))}
          onChange={(match) =>
            change(
              match === 'always'
                ? undefined
                : {
                    match,
                    conditions: conditions.length
                      ? conditions
                      : [newCondition(fields[0].key)],
                  },
            )
          }
        />
        {when && (
          <Button
            type="link"
            data-testid={'studio-flow-add-condition-' + i}
            icon={<PlusOutlined />}
            disabled={conditions.length >= 6}
            onClick={() => update([...conditions, newCondition(fields[0].key)])}
          >
            {t('addCondition')}
          </Button>
        )}
      </Flex>
      {conditions.map((condition, j) => {
        const field = fields.find((f) => f.key === condition.field);
        if (!field)
          return (
            <Alert
              key={condition.field}
              type="error"
              title={t('checkFailure')}
            />
          );
        const operators =
          field.kind === 'number'
            ? (['eq', 'gt', 'gte', 'lt', 'lte'] as const)
            : (['eq'] as const);
        const id = i + '-' + j;
        const set = (next: StudioCondition) =>
          update(replace(conditions, j, next));
        return (
          <div className={styles.condition} key={id + '-' + field.key}>
            <Select
              value={field.key}
              data-testid={'studio-flow-field-' + id}
              aria-label={d('condition')}
              options={fields.map((f) => ({ value: f.key, label: f.label }))}
              onChange={(key) => set(newCondition(key))}
            />
            <Select
              value={condition.op}
              data-testid={'studio-flow-op-' + id}
              aria-label={d('operator')}
              options={operators.map((op) => ({ value: op, label: t(op) }))}
              onChange={(op) => set({ ...condition, op })}
            />
            <ConditionValue
              field={field}
              value={condition.value}
              testId={'studio-flow-value-' + id}
              onChange={(value) => set({ ...condition, value })}
            />
            <Button
              type="text"
              danger
              icon={<DeleteOutlined />}
              aria-label={t('remove') + ' ' + t('condition') + ' ' + (j + 1)}
              onClick={() => update(conditions.filter((_, n) => n !== j))}
            />
          </div>
        );
      })}
    </>
  );
}

function Stages({
  catalog,
  module,
  original,
  onClose,
  onSaved,
}: Props & { original: ReviewStage[] }) {
  const { t, describe } = useExtensionText(),
    s = useStudioText();
  const { token: colors } = theme.useToken();
  const local = module.features?.workflow?.stages;
  const source = local ?? original;
  const nextId = useRef(Math.max(1, source.length));
  const [stages, edit] = useState(() =>
    (source.length ? source : [newStage()]).map((stage, id) => ({ stage, id })),
  );
  const [custom, setCustom] = useState(!!local);
  const [error, warn] = useState('');
  const [busy, save] = useState(false);
  const { fields, readRoles } = module.definition;
  const members = reviewCandidates(catalog, readRoles);
  const change = (value: typeof stages) => {
    edit(value);
    warn('');
  };
  const name = (id: string) =>
    catalog.people.find((p) => p.id === id)?.name ?? id;
  const candidate = {
    pivots: module.features?.pivots ?? [],
    ...(custom && { workflow: { stages: stages.map((s) => s.stage) } }),
  };
  const publish = async () => {
    if (busy) return;
    if (
      custom &&
      (!stages.length || stages.some(({ stage }) => !stage.reviewers.length))
    )
      return warn(t('chooseMembers'));
    if (
      custom &&
      stages.some(({ stage }) =>
        stage.reviewers.some((id) => !members.some((m) => m.id === id)),
      )
    )
      return warn(t('availableMembers'));
    save(true);
    warn('');
    try {
      const features = parseFeatures(candidate, fields);
      await studio.setFeatures(token(), module.id, {
        revision: module.revision,
        features,
      });
      message.success(t('savedSettings'));
      onSaved();
    } catch (e) {
      warn(describe(e, t('checkFailure')));
    } finally {
      save(false);
    }
  };
  return (
    <Drawer
      open
      title={t('flow') + ' · ' + module.definition.name}
      onClose={onClose}
      size={740}
      keyboard={!busy}
      closable={!busy}
      mask={{ closable: !busy }}
      footer={
        <Flex vertical gap="small">
          {!!error && <Alert showIcon type="error" title={error} />}
          <div className={styles.line}>
            <Typography.Text type="secondary">{t('saveHelp')}</Typography.Text>
            <Flex wrap gap="small">
              <TrialPanel
                catalog={catalog}
                module={module}
                features={candidate}
                disabled={busy}
              />
              <Button disabled={busy} onClick={onClose}>
                {s('cancel')}
              </Button>
              <Button
                type="primary"
                data-testid="studio-flow-save"
                disabled={!custom && !local}
                loading={busy}
                onClick={publish}
              >
                {t('save')}
              </Button>
            </Flex>
          </div>
        </Flex>
      }
    >
      <Form layout="vertical" disabled={busy} component={false}>
        <Flex vertical gap="middle">
          <Radio.Group
            data-testid="studio-flow-source"
            optionType="button"
            buttonStyle="solid"
            value={custom ? 'custom' : 'default'}
            onChange={(e) => {
              setCustom(e.target.value === 'custom');
              warn('');
            }}
            options={[
              { value: 'default', label: t('inherit') },
              { value: 'custom', label: t('local') },
            ]}
          />
          <Typography.Text type="secondary">
            {t(
              custom
                ? 'replaceHint'
                : module.extension
                  ? 'inheritPlugin'
                  : 'inheritClassic',
            )}
          </Typography.Text>
          {!custom ? (
            <Flex vertical gap="middle">
              {original.map((stage, i) => (
                <Flex
                  key={stage.name}
                  align="center"
                  wrap
                  gap="small"
                  className={styles.wrap}
                >
                  <b>
                    {i + 1} · {stage.name}
                  </b>
                  <Tag color="blue">
                    {t(stage.mode)} {stage.required}
                  </Tag>
                  <span>{stage.reviewers.map(name).join(' / ')}</span>
                  {stage.when && (
                    <Typography.Text type="secondary">
                      {t(stage.when.match === 'all' ? 'whenAll' : 'whenAny')} ·{' '}
                      {stage.when.conditions
                        .map((c) =>
                          [
                            fields.find((f) => f.key === c.field)?.label,
                            t(c.op),
                            String(c.value),
                          ].join(' '),
                        )
                        .join(' / ')}
                    </Typography.Text>
                  )}
                </Flex>
              ))}
            </Flex>
          ) : (
            <>
              <div
                className={styles.flow}
                style={
                  {
                    '--ext-border': colors.colorBorderSecondary,
                    '--ext-bg': colors.colorBgContainer,
                  } as CSSProperties
                }
              >
                {stages.map(({ stage, id }, i) => {
                  function set(patch: Partial<ReviewStage>) {
                    change(
                      replace(stages, i, { stage: { ...stage, ...patch }, id }),
                    );
                  }
                  return (
                    <section
                      key={id}
                      className={styles.stage}
                      data-testid={'studio-flow-stage-' + i}
                    >
                      <div className={styles.line}>
                        <Flex
                          align="center"
                          gap="small"
                          style={{ flex: '1 1 200px' }}
                        >
                          <span
                            className={styles.stageNumber}
                            style={{
                              background: colors.colorPrimaryBg,
                              color: colors.colorPrimary,
                              flexShrink: 0,
                            }}
                          >
                            {i + 1}
                          </span>
                          <Input
                            placeholder={t('node')}
                            value={stage.name}
                            aria-label={t('node')}
                            onChange={(e) => set({ name: e.target.value })}
                            maxLength={80}
                            data-testid={'studio-flow-name-' + i}
                          />
                        </Flex>
                        <MoveButtons
                          name={stage.name || String(i + 1)}
                          testId="flow"
                          index={i}
                          count={stages.length}
                          move={(to) => change(reorder(stages, i, to))}
                          remove={() =>
                            change(stages.filter((x) => x.id !== id))
                          }
                        />
                      </div>
                      <div className={styles.fieldGrid}>
                        <Form.Item label={t('mode')} required>
                          <Select
                            aria-label={t('mode')}
                            data-testid={'studio-flow-mode-' + i}
                            value={stage.mode}
                            options={(
                              ['sequential', 'all', 'any', 'quorum'] as const
                            ).map((mode) => ({ label: t(mode), value: mode }))}
                            onChange={(mode) =>
                              set({
                                mode,
                                required:
                                  mode === 'quorum'
                                    ? Math.max(
                                        1,
                                        Math.min(2, stage.reviewers.length),
                                      )
                                    : undefined,
                              })
                            }
                          />
                        </Form.Item>
                        <Form.Item label={t('member')} required>
                          <Select
                            aria-label={t('member')}
                            data-testid={'studio-flow-members-' + i}
                            mode="multiple"
                            allowClear
                            maxCount={12}
                            showSearch={{ optionFilterProp: 'label' }}
                            value={stage.reviewers}
                            options={members.map((m) => ({
                              value: m.id,
                              label: m.name,
                            }))}
                            onChange={(reviewers) =>
                              set({
                                reviewers,
                                required:
                                  stage.mode === 'quorum'
                                    ? Math.max(
                                        1,
                                        Math.min(
                                          stage.required ?? 1,
                                          reviewers.length,
                                        ),
                                      )
                                    : undefined,
                              })
                            }
                          />
                        </Form.Item>
                        {stage.mode === 'quorum' && (
                          <Form.Item label={t('required')} required>
                            <InputNumber
                              aria-label={t('required')}
                              data-testid={'studio-flow-required-' + i}
                              style={{ width: '100%' }}
                              value={stage.required}
                              min={1}
                              max={Math.max(1, stage.reviewers.length)}
                              precision={0}
                              onChange={(n) =>
                                set({ required: n ?? undefined })
                              }
                            />
                          </Form.Item>
                        )}
                      </div>
                      {stage.mode === 'sequential' && (
                        <Typography.Text type="secondary">
                          {t('reviewersHint')}
                        </Typography.Text>
                      )}
                      <Conditions
                        i={i}
                        fields={fields}
                        when={stage.when}
                        change={(when) => set({ when })}
                      />
                    </section>
                  );
                })}
              </div>
              <Button
                type="dashed"
                icon={<PlusOutlined />}
                disabled={stages.length >= 12}
                data-testid="studio-flow-add"
                onClick={() =>
                  change([
                    ...stages,
                    { stage: newStage(), id: nextId.current++ },
                  ])
                }
              >
                {t('addStage')}
              </Button>
              <Typography.Text type="secondary">
                {t('bindingsHint')} {t('declineHint')}
              </Typography.Text>
            </>
          )}
        </Flex>
      </Form>
    </Drawer>
  );
}

export function FlowEditor(props: Props) {
  const { module: m } = props;
  const { t } = useExtensionText();
  const { data, failed, retry } = useResource(
    useCallback(async (): Promise<ReviewStage[]> => {
      if (m.extension) {
        const item = (await studio.extensions(token())).items.find(
          (it) => it.moduleId === m.id,
        );
        if (!item || item.revision !== m.revision)
          throw Error('Refresh the catalog');
        return boundWorkflow(item)?.stages ?? [];
      }
      return m.definition.steps.map((s) => ({
        name: s.name,
        mode: 'sequential',
        reviewers: [s.approverId],
        ...(s.condition && {
          when: { match: 'all', conditions: [s.condition] },
        }),
      }));
    }, [m]),
  );
  if (data) return <Stages {...props} original={data} />;
  return (
    <Drawer open title={t('flow')} onClose={props.onClose}>
      {failed ? <LoadFailure retry={retry} /> : <Spin />}
    </Drawer>
  );
}
