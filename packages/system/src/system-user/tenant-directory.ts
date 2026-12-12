import { getRequestContext } from '@opencore/core';
import type {
  PrismaService,
  PrismaTransactionClient,
} from '@opencore/database';
import { TENANT_OWNER_ROLE } from '../system-role/tenant-access';
import { hashSystemUserPassword } from './system-user.password';
import {
  systemUserBadRequest,
  systemUserConflict,
  systemUserNotFound,
  type NormalizedSystemUserCreateInput,
  type NormalizedSystemUserUpdateInput,
} from './system-user.repository';
import { tenantCapacityReached } from './tenant-capacity';

type AssignmentInput = Pick<
  NormalizedSystemUserUpdateInput,
  'roleCodes' | 'postCodes' | 'deptId'
>;

async function resolveAssignments(
  tx: PrismaTransactionClient,
  tenantId: string,
  input: AssignmentInput,
) {
  if (
    input.deptId &&
    !(await tx.systemDept.findFirst({
      where: { tenantId, id: input.deptId },
      select: { id: true },
    }))
  ) {
    throw systemUserNotFound(
      'SYSTEM_USER_DEPT_NOT_FOUND',
      'Department not found.',
    );
  }
  const roles =
    input.roleCodes &&
    (await tx.role.findMany({
      where: { tenantId, code: { in: [...input.roleCodes] } },
      select: {
        id: true,
        code: true,
        system: true,
        permissions: { select: { permission: { select: { code: true } } } },
      },
    }));
  if (roles && roles.length !== input.roleCodes?.length) {
    throw systemUserNotFound('SYSTEM_USER_ROLE_NOT_FOUND', 'Role not found.');
  }
  const actorPermissions = getRequestContext()?.actorPermissionCodes;
  if (
    roles?.some(
      (role) =>
        (role.system && role.code === TENANT_OWNER_ROLE) ||
        (actorPermissions &&
          role.permissions.some(
            ({ permission }) => !actorPermissions.includes(permission.code),
          )),
    )
  ) {
    throw systemUserBadRequest(
      'SYSTEM_USER_ROLE_FORBIDDEN',
      'This role cannot be assigned.',
    );
  }
  const posts =
    input.postCodes &&
    (await tx.systemPost.findMany({
      where: { tenantId, code: { in: [...input.postCodes] } },
      select: { id: true },
    }));
  if (posts && posts.length !== input.postCodes?.length) {
    throw systemUserNotFound('SYSTEM_USER_POST_NOT_FOUND', 'Post not found.');
  }
  return {
    deptId: input.deptId,
    roles: roles?.map(({ id }) => ({ roleId: id, tenantId })),
    posts: posts?.map(({ id }) => ({ postId: id, tenantId })),
  };
}

export async function createTenantEmployee(
  db: PrismaService,
  tenantId: string,
  input: NormalizedSystemUserCreateInput,
) {
  const passwordHash = hashSystemUserPassword(input.password);
  return db.$transaction(async (tx) => {
    if ((await tenantCapacityReached(tx, tenantId)) !== null) {
      throw systemUserBadRequest(
        'TENANT_MEMBER_ACCOUNT_LIMIT_REACHED',
        'Tenant account limit has been reached.',
      );
    }
    const assignments = await resolveAssignments(tx, tenantId, input);
    const user = await tx.user.create({
      data: {
        username: input.username,
        passwordHash,
        displayName: input.displayName,
        mobile: input.mobile,
        email: input.email,
        gender: input.gender,
        remark: input.remark,
        forcePasswordChange: true,
      },
      select: { id: true },
    });
    await tx.tenantMembership.create({
      data: {
        userId: user.id,
        tenantId,
        invitedByUserId: getRequestContext()?.actorUserId,
        joinedAt: new Date(),
        status: input.enabled ? 'active' : 'suspended',
        deptId: assignments.deptId,
        roles: { create: assignments.roles },
        posts: { create: assignments.posts },
      },
    });
    return user.id;
  });
}

