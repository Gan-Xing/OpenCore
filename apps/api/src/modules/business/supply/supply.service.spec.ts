import { ForbiddenException } from '@nestjs/common';
import { runWithRequestContext } from '@opencore/core';
import type { PrismaService } from '@opencore/database';
import { withSupply } from './supply.service';

const ctx = {
  requestId: 'r1',
  traceId: 't',
  tenantId: 'org',
  actorUserId: 'u',
  actorPermissionCodes: ['business:inventory:read'],
};
const principal = {
  user: { username: 'keeper' },
  tenant: { plan: { modules: [{ moduleCode: 'business.supply' }] } },
};
function setup(member: unknown = principal) {
  const findFirst = jest.fn().mockResolvedValue(member);
  const $queryRaw = jest.fn();
  const $transaction = jest.fn(async (fn) =>
    fn({ tenantMembership: { findFirst }, $queryRaw }),
  );
  const prisma = { $transaction } as unknown as PrismaService;
  const query = jest.fn().mockResolvedValue(42);
  const run = (write = false) => withSupply(prisma, 'inventory', write, query);
  return { run, findFirst, query, $transaction, $queryRaw };
}
describe('Supply authorization boundary', () => {
  it('requires a signed-in company actor, including for queries', async () => {
    const { run, $transaction } = setup();
    await expect(run()).rejects.toBeInstanceOf(ForbiddenException);
    for (const other of [
      { ...ctx, accessMode: 'platform-visit' },
      { ...ctx, actorUserId: undefined },
      { ...ctx, tenantId: undefined },
    ])
      await expect(runWithRequestContext(other, run)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    expect($transaction).not.toHaveBeenCalled();
  });
  it('rechecks enabled membership, area permissions and current plan', async () => {
    for (const entry of [
      null,
      {
        ...principal,
        tenant: { plan: { modules: [{ moduleCode: 'business.commerce' }] } },
      },
      principal,
    ]) {
      const { run, query } = setup(entry);
      await expect(
        runWithRequestContext(
          {
            ...ctx,
            ...(entry === principal
              ? { actorPermissionCodes: ['business:procurement:read'] }
              : {}),
          },
          run,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(query).not.toHaveBeenCalled();
    }
  });
  it('uses a consistent read snapshot and locks only the current company on writes', async () => {
    const { run, findFirst, $transaction, $queryRaw, query } = setup();
    expect(await runWithRequestContext(ctx, run)).toBe(42);
    expect($queryRaw).not.toHaveBeenCalled();
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: 'org',
          userId: 'u',
          status: 'active',
          user: { enabled: true },
          tenant: { status: 'active', plan: { enabled: true } },
        },
      }),
    );
    expect($transaction.mock.calls[0]).toEqual([
      expect.any(Function),
      expect.objectContaining({ isolationLevel: 'RepeatableRead' }),
    ]);
    expect(query).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u',
        tenantId: 'org',
        username: 'keeper',
        area: 'inventory',
      }),
    );
    await runWithRequestContext(ctx, () => run(true));
    expect($queryRaw).toHaveBeenCalledWith(expect.any(Array), 'org');
    expect($transaction.mock.calls[1]).toEqual([
      expect.any(Function),
      expect.objectContaining({ isolationLevel: 'ReadCommitted' }),
    ]);
  });
});
