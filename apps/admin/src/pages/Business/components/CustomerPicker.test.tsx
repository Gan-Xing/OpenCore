import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CustomerPicker } from './CustomerPicker';

type Option = { id: string; name: string; number: string };
type Picker = {
  disabled: boolean;
  onOpenChange: (open: boolean) => void;
  showSearch: { onSearch: (term: string) => void };
  onPopupScroll: (event: {
    currentTarget: {
      scrollHeight: number;
      clientHeight: number;
      scrollTop: number;
    };
  }) => void;
  options: { value: string; label: string }[];
  labelRender: (option: { value: string }) => string;
};
const { get, list, select, permissions } = vi.hoisted(() => ({
  get: vi.fn(),
  list: vi.fn(),
  select: vi.fn((_props: Picker) => null),
  permissions: { canReadBusinessCore: true },
}));
vi.mock('antd', () => ({ Select: select, Spin: () => null }));
vi.mock('@umijs/max', () => ({
  useAccess: () => permissions,
  useIntl: () => ({ formatMessage: () => 'Customer' }),
}));
vi.mock('@/requestErrorConfig', () => ({
  formatRequestErrorMessage: () => 'Error',
}));
vi.mock('@/services/opencore/platform', () => ({
  getOpenCoreBusinessCustomer: get,
  pageOpenCoreBusinessCustomers: list,
}));

const picker = () => {
  const props = select.mock.lastCall?.[0];
  if (!props) throw new Error('Expected a rendered customer picker');
  return props;
};
const customer = (id: string): Option => ({
  id,
  name: `Company ${id}`,
  number: `CUS-${id}`,
});
const tick = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};
beforeEach(() => {
  permissions.canReadBusinessCore = true;
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});
it('retains selected labels without requesting inaccessible records', async () => {
  permissions.canReadBusinessCore = false;
  const { rerender } = render(
    <CustomerPicker
      value="101"
      record={{ customerId: '101', customerName: 'Linked' }}
    />,
  );
  expect(picker().disabled).toBe(true);
  expect(picker().labelRender({ value: '101' })).toBe('Linked');
  act(() => picker().onOpenChange(true));
  rerender(<CustomerPicker value="102" />);
  await tick();
  expect(list).not.toHaveBeenCalled();
  expect(get).not.toHaveBeenCalled();
});
it('looks up an existing id without reading the entire directory', async () => {
  get.mockResolvedValueOnce(customer('101'));
  render(<CustomerPicker value="101" disabled />);
  await tick();
  expect(get).toHaveBeenCalledWith('101');
  expect(picker().labelRender({ value: '101' })).toBe('Company 101 · CUS-101');
  expect(list).not.toHaveBeenCalled();
});
it('ignores stale results, debounces searches and appends distinct pages', async () => {
  let finish!: (value: unknown) => void;
  list
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    )
    .mockResolvedValueOnce({ page: 1, totalPages: 2, items: [customer('101')] })
    .mockResolvedValueOnce({
      page: 2,
      totalPages: 2,
      items: [customer('101'), customer('102')],
    });
  render(<CustomerPicker />);
  act(() => picker().onOpenChange(true));
  await tick();
  act(() => picker().showSearch.onSearch('C'));
  await tick(100);
  act(() => picker().showSearch.onSearch(' CUS-10 '));
  await tick(250);
  expect(list).toHaveBeenCalledTimes(2);
  expect(list).toHaveBeenLastCalledWith({
    page: 1,
    pageSize: 30,
    keyword: 'CUS-10',
  });
  await act(async () =>
    finish({ page: 1, totalPages: 1, items: [customer('other')] }),
  );
  expect(picker().options.map((row) => row.value)).toEqual(['101']);
  const scroll = () =>
    picker().onPopupScroll({
      currentTarget: { scrollHeight: 500, clientHeight: 100, scrollTop: 400 },
    });
  act(scroll);
  await tick();
  expect(list).toHaveBeenLastCalledWith({
    page: 2,
    pageSize: 30,
    keyword: 'CUS-10',
  });
  expect(picker().options.map((row) => row.value)).toEqual(['101', '102']);
  act(scroll);
  await tick();
  expect(list).toHaveBeenCalledTimes(3);
});
