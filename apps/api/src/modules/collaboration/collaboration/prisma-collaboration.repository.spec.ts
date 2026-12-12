import { runWithRequestContext } from '@opencore/core';
import type { PrismaService } from '@opencore/database';
import { PrismaCollaborationRepository } from './prisma-collaboration.repository';

describe('collaboration action denials', () => {
  const context = {
    requestId: 'test-collaboration',
    traceId: 'test-collaboration',
    tenantId: 'company',
    actorUserId: 'creator',
  };
  const forbidden = {
    status: 403,
    response: { code: 'COLLABORATION_ACTION_FORBIDDEN' },
  };
  const update = jest.fn();

  function repository(active = true) {
    const row = { createdAt: new Date(), status: 'pending', timeline: [] };
    return new PrismaCollaborationRepository({
      user: {
        findFirst: async () => (active ? { username: 'creator' } : null),
      },
      collaborationTodo: {
        findFirst: async () => ({ ...row, assignee: 'employee' }),
        update,
      },
      collaborationApprovalLite: {
        findFirst: async () => ({ ...row, approver: 'approver' }),
        update,
      },
    } as unknown as PrismaService);
  }

  afterEach(() => {
    expect(update).not.toHaveBeenCalled();
  });

  it('rejects a missing request context', async () => {
    await expect(repository().getTodo('todo')).rejects.toMatchObject(forbidden);
  });

  it('rejects an inactive member', async () => {
    await runWithRequestContext(context, async () => {
      await expect(repository(false).getTodo('todo')).rejects.toMatchObject(
        forbidden,
      );
    });
  });

  it('rejects a creator completing a task assigned to another user', async () => {
    await runWithRequestContext(context, async () => {
      await expect(repository().completeTodo('todo')).rejects.toMatchObject(
        forbidden,
      );
    });
  });

  it.each(['approveApprovalLiteRequest', 'rejectApprovalLiteRequest'] as const)(
    'rejects a forged actor for %s',
    async (action) => {
      await runWithRequestContext(context, async () => {
        await expect(
          repository()[action]('approval', { actor: 'approver' }),
        ).rejects.toMatchObject(forbidden);
      });
    },
  );
});
