import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ConfigProvider } from 'antd';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NoticeBell } from './NoticeBell';

const api = vi.hoisted(() => ({
  access: vi.fn(),
  model: vi.fn(),
  push: vi.fn(),
  count: vi.fn(),
  preview: vi.fn(),
  page: vi.fn(),
  mark: vi.fn(),
  markAll: vi.fn(),
}));

vi.mock('@umijs/max', () => ({
  history: { push: api.push },
  useAccess: api.access,
  useModel: api.model,
  useIntl: () => ({
    formatMessage: (
      { defaultMessage }: { defaultMessage: string },
      values?: Record<string, string>,
    ) =>
      defaultMessage.replace(
        /\{(\w+)\}/g,
        (_, field: string) => values?.[field] ?? field,
      ),
    formatDate: () => '2026-12-12',
  }),
}));
vi.mock('@/services/opencore/platform', () => ({
  getOpenCoreSystemNoticeUnreadCount: api.count,
  listOpenCoreUnreadSystemNotices: api.preview,
  pageOpenCoreSystemNoticeInbox: api.page,
  markOpenCoreSystemNoticesRead: api.mark,
  markAllOpenCoreSystemNoticesRead: api.markAll,
}));

const account = (tenantId: string) => ({
  initialState: {
    currentUser: { id: 'worker', activeTenant: { id: tenantId } },
  },
});
const notice = (id: string, read = false) => ({
  id,
  title: 'Notice ' + id,
  content: 'Message ' + id,
  type: 'security',
  createdAt: '2026-12-12T10:00:00Z',
  read,
});
const bell = () => screen.getByRole('button', { name: 'System notice inbox' });
const header = () => (
  <ConfigProvider theme={{ token: { motion: false } }}>
    <NoticeBell />
  </ConfigProvider>
);

describe('notice bell', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.access.mockReturnValue({ canReadSystemNotices: false });
    api.model.mockReturnValue(account('company-a'));
    api.count.mockResolvedValue({ unreadCount: 2 });
    api.preview.mockResolvedValue([notice('A')]);
    api.page.mockImplementation(async ({ page, pageSize }) => ({
      page,
      pageSize,
      total: pageSize + 1,
      items: [notice(String(page))],
    }));
    api.mark.mockResolvedValue({ unreadCount: 1 });
    api.markAll.mockResolvedValue({ unreadCount: 0 });
  });

  it('lets employees page, read and refresh their personal inbox without a protected navigation', async () => {
    render(header());
    fireEvent.click(bell());
    const dialog = within(await screen.findByRole('dialog'));
    await dialog.findByText('Message 1');
    fireEvent.click(dialog.getByTitle('2'));
    await dialog.findByText('Message 2');
    expect(api.page).toHaveBeenCalledWith({ page: 2, pageSize: 5 });
    api.page.mockResolvedValue({
      page: 2,
      pageSize: 5,
      total: 6,
      items: [notice('2', true)],
    });
    api.count.mockResolvedValue({ unreadCount: 1 });
    fireEvent.click(dialog.getByRole('button', { name: 'Mark Notice 2 read' }));
    await dialog.findByText('Already read');
    expect(api.mark).toHaveBeenCalledWith({ ids: ['2'] });
    api.count.mockResolvedValue({ unreadCount: 0 });
    fireEvent.click(dialog.getByRole('button', { name: 'Mark all read' }));
    await waitFor(() => expect(api.markAll).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(
        dialog.getByRole('button', { name: 'Mark all read' }),
      ).toBeDisabled(),
    );
    api.page.mockResolvedValue({
      page: 2,
      pageSize: 5,
      total: 6,
      items: [notice('new')],
    });
    fireEvent.click(dialog.getByRole('button', { name: 'Refresh' }));
    await dialog.findByText('Message new');
    expect(api.push).not.toHaveBeenCalled();
  });

  it('shows an unavailable inbox with a working retry, not a false empty result', async () => {
    api.page.mockRejectedValueOnce(new Error('offline'));
    render(header());
    fireEvent.click(bell());
    const retry = await screen.findByRole('button', { name: 'Retry' });
    expect(screen.queryByText('No unread system notices')).toBeNull();
    fireEvent.click(retry);
    await screen.findByText('Message 1');
  });

  it('retries a failed read on the same notification', async () => {
    api.mark.mockRejectedValueOnce(new Error('offline'));
    render(header());
    fireEvent.click(bell());
    fireEvent.click(
      await screen.findByRole('button', { name: 'Mark Notice 1 read' }),
    );
    const retry = await screen.findByRole('button', { name: 'Retry' });
    expect(screen.queryByText('Already read')).toBeNull();
    api.page.mockResolvedValue({
      page: 1,
      pageSize: 5,
      total: 1,
      items: [notice('1', true)],
    });
    fireEvent.click(retry);
    await screen.findByText('Already read');
    expect(api.mark.mock.calls).toEqual([[{ ids: ['1'] }], [{ ids: ['1'] }]]);
  });

  it('shows a failed preview and offers a retry to managers instead of a zero badge', async () => {
    api.access.mockReturnValue({ canReadSystemNotices: true });
    api.count.mockRejectedValueOnce(new Error('offline'));
    render(header());
    await waitFor(() =>
      expect(bell()).toHaveAttribute(
        'title',
        'Unable to load live system notice inbox.',
      ),
    );
    fireEvent.click(bell());
    fireEvent.click(await screen.findByText('Retry'));
    await waitFor(() => expect(api.count).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('No unread system notices')).toBeNull();
  });

  it('drops in-flight inbox pages and closes the drawer when the same user changes company', async () => {
    let resolveOld!: (page: unknown) => void;
    api.page.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveOld = resolve;
      }),
    );
    const { rerender } = render(header());
    fireEvent.click(bell());
    await waitFor(() => expect(api.page).toHaveBeenCalledTimes(1));
    api.model.mockReturnValue(account('company-b'));
    rerender(header());
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(bell());
    await screen.findByText('Message 1');
    await act(async () =>
      resolveOld({ page: 1, pageSize: 5, total: 1, items: [notice('old')] }),
    );
    expect(screen.queryByText('Message old')).toBeNull();
    expect(screen.getByText('Message 1')).toBeInTheDocument();
  });

  it('keeps the existing manager dropdown and management inbox route', async () => {
    api.access.mockReturnValue({ canReadSystemNotices: true });
    render(header());
    fireEvent.click(bell());
    fireEvent.click(await screen.findByText('Notice A'));
    await waitFor(() =>
      expect(api.push).toHaveBeenCalledWith('/system/notices?tab=inbox'),
    );
    expect(api.mark).toHaveBeenCalledWith({ ids: ['A'] });
    expect(api.page).not.toHaveBeenCalled();
  });

  it('never redirects after a read finishes in an old company', async () => {
    api.access.mockReturnValue({ canReadSystemNotices: true });
    let finish!: () => void;
    api.mark.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    const { rerender } = render(header());
    fireEvent.click(bell());
    fireEvent.click(await screen.findByText('Notice A'));
    await waitFor(() => expect(api.mark).toHaveBeenCalledTimes(1));
    api.model.mockReturnValue(account('company-b'));
    api.access.mockReturnValue({ canReadSystemNotices: false });
    rerender(header());
    await act(async () => finish());
    expect(api.push).not.toHaveBeenCalled();
    expect(screen.queryByText('Notice A')).toBeNull();
  });
});
