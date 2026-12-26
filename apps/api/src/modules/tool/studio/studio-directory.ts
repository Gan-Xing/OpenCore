import type { StudioCatalog, StudioDefinition } from '@opencore/contracts';
import type { PrismaTransactionClient as Tx } from '@opencore/database';
import { invalid } from './studio-policy';

const grantSelection = {
  where: { permission: { code: { startsWith: 'tool:studio:' } } },
  select: { permission: { select: { code: true } } },
} as const;
type Grants = { permission: { code: string } }[];
function grants(entries: Grants) {
  const codes = new Set(entries.map((p) => p.permission.code));
  return (action: string) => codes.has('tool:studio:' + action);
}

async function activeRoles(tx: Tx, tenantId: string, codes?: string[]) {
  const roles = await tx.role.findMany({
    where: { tenantId, enabled: true, ...(codes && { code: { in: codes } }) },
    orderBy: { code: 'asc' },
    select: { code: true, name: true, permissions: grantSelection },
  });
  return roles.map(({ code, name, permissions }) => {
    const has = grants(permissions);
    return {
      code,
      name,
      canRead: has('read'),
      canWrite: has('read') && has('create') && has('update'),
    };
  });
}

// The selector and the mutation use the same tenant-local effective permissions.
// Filtering in the UI alone would leave revoked or foreign members selectable.
export async function activePeople(tx: Tx, tenantId: string, ids?: string[]) {
  const members = await tx.tenantMembership.findMany({
    where: {
      tenantId,
      status: 'active',
      user: { enabled: true },
      ...(ids && { userId: { in: ids } }),
    },
    select: {
      user: { select: { id: true, displayName: true, username: true } },
      id: true,
      roles: {
        where: { tenantId, role: { tenantId, enabled: true } },
        select: {
          role: { select: { code: true, permissions: grantSelection } },
        },
      },
    },
    orderBy: { user: { displayName: 'asc' } },
  });
  const people = members.map(({ user }) => ({
    id: user.id,
    name: user.displayName + ' (' + user.username + ')',
  }));
  const approvers = members.flatMap(({ roles }, i) => {
    const has = grants(roles.flatMap((r) => r.role.permissions));
    return has('read') && has('assign')
      ? [
          {
            ...people[i],
            roles: roles.map((r) => r.role.code),
            manager: has('manage'),
          },
        ]
      : [];
  });
  const eligible = members.flatMap(({ id, roles }, i) => {
    const has = grants(roles.flatMap((r) => r.role.permissions));
    if (!has('read')) return [];
    return [
      {
        ...people[i],
        membershipId: id,
        roles: roles.map((r) => r.role.code),
        manager: has('manage'),
        writer: has('create') && has('update'),
        subscriber: has('subscribe') && has('export'),
      },
    ];
  });
  return { people, approvers, eligible };
}

export async function studioDirectory(
  tx: Tx,
  tenantId: string,
): Promise<
  Pick<StudioCatalog, 'people' | 'approvers' | 'roles' | 'applicants'>
> {
  const { people, approvers, eligible } = await activePeople(tx, tenantId);
  return {
    people,
    approvers,
    applicants: eligible
      .filter((p) => p.writer)
      .map(({ id, name, roles, manager }) => ({ id, name, roles, manager })),
    roles: await activeRoles(tx, tenantId),
  };
}

// Used only for a single tenant inventory read. Mutations still read their
// own role and membership grants inside the write transaction.
export async function referenceDirectory(tx: Tx, tenantId: string) {
  const roles = await activeRoles(tx, tenantId);
  const { approvers } = await activePeople(tx, tenantId);
  return {
    tenantId,
    roles: new Map(roles.map((r) => [r.code, r])),
    approvers: new Map(approvers.map((p) => [p.id, p])),
  };
}

export async function checkReferences(
  tx: Tx,
  tenantId: string,
  definition: StudioDefinition,
  installing = false,
  reviewers?: string[],
  directory?: Awaited<ReturnType<typeof referenceDirectory>>,
) {
  if (directory && directory.tenantId !== tenantId)
    invalid('Invalid company directory.', '企业成员目录不匹配。');
  const codes = [
    ...new Set([...definition.readRoles, ...definition.writeRoles]),
  ];
  if (codes.length) {
    const roles = directory
      ? codes.flatMap((code) => directory.roles.get(code) ?? [])
      : await activeRoles(tx, tenantId, codes);
    if (roles.length !== codes.length)
      invalid(
        'Choose active roles from this company.',
        '请选择当前企业的有效角色。',
      );
    if (
      installing &&
      roles.some(
        (r) =>
          !r.canRead || (definition.writeRoles.includes(r.code) && !r.canWrite),
      )
    ) {
      invalid(
        'Readers need Studio read access. Writers also need create and update access.',
        '读取角色需有工作台读取权限，写入角色还需有新建和修改权限。',
      );
    }
  }
  const ids = [
    ...new Set(reviewers ?? definition.steps.map((s) => s.approverId)),
  ];
  if (!ids.length) return;
  const approvers = directory
    ? ids.flatMap((id) => directory.approvers.get(id) ?? [])
    : (await activePeople(tx, tenantId, ids)).approvers;
  if (
    approvers.length !== ids.length ||
    approvers.some(
      (p) =>
        !p.manager &&
        definition.readRoles.length &&
        !p.roles.some((r) => definition.readRoles.includes(r)),
    )
  ) {
    invalid(
      'Choose active company approvers with read and approval access.',
      '审批人须为本企业在职成员，并拥有当前模块读取和审批权限。',
    );
  }
}
