import { describe, expect, it, vi } from 'vitest';
import type { TicketPage, TicketSummary } from '@opencore/sdk';
import { collectTicketReport, ticketCount } from './ticketReport';

function page(index: number, ids: string[], total = 3): TicketPage {
  return {
    items: ids.map(
      (id) =>
        ({
          id,
          title: 'Broken monitor',
          number: id,
          status: 'new',
          tenantId: 'a',
          assignee: 'bo',
          createdAt: '2026-07-14T03:04:00Z',
        }) as TicketSummary,
    ),
    page: index,
    pageSize: 2,
    total,
    totalPages: Math.ceil(total / 2),
  };
}

describe('ticket report', () => {
  it('drills down to the count of the chosen status, including empty buckets', () => {
    const summary = {
      total: 5,
      byStatus: [
        { key: 'new', count: 3 },
        { key: 'closed', count: 2 },
      ],
    };
    expect(ticketCount(summary)).toBe(5);
    expect(ticketCount(summary, 'closed')).toBe(2);
    expect(ticketCount(summary, 'processing')).toBe(0);
  });

  it('fetches every matching page of the same status, including the last partial page', async () => {
    const read = vi
      .fn()
      .mockResolvedValueOnce(page(1, ['1', '2']))
      .mockResolvedValueOnce(page(2, ['3']));
    const rows = await collectTicketReport(read, 3, 'new');
    expect(rows.map((row) => row.number)).toEqual(['1', '2', '3']);
    expect(
      read.mock.calls.map(([query]) => [query.status, query.page]),
    ).toEqual([
      ['new', 1],
      ['new', 2],
    ]);
    expect(rows[0]).not.toHaveProperty('description');
  });

  it('does not produce an incomplete or mixed report across changes', async () => {
    for (const second of [
      page(2, ['2']),
      page(2, []),
      page(2, ['3'], 4),
      page(1, ['3']),
      {
        ...page(2, ['3']),
        items: [{ ...page(2, ['3']).items[0], tenantId: 'b' }],
      },
      {
        ...page(2, ['3']),
        items: [{ ...page(2, ['3']).items[0], status: 'closed' }],
      },
    ]) {
      const read = vi
        .fn()
        .mockResolvedValueOnce(page(1, ['1', '2']))
        .mockResolvedValueOnce(second);
      await expect(collectTicketReport(read, 3, 'new')).rejects.toThrow();
    }
  });
});
