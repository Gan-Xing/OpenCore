import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ConfigProvider, message } from 'antd';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BusinessProductSummary } from '@opencore/sdk';
import CommerceWorkspace, {
  matchQuoteProduct,
  normalizeQuoteLines,
} from './CommerceWorkspace';

const { pay } = vi.hoisted(() => ({ pay: vi.fn() }));
vi.mock('@umijs/max', () => ({
  useLocation: () => ({ search: '', pathname: '/business/receivables' }),
  useAccess: () => ({ canUpdateCommerce: true }),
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
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('uses the displayed paid total and submits a rapid double click only once', async () => {
    // Static Ant Design toasts render into a separate React root. Observe the
    // notification without leaving that root alive after the test unmounts.
    const success = vi.spyOn(message, 'success').mockImplementation(vi.fn());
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
    await act(async () => finish());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(pay).toHaveBeenCalledTimes(1);
    expect(success).toHaveBeenCalledExactlyOnceWith('Payment recorded.');
  });
});

describe('Quote lines linked to the fulfillment catalog', () => {
  const first: BusinessProductSummary = {
    id: 'p1',
    tenantId: 'org',
    sku: 'AX1',
    name: 'Bearing',
    unit: 'set',
    taxRate: '0',
    listPrice: '12.50',
    currency: 'CNY',
    status: 'active',
    createdAt: '',
    updatedAt: '',
  };
  const other = { ...first, id: 'p2', sku: 'AX2', listPrice: '19.00' };
  const legacy = { productName: first.name, unit: first.unit };
  it('keeps the precise product identity even for two rows with the same display name', () => {
    const [line] = normalizeQuoteLines(
      [
        {
          quantity: '2',
          unitPrice: '12.50',
          productId: first.id,
          productName: 'mismatch',
          productSku: other.sku,
          unit: 'box',
        },
      ],
      [first, other],
    );
    expect(line).toMatchObject({
      ...legacy,
      productId: first.id,
      productSku: first.sku,
      unitPrice: '12.50',
      quantity: '2',
    });
  });
  it('only resolves legacy lines with a unique active product and matching unit', () => {
    expect(matchQuoteProduct(legacy, [first, other])).toBeUndefined();
    expect(
      matchQuoteProduct(legacy, [first, { ...other, status: 'inactive' }]),
    ).toBe(first);
    expect(
      matchQuoteProduct({ ...legacy, productSku: 'AX2' }, [first, other]),
    ).toBe(other);
    expect(
      matchQuoteProduct({ ...legacy, productSku: 'AX2', unit: 'box' }, [
        first,
        other,
      ]),
    ).toBeUndefined();
    expect(
      matchQuoteProduct({ ...legacy, productId: 'gone' }, [first]),
    ).toBeUndefined();
    expect(() => normalizeQuoteLines([legacy], [first, other])).toThrow();
  });
});
