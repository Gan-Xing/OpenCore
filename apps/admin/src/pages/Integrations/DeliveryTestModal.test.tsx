import type { IntegrationTemplateSummary } from '@opencore/sdk';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { message } from 'antd';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeliveryTestModal } from './DeliveryTestModal';
import { RetryOutboxButton } from './RetryOutboxButton';

const mocks = vi.hoisted(() => ({
  health: vi.fn(),
  retry: vi.fn(),
  access: {
    canReadIntegrationProviders: true,
    canManageMailIntegration: true,
    canManageSmsIntegration: false,
  },
}));
// Ant Design's static toasts mount outside the component tree and survive
// cleanup(). Keep the real modal and confirmation, and assert the toast calls.
vi.mock('antd', async (importOriginal) => {
  const actual = await importOriginal<typeof import('antd')>();
  return {
    ...actual,
    message: { ...actual.message, info: vi.fn(), error: vi.fn() },
  };
});
vi.mock('@umijs/max', () => ({
  useAccess: () => mocks.access,
  useIntl: () => ({
    formatMessage: ({ defaultMessage }: { defaultMessage: string }) =>
      defaultMessage,
  }),
}));
vi.mock('@/services/opencore/platform', () => ({
  getOpenCoreIntegrationProviderHealthAudit: mocks.health,
  retryOpenCoreIntegrationOutbox: mocks.retry,
}));

const template: IntegrationTemplateSummary = {
  id: '1',
  code: 'mail.welcome',
  tenantId: 'a',
  name: 'Welcome',
  enabled: true,
  body: 'Hi',
  channel: 'mail',
};
const provider = {
  code: 'active.smtp',
  name: 'Provider',
  enabled: true,
  type: 'mail',
  config: { adapter: 'smtp' },
};
const send = vi.fn();
const open = () =>
  render(
    <DeliveryTestModal
      template={template}
      sending={false}
      onCancel={vi.fn()}
      onSend={send}
    />,
  );

describe('delivery actions', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.access.canReadIntegrationProviders = true;
  });
  afterEach(cleanup);

  it('requires the operator to enter a valid recipient and targets the enabled adapter', async () => {
    mocks.health.mockResolvedValue({ providers: [{ provider }] });
    open();
    const button = screen.getByRole('button', { name: 'Send test' });
    await waitFor(() => expect(button).toBeEnabled());
    const email = screen.getByLabelText('Test email address');
    expect(email).toHaveValue('');
    fireEvent.change(email, { target: { value: 'operator@example.test' } });
    fireEvent.click(button);
    await waitFor(() =>
      expect(send).toHaveBeenCalledWith({
        providerCode: 'active.smtp',
        recipient: 'operator@example.test',
      }),
    );
  });

  it('does not offer test delivery with only a sandbox configured', async () => {
    mocks.health.mockResolvedValue({
      providers: [
        { provider: { ...provider, config: { adapter: 'sandbox' } } },
      ],
    });
    open();
    await screen.findByText(/No active delivery provider/);
    expect(screen.getByRole('button', { name: 'Send test' })).toBeDisabled();
    expect(send).not.toHaveBeenCalled();
  });

  it('does not query provider records without read access', () => {
    mocks.access.canReadIntegrationProviders = false;
    open();
    expect(screen.getByLabelText('Delivery provider')).toHaveValue('');
    expect(mocks.health).not.toHaveBeenCalled();
  });

  it('only allows retrying a failed message with channel management permission', async () => {
    const onQueued = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(
      <RetryOutboxButton
        record={{ id: '1', channel: 'sms', status: 'failed' }}
        onQueued={onQueued}
      />,
    );
    expect(screen.queryByText('Queue retry')).toBeNull();
    rerender(
      <RetryOutboxButton
        record={{ id: '2', channel: 'mail', status: 'sent' }}
        onQueued={onQueued}
      />,
    );
    expect(screen.queryByText('Queue retry')).toBeNull();
    mocks.retry.mockResolvedValue({ status: 'queued' });
    rerender(
      <RetryOutboxButton
        record={{ id: '3', channel: 'mail', status: 'failed' }}
        onQueued={onQueued}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Queue retry' }));
    expect(mocks.retry).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'OK' }));
    await waitFor(() => expect(onQueued).toHaveBeenCalledTimes(1));
    expect(mocks.retry).toHaveBeenCalledWith('mail', '3');
    expect(message.info).toHaveBeenCalledWith(
      'Queued for retry. Check the outbox after processing.',
    );
    expect(message.error).not.toHaveBeenCalled();
  });

  it('reports an unsuccessful retry without marking the message as queued', async () => {
    const onQueued = vi.fn();
    mocks.retry.mockResolvedValue({ status: 'failed' });
    render(
      <RetryOutboxButton
        record={{ id: '4', channel: 'mail', status: 'failed' }}
        onQueued={onQueued}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Queue retry' }));
    fireEvent.click(await screen.findByRole('button', { name: 'OK' }));
    await waitFor(() =>
      expect(message.error).toHaveBeenCalledWith(
        'Unable to requeue. Refresh the outbox and retry.',
      ),
    );
    expect(mocks.retry).toHaveBeenCalledWith('mail', '4');
    expect(message.info).not.toHaveBeenCalled();
    expect(onQueued).not.toHaveBeenCalled();
  });
});
