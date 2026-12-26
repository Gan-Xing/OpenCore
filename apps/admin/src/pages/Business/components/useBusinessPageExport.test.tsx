import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useBusinessPageExport } from './useBusinessPageExport';

const { download, notice } = vi.hoisted(() => ({
  download: vi.fn(),
  notice: vi.fn(),
}));
vi.mock('../../shared/downloadBase64File', () => ({
  downloadBase64File: download,
}));
vi.mock('@umijs/max', () => ({
  useIntl: () => ({ formatMessage: () => 'Export' }),
}));
vi.mock('@/requestErrorConfig', () => ({
  formatRequestErrorMessage: () => 'Export failed',
}));
vi.mock('antd', () => ({
  Button: () => null,
  message: { success: notice, warning: notice, error: notice },
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('only enables export for the latest successful list response and active resource', async () => {
  const exportPage = vi.fn().mockResolvedValue({
    filename: 'accounts.csv',
    contentBase64: 'Zm9v',
    contentType: 'text/csv',
    rowCount: 1,
  });
  const { result, rerender } = renderHook(
    (tab: string) => useBusinessPageExport(tab, exportPage),
    { initialProps: 'customers' },
  );
  let resolve!: () => void;
  const pending = new Promise<void>((finish) => {
    resolve = finish;
  });
  const list = vi
    .fn()
    .mockReturnValueOnce(pending)
    .mockResolvedValue(undefined);
  let first!: Promise<unknown>;
  act(() => {
    first = result.current.loadPage({ resource: 'customers', page: 1 }, list);
  });
  expect(result.current.exportButton.props.disabled).toBe(true);
  const selected = {
    resource: 'customers',
    page: 2,
    pageSize: 10,
    keyword: 'ACME',
  };
  await act(async () => {
    await result.current.loadPage(selected, list);
  });
  expect(list).toHaveBeenLastCalledWith({
    page: 2,
    pageSize: 10,
    keyword: 'ACME',
  });
  await act(async () => {
    resolve();
    await first;
  });
  expect(result.current.exportButton.props.disabled).toBe(false);
  await act(async () => {
    result.current.exportButton.props.onClick();
  });
  expect(exportPage).toHaveBeenCalledWith(selected);
  expect(download).toHaveBeenCalledWith('accounts.csv', 'Zm9v', 'text/csv');
  rerender('leads');
  expect(result.current.exportButton.props.disabled).toBe(true);
  await act(async () => {
    await expect(
      result.current.loadPage({ resource: 'leads' }, async () => {
        throw new Error('failed');
      }),
    ).rejects.toThrow('failed');
  });
  expect(result.current.exportButton.props.disabled).toBe(true);
});

it('does not download anything for empty or rejected server responses', async () => {
  const exportPage = vi
    .fn()
    .mockResolvedValueOnce({ rowCount: 0 })
    .mockRejectedValueOnce(new Error('denied'));
  const { result } = renderHook(() =>
    useBusinessPageExport('tags', exportPage),
  );
  await act(async () => {
    await result.current.loadPage({ resource: 'tags' }, async () => []);
  });
  await act(async () => {
    result.current.exportButton.props.onClick();
  });
  await act(async () => {
    result.current.exportButton.props.onClick();
  });
  expect(notice).toHaveBeenCalledTimes(2);
  expect(download).not.toHaveBeenCalled();
});
