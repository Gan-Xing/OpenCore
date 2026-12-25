import {
  createStudioTemplate,
  parseStudioTemplate,
  studioTemplateRef,
  type StudioModule,
  type StudioTemplateListing,
  type StudioTemplateFile,
} from '@opencore/sdk';
import {
  Alert,
  Button,
  Dropdown,
  Flex,
  Form,
  Input,
  Modal,
  Tag,
  Typography,
  message,
} from 'antd';
import { DownloadOutlined, ImportOutlined } from '@ant-design/icons';
import { useRef, useState } from 'react';
import { studio, token } from './client';
import { useStudioText } from './messages';
import { useTemplateText } from './template-messages';
import { TemplatePreview } from './TemplatePreview';
import { downloadJson } from './workspace';
import styles from './Templates.less';

type ExchangeProps = {
  items: StudioTemplateListing[];
  onDone: () => void;
};

export function TemplateExport({ item }: { item: StudioTemplateListing }) {
  const { t } = useTemplateText();
  const [busy, setBusy] = useState(false);
  const ref = studioTemplateRef(item);
  const download = async (version: number) => {
    if (busy) return;
    setBusy(true);
    try {
      const file = await studio.exportTemplate(token(), { ...ref, version });
      downloadJson(
        file.definition.code + '.v' + file.version + '.opencore.json',
        JSON.stringify(file),
      );
    } catch {
      message.error(t('unavailable'));
    } finally {
      setBusy(false);
    }
  };
  const id = 'studio-template-export-' + ref.source + '-' + ref.code;
  const props = { icon: <DownloadOutlined />, loading: busy };
  if (item.versions.length === 1)
    return (
      <Button {...props} data-testid={id} onClick={() => download(ref.version)}>
        {t('export')}
      </Button>
    );
  return (
    <Dropdown
      trigger={['click']}
      menu={{
        items: item.versions.map((version) => ({
          label: t('export') + ' v' + version,
          key: String(version),
        })),
        onClick: ({ key }) => download(Number(key)),
      }}
    >
      <Button {...props} data-testid={id}>
        {t('export')}
      </Button>
    </Dropdown>
  );
}

export function TemplateImport({ items, onDone }: ExchangeProps) {
  const { t, describe } = useTemplateText();
  const s = useStudioText();
  const input = useRef<HTMLInputElement>(null);
  const [file, preview] = useState<StudioTemplateFile>();
  const [busy, loading] = useState(false);
  const [error, notify] = useState('');
  const read = async (upload: File) => {
    loading(true);
    notify('');
    try {
      if (upload.size > 1024 * 1024) throw new Error();
      const parsed = parseStudioTemplate(
        JSON.parse((await upload.text()).replace(/^\uFEFF/, '')),
      );
      preview(parsed);
    } catch (e) {
      message.error(describe(e, 'invalid'));
    } finally {
      loading(false);
    }
  };
  const commit = async () => {
    if (!file || busy) return;
    loading(true);
    try {
      await studio.importTemplate(token(), file);
      message.success(t('imported'));
      preview(undefined);
      onDone();
    } catch (e) {
      notify(describe(e));
    } finally {
      loading(false);
    }
  };
  const previous = items.find(
    (i) =>
      i.source === 'company' &&
      i.template.definition.code === file?.definition.code,
  );
  const stale = file && previous && file.version <= previous.template.version;
  return (
    <>
      <input
        type="file"
        ref={input}
        accept="application/json,.json"
        hidden
        data-testid="studio-template-file"
        onChange={(e) => {
          const upload = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (upload) void read(upload);
        }}
      />
      <Button
        icon={<ImportOutlined />}
        loading={busy}
        onClick={() => input.current?.click()}
      >
        {t('import')}
      </Button>
      {file && (
        <Modal
          open
          title={t('import')}
          width={640}
          onCancel={() => preview(undefined)}
          onOk={commit}
          okText={t('import')}
          cancelText={s('cancel')}
          confirmLoading={busy}
          okButtonProps={{
            ...{ 'data-testid': 'studio-template-import-confirm' },
            disabled: !!stale,
          }}
          keyboard={!busy}
          closable={!busy}
          mask={{ closable: !busy }}
          cancelButtonProps={{ disabled: busy }}
        >
          <Flex vertical gap="middle" className={styles.detail}>
            <Typography.Text strong>
              {file.definition.name} · {file.definition.code}{' '}
              <Tag>
                {previous ? 'v' + previous.template.version + ' → ' : ''}v
                {file.version}
              </Tag>
            </Typography.Text>
            <TemplatePreview def={file.definition} />
            <Alert
              type={stale ? 'warning' : 'info'}
              showIcon
              title={t(stale ? 'newer' : 'importHint')}
            />
            {error && <Alert type="error" showIcon title={error} />}
          </Flex>
        </Modal>
      )}
    </>
  );
}

export function TemplatePublish({
  module,
  items,
  onDone,
  onCancel,
}: ExchangeProps & { module: StudioModule; onCancel: () => void }) {
  const { t, describe } = useTemplateText();
  const s = useStudioText();
  const [code, setCode] = useState(module.code);
  const [saving, save] = useState(false);
  const [error, notify] = useState('');
  const previousVersion =
    items.find(
      (i) => i.source === 'company' && i.template.definition.code === code,
    )?.template.version ?? 0;
  const publish = async () => {
    if (saving) return;
    save(true);
    notify('');
    try {
      createStudioTemplate(module.definition, code, previousVersion + 1);
      await studio.publishTemplate(token(), module.id, {
        revision: module.revision,
        code,
        previousVersion,
      });
      message.success(t('published'));
      onDone();
    } catch (e) {
      notify(describe(e));
      save(false);
    }
  };
  return (
    <Modal
      open
      width={660}
      title={t('fromModule') + ' · ' + module.definition.name}
      okText={t('publish')}
      cancelText={s('cancel')}
      onCancel={onCancel}
      onOk={publish}
      confirmLoading={saving}
      keyboard={!saving}
      closable={!saving}
      mask={{ closable: !saving }}
      cancelButtonProps={{ disabled: saving }}
      okButtonProps={{
        ...{ 'data-testid': 'studio-template-publish-confirm' },
        disabled: !code,
      }}
    >
      <Flex vertical gap="small" className={styles.detail}>
        <Alert type="info" showIcon title={t('publishHint')} />
        <TemplatePreview def={module.definition} />
        <Form layout="vertical" component="div">
          <Form.Item label={t('code')} extra={t('codeHelp')} required>
            <Input
              aria-label={t('code')}
              data-testid="studio-template-publish-code"
              disabled={saving}
              value={code}
              maxLength={48}
              onChange={(e) => {
                setCode(e.target.value);
                notify('');
              }}
            />
          </Form.Item>
        </Form>
        <Typography.Text strong>
          {t('version')} ·{' '}
          {previousVersion ? 'v' + previousVersion + ' → ' : ''}v
          {previousVersion + 1}
        </Typography.Text>
        {error && <Alert type="error" showIcon title={error} />}
      </Flex>
    </Modal>
  );
}
