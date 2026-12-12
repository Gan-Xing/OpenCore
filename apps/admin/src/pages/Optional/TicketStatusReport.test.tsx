import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TicketStatusReport } from './TicketStatusReport';

const mocks = vi.hoisted(() => ({
  summary: vi.fn(),
  page: vi.fn(),
  download: vi.fn(),
}));
vi.mock('@umijs/max', () => ({
  useIntl: () => ({
    locale: 'en-US',
    formatMessage: (
      { defaultMessage }: { defaultMessage: string },
      values?: { count: number },
    ) => defaultMessage.replace('{count}', String(values?.count)),
  }),
}));
vi.mock('@/services/opencore/platform', () => ({
  getOpenCoreTicketDashboardSummary: mocks.summary,
  getOpenCoreTicketPage: mocks.page,
}));
vi.mock('../shared/CurrentPageExportButton', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../shared/CurrentPageExportButton')
  >()),
  downloadCsv: mocks.download,
}));

describe('ticket report screen', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    const rows = [
      {
        id: '1',
        number: 'T-1',
        status: 'new',
        tenantId: 't',
        title: 'Replace monitor',
        createdAt: '2026-07-12T00:00:00Z',
      },
      {
        id: '2',
        number: 'T-2',
        status: 'closed',
        tenantId: 't',
        title: '=test',
        createdAt: '2026-07-12T00:00:00Z',
      },
    ];
    mocks.summary.mockResolvedValue({
      total: 2,
      byStatus: [
        { key: 'new', count: 1 },
        { key: 'closed', count: 1 },
      ],
    });
    mocks.page.mockImplementation(async ({ status, page }) => {
      const items = rows.filter((row) => !status || row.status === status);
      return { items, total: items.length, page, totalPages: 1 };
    });
  });
  afterEach(cleanup);

  it('filters details and downloads exactly the selected group with safe text cells', async () => {
    render(<TicketStatusReport />);
    await screen.findByText('T-1');
    fireEvent.click(screen.getByRole('button', { name: 'Closed 1' }));
    await waitFor(() =>
      expect(mocks.page).toHaveBeenCalledWith({
        page: 1,
        pageSize: 20,
        status: 'closed',
      }),
    );
    await screen.findByText('T-2');
    expect(screen.queryByText('T-1')).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: /Export all 1 matches/ }),
    );
    await waitFor(() => expect(mocks.download).toHaveBeenCalledTimes(1));
    const [filename, csv] = mocks.download.mock.calls[0];
    expect(filename).toBe('opencore-tickets-closed.csv');
    expect(csv).toContain('T-2');
    expect(csv).toContain("'=test");
    expect(csv).not.toContain('T-1');
  });

  it('shows an error on inconsistent counts, retries and handles an empty group', async () => {
    mocks.summary.mockResolvedValueOnce({ total: 3, byStatus: [] });
    render(<TicketStatusReport />);
    await screen.findByText(/Could not load the report/);
    expect(screen.queryByText('T-1')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Refresh/ }));
    await screen.findByText('T-1');
    fireEvent.click(screen.getByRole('button', { name: 'Processing 0' }));
    await waitFor(() =>
      expect(mocks.page).toHaveBeenCalledWith({
        page: 1,
        pageSize: 20,
        status: 'processing',
      }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Processing 0' }),
      ).toBeEnabled(),
    );
    expect(screen.queryByText('T-1')).toBeNull();
    expect(
      screen.getByRole('button', { name: /Export all 0 matches/ }),
    ).toBeDisabled();
  });
});
