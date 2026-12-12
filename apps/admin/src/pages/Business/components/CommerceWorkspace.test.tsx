import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ConfigProvider } from 'antd';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import CommerceWorkspace from './CommerceWorkspace';

const { pay } = vi.hoisted(() => ({ pay: vi.fn() }));
vi.mock('@umijs/max', () => ({
  useAccess: () => ({ canUpdateBusiness: true }),
  useModel: () => ({ initialState: { currentUser: { username: 'cashier' } } }),
  useIntl: () => ({
    locale: 'en-US',
    formatMessage: ({ defaultMessage }: { defaultMessage: string }) =>
      defaultMessage,
  }),
}));
vi.mock('@/services/opencore/platform', () => ({
  getOpenCoreBusinessCommerceSummary: async () => ({}),
  pageOpenCoreBusinessProducts: async () => ({ items: [] }),
  pageOpenCoreBusinessCustomers: async () => ({ items: [] }),
  pageOpenCoreBusinessQuotes: async () => ({ items: [] }),
  pageOpenCoreBusinessContracts: async () => ({ items: [] }),
  recordOpenCoreBusinessReceivablePayment: pay,
}));
vi.mock('@ant-design/pro-components', () => ({
  PageContainer: ({ children }: { children: ReactNode }) => children,
  ProTable: ({
    columns,
  }: {
    columns: Array<{
      valueType?: string;
      render: (item: unknown, row: unknown) => ReactNode;
    }>;
  }) =>
    columns
      .find((column) => column.valueType === 'option')
      ?.render(null, {
        resource: 'receivables',
        id: 'rec-01',
        status: 'partial',
        name: 'Order',
        amount: '100.00',
        paidAmount: '31.25',
      }),
}));
vi.mock('../../shared/ReadOnlyDetailDrawer', () => ({
  ReadOnlyDetailDrawer: () => null,
}));
vi.mock('../../shared/CurrentPageExportButton', () => ({
  CurrentPageExportButton: () => null,
}));

describe('receivable payment form', () => {
  it('uses the displayed paid total and submits a rapid double click only once', async () => {
    let finish!: () => void;
    pay.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    render(
      <ConfigProvider theme={{ token: { motion: false } }}>
        <CommerceWorkspace activeResource="receivables" />
      </ConfigProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Payment' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByLabelText('Actor')).toBeNull();
    fireEvent.change(within(dialog).getByLabelText('Amount'), {
      target: { value: '31.25' },
    });
    const ok = within(dialog).getByRole('button', { name: 'OK' });
    fireEvent.click(ok);
    fireEvent.click(ok);
    await waitFor(() => expect(pay).toHaveBeenCalledTimes(1));
    expect(pay).toHaveBeenCalledWith('rec-01', {
      amount: '31.25',
      expectedPaidAmount: '31.25',
    });
    finish();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(pay).toHaveBeenCalledTimes(1);
  });
});
