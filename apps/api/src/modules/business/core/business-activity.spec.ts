import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { runWithRequestContext } from '@opencore/core';
import type { PrismaService } from '@opencore/database';
import { PrismaBusinessRepository } from './prisma-business.repository';

const context = {
  requestId: 'test',
  traceId: 'test',
  tenantId: 'company-a',
  actorUsername: 'sales-alice',
  actorPermissionCodes: ['business:core:read', 'business:commerce:read'],
};

const commerceTypes = ['product', 'quote', 'contract', 'receivable'] as const;
const events = commerceTypes.map((targetType) => ({
  id: targetType,
  tenantId: context.tenantId,
  targetType,
  targetId: 'order-123',
  actor: 'sales-alice',
  action: 'create-' + targetType,
  activityType: 'audit',
  detail: {},
  createdAt: new Date(),
}));

function fixture() {
  const db = {
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
    businessAuditEvent: {
      findMany: jest.fn().mockResolvedValue(events),
      count: jest.fn().mockResolvedValue(events.length),
      create: jest.fn(),
    },
    businessFollowUp: {
      create: jest.fn(async ({ data }) => ({
        ...data,
        id: 'note',
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
    },
    salesLead: { update: jest.fn() },
  };
  db.$transaction.mockImplementation(async (queries) =>
    typeof queries === 'function' ? queries(db) : Promise.all(queries),
  );
  return {
    db,
    repository: new PrismaBusinessRepository(db as unknown as PrismaService),
  };
}

describe('business audit and unified activity', () => {
  it('returns commerce events in both feeds and supports target filtering', async () => {
    const { db, repository } = fixture();
    db.$queryRaw
      .mockResolvedValueOnce(events)
      .mockResolvedValueOnce([{ count: 4n }]);
    await runWithRequestContext(context, async () => {
      const activity = await repository.listActivities();
      const audit = await repository.listAuditEvents();
      expect(activity.items.map((item) => item.targetType)).toEqual(
        commerceTypes,
      );
      expect(audit.items.map((item) => item.targetType)).toEqual(commerceTypes);
      await repository.listAuditEvents({
        targetType: 'quote',
        targetId: 'order-123',
      });
      expect(db.businessAuditEvent.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: {
            tenantId: 'company-a',
            targetType: { in: ['quote'] },
            targetId: 'order-123',
          },
        }),
      );
      expect(db.businessAuditEvent.count).toHaveBeenLastCalledWith({
        where: {
          tenantId: 'company-a',
          targetType: { in: ['quote'] },
          targetId: 'order-123',
        },
      });
    });
  });

  it('keeps commerce records out of rows and totals for a core-only member', async () => {
    const { db, repository } = fixture();
    db.businessAuditEvent.findMany.mockResolvedValue([]);
    db.businessAuditEvent.count.mockResolvedValue(0);
    db.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ count: 0n }]);
    await runWithRequestContext(
      { ...context, actorPermissionCodes: ['business:core:read'] },
      async () => {
        await repository.listAuditEvents();
        const where = {
          tenantId: 'company-a',
          targetType: { in: ['lead', 'customer', 'contact', 'opportunity'] },
        };
        expect(db.businessAuditEvent.findMany).toHaveBeenCalledWith(
          expect.objectContaining({ where }),
        );
        expect(db.businessAuditEvent.count).toHaveBeenCalledWith({ where });
        await repository.listActivities();
        for (const [, filter] of db.$queryRaw.mock.calls) {
          expect(filter.values).toEqual(
            expect.arrayContaining([
              'company-a',
              'lead',
              'customer',
              'contact',
              'opportunity',
            ]),
          );
          for (const type of commerceTypes)
            expect(filter.values).not.toContain(type);
        }
        await expect(
          repository.listActivities({ targetType: 'contract' }),
        ).rejects.toBeInstanceOf(ForbiddenException);
        await expect(
          repository.listAuditEvents({ targetType: 'receivable' }),
        ).rejects.toBeInstanceOf(ForbiddenException);
      },
    );
  });

  it('attributes follow-up and audit to the signed-in user and keeps writes restricted to CRM records', async () => {
    const { db, repository } = fixture();
    db.$queryRaw.mockResolvedValue([{ id: 'lead-1', status: 'new' }]);
    await runWithRequestContext(context, async () => {
      const body = {
        targetType: 'lead',
        targetId: 'lead-1',
        method: 'call',
        content: 'Next meeting',
        createdBy: 'impersonated',
      } as const;
      const note = await repository.createFollowUp(body);
      expect(note.createdBy).toBe(context.actorUsername);
      expect(db.businessAuditEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          actor: context.actorUsername,
          targetId: 'lead-1',
        }),
      });
      await expect(
        repository.createFollowUp({ ...body, targetType: 'product' as never }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(db.businessFollowUp.create).toHaveBeenCalledTimes(1);
    });
  });
});
