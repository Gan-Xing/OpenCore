import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { createApiErrorBody } from '@opencore/common';
import { getRequestContext } from '@opencore/core';
import type { Prisma } from '@prisma/client';
import type {
  StudioDefinition,
  StudioLifecycle,
  StudioQuery,
  StudioStatus,
} from '@opencore/contracts';
import { StudioRuleError } from './studio-rules';

export type Actor = {
  id: string;
  tenantId: string;
  manager: boolean;
  roles: readonly string[];
  permissions: readonly string[];
};
export function forbidden(): never {
  throw new ForbiddenException(
    createApiErrorBody({
      code: 'STUDIO_FORBIDDEN',
      message: 'You cannot perform this action.',
    }),
  );
}
export function missing(): never {
  throw new NotFoundException(
    createApiErrorBody({
      code: 'STUDIO_NOT_FOUND',
      message: 'Module or record unavailable.',
    }),
  );
}
export function assertCurrent(actual: number, expected: unknown) {
  if (!Number.isSafeInteger(expected) || Number(expected) < 0)
    invalid('Invalid revision.', '版本号无效。');
  if (actual !== expected)
    throw new ConflictException(
      createApiErrorBody({
        code: 'STUDIO_CONFLICT',
        message: 'This item changed. Refresh before saving.',
      }),
    );
}
export function invalid(en: string, zh: string): never {
  throw new StudioRuleError(en, zh);
}
export function handleFailure(error: unknown): never {
  if (error instanceof StudioRuleError)
    throw new BadRequestException(
      createApiErrorBody({
        code: 'STUDIO_INVALID',
        message: error.message,
        details: { zh: error.zh, path: error.path },
      }),
    );
  throw error;
}
export function actor(): Actor {
  const ctx = getRequestContext();
  if (
    !ctx?.tenantId ||
    !ctx.actorUserId ||
    ctx.accessMode === 'platform-visit' ||
    !ctx.actorPermissionCodes?.includes('tool:studio:read')
  )
    return forbidden();
  return {
    id: ctx.actorUserId,
    tenantId: ctx.tenantId,
    roles: ctx.actorRoleCodes ?? [],
    manager: ctx.actorPermissionCodes.includes('tool:studio:manage'),
    permissions: ctx.actorPermissionCodes,
  };
}

export function canRead(user: Actor, def: StudioDefinition) {
  return (
    user.manager ||
    !def.readRoles.length ||
    def.readRoles.some((role) => user.roles.includes(role))
  );
}
export function canEdit(user: Actor, def: StudioDefinition) {
  return (
    user.manager ||
    (canRead(user, def) &&
      (!def.writeRoles.length ||
        def.writeRoles.some((role) => user.roles.includes(role))))
  );
}
export function requireWrite(user: Actor, def: StudioDefinition) {
  if (!canEdit(user, def)) forbidden();
}
export function validateBody(input: unknown, allowed: readonly string[]) {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).some((k) => !allowed.includes(k))
  )
    invalid('Invalid request structure.', '请求格式或属性不正确。');
}

function assignedTo(id: string) {
  return [{ approverId: id }, { coApprovers: { has: id } }];
}

