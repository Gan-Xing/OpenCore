import {
  EditOutlined,
  ExportOutlined,
  BlockOutlined,
  HistoryOutlined,
} from '@ant-design/icons';
import type {
  StudioModule,
  StudioCatalog,
  StudioDefinition,
  StudioLifecycle,
  StudioStatus,
} from '@opencore/sdk';
import { useAccess, useIntl } from '@umijs/max';
import {
  Alert,
  Button,
  Card,
  Collapse,
  Descriptions,
  Empty,
  Flex,
  Modal,
  Popconfirm,
  Spin,
  Tag,
  Typography,
  message,
} from 'antd';
import { useCallback, useState } from 'react';
import { studio, token } from './client';
import { useTemplateText } from './template-messages';
import { useStudioText } from './messages';
import { LoadFailure, useResource } from './resource';
import { downloadDefinition } from './workspace';
import { Records } from './Records';
import styles from './studio.less';

const statusColors: Record<StudioStatus, string> = {
  draft: 'gold',
  enabled: 'green',
  disabled: 'default',
  uninstalled: 'default',
};
export function ModuleState({ status }: { status: StudioStatus }) {
  const t = useStudioText();
  return <Tag color={statusColors[status]}>{t(status)}</Tag>;
}
type Props = {
  module: StudioModule;
  catalog: StudioCatalog;
  onEdit: () => void;
  onChange: () => void;
};

function Summary({ definition: d }: { definition: StudioDefinition }) {
  const t = useStudioText();
  return (
    <Descriptions size="small" column={1}>
      <Descriptions.Item label={t('fields')}>
        {d.fields.map((f) => f.label).join(' · ')}
      </Descriptions.Item>
      <Descriptions.Item label={t('dataScope')}>{t(d.scope)}</Descriptions.Item>
      {d.steps.length > 0 && (
        <Descriptions.Item label={t('steps')}>
          {d.steps.map((s) => s.name).join(' → ')}
        </Descriptions.Item>
      )}
      {d.dependencies.length > 0 && (
        <Descriptions.Item label={t('dependencies')}>
          {d.dependencies.join(', ')}
        </Descriptions.Item>
      )}
    </Descriptions>
  );
}

function Versions({
  module,
  catalog,
  onChange,
  onClose,
}: Omit<Props, 'onEdit'> & { onClose: () => void }) {
  const t = useStudioText();
  const { locale } = useIntl();
  const [saving, setSaving] = useState(false);
  const { data, loading, failed, retry } = useResource(
    useCallback(() => studio.versions(token(), module.id), [module.id]),
  );
  const restore = async (definition: StudioDefinition) => {
    if (saving) return;
    setSaving(true);
    try {
      await studio.save(token(), { revision: module.revision, definition });
      message.success(t('draftSaved'));
      onClose();
      onChange();
    } catch {
      setSaving(false);
    }
  };
  return (
    <Modal
      open
      title={t('history')}
      footer={null}
      onCancel={onClose}
      closable={!saving}
      keyboard={!saving}
      mask={{ closable: !saving }}
      width={670}
    >
      {loading ? (
        <Spin />
      ) : failed ? (
        <LoadFailure retry={retry} />
      ) : !data?.length ? (
        <Empty description={t('noHistory')} />
      ) : (
        <Collapse
          accordion
          items={data.map((v) => ({
            key: v.version,
            label: (
              <Flex align="center" wrap gap="small">
                <Tag>v{v.version}</Tag>
                <b>{v.definition.name}</b>
                {v.template && (
                  <Tag>
                    {v.template.code} · v{v.template.version}
                  </Tag>
                )}
                <Typography.Text type="secondary">
                  {new Date(v.publishedAt).toLocaleString(locale)}
                </Typography.Text>
              </Flex>
            ),
            children: (
              <Flex vertical gap="small">
                <Typography.Text type="secondary">
                  {t('author')} ·{' '}
                  {catalog.people.find((p) => p.id === v.publishedBy)?.name ??
                    v.publishedBy}
                </Typography.Text>
                <Summary definition={v.definition} />
                <Flex wrap gap="small">
                  <Button onClick={() => downloadDefinition(v.definition)}>
                    {t('exportModule')}
                  </Button>
                  {module.status !== 'uninstalled' && (
                    <Popconfirm
                      title={t('rollbackConfirm')}
                      onConfirm={() => restore(v.definition)}
                      okText={t('confirm')}
                      cancelText={t('cancel')}
                    >
                      <Button
                        data-testid={`studio-restore-${v.version}`}
                        loading={saving}
                      >
                        {t('rollback')}
                      </Button>
                    </Popconfirm>
                  )}
                </Flex>
              </Flex>
            ),
          }))}
        />
      )}
    </Modal>
  );
}

