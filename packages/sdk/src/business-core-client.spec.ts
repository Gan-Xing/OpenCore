import { createBusinessCoreClient } from './business-core-client';
import type { SdkRequest } from './rbac-client';

describe('createBusinessCoreClient', () => {
  it('exposes business core methods over the business API paths', async () => {
    const calls: Array<{ path: string; method?: string }> = [];
    const request: SdkRequest = async (path, options) => {
      calls.push({ method: options?.method, path });
      return {} as never;
    };
    const client = createBusinessCoreClient(request);

    await client.exportBusinessCore('token', {
      page: 1,
      pageSize: 20,
      resource: 'customers',
    });
    await client.createFollowUp('token', {
      content: 'Called.',
      createdBy: 'admin',
      method: 'call',
      targetId: 'customer 1',
      targetType: 'customer',
    });
    await client.listAuditEvents('token', {
      targetId: 'customer 1',
      targetType: 'customer',
    });
    await client.listActivities('token', { targetType: 'contract' });
    await client.listAuditEvents('token', { targetType: 'receivable' });
    await client.completeTask('token', 'task-id', {});

    await client.listTasks('token', {
      priority: 'urgent',
      overdue: false,
      targetId: 'customer 1',
    });
    await client.reassignTask('token', 'task 1', { assignee: 'ops' });
    await client.rescheduleTask('token', 'task 1', {
      dueAt: '2026-07-06T09:00:00.000Z',
    });
    await client.cancelTask('token', 'task 1', { reason: 'Duplicate' });

    expect(calls).toEqual([
      { path: '/business/core/export?page=1&pageSize=20&resource=customers' },
      { path: '/business/core/follow-ups', method: 'POST' },
      {
        path: '/business/core/audit-events?targetId=customer+1&targetType=customer',
      },
      { path: '/business/core/activity?targetType=contract' },
      { path: '/business/core/audit-events?targetType=receivable' },
      { path: '/business/core/tasks/task-id/complete', method: 'PATCH' },
      {
        path: '/business/core/tasks?priority=urgent&overdue=false&targetId=customer+1',
      },
      { path: '/business/core/tasks/task%201/assign', method: 'PATCH' },
      { path: '/business/core/tasks/task%201/reschedule', method: 'PATCH' },
      { path: '/business/core/tasks/task%201/cancel', method: 'PATCH' },
    ]);
  });
});
