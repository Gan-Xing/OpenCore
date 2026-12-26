import {
  ArrowLeftOutlined,
  AppstoreOutlined,
  ApartmentOutlined,
  BuildOutlined,
  CloudDownloadOutlined,
  ContainerOutlined,
  ReloadOutlined,
  SearchOutlined,
  UpCircleOutlined,
} from '@ant-design/icons';
import type {
  StudioCatalog,
  StudioModule,
  StudioTemplateListing,
} from '@opencore/sdk';
import {
  Button,
  Card,
  Collapse,
  Empty,
  Flex,
  Input,
  Segmented,
  Skeleton,
  Tag,
  Typography,
  theme,
} from 'antd';
import { useState, useCallback, type CSSProperties } from 'react';
import { ProcurementBundle } from './ProcurementBundle';
import { studio, token } from './client';
import { LoadFailure, useResource } from './resource';
import { useStudioText } from './messages';
import { useTemplateText } from './template-messages';
import { installedModules } from './template-state';
import { TemplateInstall } from './TemplateInstall';
import {
  TemplateImport,
  TemplateExport,
  TemplatePublish,
} from './TemplateExchange';
import { TemplatePreview } from './TemplatePreview';
import styles from './Templates.less';

type Selection = { item: StudioTemplateListing; local?: StudioModule };
type Props = {
  catalog: StudioCatalog;
  publishFrom?: StudioModule;
  onBack: () => void;
  onOpen: (code: string) => void;
};

function Tile({
  catalog,
  item,
  onSelect,
  onOpen,
}: {
  catalog: StudioCatalog;
  item: StudioTemplateListing;
  onSelect: (selection: Selection) => void;
  onOpen: Props['onOpen'];
}) {
  const { t } = useTemplateText();
  const { token: colors } = theme.useToken();
  const s = useStudioText();
  const {
    source,
    template: { definition: def, version },
  } = item;
  const installed = installedModules(catalog, item);
  const defaultIcon = {
    icon: <AppstoreOutlined />,
    color: colors.colorPrimary,
    background: colors.colorPrimaryBg,
  };
  const presets = new Map([
    ['equipment', { ...defaultIcon, icon: <BuildOutlined /> }],
    [
      'supplier',
      {
        icon: <ApartmentOutlined />,
        color: colors.colorSuccess,
        background: colors.colorSuccessBg,
      },
    ],
    [
      'purchase_request',
      {
        icon: <ContainerOutlined />,
        color: colors.colorWarning,
        background: colors.colorWarningBg,
      },
    ],
  ]);
  const { icon, ...style } =
    source === 'builtin' ? (presets.get(def.code) ?? defaultIcon) : defaultIcon;
  return (
    <Card
      className={styles.tile}
      data-testid={'studio-template-' + source + '-' + def.code}
    >
      <Flex align="start" gap="small" wrap>
        <span className={styles.icon} style={style}>
          {icon}
        </span>
        <div className={styles.title}>
          <strong>{def.name}</strong>
          <Typography.Text type="secondary">
            <small>
              {def.code} · v{version}
            </small>
          </Typography.Text>
        </div>
        <Tag color={source === 'company' ? 'blue' : undefined}>{t(source)}</Tag>
      </Flex>
      {def.description && (
        <Typography.Text className={styles.summary} type="secondary">
          {def.description}
        </Typography.Text>
      )}
      <Flex wrap gap={5}>
        <Tag>
          {def.fields.length} {t('fields')}
        </Tag>
        <Tag>
          {def.steps.length} {t('steps')}
        </Tag>
        <Tag>
          {def.reports.length} {t('reports')}
        </Tag>
      </Flex>
      <Collapse
        ghost
        size="small"
        items={[
          {
            key: 'config',
            label: t('preview'),
            children: <TemplatePreview def={def} />,
          },
        ]}
      />
      <Flex gap="small" className={styles.tools} wrap>
        <Button
          icon={<CloudDownloadOutlined />}
          type={installed.length ? 'default' : 'primary'}
          data-testid={'studio-template-install-' + source + '-' + def.code}
          onClick={() => onSelect({ item })}
        >
          {t(installed.length ? 'another' : 'install')}
        </Button>
        <TemplateExport item={item} />
      </Flex>
      {installed.length > 0 && (
        <div className={styles.local}>
          {installed.map((m) => {
            const canUpgrade = (m.template?.template.version ?? 0) < version;
            return (
              <Flex
                key={m.id}
                wrap
                justify="space-between"
                gap={6}
                align="center"
              >
                <div>
                  <Typography.Text strong>{m.definition.name}</Typography.Text>
                  <div>
                    <Typography.Text type="secondary">
                      {m.code} · v{m.template?.template.version} · {s(m.status)}
                    </Typography.Text>
                  </div>
                </div>
                {canUpgrade && !m.draft && m.status !== 'uninstalled' ? (
                  <Button
                    size="small"
                    icon={<UpCircleOutlined />}
                    type="primary"
                    data-testid={'studio-template-upgrade-' + m.code}
                    onClick={() => onSelect({ item, local: m })}
                  >
                    {t('upgrade')} v{version}
                  </Button>
                ) : (
                  <Button size="small" onClick={() => onOpen(m.code)}>
                    {t('open')}
                  </Button>
                )}
                {canUpgrade && !!m.draft && (
                  <Typography.Text type="warning">
                    {t('publishFirst')}
                  </Typography.Text>
                )}
                {canUpgrade && m.status === 'uninstalled' && (
                  <Typography.Text type="warning">
                    {t('reinstall')}
                  </Typography.Text>
                )}
              </Flex>
            );
          })}
        </div>
      )}
    </Card>
  );
}

