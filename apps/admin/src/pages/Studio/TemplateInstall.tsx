import {
  bindStudioTemplate,
  studioTemplateRef,
  type StudioTemplateItem,
  type StudioCatalog,
  type StudioModule,
} from '@opencore/sdk';
import {
  Alert,
  Collapse,
  Divider,
  Flex,
  Form,
  Input,
  Modal,
  Radio,
  Select,
  Typography,
  message,
} from 'antd';
import { useState } from 'react';
import { studio, token } from './client';
import { useDesignText } from './design-messages';
import { useStudioText } from './messages';
import { useTemplateText } from './template-messages';
import { prepareTemplate, localApprovers } from './template-state';
import { ChangeSummary, StepLabel, TemplatePreview } from './TemplatePreview';
import styles from './Templates.less';

type Props = {
  catalog: StudioCatalog;
  item: StudioTemplateItem;
  local?: StudioModule;
  onCancel: () => void;
  onDone: (code: string) => void;
};
export function TemplateInstall(props: Props) {
  const { t, describe } = useTemplateText();

  const { catalog, item, local } = props;
  let prepared: ReturnType<typeof prepareTemplate>;
  try {
    prepared = prepareTemplate(catalog, item, local);
  } catch (error) {
    return (
      <Modal open title={t('upgrade')} onCancel={props.onCancel} footer={null}>
        <Alert
          type="error"
          showIcon
          title={describe(error)}
          description={t('upgradeHint')}
        />
      </Modal>
    );
  }
  return <InstallForm {...props} prepared={prepared} />;
}

