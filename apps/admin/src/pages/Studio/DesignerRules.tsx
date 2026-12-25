import { PlusOutlined } from '@ant-design/icons';
import type {
  StudioCatalog,
  StudioField,
  StudioStep,
  StudioValue,
} from '@opencore/sdk';
import { Alert, Button, Form, Input, InputNumber, Radio, Select } from 'antd';
import { useMemo } from 'react';
import styles from './Designer.less';
import { MoveButtons, type EditorProps } from './DesignerFields';
import { useDesignText } from './design-messages';
import { reorder, replace, type Row } from './design-schema';

type CatalogProps = EditorProps & { catalog: StudioCatalog };

function fieldOption(f: Row<StudioField>) {
  return { value: f.uid, label: f.label.trim() || f.key };
}

export function ConditionValue({
  field,
  value,
  onChange,
  testId,
}: {
  field: StudioField;
  value: StudioValue;
  onChange: (value: StudioValue) => void;
  testId: string;
}) {
  const t = useDesignText();
  const common = { 'aria-label': t('value'), 'data-testid': testId };
  if (field.kind === 'number')
    return (
      <InputNumber
        {...common}
        value={typeof value === 'number' ? value : null}
        style={{ width: '100%' }}
        onChange={(n) => onChange(n ?? '')}
      />
    );
  if (field.kind === 'select' || field.kind === 'boolean') {
    const bool = field.kind === 'boolean';
    const options = bool
      ? [
          { value: 'true', label: t('yes') },
          { value: 'false', label: t('no') },
        ]
      : field.options
          ?.map((v) => v.trim())
          .filter(Boolean)
          .map((v) => ({ value: v, label: v }));
    return (
      <Select
        {...common}
        value={value === '' ? undefined : String(value)}
        onChange={(v) => onChange(bool ? v === 'true' : v)}
        options={options}
      />
    );
  }
  if (field.kind === 'textarea')
    return (
      <Input.TextArea
        {...common}
        maxLength={5000}
        value={String(value)}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  return (
    <Input
      {...common}
      type={field.kind === 'date' ? 'date' : 'text'}
      maxLength={500}
      value={String(value)}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

export function StepEditor({ draft, change, uid, catalog }: CatalogProps) {
  const t = useDesignText();
  const { steps, fields } = draft;
  function add() {
    change({ steps: [...steps, { uid: uid(), name: '', approverId: '' }] });
  }
  return (
    <div className={styles.stack}>
      <p className={styles.hint}>{t('stepHelp')}</p>
      {!steps.length && <div className={styles.empty}>{t('noSteps')}</div>}
      {steps.map((step, i) => {
        const { condition } = step;
        const field = fields.find((f) => f.uid === condition?.field);
        const operators =
          field?.kind === 'number'
            ? (['eq', 'gt', 'gte', 'lt', 'lte'] as const)
            : (['eq'] as const);
        function update(patch: Partial<StudioStep>) {
          change({ steps: replace(steps, i, { ...step, ...patch }) });
        }
        return (
          <section key={step.uid} className={styles.section}>
            <div className={styles.row}>
              <b>
                {i + 1}. {step.name || t('stepName')}
              </b>
              <MoveButtons
                name={step.name || String(i + 1)}
                testId="step"
                index={i}
                count={steps.length}
                move={(to) => change({ steps: reorder(steps, i, to) })}
                remove={() =>
                  change({ steps: steps.filter((s) => s.uid !== step.uid) })
                }
              />
            </div>
            <div className={styles.triple}>
              <Form.Item label={t('stepName')} required>
                <Input
                  data-testid={`studio-step-name-${i}`}
                  aria-label={t('stepName')}
                  value={step.name}
                  maxLength={80}
                  onChange={(e) => update({ name: e.target.value })}
                />
              </Form.Item>
              <Form.Item label={t('approver')} required>
                <Select
                  data-testid={`studio-step-approver-${i}`}
                  aria-label={t('approver')}
                  value={step.approverId || undefined}
                  showSearch={{ optionFilterProp: 'label' }}
                  options={catalog.people.map((p) => ({
                    value: p.id,
                    label: p.name,
                  }))}
                  onChange={(approverId) => update({ approverId })}
                />
              </Form.Item>
              <Form.Item label={t('condition')}>
                <Select
                  data-testid={`studio-condition-${i}`}
                  aria-label={t('condition')}
                  value={field?.uid ?? ''}
                  options={[
                    { value: '', label: t('always') },
                    ...fields.map(fieldOption),
                  ]}
                  onChange={(id) => {
                    if (id !== (field?.uid ?? ''))
                      update({
                        condition: id
                          ? { field: id, op: 'eq', value: '' }
                          : undefined,
                      });
                  }}
                />
              </Form.Item>
            </div>
            {field && condition && (
              <div className={styles.pair}>
                <Form.Item label={t('operator')}>
                  <Select
                    data-testid={`studio-operator-${i}`}
                    aria-label={t('operator')}
                    value={condition.op}
                    options={operators.map((op) => ({
                      value: op,
                      label: t(op),
                    }))}
                    onChange={(op) =>
                      update({ condition: { ...condition, op } })
                    }
                  />
                </Form.Item>
                <Form.Item label={t('value')} required>
                  <ConditionValue
                    key={field.uid}
                    testId={`studio-condition-value-${i}`}
                    field={field}
                    value={condition.value}
                    onChange={(value) =>
                      update({ condition: { ...condition, value } })
                    }
                  />
                </Form.Item>
              </div>
            )}
          </section>
        );
      })}
      <div>
        <Button
          data-testid="studio-add-step"
          icon={<PlusOutlined />}
          disabled={steps.length >= 12}
          onClick={add}
        >
          {t('addStep')}
        </Button>
      </div>
    </div>
  );
}

export function ReportEditor({ draft, change, uid }: EditorProps) {
  const t = useDesignText();
  const { fields, reports } = draft;
  return (
    <div className={styles.stack}>
      <p className={styles.hint}>{t('reportHelp')}</p>
      {!reports.length && <div className={styles.empty}>{t('noReports')}</div>}
      {reports.map((report, i) => (
        <section key={report.uid} className={styles.section}>
          <div className={styles.row}>
            <b>
              {i + 1}. {report.name || t('reportName')}
            </b>
            <MoveButtons
              name={report.name || String(i + 1)}
              index={i}
              count={reports.length}
              testId="report"
              remove={() =>
                change({ reports: reports.filter((r) => r.uid !== report.uid) })
              }
            />
          </div>
          <div className={styles.triple}>
            <Form.Item label={t('reportName')} required>
              <Input
                data-testid={`studio-report-name-${i}`}
                aria-label={t('reportName')}
                maxLength={80}
                value={report.name}
                onChange={(e) =>
                  change({
                    reports: replace(reports, i, {
                      ...report,
                      name: e.target.value,
                    }),
                  })
                }
              />
            </Form.Item>
            <Form.Item label={t('group')} required>
              <Select
                data-testid={`studio-group-${i}`}
                aria-label={t('group')}
                value={report.groupBy || undefined}
                options={fields.map(fieldOption)}
                onChange={(groupBy) =>
                  change({
                    reports: replace(reports, i, { ...report, groupBy }),
                  })
                }
              />
            </Form.Item>
            <Form.Item label={t('sum')}>
              <Select
                data-testid={`studio-sum-${i}`}
                aria-label={t('sum')}
                value={report.sumField}
                options={fields
                  .filter((f) => f.kind === 'number')
                  .map(fieldOption)}
                allowClear
                placeholder={t('countOnly')}
                onChange={(sumField) =>
                  change({
                    reports: replace(reports, i, { ...report, sumField }),
                  })
                }
              />
            </Form.Item>
          </div>
        </section>
      ))}
      <div>
        <Button
          data-testid="studio-add-report"
          disabled={reports.length >= 20}
          icon={<PlusOutlined />}
          onClick={() =>
            change({
              reports: [...reports, { uid: uid(), name: '', groupBy: '' }],
            })
          }
        >
          {t('addReport')}
        </Button>
      </div>
    </div>
  );
}

export function AccessEditor({ draft, catalog, change }: CatalogProps) {
  const t = useDesignText();
  const roles = catalog.roles.map((r) => ({
    value: r.code,
    label: `${r.name} (${r.code})`,
  }));
  return (
    <>
      <p className={styles.hint}>{t('accessHelp')}</p>
      <div className={styles.pair}>
        {(['readRoles', 'writeRoles'] as const).map((key) => {
          const title = key === 'readRoles' ? t('read') : t('write');
          return (
            <Form.Item key={key} label={title}>
              <Select
                mode="multiple"
                allowClear
                data-testid={`studio-${key}`}
                aria-label={title}
                showSearch={{ optionFilterProp: 'label' }}
                placeholder={t('any')}
                value={draft[key]}
                options={roles}
                maxCount={100}
                onChange={(codes) => change({ [key]: codes })}
              />
            </Form.Item>
          );
        })}
      </div>
      <Form.Item label={t('scope')} extra={t('scopeHelp')}>
        <Radio.Group
          data-testid="studio-scope"
          aria-label={t('scope')}
          value={draft.scope}
          onChange={(e) => change({ scope: e.target.value })}
          options={(['all', 'own'] as const).map((value) => ({
            value,
            label: t(value),
          }))}
        />
      </Form.Item>
      <Form.Item label={t('deps')} extra={t('depHelp')}>
        <Select
          mode="multiple"
          allowClear
          data-testid="studio-dependencies"
          aria-label={t('deps')}
          value={draft.dependencies}
          options={catalog.modules
            .filter((m) => m.code !== draft.code && m.status === 'enabled')
            .map((m) => ({
              value: m.code,
              label: `${m.definition.name} (${m.code})`,
            }))}
          maxCount={20}
          placeholder={t('noDependencies')}
          showSearch={{ optionFilterProp: 'label' }}
          onChange={(dependencies) => change({ dependencies })}
        />
      </Form.Item>
    </>
  );
}

// A saved draft can outlive a role or approver. Warn without dropping restrictions.
export function UnavailableReferences({
  draft,
  catalog,
}: Pick<CatalogProps, 'draft' | 'catalog'>) {
  const t = useDesignText();
  const available = useMemo(
    () => ({
      people: new Set(catalog.people.map((p) => p.id)),
      roles: new Set(catalog.roles.map((r) => r.code)),
      modules: new Set(
        catalog.modules
          .filter((m) => m.status === 'enabled')
          .map((m) => m.code),
      ),
    }),
    [catalog],
  );
  const approvers = draft.steps
    .filter((s) => s.approverId && !available.people.has(s.approverId))
    .map((s) => s.name || s.approverId);
  const missingRoles = (roles: string[]) =>
    roles.filter((id) => !available.roles.has(id));
  const dependencies = draft.dependencies.filter(
    (id) => !available.modules.has(id),
  );
  const warnings = [
    [t('steps'), approvers],
    [t('read'), missingRoles(draft.readRoles)],
    [t('write'), missingRoles(draft.writeRoles)],
    [t('deps'), dependencies],
  ] as const;
  if (!warnings.some(([, values]) => values.length)) return null;
  return (
    <Alert
      data-testid="studio-unavailable"
      type="warning"
      showIcon
      title={t('unavailable')}
      description={warnings.map(([key, values]) =>
        values.length ? (
          <div key={key}>
            {key} · {values.slice(0, 4).join(', ')}
            {values.length > 4 && ` (+${values.length - 4})`}
          </div>
        ) : null,
      )}
    />
  );
}