export function TemplateLibrary({
  catalog,
  publishFrom,
  onBack,
  onOpen,
}: Props) {
  const { t } = useTemplateText();
  const s = useStudioText();
  const { token: colors } = theme.useToken();
  const { data, loading, failed, retry } = useResource(
    useCallback(() => studio.templates(token()), []),
  );
  const [publishing, showPublish] = useState(!!publishFrom);
  const [selection, select] = useState<Selection>();
  const [tab, filter] = useState('all');
  const [search, find] = useState('');
  const reloadCompany = () => {
    showPublish(false);
    find('');
    filter('company');
    retry();
  };
  const items = (data ?? []).filter((item) => {
    const d = item.template.definition;
    return (
      (tab === 'all' || item.source === tab) &&
      [d.code, d.name].some((str) =>
        str.toLowerCase().includes(search.trim().toLowerCase()),
      )
    );
  });
  return (
    <Flex
      vertical
      gap="middle"
      style={{ '--tpl-divider': colors.colorBorderSecondary } as CSSProperties}
    >
      <Flex align="center" justify="space-between" wrap gap="small">
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          data-testid="studio-template-back"
          onClick={onBack}
        >
          {t('back')}
        </Button>
        {data && <TemplateImport items={data} onDone={reloadCompany} />}
      </Flex>
      <div>
        <Flex align="center" gap="small">
          <Typography.Title level={4} style={{ margin: 0 }}>
            {t('library')}
          </Typography.Title>
          <Button
            type="text"
            aria-label={s('refresh')}
            icon={<ReloadOutlined />}
            onClick={retry}
          />
        </Flex>
        <Typography.Text type="secondary">{t('intro')}</Typography.Text>
      </div>
      {loading ? (
        <Card>
          <Skeleton active />
        </Card>
      ) : failed || !data ? (
        <LoadFailure retry={retry} />
      ) : (
        <>
          <Flex gap="small" justify="space-between" wrap>
            <Segmented
              options={(['all', 'builtin', 'company'] as const).map(
                (value) => ({ value, label: t(value) }),
              )}
              value={tab}
              onChange={filter}
            />
            <Input
              prefix={<SearchOutlined />}
              value={search}
              allowClear
              placeholder={t('find')}
              aria-label={t('find')}
              maxLength={80}
              onChange={(e) => find(e.target.value)}
              style={{ maxWidth: 280 }}
            />
          </Flex>
          {tab !== 'company' && !search.trim() && (
            <ProcurementBundle catalog={catalog} onOpen={onOpen} />
          )}
          {items.length ? (
            <div className={styles.grid}>
              {items.map((item) => (
                <Tile
                  item={item}
                  catalog={catalog}
                  key={item.source + '-' + item.template.definition.code}
                  onOpen={onOpen}
                  onSelect={select}
                />
              ))}
            </div>
          ) : (
            <Card>
              <Empty description={search ? t('noResults') : t('searchHint')} />
            </Card>
          )}
          {selection && (
            <TemplateInstall
              {...selection}
              catalog={catalog}
              onCancel={() => select(undefined)}
              onDone={onOpen}
            />
          )}
          {publishing && publishFrom && (
            <TemplatePublish
              module={publishFrom}
              items={data}
              onCancel={onBack}
              onDone={reloadCompany}
            />
          )}
        </>
      )}
    </Flex>
  );
}
