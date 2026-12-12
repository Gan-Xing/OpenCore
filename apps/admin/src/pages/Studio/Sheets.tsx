import {
  DownloadOutlined,
  FileExcelOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import type {
  StudioImport,
  StudioModule,
  StudioQuery,
  StudioValues,
} from '@opencore/sdk';
import { useAccess } from '@umijs/max';
import {
  Alert,
  Button,
  Flex,
  Modal,
  Space,
  Table,
  Typography,
  message,
} from 'antd';
import { useRef, useState } from 'react';
import { downloadBase64File } from '../shared/downloadBase64File';
import { studio, token } from './client';
import { display } from './RecordDialogs';
import { useStudioText } from './messages';
import { filterQuery, readBase64 } from './workspace';

type Props = { module: StudioModule; onImported: () => void };

function ImportPreview({
  module,
  template,
  onCancel,
  onImported,
}: Props & { template?: () => void; onCancel: () => void }) {
  const t = useStudioText();
  const file = useRef<HTMLInputElement>(null);
  const [checked, setChecked] = useState<{
    name: string;
    contentBase64: string;
    result: StudioImport;
  }>();
  const [busy, lock] = useState<'read' | 'write'>();
  const [failure, fail] = useState<
    'fileError' | 'checkFailed' | 'commitUnknown'
  >();
  const result = checked?.result;
  const valid = !!result && result.valid > 0 && result.errors.length === 0;
  const select = async (input: File) => {
    setChecked(undefined);
    fail(undefined);
    lock('read');
    let contentBase64: string;
    try {
      if (
        !/\.xlsx$/i.test(input.name) ||
        !input.size ||
        input.size > 1024 * 1024
      )
        throw Error();
      contentBase64 = await readBase64(input);
    } catch {
      fail('fileError');
      lock(undefined);
      return;
    }
    try {
      const report = await studio.importSheet(token(), module.id, {
        version: module.version,
        contentBase64,
        commit: false,
      });
      setChecked({ result: report, contentBase64, name: input.name });
    } catch {
      fail('checkFailed');
    } finally {
      lock(undefined);
    }
  };
  const commit = async () => {
    if (!checked || !valid || busy) return;
    lock('write');
    try {
      const received = await studio.importSheet(token(), module.id, {
        version: module.version,
        contentBase64: checked.contentBase64,
        commit: true,
      });
      if (received.errors.length || !received.inserted) {
        setChecked({ ...checked, result: received });
        return;
      }
      message.success(`${t('inserted')} · ${received.inserted}`);
      onImported();
    } catch {
      setChecked(undefined);
      fail('commitUnknown');
    } finally {
      lock(undefined);
    }
  };
  return (
    <Modal
      open
      title={`${t('importXlsx')} · ${module.definition.name}`}
      width={780}
      onCancel={onCancel}
      closable={!busy}
      keyboard={!busy}
      mask={{ closable: !busy }}
      footer={
        <Flex gap="small" justify="end">
          <Button onClick={onCancel} disabled={!!busy}>
            {t('cancel')}
          </Button>
          <Button
            data-testid="studio-import-confirm"
            type="primary"
            onClick={commit}
            disabled={!valid || !!busy}
            loading={busy === 'write'}
          >
            {t('commit')}
          </Button>
        </Flex>
      }
    >
      <Flex vertical gap="small">
        <Typography.Paragraph type="secondary">
          {t('importHelp')}
        </Typography.Paragraph>
        <Flex align="center" gap="small" wrap>
          {template && (
            <Button
              icon={<DownloadOutlined />}
              onClick={template}
              data-testid="studio-template"
            >
              {t('template')}
            </Button>
          )}
          <input
            type="file"
            accept=".xlsx"
            ref={file}
            hidden
            disabled={!!busy}
            data-testid="studio-import-file"
            onChange={(event) => {
              const selected = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (selected) void select(selected);
            }}
          />
          <Button
            icon={<UploadOutlined />}
            disabled={!!busy}
            loading={busy === 'read'}
            onClick={() => file.current?.click()}
          >
            {t('chooseFile')}
          </Button>
          <Typography.Text ellipsis>{checked?.name}</Typography.Text>
        </Flex>
        {failure && <Alert showIcon type="error" title={t(failure)} />}
        {result && (
          <>
            <Alert
              type={valid ? 'success' : 'warning'}
              showIcon
              title={
                t('validRows') +
                ' · ' +
                result.valid +
                '　' +
                t('errors') +
                ' · ' +
                result.errors.length
              }
              description={valid ? undefined : t('importErrors')}
            />
            {result.errors.length > 0 && (
              <Table
                size="small"
                rowKey="index"
                data-testid="studio-import-errors"
                pagination={{ pageSize: 5, showSizeChanger: false }}
                dataSource={result.errors.map((e, index) => ({ ...e, index }))}
                columns={[
                  { title: t('line'), dataIndex: 'row', width: 96 },
                  { title: t('message'), dataIndex: 'message' },
                ]}
              />
            )}
            {result.preview.length > 0 && (
              <>
                <Typography.Text strong>{t('importPreview')}</Typography.Text>
                <Table
                  size="small"
                  pagination={false}
                  rowKey="index"
                  data-testid="studio-import-preview"
                  scroll={{ x: module.definition.fields.length * 140, y: 340 }}
                  dataSource={result.preview.map((values, index) => ({
                    values,
                    index,
                  }))}
                  columns={module.definition.fields.map((f) => ({
                    title: f.label,
                    key: f.key,
                    ellipsis: true,
                    width: 140,
                    render: (_v: unknown, r: { values: StudioValues }) =>
                      display(r.values[f.key], t),
                  }))}
                />
              </>
            )}
          </>
        )}
      </Flex>
    </Modal>
  );
}

export function Sheets({
  module,
  query,
  onImported,
}: Props & { query: StudioQuery }) {
  const { canExportStudio, canImportStudio } = useAccess();
  const t = useStudioText();
  const [busy, setBusy] = useState<'csv' | 'xlsx'>();
  const [opened, show] = useState(false);
  const download = async (format: 'csv' | 'xlsx', template = false) => {
    if (busy) return;
    setBusy(format);
    try {
      const { fileName, contentBase64 } = await studio.exportSheet(
        token(),
        module.id,
        {
          query: template ? {} : filterQuery(query),
          format,
          ...(template ? { template: true } : {}),
        },
      );
      downloadBase64File(
        fileName,
        contentBase64,
        format === 'xlsx'
          ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          : 'text/csv;charset=utf-8',
      );
    } catch {
      message.error(t('loadError'));
    } finally {
      setBusy(undefined);
    }
  };
  return (
    <>
      {module.canWrite && canImportStudio && (
        <Button
          icon={<UploadOutlined />}
          data-testid="studio-import"
          onClick={() => show(true)}
        >
          {t('importXlsx')}
        </Button>
      )}
      {canExportStudio && (
        <Space.Compact>
          <Button
            icon={<FileExcelOutlined />}
            disabled={!!busy}
            data-testid="studio-export-xlsx"
            loading={busy === 'xlsx'}
            onClick={() => download('xlsx')}
          >
            {t('exportXlsx')}
          </Button>
          <Button
            data-testid="studio-export-csv"
            disabled={!!busy}
            loading={busy === 'csv'}
            onClick={() => download('csv')}
          >
            {t('exportCsv')}
          </Button>
        </Space.Compact>
      )}
      {opened && (
        <ImportPreview
          module={module}
          onCancel={() => show(false)}
          onImported={() => {
            show(false);
            onImported();
          }}
          template={canExportStudio ? () => download('xlsx', true) : undefined}
        />
      )}
    </>
  );
}
