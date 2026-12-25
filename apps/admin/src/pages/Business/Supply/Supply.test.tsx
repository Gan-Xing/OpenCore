import {
  fireEvent,
  render,
  screen,
  cleanup,
  waitFor,
} from '@testing-library/react';
import type { SupplyOrder } from '@opencore/sdk';
import { ConfigProvider } from 'antd';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { Actions, OrderAction } from './OrderAction';
import { OrderEditor, previewPurchase } from './OrderEditor';
import { amount, quantity, remaining, stage } from './presentation';

const ctx = vi.hoisted(() => ({
  locale: 'zh-CN',
  permissions: [] as string[],
  approve: vi.fn(),
  api: {
    purchaseOptions: vi.fn(),
    receive: vi.fn(),
    settle: vi.fn(),
    contract: vi.fn(),
    saleOptions: vi.fn(),
  },
}));
vi.mock('@umijs/max', () => ({
  useIntl: () => ({ locale: ctx.locale }),
  useModel: () => ({
    initialState: {
      permissions: ctx.permissions,
      currentUser: { username: 'buyer' },
    },
  }),
  history: { push: vi.fn() },
}));
vi.mock('@/services/opencore/platform', () => ({
  approveOpenCoreApprovalLiteRequest: ctx.approve,
  rejectOpenCoreApprovalLiteRequest: vi.fn(),
}));
vi.mock('@/requestErrorConfig', () => ({
  formatRequestErrorMessage: () => 'Retry the request',
}));
vi.mock('@ant-design/pro-components', () => ({ ProTable: () => null }));
vi.mock('./client', () => ({ api: ctx.api, token: () => 'session' }));
vi.mock('antd', async (importOriginal) => {
  const actual = await importOriginal<typeof import('antd')>();
  return {
    ...actual,
    message: { ...actual.message, success: vi.fn(), error: vi.fn() },
  };
});

const row: SupplyOrder = {
  id: 'order',
  number: 'PO-0001',
  kind: 'purchase',
  status: 'partial',
  revision: 5,
  warehouseId: 'wh',
  warehouse: 'Main',
  partner: 'Supplier',
  dueDate: '2027-03-01',
  createdAt: '2027-01-01T00:00:00Z',
  creator: 'buyer',
  mine: true,
  supplierId: 'vendor',
  amount: '10000.00',
  balance: '4000.00',
  lines: [
    {
      productId: 'ax',
      sku: 'AX-100',
      name: 'Bearing',
      unit: 'set',
      quantity: '10.00',
      fulfilled: '4.00',
      unitPrice: '1000.00',
    },
  ],
  approvals: [],
  history: [],
};
const open = (child: React.ReactNode) =>
  render(
    <ConfigProvider theme={{ zeroRuntime: true, token: { motion: false } }}>
      {child}
    </ConfigProvider>,
  );
