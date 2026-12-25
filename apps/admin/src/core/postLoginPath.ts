// The input is the same-origin path already validated by the login page.
// A job-specific account can have no dashboard entitlement at all.
const workspaces = [
  'payables',
  'procurement',
  'inventory',
  'fulfillment',
] as const;
export function postLoginPath(
  path: string,
  permissions: readonly string[] = [],
) {
  if (
    !['/', '/dashboard'].includes(path) ||
    permissions.includes('core:dashboard:read')
  )
    return path;
  const area = workspaces.find((name) =>
    permissions.includes('business:' + name + ':read'),
  );
  return area ? '/business/' + area : path;
}
