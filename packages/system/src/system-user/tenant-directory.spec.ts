import { randomUUID } from 'node:crypto';
import { runWithRequestContext } from '@opencore/core';
import { PrismaService } from '@opencore/database';
import { PrismaSystemRoleRepository } from '../system-role/system-role.prisma-repository';
import { PrismaSystemUserRepository } from './system-user.prisma-repository';

describe('tenant employee directory', () => {
  const db = new PrismaService();
  const directory = new PrismaSystemUserRepository(db);
  const roles = new PrismaSystemRoleRepository(db);
  const suffix = randomUUID().slice(0, 8);
  const company = 'company_' + suffix;
  const other = 'elsewhere_' + suffix;
  const username = 'employee_' + suffix;
  const employee = {
    username,
    displayName: 'Employee',
    password: 'Test-password-1',
    roleCodes: ['employee'],
  };
  function inCompany<T>(id: string, callback: () => Promise<T>) {
    return runWithRequestContext(
      {
        requestId: suffix,
        traceId: suffix,
        tenantId: id,
        actorPermissionCodes: ['core:dashboard:read', 'core:user:read'],
      },
      callback,
    );
  }

  beforeEach(async () => {
    for (const id of [company, other]) {
      await db.tenant.create({
        data: {
          id,
          code: id,
          slug: id,
          name: id,
          accountLimit: 2,
          roles: {
            create: [
              { code: 'employee', name: 'Employee' },
              { code: 'tenant-owner', name: 'Owner', system: true },
            ],
          },
          depts: { create: { id, code: 'office', name: 'Office', order: 1 } },
          posts: { create: { code: 'manager', name: 'Manager', order: 1 } },
        },
      });
    }
  });
  afterEach(async () => {
    await db.tenant.deleteMany({ where: { id: { in: [company, other] } } });
    await db.user.deleteMany({ where: { username: { startsWith: username } } });
  });
  afterAll(async () => {
    await db.$disconnect();
  });

  it('uses membership roles, assignments and department, without creating a root identity', async () => {
    const saved = await inCompany(company, () =>
      directory.createUser({
        ...employee,
        deptId: company,
        postCodes: ['manager'],
      }),
    );
    expect(saved).toMatchObject({
      roleCodes: ['employee'],
      deptId: company,
      postCodes: ['manager'],
      enabled: true,
    });
    expect(
      await db.tenantMembership.count({ where: { userId: saved.id } }),
    ).toBe(1);
    expect(await db.userRole.count({ where: { userId: saved.id } })).toBe(0);
    await expect(
      inCompany(other, () => directory.getUser(saved.id)),
    ).rejects.toThrow();
    await expect(
      inCompany(other, () =>
        directory.assignUserRoles(saved.id, { roleCodes: [] }),
      ),
    ).rejects.toThrow();
    await expect(
      inCompany(other, () => directory.deleteUsers({ userIds: [saved.id] })),
    ).rejects.toThrow();
    await expect(
      inCompany(other, () => directory.listUserOptions()),
    ).resolves.toEqual([]);
    await expect(
      inCompany('tenant_root', () => directory.listUsers({ username })),
    ).resolves.toEqual([]);
    await expect(
      inCompany(company, () =>
        directory.listUserPage({
          deptId: company,
          roleCode: 'employee',
          postCode: 'manager',
        }),
      ),
    ).resolves.toMatchObject({ total: 1 });
    await inCompany(company, () =>
      directory.assignRoleUsers('employee', { userIds: [] }),
    );
    await expect(
      inCompany(company, () => directory.getUser(saved.id)),
    ).resolves.toMatchObject({ roleCodes: [] });
    await inCompany(company, () =>
      directory.assignUserRoles(saved.id, { roleCodes: ['employee'] }),
    );
    await expect(
      inCompany(company, () => directory.getRoleUserAssignment('employee')),
    ).resolves.toMatchObject({ assignedUserIds: [saved.id] });
    await inCompany(company, () =>
      directory.setUsersStatus({ enabled: false, userIds: [saved.id] }),
    );
    await expect(
      inCompany(company, () => directory.listUserOptions()),
    ).resolves.toEqual([]);
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: saved.id } })).enabled,
    ).toBe(true);
    await inCompany(company, () =>
      directory.updateUser(saved.id, { enabled: true }),
    );
    await expect(
      inCompany(company, () => directory.listUserOptions()),
    ).resolves.toHaveLength(1);
  });

  it('rejects global, higher-privilege and foreign assignments', async () => {
    await expect(
      inCompany(company, () =>
        directory.createUser({ ...employee, deptId: other }),
      ),
    ).rejects.toThrow();
    await expect(
      inCompany(company, () =>
        directory.createUser({ ...employee, roleCodes: ['tenant-owner'] }),
      ),
    ).rejects.toThrow();
    for (const code of [
      'platform:tenant:visit',
      'core:menu:create',
      'core:user:delete',
    ]) {
      await expect(
        inCompany(company, () =>
          roles.createRole({
            code: 'undesired',
            name: 'Invalid',
            permissionCodes: [code],
          }),
        ),
      ).rejects.toThrow();
    }
    expect(await db.user.count({ where: { username } })).toBe(0);
  });

  it('isolates shared accounts and never mutates other memberships or their credentials', async () => {
    const saved = await inCompany(company, () =>
      directory.createUser(employee),
    );
    await db.tenantMembership.create({
      data: { tenantId: other, userId: saved.id },
    });
    await expect(
      inCompany(company, () =>
        directory.updateUser(saved.id, { password: 'Unauthorized-1' }),
      ),
    ).rejects.toThrow();
    await inCompany(company, () => directory.deleteUser(saved.id));
    await expect(
      inCompany(company, () => directory.getUser(saved.id)),
    ).rejects.toThrow();
    await expect(
      inCompany(other, () => directory.getUser(saved.id)),
    ).resolves.toMatchObject({ enabled: true, roleCodes: [] });
  });

  it('serializes concurrent account creation at the seat limit', async () => {
    await db.tenant.update({
      where: { id: company },
      data: { accountLimit: 1 },
    });
    const results = await Promise.allSettled(
      [employee, { ...employee, username: username + '_b' }].map((input) =>
        inCompany(company, () => directory.createUser(input)),
      ),
    );
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      await db.user.count({ where: { username: { startsWith: username } } }),
    ).toBe(1);
  });
});
