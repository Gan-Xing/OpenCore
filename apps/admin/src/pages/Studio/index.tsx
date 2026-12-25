import {
  AppstoreOutlined,
  AppstoreAddOutlined,
  ImportOutlined,
  BlockOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { PageContainer } from '@ant-design/pro-components';
import {
  StudioRuleError,
  type StudioCatalog,
  type StudioDefinition,
} from '@opencore/sdk';
import { history, useAccess, useIntl, useLocation } from '@umijs/max';
import {
  Alert,
  Button,
  Card,
  Empty,
  Flex,
  Input,
  Skeleton,
  Typography,
  message,
  theme,
} from 'antd';
import { type CSSProperties, useCallback, useRef, useState } from 'react';
import { useExtensionText } from './extension-text';
import { TemplateLibrary } from './TemplateLibrary';
import { useTemplateText } from './template-messages';
import { Designer } from './Designer';
import { ModulePanel, ModuleState } from './ModulePanel';
import { studio, token } from './client';
import { useStudioText } from './messages';
import { LoadFailure, useResource } from './resource';
import { blankDefinition, readDefinition } from './workspace';
import styles from './studio.less';

type Editor = {
  definition: StudioDefinition;
  revision: number;
  imported?: boolean;
};

function Workspace({
  catalog,
  requested,
  refresh,
}: {
  catalog: StudioCatalog;
  requested?: string;
  refresh: (code?: string) => void;
}) {
  const t = useStudioText();
  const { locale } = useIntl();
  const { token: colors } = theme.useToken();
  const { canManageStudio, canInstallStudio } = useAccess();
  const { t: ext } = useExtensionText();
  const [choice, select] = useState(requested);
  const [search, filter] = useState('');
  const { t: templateText } = useTemplateText();
  const [library, showLibrary] = useState<'browse' | 'publish'>();
  const [editor, edit] = useState<Editor>();
  const [reading, setReading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const selected = choice
    ? catalog.modules.find((m) => m.code === choice)
    : catalog.modules[0];
  const items = catalog.modules.filter((m) =>
    [m.definition.name, m.code].some((s) =>
      s.toLowerCase().includes(search.trim().toLowerCase()),
    ),
  );
  const read = async (file: File) => {
    setReading(true);
    try {
      if (file.size > 1024 * 1024) throw Error();
      edit({
        definition: readDefinition(await file.text()),
        revision: 0,
        imported: true,
      });
    } catch (e) {
      message.error(
        e instanceof StudioRuleError
          ? locale.startsWith('zh')
            ? e.zh
            : e.message
          : t('invalidJson'),
      );
    } finally {
      setReading(false);
    }
  };
  if (canManageStudio && library)
    return (
      <TemplateLibrary
        catalog={catalog}
        publishFrom={library === 'publish' ? selected : undefined}
        onBack={() => showLibrary(undefined)}
        onOpen={refresh}
      />
    );
  if (canManageStudio && editor) {
    return (
      <Flex vertical gap="middle">
        {editor.imported && (
          <Alert type="info" title={t('reviewImport')} showIcon />
        )}
        <Designer
          key={editor.revision ? editor.definition.code : 'create'}
          initial={editor.definition}
          lockedCode={editor.revision > 0}
          catalog={catalog}
          onCancel={() => edit(undefined)}
          onSave={async (definition) => {
            const result = await studio.save(token(), {
              revision: editor.revision,
              definition,
            });
            message.success(t('draftSaved'));
            refresh(result.code);
          }}
        />
      </Flex>
    );
  }
  return (
    <Flex vertical gap="middle">
      <Flex justify="space-between" align="center" wrap gap="small">
        <Flex align="center" gap="small">
          <AppstoreOutlined />
          <Typography.Text strong>
            {t('catalog')} · {catalog.modules.length}
          </Typography.Text>
          <Button
            type="text"
            icon={<ReloadOutlined />}
            aria-label={t('refresh')}
            title={t('refresh')}
            data-testid="studio-refresh"
            onClick={() => refresh(selected?.code)}
          />
        </Flex>
        {canManageStudio && (
          <Flex gap="small" wrap>
            <Button
              type="primary"
              icon={<BlockOutlined />}
              data-testid="studio-templates"
              onClick={() => showLibrary('browse')}
            >
              {templateText('library')}
            </Button>
            {canInstallStudio && (
              <Button
                icon={<AppstoreAddOutlined />}
                data-testid="studio-extensions"
                onClick={() => history.push('/tools/extensions')}
              >
                {ext('title')}
              </Button>
            )}
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              data-testid="studio-upload-definition"
              hidden
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                e.currentTarget.value = '';
                if (file) void read(file);
              }}
            />
            <Button
              loading={reading}
              icon={<ImportOutlined />}
              onClick={() => fileInput.current?.click()}
            >
              {t('importModule')}
            </Button>
            <Button
              type="default"
              disabled={reading}
              icon={<PlusOutlined />}
              data-testid="studio-new"
              onClick={() =>
                edit({ definition: blankDefinition(), revision: 0 })
              }
            >
              {t('newModule')}
            </Button>
          </Flex>
        )}
      </Flex>
      {catalog.modules.length === 0 ? (
        <Card>
          <Empty
            description={
              <Flex vertical>
                <Typography.Text strong>
                  {t(canManageStudio ? 'buildFirst' : 'noModules')}
                </Typography.Text>
                <Typography.Text type="secondary">
                  {t(canManageStudio ? 'buildHint' : 'noAccess')}
                </Typography.Text>
              </Flex>
            }
          />
        </Card>
      ) : (
        <div
          className={styles.workspace}
          style={
            {
              '--studio-selected': colors.colorPrimaryBg,
              '--studio-border': colors.colorPrimaryBorder,
              '--studio-muted': colors.colorTextSecondary,
              '--studio-hover': colors.colorFillTertiary,
            } as CSSProperties
          }
        >
          <Card size="small" className={styles.panel}>
            <Input
              prefix={<SearchOutlined />}
              value={search}
              onChange={(e) => filter(e.target.value)}
              allowClear
              placeholder={t('searchModules')}
              aria-label={t('searchModules')}
              maxLength={80}
            />
            <nav aria-label={t('catalog')} className={styles.moduleList}>
              {items.map((m) => (
                <button
                  type="button"
                  key={m.id}
                  className={styles.module}
                  aria-pressed={m.id === selected?.id}
                  data-testid={`studio-module-${m.code}`}
                  onClick={() => select(m.code)}
                >
                  <strong>{m.definition.name}</strong>
                  <Flex align="center" gap={6} wrap justify="space-between">
                    <small>{m.code}</small>
                    <ModuleState status={m.status} />
                  </Flex>
                </button>
              ))}
              {items.length === 0 && (
                <Typography.Text type="secondary">
                  {t('missingResults')}
                </Typography.Text>
              )}
            </nav>
          </Card>
          {selected ? (
            <ModulePanel
              key={selected.id}
              module={selected}
              catalog={catalog}
              onChange={() => refresh(selected.code)}
              onTemplate={() => showLibrary('publish')}
              onEdit={() =>
                edit({
                  definition: selected.draft ?? selected.definition,
                  revision: selected.revision,
                })
              }
            />
          ) : (
            <Alert type="warning" title={t('notFound')} showIcon />
          )}
        </div>
      )}
    </Flex>
  );
}

function Catalog({ initialCode }: { initialCode?: string }) {
  const [requested, request] = useState(initialCode);
  const { data, loading, failed, retry } = useResource(
    useCallback(() => studio.catalog(token()), []),
  );
  if (loading)
    return (
      <Card>
        <Skeleton active />
      </Card>
    );
  if (failed || !data) return <LoadFailure retry={retry} />;
  return (
    <Workspace
      catalog={data}
      requested={requested}
      refresh={(code) => {
        request(code);
        retry();
      }}
    />
  );
}

export default function StudioPage({ initialCode }: { initialCode?: string }) {
  const t = useStudioText();
  const location = useLocation();
  const code =
    initialCode ??
    new URLSearchParams(location.search).get('code') ??
    undefined;
  return (
    <PageContainer title={t('title')}>
      <Catalog key={code} initialCode={code} />
    </PageContainer>
  );
}
