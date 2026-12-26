import { DownloadOutlined } from '@ant-design/icons';
import type { BusinessExportPreview } from '@opencore/sdk';
import { useIntl } from '@umijs/max';
import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { formatRequestErrorMessage } from '@/requestErrorConfig';
import { downloadBase64File } from '../../shared/downloadBase64File';

// Use the domain endpoint, not the platform-only tool export protocol. Keep the
// page and filters of the last successful request, never a draft search form.
export function useBusinessPageExport<Q extends { resource: string }>(
  resource: string,
  exportPage: (query: Q) => Promise<BusinessExportPreview>,
) {
  const intl = useIntl();
  const sequence = useRef(0);
  const [selection, setSelection] = useState<Q>();
  const [loading, setLoading] = useState(false);

  async function loadPage<Query extends Q, Result>(
    query: Query,
    list: (params: Omit<Query, 'resource'>) => Promise<Result>,
  ): Promise<Result> {
    const current = ++sequence.current;
    setSelection(undefined);
    const { resource: _resource, ...filters } = query;
    const result = await list(filters);
    if (current === sequence.current) setSelection(query);
    return result;
  }

  const selected = selection?.resource === resource ? selection : undefined;
  async function download() {
    if (!selected || loading) return;
    setLoading(true);
    try {
      const file = await exportPage(selected);
      if (file.rowCount === 0) {
        message.warning(
          intl.formatMessage({
            id: 'component.currentPageExport.empty',
            defaultMessage: 'There is no data to export.',
          }),
        );
        return;
      }
      downloadBase64File(file.filename, file.contentBase64, file.contentType);
      message.success(
        intl.formatMessage(
          {
            id: 'component.currentPageExport.success',
            defaultMessage: 'Exported {count} current-page rows.',
          },
          { count: file.rowCount },
        ),
      );
    } catch (error) {
      message.error(formatRequestErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }
  const exportButton = (
    <Button
      key="export"
      data-testid="business-export"
      disabled={!selected}
      icon={<DownloadOutlined />}
      loading={loading}
      onClick={() => void download()}
    >
      {intl.formatMessage({
        id: 'component.currentPageExport.button',
        defaultMessage: 'Export',
      })}
    </Button>
  );
  return { loadPage, exportButton };
}