export function recordScope(
  user: Actor,
  moduleId: string,
  def: StudioDefinition,
): Prisma.StudioRecordWhereInput {
  const scope = { tenantId: user.tenantId, moduleId };
  if (user.manager || def.scope === 'all') return scope;
  if (user.permissions.includes('tool:studio:assign'))
    return { ...scope, OR: [{ createdBy: user.id }, ...assignedTo(user.id)] };
  return { ...scope, createdBy: user.id };
}
export function filterFor(
  user: Actor,
  moduleId: string,
  def: StudioDefinition,
  q: StudioQuery,
) {
  validateBody(q, [
    'page',
    'pageSize',
    'status',
    'assigned',
    'field',
    'value',
    'search',
  ]);
  const where = recordScope(user, moduleId, def);
  for (const [n, max] of [
    [q.page, 1000000],
    [q.pageSize, 100],
  ] as const) {
    if (n !== undefined && (!Number.isSafeInteger(n) || n < 1 || n > max))
      invalid('Invalid page or size.', '页码或分页大小无效。');
  }
  if (q.status !== undefined) {
    if (
      !['draft', 'approved', 'pending', 'rejected', 'returned'].includes(
        q.status,
      )
    )
      invalid('Invalid status.', '状态无效。');
    where.status = q.status;
  }
  if (q.assigned !== undefined && typeof q.assigned !== 'boolean')
    invalid('Invalid assignment filter.', '待审批筛选值无效。');
  if (q.assigned) {
    if (!user.permissions.includes('tool:studio:assign')) forbidden();
    where.AND = [{ OR: assignedTo(user.id) }];
  }
  if (q.search !== undefined) {
    if (
      typeof q.search !== 'string' ||
      q.search.length > 200 ||
      q.search.includes('\0')
    )
      invalid('Invalid search text.', '搜索内容不正确。');
    const needle = q.search.trim();
    if (needle)
      where.searchText = {
        contains: needle.replace(/[\\%_]/g, '\\$&'),
        mode: 'insensitive',
      };
  }
  if (q.field !== undefined || q.value !== undefined) {
    const field = def.fields.find((f) => f.key === q.field);
    if (
      !field ||
      typeof q.value !== 'string' ||
      q.value.length > 5000 ||
      q.value.includes('\0')
    )
      invalid('Invalid field filter.', '请选择字段并填写有效的筛选值。');
    const value = q.value.trim();
    if (field.kind === 'boolean' && !['true', 'false'].includes(value))
      invalid('Expected true or false.', '请输入 true 或 false。');
    if (field.kind === 'number' && (!value || !Number.isFinite(Number(value))))
      invalid('Expected a number.', '请输入有效数字。');
    where.values = {
      path: [field.key],
      equals:
        field.kind === 'boolean'
          ? value === 'true'
          : field.kind === 'number'
            ? Number(value)
            : value,
    };
  }
  return where;
}

type Installed = { definition: StudioDefinition; status: StudioStatus };
export function assertLifecycle(
  status: StudioStatus,
  action: StudioLifecycle,
  def: StudioDefinition,
  others: Installed[],
): StudioStatus {
  const deps = others.filter((m) =>
    m.definition.dependencies.includes(def.code),
  );
  if (action === 'disable' && status === 'enabled') {
    if (deps.some((m) => m.status === 'enabled'))
      invalid(
        'Disable dependent modules first.',
        '请先停用依赖本模块的业务模块。',
      );
    return 'disabled';
  }
  if (action === 'uninstall' && status === 'disabled') {
    if (deps.some((m) => m.status === 'enabled' || m.status === 'disabled'))
      invalid(
        'Uninstall dependent modules first.',
        '请先卸载依赖本模块的业务模块。',
      );
    return 'uninstalled';
  }
  if (
    !(
      (action === 'install' && status === 'uninstalled') ||
      (action === 'enable' && status === 'disabled') ||
      (action === 'publish' && status !== 'uninstalled')
    )
  )
    invalid(
      'Action unavailable for this module state.',
      '当前模块状态不允许该操作。',
    );
  // Published dependencies are keyed by stable tenant-local module codes.
  const byCode = new Map(others.map((m) => [m.definition.code, m]));
  const visited = new Set<string>();
  const required = [...def.dependencies];
  while (required.length) {
    const code = required.pop();
    if (code === undefined) break;
    if (code === def.code)
      invalid('Circular dependency.', '模块之间存在循环依赖。');
    if (visited.has(code)) continue;
    visited.add(code);
    const parent = byCode.get(code);
    if (!parent || parent.status !== 'enabled')
      invalid('Enable all dependencies first.', '请先安装并启用所有依赖模块。');
    required.push(...parent.definition.dependencies);
  }
  return action === 'install' || (action === 'publish' && status === 'disabled')
    ? 'disabled'
    : 'enabled';
}
