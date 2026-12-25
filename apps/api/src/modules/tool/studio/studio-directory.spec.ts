import type { PrismaTransactionClient as Tx } from '@opencore/database';
import { bindStudioTemplate } from '@opencore/contracts';
import { builtinTemplates } from './studio-builtins';
import {
  checkReferences,
  studioDirectory,
  referenceDirectory,
} from './studio-directory';

function role(code: string, ...grants: string[]) {
  return {
    code,
    name: code,
    permissions: grants.map((value) => ({
      permission: { code: 'tool:studio:' + value },
    })),
  };
}
const read = role('readers', 'read');
const write = role('writers', 'read', 'create', 'update');
const assign = role('assign', 'assign');
const superuser = role('admin', 'read', 'assign', 'manage');
function member(id: string, ...roles: ReturnType<typeof role>[]) {
  return {
    user: { id, displayName: id, username: id },
    roles: roles.map((role) => ({ role })),
  };
}
const setup = (
  roles = [read, write],
  people = [member('reviewer', read, assign)],
) => {
  const roleList = jest.fn().mockResolvedValue(roles);
  const membershipList = jest.fn().mockResolvedValue(people);
  const tx = {
    role: { findMany: roleList },
    tenantMembership: { findMany: membershipList },
  } as unknown as Tx;
  return { tx, roleList, membershipList };
};

const definition = bindStudioTemplate(builtinTemplates[0].template.definition, {
  readRoles: ['writers', 'readers'],
  writeRoles: ['writers'],
  dependencies: [],
  approverIds: ['reviewer'],
});

describe('Studio installation directory', () => {
  it('requires an active tenant, member, user and role and combines approval grants across roles', async () => {
    const { tx, roleList, membershipList } = setup(
      [read, write, assign],
      [
        member('approver', read, assign),
        member('manager', superuser),
        member('only_assign', assign),
        member('writer', write),
      ],
    );
    const directory = await studioDirectory(tx, 'local');
    expect(roleList.mock.calls[0][0].where).toEqual({
      tenantId: 'local',
      enabled: true,
    });
    const args = membershipList.mock.calls[0][0];
    expect(args.where).toEqual({
      tenantId: 'local',
      status: 'active',
      user: { enabled: true },
    });
    expect(args.select.roles.where).toEqual({
      tenantId: 'local',
      role: { tenantId: 'local', enabled: true },
    });
    expect(directory.approvers).toEqual([
      {
        id: 'approver',
        name: 'approver (approver)',
        roles: ['readers', 'assign'],
        manager: false,
      },
      {
        id: 'manager',
        name: 'manager (manager)',
        roles: ['admin'],
        manager: true,
      },
    ]);
    expect(
      directory.roles.map(({ code, canRead, canWrite }) => [
        code,
        canRead,
        canWrite,
      ]),
    ).toEqual([
      ['readers', true, false],
      ['writers', true, true],
      ['assign', false, false],
    ]);
  });

  it('limits a reusable directory to its tenant and the current inventory snapshot', async () => {
    const { tx, roleList, membershipList } = setup();
    const directory = await referenceDirectory(tx, 'local');
    for (let i = 0; i < 4; i++)
      await checkReferences(
        tx,
        'local',
        definition,
        true,
        undefined,
        directory,
      );
    expect(roleList).toHaveBeenCalledTimes(1);
    expect(membershipList).toHaveBeenCalledTimes(1);
    await expect(
      checkReferences(tx, 'other', definition, true, undefined, directory),
    ).rejects.toThrow(/directory/);
    await expect(
      checkReferences(tx, 'local', definition, true, ['removed'], directory),
    ).rejects.toThrow(/approver/);
    await expect(
      checkReferences(
        tx,
        'local',
        { ...definition, writeRoles: ['missing'] },
        true,
        undefined,
        directory,
      ),
    ).rejects.toThrow(/role/);
    await checkReferences(tx, 'local', definition, true);
    expect(roleList).toHaveBeenCalledTimes(2);
    expect(membershipList).toHaveBeenCalledTimes(2);
  });
  it('revalidates the selected identities on commit, deduplicating approvers used twice', async () => {
    const { tx, roleList, membershipList } = setup();
    const twice = {
      ...definition,
      steps: [...definition.steps, { name: 'Finance', approverId: 'reviewer' }],
    };
    await checkReferences(tx, 'local', twice, true);
    expect(roleList.mock.calls[0][0].where.code).toEqual({
      in: ['writers', 'readers'],
    });
    expect(membershipList.mock.calls[0][0].where).toMatchObject({
      tenantId: 'local',
      userId: { in: ['reviewer'] },
    });
  });

  it.each([
    [read],
    [read, role('writers', 'read', 'update')],
    [read, role('writers', 'read', 'create')],
    [write, role('readers', 'assign')],
  ])(
    'rejects missing or no longer eligible installation roles %#',
    async (...roles) => {
      const { tx } = setup(roles);
      await expect(
        checkReferences(tx, 'local', definition, true),
      ).rejects.toThrow(/role|read access/);
    },
  );

  it('rejects missing, revoked and unrelated reviewers but accepts a local manager', async () => {
    for (const people of [
      [],
      [member('reviewer', read)],
      [member('reviewer', role('outsider', 'read', 'assign'))],
    ]) {
      await expect(
        checkReferences(setup(undefined, people).tx, 'local', definition, true),
      ).rejects.toThrow(/approvers/);
    }
    const { tx } = setup(undefined, [member('reviewer', superuser)]);
    await expect(
      checkReferences(tx, 'local', definition, true),
    ).resolves.toBeUndefined();
  });
});
