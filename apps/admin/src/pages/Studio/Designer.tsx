import { EyeOutlined, SaveOutlined } from '@ant-design/icons';
import type {
  StudioCatalog,
  StudioDefinition,
  StudioField,
} from '@opencore/sdk';
import { useIntl } from '@umijs/max';
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  Space,
  Typography,
  theme,
} from 'antd';
import { type CSSProperties, useRef, useState } from 'react';
import styles from './Designer.less';
import { DesignerFields } from './DesignerFields';
import {
  AccessEditor,
  ReportEditor,
  StepEditor,
  UnavailableReferences,
} from './DesignerRules';
import { FieldForm } from './FieldForm';
import { useDesignText } from './design-messages';
import {
  beginDesign,
  checkDefinition,
  type DesignArea,
  type DesignState,
  normalizeDefinition,
} from './design-schema';

type DesignerProps = {
  initial: StudioDefinition;
  catalog: StudioCatalog;
  onSave: (definition: StudioDefinition) => Promise<void>;
  onCancel: () => void;
  lockedCode?: boolean;
};

function Preview({ fields }: { fields: StudioField[] }) {
  const t = useDesignText();
  const [valid, setValid] = useState(false);
  const [form] = Form.useForm();
  return (
    <Form
      className={styles.preview}
      form={form}
      layout="vertical"
      onFinish={() => setValid(true)}
      onFinishFailed={() => setValid(false)}
      onValuesChange={() => setValid(false)}
    >
      <p className={styles.hint}>{t('previewHelp')}</p>
      <FieldForm fields={fields} />
      {valid && <Alert showIcon type="success" title={t('passed')} />}
      <Space wrap>
        <Button type="primary" htmlType="submit" data-testid="studio-test-form">
          {t('check')}
        </Button>
        <Button
          onClick={() => {
            form.resetFields();
            setValid(false);
          }}
        >
          {t('reset')}
        </Button>
      </Space>
    </Form>
  );
}

export function Designer({
  initial,
  catalog,
  onSave,
  onCancel,
  lockedCode = !!initial.code,
}: DesignerProps) {
  const english = useIntl().locale?.startsWith('en');
  const t = useDesignText();
  const { token } = theme.useToken();
  const [draft, setDraft] = useState(() => beginDesign(initial));
  const [area, setArea] = useState<DesignArea>('fields');
  const [selected, select] = useState(0);
  const [issue, notify] = useState('');
  const [saving, setSaving] = useState(false);
  const serial = useRef(0);
  const uid = () => `row/${++serial.current}`;
  const panel = useRef<HTMLDivElement>(null);

  function change(patch: Partial<DesignState>) {
    notify('');
    setDraft((current) => ({ ...current, ...patch }));
  }
  function validate(def: StudioDefinition) {
    const error = checkDefinition(def, english);
    if (!error) return true;
    setArea(error.area);
    if (error.area === 'fields' && error.index !== undefined)
      select(error.index);
    const location =
      error.index === undefined
        ? t(error.field ?? error.area)
        : `${t(error.area)} ${error.index + 1}`;
    notify(`${location} · ${error.message}`);
    panel.current?.scrollIntoView?.({ block: 'nearest' });
    return false;
  }
  function openTab(next: DesignArea) {
    if (next === 'preview') {
      // A partially edited workflow must not prevent trying the form itself.
      const { fields } = normalizeDefinition(draft);
      if (
        !validate({
          code: 'preview',
          name: t('preview'),
          fields,
          steps: [],
          reports: [],
          dependencies: [],
          readRoles: [],
          writeRoles: [],
          scope: 'all',
        })
      )
        return;
    }
    notify('');
    setArea(next);
  }
  async function save() {
    if (saving) return;
    const definition = normalizeDefinition(draft);
    if (!validate(definition)) return;
    notify('');
    setSaving(true);
    try {
      await onSave(definition);
    } catch {
      notify(t('saveError'));
    } finally {
      setSaving(false);
    }
  }
  const props = { draft, change, uid, catalog };
  return (
    <Card
      data-testid="studio-design"
      className={styles.design}
      style={
        {
          '--design-border': token.colorBorderSecondary,
          '--design-muted': token.colorTextSecondary,
          '--design-surface': token.colorFillQuaternary,
        } as CSSProperties
      }
    >
      <div className={styles.row}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          {lockedCode ? t('edit') : t('new')}
        </Typography.Title>
        <Space wrap>
          <Button
            data-testid="studio-cancel-design"
            disabled={saving}
            onClick={onCancel}
          >
            {t('cancel')}
          </Button>
          <Button
            data-testid="studio-save-draft"
            type="primary"
            loading={saving}
            icon={<SaveOutlined />}
            onClick={save}
          >
            {t('save')}
          </Button>
        </Space>
      </div>
      <div inert={saving}>
        <Form layout="vertical" component={false}>
          <div className={styles.triple}>
            <Form.Item label={t('name')} required>
              <Input
                data-testid="studio-name"
                aria-label={t('name')}
                value={draft.name}
                maxLength={80}
                onChange={(e) => change({ name: e.target.value })}
              />
            </Form.Item>
            <Form.Item
              label={t('code')}
              required
              extra={lockedCode ? t('codeLocked') : t('codeHelp')}
            >
              <Input
                data-testid="studio-code"
                aria-label={t('code')}
                disabled={lockedCode}
                value={draft.code}
                maxLength={48}
                onChange={(e) => change({ code: e.target.value })}
              />
            </Form.Item>
            <Form.Item label={t('description')}>
              <Input.TextArea
                aria-label={t('description')}
                value={draft.description ?? ''}
                maxLength={500}
                autoSize={{ minRows: 1, maxRows: 3 }}
                onChange={(e) => change({ description: e.target.value })}
              />
            </Form.Item>
          </div>
          <div className={styles.tabs}>
            {(['fields', 'steps', 'reports', 'access', 'preview'] as const).map(
              (item) => (
                <Button
                  key={item}
                  data-testid={`studio-tab-${item}`}
                  aria-pressed={item === area}
                  icon={item === 'preview' ? <EyeOutlined /> : undefined}
                  type={item === area ? 'primary' : 'text'}
                  onClick={() => openTab(item)}
                >
                  {t(item)}
                  {(item === 'fields' ||
                    item === 'steps' ||
                    item === 'reports') &&
                    ` (${draft[item].length})`}
                </Button>
              ),
            )}
          </div>
          <UnavailableReferences draft={draft} catalog={catalog} />
          <div ref={panel}>
            {issue && <Alert title={issue} type="error" showIcon />}
          </div>
          {area === 'fields' && (
            <DesignerFields
              {...props}
              index={selected}
              select={select}
              notify={notify}
            />
          )}
          {area === 'steps' && <StepEditor {...props} />}
          {area === 'reports' && <ReportEditor {...props} />}
          {area === 'access' && <AccessEditor {...props} />}
        </Form>
        {area === 'preview' && (
          <Preview fields={normalizeDefinition(draft).fields} />
        )}
      </div>
    </Card>
  );
}