function lifecycleActions(module: StudioModule): StudioLifecycle[] {
  const actions: StudioLifecycle[] = [];
  if (module.status === 'uninstalled') return ['install'];
  if (module.draft || !module.version) actions.push('publish');
  if (module.status === 'enabled') actions.push('disable');
  if (module.status === 'disabled') actions.push('enable', 'uninstall');
  return actions;
}

export function ModulePanel({
  module,
  catalog,
  onChange,
  onEdit,
  onTemplate,
}: Props & { onTemplate: () => void }) {
  const { t: templateText } = useTemplateText();
  const t = useStudioText();
  const { canManageStudio } = useAccess();
  const [saving, setSaving] = useState<StudioLifecycle>();
  const [versions, setVersions] = useState(false);
  const d = module.definition;
  const apply = async (action: StudioLifecycle) => {
    if (saving) return;
    setSaving(action);
    try {
      await studio.lifecycle(token(), module.id, action, module.revision);
      message.success(t('updated'));
      onChange();
    } catch {
      setSaving(undefined);
    }
  };
  return (
    <Card className={styles.panel}>
      <Flex vertical gap="middle">
        <Flex align="start" justify="space-between" gap="small" wrap>
          <div>
            <Flex gap="small" wrap align="center">
              <Typography.Title level={4} style={{ margin: 0 }}>
                {d.name}
              </Typography.Title>
              <ModuleState status={module.status} />
              {module.template && (
                <Tag color="blue" data-testid="studio-template-origin">
                  {templateText(module.template.source)} ·{' '}
                  {module.template.template.definition.code} v
                  {module.template.template.version}
                </Tag>
              )}
              {module.version > 0 && (
                <Tag>
                  {module.template && templateText('module') + ' '}v
                  {module.version}
                </Tag>
              )}
            </Flex>
            <Typography.Text type="secondary">
              {d.code} · {t('fields')} {d.fields.length} · {t(d.scope)}
            </Typography.Text>
          </div>
          {canManageStudio && (
            <Flex gap="small" wrap>
              {module.status !== 'uninstalled' && (
                <Button
                  icon={<EditOutlined />}
                  disabled={!!saving}
                  onClick={onEdit}
                  data-testid="studio-edit"
                >
                  {t('design')}
                </Button>
              )}
              {lifecycleActions(module).map((action) => (
                <Popconfirm
                  key={action}
                  title={t(`${action}Confirm`)}
                  okText={t('confirm')}
                  cancelText={t('cancel')}
                  onConfirm={() => apply(action)}
                >
                  <Button
                    data-testid={`studio-${action}`}
                    type={
                      action === 'publish' || action === 'enable'
                        ? 'primary'
                        : 'default'
                    }
                    danger={action === 'uninstall' || action === 'disable'}
                    loading={saving === action}
                    disabled={!!saving}
                  >
                    {t(action)}
                  </Button>
                </Popconfirm>
              ))}
            </Flex>
          )}
        </Flex>
        {d.description && (
          <Typography.Text className={styles.wrap}>
            {d.description}
          </Typography.Text>
        )}
        {canManageStudio && (
          <Flex gap="small" wrap align="center">
            {module.version > 0 && (
              <Button
                size="small"
                icon={<HistoryOutlined />}
                disabled={!!saving}
                onClick={() => setVersions(true)}
                data-testid="studio-versions"
              >
                {t('history')}
              </Button>
            )}
            {module.version > 0 && module.status !== 'uninstalled' && (
              <Button
                size="small"
                icon={<BlockOutlined />}
                disabled={!!saving || !!module.draft}
                title={
                  module.draft
                    ? templateText('publishFirst')
                    : templateText('publishHint')
                }
                data-testid="studio-template-create"
                onClick={onTemplate}
              >
                {templateText('fromModule')}
              </Button>
            )}
            <Button
              size="small"
              title={templateText('templateOnly')}
              icon={<ExportOutlined />}
              onClick={() => downloadDefinition(module.draft ?? d)}
              data-testid="studio-download-definition"
            >
              {t('exportModule')}
              {module.draft && module.version > 0 ? ` · ${t('draft')}` : ''}
            </Button>
            {module.draft && module.version > 0 && (
              <Tag color="gold">{t('unsavedChanges')}</Tag>
            )}
          </Flex>
        )}
        {module.status === 'enabled' ? (
          <>
            {module.draft && canManageStudio && (
              <Alert showIcon type="info" title={t('draftChanges')} />
            )}
            <Records module={module} catalog={catalog} />
          </>
        ) : (
          <>
            <Alert type="info" showIcon title={t(`${module.status}Hint`)} />
            <Summary definition={module.draft ?? d} />
          </>
        )}
      </Flex>
      {versions && (
        <Versions
          module={module}
          catalog={catalog}
          onChange={onChange}
          onClose={() => setVersions(false)}
        />
      )}
    </Card>
  );
}
