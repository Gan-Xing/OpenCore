import { ForbiddenException } from '@nestjs/common';
import type { StudioModule } from '@prisma/client';
import type { PrismaTransactionClient as Tx } from '@opencore/database';
import {
  expenseStarter,
  extensionDefinition,
  extensionSlots,
  parseExtension,
} from '@opencore/contracts';
import type { Actor } from './studio-policy';
import {
  confirmSubscription,
  legacySignals,
  pullSubscription,
} from './studio-subscriptions';

const manifest = parseExtension(expenseStarter);
const row = {
  id: 'claims',
  tenantId: 'a',
  extension: {
    manifest,
    bindings: extensionSlots(manifest).map((slot) => ({
      slot,
      userId: 'staff-' + slot,
    })),
  },
  published: extensionDefinition(manifest, {
    readRoles: ['feed'],
    writeRoles: ['feed'],
    scope: 'all',
  }),
} as unknown as StudioModule;
const worker: Actor = {
  id: 'agent',
  tenantId: 'a',
  roles: ['feed'],
  manager: false,
  permissions: [
    'tool:studio:read',
    'tool:studio:export',
    'tool:studio:subscribe',
  ],
};
const ack = { revision: 3, cursor: '9007199254740993' };
const stored = {
  membershipId: 'original',
  events: ['approved'],
  cursor: 9007199254740992n,
  issued: BigInt(ack.cursor),
  revision: 3,
  paused: false,
  expiresAt: new Date('2099-01-01T00:00:00.000Z'),
};
function setup(grant: unknown = stored) {
  const membership = jest.fn().mockResolvedValue({ id: 'original' });
  const managed = jest.fn().mockResolvedValue(null);
  const update = jest.fn(),
    findMany = jest.fn().mockResolvedValue([]);
  const tx = {
    studioSubscription: {
      findUnique: jest.fn().mockResolvedValue(grant),
      findFirst: managed,
      update,
    },
    tenantMembership: { findFirst: membership },
    studioSignal: { findMany },
  } as unknown as Tx;
  return { tx, membership, managed, update, findMany };
}
const query = { after: '0', limit: 10 };
describe('partner receipts', () => {
  it('does not let a replacement membership inherit an active subscription', async () => {
    const { tx, membership, update, findMany } = setup();
    membership.mockResolvedValue(null);
    await expect(legacySignals(tx, worker, row, query)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      pullSubscription(tx, worker, row, { limit: 5 }),
    ).rejects.toThrow(ForbiddenException);
    await expect(confirmSubscription(tx, worker, row, ack)).rejects.toThrow(
      ForbiddenException,
    );
    expect(membership).toHaveBeenCalledWith({
      where: {
        id: 'original',
        userId: 'agent',
        tenantId: 'a',
        status: 'active',
        user: { enabled: true },
      },
      select: { id: true },
    });
    expect(findMany).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });
  it.each([
    { paused: true },
    { expiresAt: new Date(0) },
    { events: [] },
    { events: ['unknown'] },
  ])('stops polling and acknowledging when invalid (%o)', async (override) => {
    const { tx, findMany, update } = setup({ ...stored, ...override });
    await expect(legacySignals(tx, worker, row, query)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      pullSubscription(tx, worker, row, { limit: 1 }),
    ).rejects.toThrow(ForbiddenException);
    await expect(confirmSubscription(tx, worker, row, ack)).rejects.toThrow(
      ForbiddenException,
    );
    expect(findMany).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });
  it('accepts legacy polling only for an unmanaged pair and never silently starts a managed stream', async () => {
    const { tx, managed, findMany } = setup(null);
    await expect(legacySignals(tx, worker, row, query)).resolves.toMatchObject({
      items: [],
      cursor: '0',
    });
    expect(managed).toHaveBeenCalledWith({
      where: {
        tenantId: 'a',
        OR: [{ userId: 'agent' }, { moduleId: 'claims' }],
      },
      select: { userId: true },
    });
    managed.mockResolvedValue({ userId: 'other' });
    await expect(legacySignals(tx, worker, row, query)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      pullSubscription(tx, worker, row, { limit: 10 }),
    ).rejects.toThrow(ForbiddenException);
    expect(findMany).toHaveBeenCalledTimes(1);
  });
  it('retains full-width receipt numbers and accepts only the exact page end for the current revision', async () => {
    const { tx, update } = setup();
    for (const request of [
      { ...ack, revision: 2 },
      { ...ack, cursor: '09007199254740993' },
      { ...ack, cursor: '9007199254740994' },
      { ...ack, cursor: '9007199254740991' },
    ])
      await expect(
        confirmSubscription(tx, worker, row, request),
      ).rejects.toThrow();
    const current = { ...ack, cursor: stored.cursor.toString() };
    await expect(
      confirmSubscription(tx, worker, row, current),
    ).resolves.toEqual(current);
    expect(update).not.toHaveBeenCalled();
    await expect(confirmSubscription(tx, worker, row, ack)).resolves.toEqual(
      ack,
    );
    expect(update).toHaveBeenCalledWith({
      where: {
        tenantId_moduleId_userId: {
          tenantId: 'a',
          moduleId: 'claims',
          userId: 'agent',
        },
      },
      data: { cursor: stored.issued },
    });
  });
});