beforeEach(() => {
  vi.resetAllMocks();
  ctx.locale = 'zh-CN';
  ctx.permissions = [];
  ctx.api.purchaseOptions.mockResolvedValue({ items: [], more: false });
});
afterEach(cleanup);
describe('Supply workspaces', () => {
  it('formats cents without precision loss, shows open quantity and renders bilingual statuses', () => {
    expect(amount('9999999999999999.99')).toBe('¥9,999,999,999,999,999.99');
    expect(amount('-4.05', 'USD')).toBe('-USD 4.05');
    expect(quantity('0.30')).toBe('0.3');
    expect(
      remaining(
        { ...row.lines[0], quantity: '10.01', fulfilled: '4.93' },
        'receive',
      ),
    ).toBe('5.08');
    expect(remaining(row.lines[0], 'returnPurchase')).toBe('4.00');
    expect(stage((_, en) => en, 'partial', 'sale').label).toBe(
      'Partly shipped',
    );
    expect(stage((zh) => zh, 'partial', 'purchase').label).toBe('部分到货');
    expect(
      previewPurchase([{ productId: 'p', quantity: '1', unitPrice: '1.234' }]),
    ).toBeUndefined();
  });
  it('adds the independent reviewer only for orders reaching the threshold', async () => {
    open(
      <OrderEditor
        area="procurement"
        start={{ original: row }}
        close={vi.fn()}
        done={vi.fn()}
      />,
    );
    const price = await screen.findByTestId('supply-price-0');
    expect(await screen.findByTestId('supply-finance')).toBeTruthy();
    fireEvent.change(price, { target: { value: '999.99' } });
    await waitFor(() =>
      expect(screen.queryByTestId('supply-finance')).toBeNull(),
    );
    expect(screen.getByTestId('supply-total').textContent).toContain(
      '9,999.90',
    );
    fireEvent.change(price, { target: { value: '1000' } });
    expect(await screen.findByTestId('supply-finance')).toBeTruthy();
    expect(screen.getByTestId('supply-total').textContent).toContain(
      '10,000.00',
    );
  });
  it('shows only the operations for the current area, role and active review assignment', () => {
    const act = vi.fn();
    const { rerender } = render(
      <Actions area="inventory" row={row} act={act} />,
    );
    expect(screen.queryByRole('button')).toBeNull();
    ctx.permissions = ['business:inventory:create'];
    rerender(<Actions area="inventory" row={row} act={act} />);
    fireEvent.click(screen.getByTestId('supply-do-receive'));
    expect(act).toHaveBeenCalledWith({ row, action: 'receive' });
    expect(screen.queryByTestId('supply-do-pay')).toBeNull();
    const pending: SupplyOrder = {
      ...row,
      status: 'pending',
      approvals: [
        {
          id: 'r',
          approver: 'lead',
          stage: 'pending',
          status: 'pending',
          canDecide: false,
        },
      ],
    };
    rerender(<Actions area="procurement" row={pending} act={act} detail />);
    expect(screen.queryByTestId('supply-do-approve')).toBeNull();
    pending.approvals[0].canDecide = true;
    rerender(<Actions area="procurement" row={pending} act={act} detail />);
    expect(screen.getByTestId('supply-do-approve')).toBeTruthy();
    expect(screen.getByTestId('supply-do-reject')).toBeTruthy();
  });
  it('blocks excess quantities, prevents double submission and reuses the exact key on a failed request', async () => {
    ctx.locale = 'en-US';
    let reject!: (error: Error) => void;
    ctx.api.receive
      .mockReturnValueOnce(
        new Promise((_, fail) => {
          reject = fail;
        }),
      )
      .mockResolvedValueOnce({});
    const done = vi.fn();
    open(
      <OrderAction
        item={{ row, action: 'receive' }}
        close={vi.fn()}
        done={done}
        updated
      />,
    );
    expect(screen.getByTestId('supply-updated').textContent).toContain(
      'latest figures',
    );
    const input = await screen.findByTestId('supply-post-0');
    const submit = screen.getByTestId('supply-save');
    expect((input as HTMLInputElement).value).toBe('6.00');
    fireEvent.change(input, { target: { value: '6.01' } });
    fireEvent.click(submit);
    expect(
      await screen.findByText('Quantity exceeds the remaining limit'),
    ).toBeTruthy();
    expect(ctx.api.receive).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '6' } });
    fireEvent.click(submit);
    fireEvent.click(submit);
    await waitFor(() => expect(ctx.api.receive).toHaveBeenCalledTimes(1));
    reject(new Error('network'));
    expect(await screen.findByText('Retry the request')).toBeTruthy();
    fireEvent.click(submit);
    await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
    expect(ctx.api.receive).toHaveBeenCalledTimes(2);
    expect(ctx.api.receive.mock.calls[1]).toEqual(
      ctx.api.receive.mock.calls[0],
    );
    expect(ctx.api.receive.mock.calls[1]).toEqual([
      'session',
      row.id,
      expect.objectContaining({
        commandKey: expect.any(String),
        revision: 5,
        action: 'receive',
        lines: [{ productId: 'ax', quantity: '6' }],
      }),
    ]);
  });
  it('requires an offline payment reference and prevents paying beyond actual receipts', async () => {
    const done = vi.fn();
    open(
      <OrderAction item={{ row, action: 'pay' }} close={vi.fn()} done={done} />,
    );
    const submit = screen.getByTestId('supply-save');
    fireEvent.click(submit);
    await waitFor(() =>
      expect(document.querySelector('.ant-form-item-has-error')).toBeTruthy(),
    );
    fireEvent.change(screen.getByTestId('supply-reference'), {
      target: { value: 'R-1' },
    });
    const input = screen.getByTestId('supply-payment');
    fireEvent.change(input, { target: { value: '4000.01' } });
    fireEvent.click(submit);
    expect(await screen.findByText('金额超过待结算余额')).toBeTruthy();
    expect(ctx.api.settle).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '4000.00' } });
    fireEvent.click(submit);
    await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
    expect(ctx.api.settle).toHaveBeenCalledWith(
      'session',
      'order',
      expect.objectContaining({
        amount: '4000.00',
        reference: 'R-1',
        action: 'pay',
      }),
    );
  });
});
