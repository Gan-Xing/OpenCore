import { listModules } from '@opencore/module-registry';

export const TENANT_OWNER_ROLE = 'tenant-owner';

const tenantOwnerModules = new Set([
  'core.dashboard',
  'core.user',
  'core.role',
  'core.dept',
  'core.post',
  'core.dict',
  'core.notice',
  'core.config',
  'core.file',
  'core.audit-log',
  'core.login-log',
  'monitor.online-user',
  'tool.studio',
  'optional.report',
  'collaboration.message',
  'collaboration.notice',
  'collaboration.todo',
  'collaboration.ticket',
  'collaboration.approval-lite',
  'business.core',
  'business.sales',
  'business.commerce',
  'business.supply',
  'business.lifecycle',
]);

const sharedCatalogPermissions = new Set([
  'core:permission:read',
  'core:menu:read',
  'system:area:read',
]);

export function isTenantPermission(code: string): boolean {
  if (code.startsWith('platform:')) return false;
  if (/^(core:(menu|permission)|system:area):/.test(code)) {
    return sharedCatalogPermissions.has(code);
  }
  return true;
}

export function tenantOwnerPermissions(
  moduleCodes: readonly string[],
): string[] {
  const enabled = new Set(moduleCodes);
  return listModules()
    .filter((module) => enabled.has(module.code))
    .flatMap((module) =>
      module.permissions
        .map((permission) => permission.code)
        .filter(
          (code) =>
            tenantOwnerModules.has(module.code) ||
            sharedCatalogPermissions.has(code),
        ),
    );
}
