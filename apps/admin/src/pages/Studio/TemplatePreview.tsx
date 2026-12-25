import type { StudioModule, StudioTemplateDefinition } from '@opencore/sdk';
import { Descriptions, Flex, Tag, Typography } from 'antd';
import { useDesignText } from './design-messages';
import { useStudioText } from './messages';
import { useTemplateText } from './template-messages';
import { templateChanges } from './template-state';
import styles from './Templates.less';

const operators = { eq: '=', gte: '≥', lte: '≤', gt: '>', lt: '<' };
export function StepLabel({
  def,
  index,
}: {
  def: StudioTemplateDefinition;
  index: number;
}) {
  const { t } = useTemplateText();
  const { name, condition } = def.steps[index];
  return (
    <span className={styles.line}>
      <strong>
        {index + 1}. {name}
      </strong>
      <Typography.Text type="secondary">
        {condition
          ? [
              def.fields.find((f) => f.key === condition.field)?.label,
              operators[condition.op],
              String(condition.value),
            ].join(' ')
          : t('always')}
      </Typography.Text>
    </span>
  );
}

export function TemplatePreview({ def }: { def: StudioTemplateDefinition }) {
  const { t } = useTemplateText();
  const s = useStudioText();
  const design = useDesignText();
  const fieldLabel = (key: string) =>
    def.fields.find((field) => field.key === key)?.label ?? key;
  return (
    <Flex className={styles.detail} vertical gap="small">
      {def.description && (
        <Typography.Text type="secondary">{def.description}</Typography.Text>
      )}
      <Descriptions column={1} size="small">
        <Descriptions.Item label={s('fields')}>
          <Flex vertical gap={6}>
            {def.fields.map((f) => (
              <div key={f.key}>
                <div className={styles.line}>
                  <strong>{f.label}</strong>
                  <Typography.Text type="secondary">{f.key}</Typography.Text>
                </div>
                <Typography.Text type="secondary">
                  {[
                    design(f.kind),
                    f.required && design('required'),
                    f.unique && design('unique'),
                    f.min !== undefined && '≥ ' + f.min,
                    f.max !== undefined && '≤ ' + f.max,
                    f.options?.join(' / '),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Typography.Text>
              </div>
            ))}
          </Flex>
        </Descriptions.Item>
        <Descriptions.Item label={s('steps')}>
          {def.steps.length ? (
            <Flex vertical gap={3}>
              {def.steps.map((step, index) => (
                <StepLabel key={step.name} def={def} index={index} />
              ))}
            </Flex>
          ) : (
            t('noWorkflow')
          )}
        </Descriptions.Item>
        {def.reports.length > 0 && (
          <Descriptions.Item label={s('report')}>
            <Flex vertical gap={6}>
              {def.reports.map((report) => (
                <div key={report.name}>
                  <strong>{report.name}</strong>
                  <div>
                    <Typography.Text type="secondary">
                      {design('group')} {fieldLabel(report.groupBy)} ·{' '}
                      {report.sumField
                        ? design('sum') + ' ' + fieldLabel(report.sumField)
                        : design('countOnly')}
                    </Typography.Text>
                  </div>
                </div>
              ))}
            </Flex>
          </Descriptions.Item>
        )}
        {def.dependencies.length > 0 && (
          <Descriptions.Item label={s('dependencies')}>
            {def.dependencies.join(' · ')}
          </Descriptions.Item>
        )}
        <Descriptions.Item label={s('dataScope')}>
          {s(def.scope)}
        </Descriptions.Item>
      </Descriptions>
    </Flex>
  );
}

export function ChangeSummary({
  module,
  def,
}: {
  module: StudioModule;
  def: StudioTemplateDefinition;
}) {
  const { t } = useTemplateText();
  const diff = templateChanges(module, def);
  return (
    <Flex vertical gap={6} data-testid="studio-template-changes">
      <Typography.Text strong>{t('compare')}</Typography.Text>
      {(['added', 'removed', 'changed'] as const).map(
        (key) =>
          diff[key].length > 0 && (
            <div key={key}>
              <Tag
                color={
                  key === 'removed' ? 'red' : key === 'added' ? 'green' : 'blue'
                }
              >
                {t(key)}
              </Tag>
              {diff[key].map((f) => f.label).join(' · ')}
            </div>
          ),
      )}
      {(
        ['reordered', 'descriptionChanged', 'dependenciesChanged'] as const
      ).map(
        (key) =>
          diff[key] && <Typography.Text key={key}>{t(key)}</Typography.Text>,
      )}
      {diff.workflow && (
        <Typography.Text type="warning">{t('stepsChanged')}</Typography.Text>
      )}
      {diff.reports && <Typography.Text>{t('reportsChanged')}</Typography.Text>}
      {!diff.added.length &&
        !diff.removed.length &&
        !diff.changed.length &&
        !diff.workflow &&
        !diff.reordered &&
        !diff.descriptionChanged &&
        !diff.dependenciesChanged &&
        !diff.reports && (
          <Typography.Text type="secondary">{t('unchanged')}</Typography.Text>
        )}
      <Typography.Text type="secondary">{t('upgradeHint')}</Typography.Text>
    </Flex>
  );
}