function InstallForm({
  catalog,
  item,
  local,
  prepared,
  onCancel,
  onDone,
}: Props & { prepared: ReturnType<typeof prepareTemplate> }) {
  const { t, describe } = useTemplateText();
  const s = useStudioText();
  const design = useDesignText();
  const { def, enabled } = prepared;
  const [code, setCode] = useState(prepared.code);
  const [name, setName] = useState(def.name);
  const [scope, setScope] = useState(def.scope);
  const [writers, write] = useState(local?.definition.writeRoles ?? []);
  const [readers, read] = useState(
    local?.definition.readRoles.filter((r) => !writers.includes(r)) ?? [],
  );
  const [approvers, assign] = useState(prepared.approvers);
  const [dependencies, mapDependency] = useState(prepared.dependencies);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const readRoles = local?.definition.readRoles ?? [
    ...new Set([...writers, ...readers]),
  ];
  const choices = localApprovers(catalog, readRoles);
  const writerOptions = catalog.roles.filter((r) => r.canWrite);
  const roleOptions = (roles: StudioCatalog['roles']) =>
    roles.map((r) => ({ value: r.code, label: r.name + ' (' + r.code + ')' }));
  const conflicting = !local && catalog.modules.some((m) => m.code === code);
  const invalidRoles =
    !writers.length ||
    writers.some(
      (r) =>
        !readRoles.includes(r) ||
        !writerOptions.some((role) => role.code === r),
    ) ||
    readRoles.some(
      (r) => !catalog.roles.some((role) => role.code === r && role.canRead),
    );
  const unbound =
    invalidRoles ||
    approvers.some((id) => !choices.some((p) => p.id === id)) ||
    dependencies.some((c) => !enabled.some((m) => m.code === c));
  const changeRoles = (w: string[], r: string[]) => {
    write(w);
    read(r.filter((code) => !w.includes(code)));
    const eligible = localApprovers(catalog, [...w, ...r]);
    assign(
      approvers.map((id) => (eligible.some((p) => p.id === id) ? id : '')),
    );
    setError('');
  };
  async function apply() {
    if (saving) return;
    if (conflicting || unbound) {
      setError(t(conflicting ? 'exists' : 'choicesRequired'));
      return;
    }
    const bindings = {
      approverIds: approvers,
      dependencies,
      readRoles,
      writeRoles: writers,
    };
    const ref = studioTemplateRef(item);
    setSaving(true);
    setError('');
    try {
      const target = bindStudioTemplate(
        { ...def, name, code, scope },
        bindings,
      );
      const saved = local
        ? await studio.upgradeTemplate(token(), local.id, {
            ref,
            revision: local.revision,
            approverIds: approvers,
            dependencies,
          })
        : await studio.installTemplate(token(), {
            ref,
            code: target.code,
            name: target.name,
            scope,
            bindings,
          });
      message.success(t(local ? 'upgraded' : 'installed'));
      onDone(saved.code);
    } catch (e) {
      setError(describe(e));
      setSaving(false);
    }
  }
  return (
    <Modal
      open
      width={740}
      title={
        <Flex align="center" gap="small" wrap>
          {t(local ? 'upgrade' : 'install')} · {def.name}
          <Typography.Text type="secondary">
            {local?.template
              ? 'v' + local.template.template.version + ' → '
              : ''}
            v{item.template.version}
          </Typography.Text>
        </Flex>
      }
      okText={t(local ? 'applyUpgrade' : 'apply')}
      cancelText={s('cancel')}
      styles={{
        body: { maxHeight: '68vh', overflowY: 'auto', paddingInlineEnd: 8 },
      }}
      mask={{ closable: false }}
      closable={!saving}
      keyboard={!saving}
      cancelButtonProps={{ disabled: saving }}
      okButtonProps={{
        ...{ 'data-testid': 'studio-template-apply' },
        disabled: conflicting || unbound,
      }}
      onCancel={onCancel}
      onOk={apply}
      confirmLoading={saving}
    >
      <Form
        component="div"
        className={styles.detail}
        layout="vertical"
        disabled={saving}
      >
        {local && <ChangeSummary module={local} def={def} />}
        <Collapse
          ghost
          size="small"
          items={[
            {
              key: 'preview',
              label: [
                t('preview'),
                def.fields.length + ' ' + t('fields'),
                def.reports.length + ' ' + t('reports'),
              ].join(' · '),
              children: <TemplatePreview def={def} />,
            },
          ]}
        />
        <Divider style={{ margin: '10px 0 16px' }} />
        {!local && (
          <div className={styles.columns}>
            <Form.Item label={design('name')} required>
              <Input
                aria-label={design('name')}
                data-testid="studio-template-name"
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Form.Item>
            <Form.Item
              label={design('code')}
              required
              validateStatus={conflicting ? 'error' : undefined}
              help={conflicting ? t('exists') : design('codeHelp')}
            >
              <Input
                aria-label={design('code')}
                data-testid="studio-template-code"
                maxLength={48}
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </Form.Item>
          </div>
        )}
        <Typography.Text className={styles.heading}>
          {t('permissions')}
        </Typography.Text>
        {!writerOptions.length && (
          <Alert type="warning" showIcon title={t('noWriter')} />
        )}
        {local && invalidRoles && (
          <Alert type="warning" showIcon title={t('policy')} />
        )}
        <div className={styles.columns}>
          <Form.Item label={t('writers')} required>
            <Select
              mode="multiple"
              allowClear
              showSearch={{ optionFilterProp: 'label' }}
              aria-label={t('writers')}
              data-testid="studio-template-writers"
              placeholder={t('chooseRole')}
              disabled={!!local || saving}
              options={roleOptions(writerOptions)}
              value={writers}
              onChange={(w) => changeRoles(w, readers)}
            />
          </Form.Item>
          <Form.Item label={t('readers')}>
            <Select
              mode="multiple"
              allowClear
              showSearch={{ optionFilterProp: 'label' }}
              aria-label={t('readers')}
              data-testid="studio-template-readers"
              placeholder={t('chooseRole')}
              disabled={!!local || saving}
              options={roleOptions(
                catalog.roles.filter(
                  (r) => r.canRead && !writers.includes(r.code),
                ),
              )}
              value={readers}
              onChange={(r) => changeRoles(writers, r)}
            />
          </Form.Item>
        </div>
        <Typography.Paragraph type="secondary">
          {t('rolesHint')}
        </Typography.Paragraph>
        <Form.Item label={s('dataScope')} required>
          <Radio.Group
            data-testid="studio-template-scope"
            disabled={!!local || saving}
            value={scope}
            onChange={(e) => setScope(e.target.value)}
          >
            <Radio value="own">{s('own')}</Radio>
            <Radio value="all">{s('all')}</Radio>
          </Radio.Group>
        </Form.Item>
        {def.steps.length > 0 && (
          <>
            <Typography.Text className={styles.heading}>
              {t('approvers')}
            </Typography.Text>
            {!choices.length && (
              <Alert showIcon type="warning" title={t('noReviewer')} />
            )}
            <div className={styles.columns}>
              {def.steps.map((step, index) => (
                <Form.Item
                  key={step.name}
                  required
                  label={<StepLabel def={def} index={index} />}
                >
                  <Select
                    showSearch={{ optionFilterProp: 'label' }}
                    data-testid={'studio-template-approver-' + index}
                    aria-label={step.name}
                    options={choices.map((p) => ({
                      label: p.name,
                      value: p.id,
                    }))}
                    placeholder={t('choose')}
                    value={choices.find((p) => p.id === approvers[index])?.id}
                    onChange={(id) =>
                      assign(
                        approvers.map((old, i) => (i === index ? id : old)),
                      )
                    }
                  />
                </Form.Item>
              ))}
            </div>
            {approvers.includes(catalog.userId) && (
              <Alert type="warning" showIcon title={t('self')} />
            )}
            {def.steps.every((step) => step.condition) && (
              <Alert type="warning" showIcon title={t('conditional')} />
            )}
          </>
        )}
        {def.dependencies.length > 0 && (
          <>
            <Typography.Text className={styles.heading}>
              {t('dependent')}
            </Typography.Text>
            <div className={styles.columns}>
              {def.dependencies.map((dep, index) => (
                <Form.Item label={dep} required key={dep}>
                  <Select
                    aria-label={dep}
                    data-testid={'studio-template-dep-' + index}
                    options={enabled.map((m) => ({
                      label: m.definition.name + ' (' + m.code + ')',
                      value: m.code,
                    }))}
                    value={dependencies[index] || undefined}
                    onChange={(code) =>
                      mapDependency(
                        dependencies.map((old, i) =>
                          i === index ? code : old,
                        ),
                      )
                    }
                  />
                </Form.Item>
              ))}
            </div>
          </>
        )}
        {error && <Alert type="error" showIcon title={error} />}
      </Form>
    </Modal>
  );
}
