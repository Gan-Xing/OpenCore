import {
  ArrowRightOutlined,
  AppstoreAddOutlined,
  DownloadOutlined,
  ReloadOutlined,
  SettingOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { PageContainer } from '@ant-design/pro-components';
import { extensionEngine } from '@opencore/sdk';
import type {
  ExtensionEntry,
  ExtensionManifest,
  ExtensionInventory,
  StudioCatalog,
  StudioLifecycle,
} from '@opencore/sdk';
import { history, useAccess } from '@umijs/max';
import {
  Alert,
  Button,
  Card,
  Collapse,
  Empty,
  Flex,
  Popconfirm,
  Skeleton,
  Tag,
  Typography,
  message,
  theme,
} from 'antd';
import { useCallback, useRef, useState } from 'react';
import {
  ExtensionForm,
  PackageOverview,
  type PackageAction,
} from './ExtensionForm';
import { PartnerAccess } from './PartnerAccess';
import { UpgradeImpact } from './UpgradeImpact';
import { ModuleState } from './ModulePanel';
import { studio, token } from './client';
import { checkPackage, readPackage } from './extension-state';
import { useExtensionText } from './extension-text';
import { useStudioText } from './messages';
import { LoadFailure, useResource } from './resource';
import { downloadJson } from './workspace';
import styles from './Extensions.less';

function Identity({ manifest: m }: { manifest: ExtensionManifest }) {
  const { token: c } = theme.useToken();
  return (
    <div className={styles.identity}>
      <span
        className={styles.symbol}
        style={{ background: c.colorPrimaryBg, color: c.colorPrimary }}
      >
        <AppstoreAddOutlined />
      </span>
      <Flex vertical>
        <Typography.Text strong>{m.name}</Typography.Text>
        <Typography.Text type="secondary">
          {m.publisher}/{m.code} · v{m.version}
        </Typography.Text>
      </Flex>
    </div>
  );
}
function controls(status: ExtensionEntry['status']): StudioLifecycle[] {
  switch (status) {
    case 'enabled':
      return ['disable'];
    case 'disabled':
      return ['enable', 'uninstall'];
    case 'uninstalled':
      return ['install'];
    default:
      return [];
  }
}
function Installed({
  item,
  open,
  reload,
}: {
  item: ExtensionEntry;
  open: (action: PackageAction) => void;
  reload: () => void;
}) {
  const { t } = useExtensionText(),
    s = useStudioText();
  const [busy, save] = useState<StudioLifecycle>();
  const { manifest: m } = item;
  const apply = async (action: StudioLifecycle) => {
    if (busy) return;
    save(action);
    try {
      await studio.lifecycle(token(), item.moduleId, action, item.revision);
      message.success(s('updated'));
      reload();
    } catch {
      save(undefined);
    }
  };
  return (
    <Card data-testid={'studio-ext-item-' + m.code}>
      <Flex vertical gap="middle">
        <div className={styles.line}>
          <Identity manifest={m} />
          <Flex gap={4} wrap>
            <ModuleState status={item.status} />
            <Tag color={item.issues.length ? 'orange' : 'cyan'}>
              {t(item.issues.length ? 'blocked' : 'checked')}
            </Tag>
          </Flex>
        </div>
        {item.issues.map((issue) => (
          <Alert key={issue} showIcon type="warning" title={issue} />
        ))}
        <Typography.Text className={styles.wrap} type="secondary">
          {m.description}
        </Typography.Text>
        <div className={styles.line}>
          <Flex gap="small" wrap>
            {item.status === 'enabled' && (
              <Button
                data-testid={'studio-ext-open-' + m.code}
                type="primary"
                onClick={() =>
                  history.push(
                    '/tools/studio?code=' + encodeURIComponent(m.code),
                  )
                }
                disabled={!!busy}
              >
                {t('open')}
                <ArrowRightOutlined />
              </Button>
            )}
            {item.status !== 'uninstalled' && (
              <Button
                data-testid={'studio-ext-config-' + m.code}
                icon={<SettingOutlined />}
                disabled={!!busy}
                onClick={() =>
                  open({ manifest: m, current: item, rebind: true })
                }
              >
                {t('config')}
              </Button>
            )}
            <Button
              icon={<DownloadOutlined />}
              data-testid={'studio-ext-download-' + m.code}
              onClick={() =>
                downloadJson(
                  m.code + '-' + m.version + '.ocx.json',
                  JSON.stringify(m),
                )
              }
            >
              {t('download')}
            </Button>
          </Flex>
          <Flex gap="small" wrap>
            {controls(item.status).map((action) => (
              <Popconfirm
                key={action}
                title={s(`${action}Confirm`)}
                okText={s('confirm')}
                cancelText={s('cancel')}
                onConfirm={() => apply(action)}
              >
                <Button
                  danger={action === 'uninstall' || action === 'disable'}
                  disabled={!!busy}
                  loading={action === busy}
                  data-testid={'studio-ext-' + action + '-' + m.code}
                >
                  {s(action)}
                </Button>
              </Popconfirm>
            ))}
          </Flex>
        </div>
        <Collapse
          size="small"
          ghost
          items={[
            {
              key: 'config',
              label: t('inspect'),
              children: (
                <Flex vertical gap="small">
                  <Typography.Text
                    copyable={{ text: item.moduleId }}
                    className={styles.wrap}
                  >
                    {t('identity')} · {item.moduleId}
                  </Typography.Text>
                  <PackageOverview manifest={m} />
                </Flex>
              ),
            },
          ]}
        />
      </Flex>
    </Card>
  );
}
function CenterBoard({
  inventory,
  catalog,
  reload,
}: {
  inventory: ExtensionInventory;
  catalog: StudioCatalog;
  reload: () => void;
}) {
  const { t, describe } = useExtensionText(),
    s = useStudioText();
  const upload = useRef<HTMLInputElement>(null);
  const [reading, read] = useState(false);
  const [error, warn] = useState('');
  const [action, show] = useState<PackageAction>();
  const { starter, items } = inventory;
  const open = (manifest: ExtensionManifest, digest?: string | null) => {
    warn('');
    try {
      show({
        manifest,
        digest,
        current: checkPackage(catalog, inventory, manifest),
      });
    } catch (e) {
      warn(describe(e, t('invalid')));
    }
  };
  async function select(file: File) {
    read(true);
    warn('');
    try {
      const { manifest, digest } = await readPackage(file);
      open(manifest, digest);
    } catch (e) {
      warn(describe(e, t('invalid')));
    } finally {
      read(false);
    }
  }
  const available = (() => {
    try {
      return checkPackage(catalog, inventory, starter) ? 'upgrade' : 'start';
    } catch {
      return undefined;
    }
  })();
  return (
    <Flex vertical gap="middle">
      <Card>
        <Flex vertical gap="small">
          <div className={styles.line}>
            <Flex gap="small" align="center" wrap>
              <Typography.Text strong>{t('intro')}</Typography.Text>
              <Tag>
                {t('api')} v{inventory.engine}
              </Tag>
            </Flex>
            <Flex gap="small" wrap>
              <UpgradeImpact engine={inventory.engine} />
              <PartnerAccess inventory={inventory} catalog={catalog} />
              <Button
                aria-label={s('refresh')}
                title={s('refresh')}
                icon={<ReloadOutlined />}
                onClick={reload}
                disabled={reading}
                data-testid="studio-ext-refresh"
              />
              <input
                hidden
                ref={upload}
                type="file"
                data-testid="studio-ext-upload"
                accept=".ocx.json,.json,application/json"
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  e.currentTarget.value = '';
                  if (file) void select(file);
                }}
              />
              <Button
                icon={<UploadOutlined />}
                type="primary"
                loading={reading}
                onClick={() => upload.current?.click()}
              >
                {t('upload')}
              </Button>
            </Flex>
          </div>
          <Typography.Text type="secondary">{t('uploadHint')}</Typography.Text>
          {error && (
            <Alert
              type="error"
              showIcon
              title={error}
              data-testid="studio-ext-error"
            />
          )}
        </Flex>
      </Card>
      {available && (
        <Card>
          <Flex vertical gap="middle">
            <div className={styles.line}>
              <Identity manifest={starter} />
              <Tag color="blue">
                {t(available === 'start' ? 'starter' : 'newer')}
              </Tag>
            </div>
            <div className={styles.line}>
              <Typography.Text style={{ flex: '1 1 300px' }}>
                {t('starterHint')}
              </Typography.Text>
              <Button
                disabled={reading}
                onClick={() => open(starter)}
                data-testid="studio-ext-starter"
                icon={<AppstoreAddOutlined />}
              >
                {t(available === 'start' ? 'review' : 'upgrade')}
              </Button>
            </div>
          </Flex>
        </Card>
      )}
      <Typography.Title level={5} style={{ margin: 0 }}>
        {t('inventory')} · {items.length}
      </Typography.Title>
      {items.length === 0 ? (
        <Card>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={s('noModules')}
          />
        </Card>
      ) : (
        items.map((item) => (
          <Installed
            key={item.moduleId}
            item={item}
            open={show}
            reload={reload}
          />
        ))
      )}
      {action && (
        <ExtensionForm
          {...action}
          catalog={catalog}
          onClose={() => show(undefined)}
          onSaved={reload}
        />
      )}
    </Flex>
  );
}
function LoadedCenter() {
  const { loading, failed, data, retry } = useResource(
    useCallback(async () => {
      const [catalog, inventory] = await Promise.all([
        studio.catalog(token()),
        studio.extensions(token()),
      ]);
      return { catalog, inventory };
    }, []),
  );
  if (loading)
    return (
      <Card>
        <Skeleton active />
      </Card>
    );
  // A broken installation can prevent loading the full inventory. Keep the
  // independent read-only diagnosis available to authorized administrators.
  if (failed || !data)
    return (
      <Flex vertical gap="middle" data-testid="studio-ext-unavailable">
        <LoadFailure retry={retry} />
        <div>
          <UpgradeImpact engine={extensionEngine} />
        </div>
      </Flex>
    );
  return <CenterBoard {...data} reload={retry} />;
}
export default function Extensions() {
  const { t } = useExtensionText();
  const { canInstallStudio, canReadStudio, canManageStudio } = useAccess();
  return (
    <PageContainer title={t('title')}>
      {canInstallStudio && canReadStudio && canManageStudio ? (
        <LoadedCenter />
      ) : (
        <Alert showIcon type="warning" title={t('needAccess')} />
      )}
    </PageContainer>
  );
}
