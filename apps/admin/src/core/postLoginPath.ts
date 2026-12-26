import { collectMenus } from '@opencore/module-registry';

// Preserve the existing order for warehouse and finance operators. Access is
// always taken from the actual menu definition, never inferred from a write.
const preferredPaths = [
  '/business/payables',
  '/business/procurement',
  '/business/inventory',
  '/business/fulfillment',
  '/business/overview',
  '/business/accounts',
  '/business/receivables',
  '/business/lifecycle',
  '/collaboration/approvals',
  '/collaboration/todos',
  '/tools/studio',
];
const menus = collectMenus()
  .filter((menu) => menu.permissionCode && menu.path.startsWith('/'))
  .sort((a, b) => {
    const rank = (path: string) => {
      const i = preferredPaths.indexOf(path);
      return i < 0 ? preferredPaths.length : i;
    };
    return rank(a.path) - rank(b.path) || a.order - b.order;
  });

// The login page has already validated this same-origin path. Keep deep links:
// the route guard still decides whether a user can access the requested page.
export function postLoginPath(
  path: string,
  permissions: readonly string[] = [],
  accessMode?: string,
) {
  if (
    !['/', '/dashboard', '/dashboard/'].includes(path.split(/[?#]/, 1)[0]) ||
    permissions.includes('core:dashboard:read')
  )
    return path;
  const allowed = new Set(permissions);
  const target = menus.find(
    ({ permissionCode }) =>
      permissionCode &&
      allowed.has(permissionCode) &&
      !(
        accessMode === 'platform-visit' &&
        permissionCode.startsWith('tool:studio:')
      ),
  );
  return target?.path ?? '/personal/profile';
}