export async function updateTenantEmployee(
  db: PrismaService,
  tenantId: string,
  userId: string,
  input: NormalizedSystemUserUpdateInput,
) {
  await db.$transaction(async (tx) => {
    const assignment = await resolveAssignments(tx, tenantId, input);
    const where = {
      tenantId,
      userId,
      isOwner: false,
      status: { in: ['active', 'suspended'] },
    };
    const member = await tx.tenantMembership.findFirst({
      where,
      select: {
        id: true,
        user: {
          select: {
            displayName: true,
            mobile: true,
            email: true,
            gender: true,
            remark: true,
          },
        },
      },
    });
    if (!member)
      throw systemUserNotFound('SYSTEM_USER_NOT_FOUND', 'Employee not found.');
    const identity = {
      displayName: input.displayName,
      mobile: input.mobile,
      email: input.email,
      gender: input.gender,
      remark: input.remark,
    };
    const changed = (Object.keys(identity) as (keyof typeof identity)[]).some(
      (key) =>
        identity[key] !== undefined && identity[key] !== member.user[key],
    );
    if (changed || input.password || input.forcePasswordChange !== undefined) {
      // A shared account can edit its identity via its own profile. An employer
      // can only administer identities exclusive to that company.
      const result = await tx.user.updateMany({
        where: {
          id: userId,
          tenantMemberships: { none: { tenantId: { not: tenantId } } },
          platformRoles: { none: {} },
        },
        data: {
          ...identity,
          passwordHash: input.password
            ? hashSystemUserPassword(input.password)
            : undefined,
          forcePasswordChange: input.forcePasswordChange,
        },
      });
      if (result.count !== 1) {
        throw systemUserConflict(
          'SYSTEM_USER_SHARED_IDENTITY',
          'A shared account can only update its own profile.',
        );
      }
    }
    await tx.tenantMembership.update({
      where: { ...where, id: member.id },
      data: {
        deptId: assignment.deptId,
        status:
          input.enabled === undefined
            ? undefined
            : input.enabled
              ? 'active'
              : 'suspended',
        roles: assignment.roles && { deleteMany: {}, create: assignment.roles },
        posts: assignment.posts && { deleteMany: {}, create: assignment.posts },
      },
    });
  });
}

export async function changeTenantEmployeeStatus(
  db: PrismaService,
  tenantId: string,
  userIds: readonly string[],
  status: 'active' | 'suspended' | 'left',
) {
  await db.$transaction(async (tx) => {
    const result = await tx.tenantMembership.updateMany({
      where: {
        tenantId,
        userId: { in: [...userIds] },
        isOwner: false,
        status: { in: ['active', 'suspended'] },
      },
      data: { status, deptId: status === 'left' ? null : undefined },
    });
    if (result.count !== userIds.length)
      throw systemUserNotFound('SYSTEM_USER_NOT_FOUND', 'Employee not found.');
    if (status === 'left') {
      const where = { tenantId, membership: { userId: { in: [...userIds] } } };
      await tx.tenantMembershipRole.deleteMany({ where });
      await tx.tenantMembershipPost.deleteMany({ where });
    }
  });
}

export async function assignTenantRoleUsers(
  db: PrismaService,
  tenantId: string,
  roleCode: string,
  userIds: readonly string[],
) {
  await db.$transaction(async (tx) => {
    const { roles } = await resolveAssignments(tx, tenantId, {
      roleCodes: [roleCode],
    });
    const roleId = roles?.[0]?.roleId;
    if (!roleId)
      throw systemUserNotFound('SYSTEM_USER_ROLE_NOT_FOUND', 'Role not found.');
    const members = await tx.tenantMembership.findMany({
      where: {
        tenantId,
        isOwner: false,
        userId: { in: [...userIds] },
        status: { in: ['active', 'suspended'] },
      },
      select: { id: true },
    });
    if (members.length !== userIds.length)
      throw systemUserNotFound('SYSTEM_USER_NOT_FOUND', 'Employee not found.');
    await tx.tenantMembershipRole.deleteMany({
      where: {
        tenantId,
        roleId,
        membership: { isOwner: false, status: { in: ['active', 'suspended'] } },
      },
    });
    if (members.length) {
      await tx.tenantMembershipRole.createMany({
        data: members.map(({ id }) => ({ tenantId, roleId, membershipId: id })),
      });
    }
  });
}
