import type { IntegrationOutboxSummary } from '@opencore/sdk';
import { useAccess, useIntl } from '@umijs/max';
import { Button, Popconfirm, message } from 'antd';
import { useState } from 'react';
import { retryOpenCoreIntegrationOutbox } from '@/services/opencore/platform';

type Props = {
  record: Pick<IntegrationOutboxSummary, 'channel' | 'id' | 'status'>;
  onQueued: () => Promise<void>;
};

export function RetryOutboxButton({ record, onQueued }: Props) {
  const access = useAccess();
  const intl = useIntl();
  const [pending, setPending] = useState(false);
  const canManage =
    record.channel === 'mail'
      ? access.canManageMailIntegration
      : access.canManageSmsIntegration;
  if (record.status !== 'failed' || !canManage) return null;

  const t = (id: string, defaultMessage: string) =>
    intl.formatMessage({ id, defaultMessage });
  const retry = async () => {
    if (pending) return;
    setPending(true);
    try {
      const result = await retryOpenCoreIntegrationOutbox(
        record.channel,
        record.id,
      );
      if (result.status !== 'queued')
        throw new Error('Unexpected retry status');
      message.info(
        t(
          'pages.integrations.test.queued',
          'Queued for retry. Check the outbox after processing.',
        ),
      );
      await onQueued();
    } catch {
      message.error(
        t(
          'pages.integrations.test.retryFailure',
          'Unable to requeue. Refresh the outbox and retry.',
        ),
      );
    } finally {
      setPending(false);
    }
  };
  return (
    <Popconfirm
      title={t(
        'pages.integrations.test.confirmRetry',
        'Requeue this message for delivery?',
      )}
      onConfirm={retry}
    >
      <Button size="small" type="link" loading={pending}>
        {t('pages.integrations.test.retry', 'Queue retry')}
      </Button>
    </Popconfirm>
  );
}
