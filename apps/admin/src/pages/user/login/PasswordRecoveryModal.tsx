import { useIntl } from '@umijs/max';
import { Alert, App, Button, Form, Input, Modal } from 'antd';
import { useState } from 'react';
import { formatRequestErrorMessage } from '@/requestErrorConfig';
import {
  confirmPasswordRecovery,
  requestPasswordRecovery,
} from '@/services/opencore/auth';

type RecoveryValues = {
  email: string;
  code: string;
  newPassword: string;
};

export function PasswordRecoveryModal({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [form] = Form.useForm<RecoveryValues>();
  const { message } = App.useApp();
  const intl = useIntl();
  const text = (id: string) =>
    intl.formatMessage({ id: `pages.login.recovery.${id}` });

  const submit = async (values: RecoveryValues) => {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      if (!email) {
        await requestPasswordRecovery(values.email.trim());
        setEmail(values.email.trim());
        return;
      }
      await confirmPasswordRecovery({
        email,
        code: values.code.trim(),
        newPassword: values.newPassword,
      });
      message.success(text('success'));
      onClose();
    } catch (caught) {
      setError(formatRequestErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      title={text('title')}
      onCancel={() => !busy && onClose()}
      footer={null}
    >
      <Form
        form={form}
        layout="vertical"
        name="password-recovery"
        onFinish={submit}
        disabled={busy}
        preserve={false}
      >
        {error && (
          <Alert
            type="error"
            showIcon
            title={error}
            style={{ marginBottom: 16 }}
          />
        )}
        {!email ? (
          <Form.Item
            name="email"
            label={text('email')}
            rules={[
              {
                required: true,
                type: 'email',
                max: 254,
                message: text('emailInvalid'),
              },
            ]}
          >
            <Input autoComplete="email" type="email" maxLength={254} />
          </Form.Item>
        ) : (
          <>
            <Alert
              type="info"
              showIcon
              title={text('sent')}
              style={{ marginBottom: 16 }}
            />
            <Form.Item
              name="code"
              label={text('code')}
              rules={[
                {
                  required: true,
                  pattern: /^[\w-]{24}$/u,
                  message: text('codeHint'),
                },
              ]}
            >
              <Input autoComplete="one-time-code" spellCheck={false} />
            </Form.Item>
            <Form.Item
              name="newPassword"
              label={text('password')}
              rules={[
                {
                  required: true,
                  min: 8,
                  max: 128,
                  message: text('passwordHint'),
                },
              ]}
            >
              <Input.Password autoComplete="new-password" maxLength={128} />
            </Form.Item>
            <Form.Item
              name="confirmPassword"
              label={text('repeat')}
              dependencies={['newPassword']}
              rules={[
                ({ getFieldValue }) => ({
                  validator(_, value) {
                    return value && value === getFieldValue('newPassword')
                      ? Promise.resolve()
                      : Promise.reject(new Error(text('mismatch')));
                  },
                }),
              ]}
            >
              <Input.Password autoComplete="new-password" maxLength={128} />
            </Form.Item>
          </>
        )}
        <Button block htmlType="submit" type="primary" loading={busy}>
          {email ? text('confirm') : text('send')}
        </Button>
        {email && (
          <Button
            block
            type="link"
            onClick={() => {
              setEmail(undefined);
              setError(undefined);
              form.setFieldsValue({ email });
            }}
          >
            {text('back')}
          </Button>
        )}
      </Form>
    </Modal>
  );
}
