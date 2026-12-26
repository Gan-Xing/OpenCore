import { BadRequestException, NotFoundException } from '@nestjs/common';
import { runWithRequestContext } from '@opencore/core';
import type { PrismaService } from '@opencore/database';
import { PrismaLifecycleRepository } from '../lifecycle/prisma-lifecycle.repository';
import { PrismaBusinessRepository } from './prisma-business.repository';

const context = {
  requestId: 'task-test',
  traceId: 'task-test',
  tenantId: 'company-a',
  actorUsername: 'alice',
};

const task = {
  id: 'task-1',
  tenantId: context.tenantId,
  targetType: 'customer',
  targetId: 'customer-1',
  assignee: 'alice',
  createdBy: 'alice',
  title: 'Follow up on the quote',
  status: 'open',
  priority: 'medium',
  createdAt: new Date('2026-12-20T00:00:00Z'),
  updatedAt: new Date('2026-12-21T00:00:00Z'),
  dueAt: null,
  completedAt: null,
  canceledAt: null,
  remark: null,
};

function fixture() {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([task]),
    businessTask: {
      update: jest.fn(async ({ data }) => ({ ...task, ...data })),
    },
    businessAuditEvent: { create: jest.fn() },
  };
  const db = {
    $transaction: jest.fn((callback) => callback(tx)),
  };
  return {
    tx,
    repo: new PrismaBusinessRepository(db as unknown as PrismaService),
  };
}

describe('business task changes', () => {
  it('locks the tenant task and audits the actual operator and previous values in the transaction', async () => {
    const { tx, repo } = fixture();
    const body = { actor: 'impersonated', assignee: 'bob', reason: 'Cover' };
    await runWithRequestContext(context, () =>
      repo.reassignTask(task.id, body),
    );
    const [sql, ...values] = tx.$queryRaw.mock.calls[0];
    expect(sql.join('?')).toContain('FOR UPDATE');
    expect(values).toEqual([context.tenantId, task.id]);
    expect(tx.businessTask.update).toHaveBeenCalledWith({
      where: { tenantId_id: { tenantId: context.tenantId, id: task.id } },
      data: { assignee: 'bob' },
    });
    expect(tx.businessAuditEvent.create).toHaveBeenCalledWith({
      data: {
        tenantId: context.tenantId,
        targetType: 'customer',
        targetId: task.targetId,
        action: 'assign-task',
        actor: 'alice',
        detail: {
          taskId: task.id,
          fromAssignee: 'alice',
          toAssignee: 'bob',
          reason: 'Cover',
        },
      },
    });
  });

  it('distinguishes a retry from an attempt to edit or cancel a completed task', async () => {
    const { tx, repo } = fixture();
    tx.$queryRaw.mockResolvedValue([
      { ...task, status: 'done', completedAt: task.updatedAt },
    ]);
    await runWithRequestContext(context, async () => {
      expect((await repo.completeTask(task.id)).completedAt).toBe(
        task.updatedAt.toISOString(),
      );
      await expect(repo.cancelTask(task.id, {})).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(
        repo.reassignTask(task.id, { assignee: 'bob' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        repo.rescheduleTask(task.id, { dueAt: task.updatedAt.toISOString() }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
    expect(tx.businessTask.update).not.toHaveBeenCalled();
    expect(tx.businessAuditEvent.create).not.toHaveBeenCalled();
  });

  it('refuses missing tasks, blank assignees, invalid due dates and inverted date ranges', async () => {
    const { tx, repo } = fixture();
    tx.$queryRaw.mockResolvedValue([]);
    await runWithRequestContext(context, async () => {
      await expect(repo.cancelTask(task.id, {})).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(
        repo.reassignTask(task.id, { assignee: '  ' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        repo.rescheduleTask(task.id, { dueAt: 'not-a-date' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        repo.listTasks({ dueFrom: '2026-12-21', dueTo: '2026-12-20' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
    expect(tx.businessTask.update).not.toHaveBeenCalled();
    expect(tx.businessAuditEvent.create).not.toHaveBeenCalled();
  });

  it('only fetches customer task data for a timeline reader with core read permission', async () => {
    const empty = { findMany: jest.fn().mockResolvedValue([]) };
    const db = {
      businessCustomer: {
        findFirst: jest.fn().mockResolvedValue({ id: task.targetId }),
      },
      businessLifecycleEvent: empty,
      businessAssignmentEvent: empty,
      businessOwnerTransfer: empty,
      businessFollowUp: empty,
      businessAuditEvent: empty,
      businessTask: { findMany: jest.fn().mockResolvedValue([task]) },
    };
    const repo = new PrismaLifecycleRepository(db as unknown as PrismaService);
    const read = () => repo.listCustomerTimeline(task.targetId);
    const hidden = await runWithRequestContext(
      { ...context, actorPermissionCodes: ['business:lifecycle:read'] },
      read,
    );
    expect(hidden.total).toBe(0);
    expect(db.businessTask.findMany).not.toHaveBeenCalled();
    const visible = await runWithRequestContext(
      {
        ...context,
        actorPermissionCodes: ['business:lifecycle:read', 'business:core:read'],
      },
      read,
    );
    expect(visible.items).toMatchObject([
      { eventType: 'task', id: task.id, title: task.title },
    ]);
    expect(visible.items[0]).not.toHaveProperty('fromValue');
    expect(visible.items[0]).not.toHaveProperty('toValue');
    expect(db.businessTask.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: context.tenantId,
          targetType: 'customer',
          targetId: task.targetId,
        },
      }),
    );
  });
});
