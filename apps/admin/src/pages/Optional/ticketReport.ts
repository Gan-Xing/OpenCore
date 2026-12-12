import type {
  TicketDashboardSummary,
  TicketPage,
  TicketQueryRequest,
  TicketStatus,
  TicketSummary,
} from '@opencore/sdk';

export type TicketReportRow = Pick<
  TicketSummary,
  'number' | 'title' | 'status' | 'assignee' | 'createdAt'
>;

export function ticketCount(
  summary: Pick<TicketDashboardSummary, 'total' | 'byStatus'>,
  status?: TicketStatus,
): number {
  if (!status) return summary.total;
  return summary.byStatus.find((entry) => entry.key === status)?.count ?? 0;
}

// Re-read the selected group on export. Never download a partial file after a
// failed request, tenant switch or pagination drift during concurrent updates.
export async function collectTicketReport(
  readPage: (query: TicketQueryRequest) => Promise<TicketPage>,
  expectedCount: number,
  status?: TicketStatus,
): Promise<TicketReportRow[]> {
  const rows: TicketReportRow[] = [];
  const seen = new Set<string>();
  let tenantId: string | undefined;
  for (let page = 1; rows.length < expectedCount; page++) {
    const result = await readPage({ status, page, pageSize: 100 });
    if (
      result.total !== expectedCount ||
      result.page !== page ||
      !result.items.length
    ) {
      throw new Error('Ticket page changed during export');
    }
    for (const item of result.items) {
      tenantId ??= item.tenantId;
      if (
        item.tenantId !== tenantId ||
        seen.has(item.id) ||
        (status && item.status !== status) ||
        rows.length >= expectedCount
      ) {
        throw new Error('Inconsistent ticket rows during export');
      }
      seen.add(item.id);
      const { number, title, status: ticketStatus, assignee, createdAt } = item;
      rows.push({ number, title, status: ticketStatus, assignee, createdAt });
    }
  }
  return rows;
}
