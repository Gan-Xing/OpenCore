import type { IntegrationTemplateSummary } from '@opencore/sdk';
import { useAccess, useIntl } from '@umijs/max';
import { Alert, Form, Input, Modal, Select } from 'antd';
import { useEffect, useState } from 'react';
import { getOpenCoreIntegrationProviderHealthAudit } from '@/services/opencore/platform';
import { getDeliveryOptions } from './deliveryTest';

export type DeliveryTestValues = {
  providerCode: string;
  recipient: string;
};

type Props = {
  template: IntegrationTemplateSummary;
  sending: boolean;
  onCancel: () => void;
  onSend: (values: DeliveryTestValues) => void;
};

export function DeliveryTestModal({
  template,
  sending,
  onCancel,
  onSend,
}: Props) {
  const intl = useIntl();
  const { canReadIntegrationProviders } = useAccess();
  const [form] = Form.useForm<DeliveryTestValues>();
  const [options, setOptions] =
    useState<ReturnType<typeof getDeliveryOptions>>();
  const [failed, setFailed] = useState(false);
  const mail = template.channel === 'mail';
  const t = (id: string, defaultMessage: string) =>
    intl.formatMessage({ id, defaultMessage });

  useEffect(() => {
    if (!canReadIntegrationProviders) return;
    let active = true;
    getOpenCoreIntegrationProviderHealthAudit()
      .then(({ providers }) => {
        if (!active) return;
        const enabled = getDeliveryOptions(
          providers.map((row) => row.provider),
          template.channel,
        );
        setOptions(enabled);
        if (enabled.length === 1)
          form.setFieldValue('providerCode', enabled[0].value);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [canReadIntegrationProviders, form, template.channel]);

  return (
    <Modal
      open
      title={template.name}
      confirmLoading={sending}
      okText={t('pages.integrations.test.send', 'Send test')}
      okButtonProps={{
        disabled: canReadIntegrationProviders && !options?.length,
      }}
      onCancel={() => {
        if (!sending) onCancel();
      }}
      onOk={() => form.submit()}
    >
      <Form
        form={form}
        layout="vertical"
        onFinish={(values) => {
          if (!sending) onSend(values);
        }}
      >
        <Form.Item
          name="providerCode"
          label={t('pages.integrations.test.provider', 'Delivery provider')}
          rules={[{ required: true, whitespace: true }]}
        >
          {canReadIntegrationProviders ? (
            <Select options={options} loading={!failed && !options} />
          ) : (
            <Input
              autoComplete="off"
              placeholder={t(
                'pages.integrations.test.providerCode',
                'Enter the configured provider code',
              )}
            />
          )}
        </Form.Item>
        {failed ? (
          <Alert
            showIcon
            type="error"
            message={t(
              'pages.integrations.test.loadFailed',
              'Unable to load providers. Reopen to retry.',
            )}
          />
        ) : (
          options?.length === 0 && (
            <Alert
              showIcon
              type="warning"
              message={t(
                'pages.integrations.test.unconfigured',
                'No active delivery provider configured.',
              )}
            />
          )
        )}
        <Form.Item
          name="recipient"
          label={
            mail
              ? t('pages.integrations.test.email', 'Test email address')
              : t('pages.integrations.test.phone', 'Test phone number')
          }
          rules={[
            { required: true },
            mail
              ? { type: 'email' }
              : {
                  pattern: /^\+?[1-9]\d{6,14}$/,
                  message: t(
                    'pages.integrations.test.invalidPhone',
                    'Enter a valid phone number.',
                  ),
                },
          ]}
        >
          <Input type={mail ? 'email' : 'tel'} autoComplete="off" />
        </Form.Item>
      </Form>
    </Modal>
  );
}
