import { describe, expect, it } from 'vitest';
import access from './access';

describe('access', () => {
  it('only exposes business task actions to core editors', () => {
    expect(
      access({
        permissions: [
          'business:core:read',
          'business:commerce:update',
          'business:lifecycle:update',
          'business:sales:update',
        ],
      }).canUpdateBusinessCore,
    ).toBe(false);
    expect(
      access({ permissions: ['business:core:update'] }).canUpdateBusinessCore,
    ).toBe(true);
  });

  it.each(['create', 'update', 'delete', 'export', 'assign'])(
    'never shares %s buttons between CRM, sales and commerce',
    (action) => {
      const workspaceRead = ['business:core:read', 'business:sales:read'];
      const suffix = action[0].toUpperCase() + action.slice(1);
      const core = `can${suffix}BusinessCore`;
      const sales = `can${suffix}BusinessSales`;
      expect(
        access({ permissions: [...workspaceRead, `business:core:${action}`] }),
      ).toMatchObject({ [core]: true, [sales]: false });
      expect(
        access({ permissions: [...workspaceRead, `business:sales:${action}`] }),
      ).toMatchObject({ [core]: false, [sales]: true });
      expect(
        access({
          permissions: [
            ...workspaceRead,
            `business:commerce:${action}`,
            `business:lifecycle:${action}`,
          ],
        }),
      ).toMatchObject({ [core]: false, [sales]: false });
    },
  );

  it.each(['Procurement', 'Fulfillment', 'Inventory', 'Payables', 'Commerce'])(
    'separates %s menus from other business grants',
    (name) => {
      const base = `business:${name.toLowerCase()}:`;
      const key = `canRead${name}`;
      expect(access({ permissions: [`${base}read`] })).toHaveProperty(
        key,
        true,
      );
      expect(
        access({
          permissions: [
            'business:core:read',
            'business:sales:read',
            `${base}create`,
          ],
        }),
      ).toHaveProperty(key, false);
    },
  );
  it('does not expose commerce write controls through a core or sales permission', () => {
    expect(
      access({
        permissions: [
          'business:commerce:read',
          'business:core:create',
          'business:sales:update',
          'business:core:export',
        ],
      }),
    ).toMatchObject({
      canReadCommerce: true,
      canCreateCommerce: false,
      canUpdateCommerce: false,
      canExportCommerce: false,
    });
  });
  const studioPermissions = [
    ['read', 'canReadStudio'],
    ['install', 'canInstallStudio'],
    ['subscribe', 'canSubscribeStudio'],
    ['archive', 'canArchiveStudio'],
    ['manage', 'canManageStudio'],
    ['create', 'canCreateStudioRecord'],
    ['update', 'canUpdateStudioRecord'],
    ['delete', 'canDeleteStudioRecord'],
    ['assign', 'canApproveStudio'],
    ['import', 'canImportStudio'],
    ['export', 'canExportStudio'],
  ] as const;

  it('hides tenant Studio and extension actions during a platform visit', () => {
    const grant = access({
      currentUser: { accessMode: 'platform-visit' },
      permissions: [
        ...studioPermissions.map(([action]) => `tool:studio:${action}`),
        'core:dashboard:read',
      ],
    });
    for (const [, key] of studioPermissions) expect(grant[key]).toBe(false);
    expect(grant.canAccessDashboard).toBe(true);
  });
  it.each(studioPermissions)(
    'grants only the Studio %s action for its own permission',
    (action, key) => {
      const single = access({ permissions: [`tool:studio:${action}`] });
      for (const [, other] of studioPermissions) {
        expect(single[other]).toBe(other === key);
      }
      expect(access({ permissions: [`tool:openforge:${action}`] })[key]).toBe(
        false,
      );
      expect(access(undefined)[key]).toBe(false);
    },
  );

  it('maps Permission.code values to route access helpers', () => {
    const result = access({
      permissions: [
        'core:dashboard:read',
        'core:user:manage',
        'core:user:export',
        'core:user:read',
        'system:area:read',
        'system:area:import',
        'system:area:manage',
        'monitor:status:read',
        'integration:provider:read',
        'integration:provider:update',
        'integration:provider:manage',
      ],
    });

    expect(result.canAccessDashboard).toBe(true);
    expect(result.canAssignUserRoles).toBe(true);
    expect(result.canExportUsers).toBe(true);
    expect(result.canReadUsers).toBe(true);
    expect(result.canReadAreaData).toBe(true);
    expect(result.canImportAreaData).toBe(true);
    expect(result.canManageAreaData).toBe(true);
    expect(result.canReadSystemStatus).toBe(true);
    expect(result.canReadIntegrationProviders).toBe(true);
    expect(result.canUpdateIntegrationProviders).toBe(true);
    expect(result.canManageIntegrationProviders).toBe(true);
    expect(result.canReadRoles).toBe(false);
  });

  it('keeps sales permissions separate from lifecycle actions', () => {
    const permissions = [
      'business:sales:create',
      'business:sales:update',
      'business:sales:assign',
      'business:lifecycle:read',
    ];
    expect(access({ permissions })).toMatchObject({
      canReadLifecycle: true,
      canCreateLifecycle: false,
      canUpdateLifecycle: false,
      canAssignLifecycle: false,
      canExportLifecycle: false,
    });
  });

  it.each([
    ['read', 'canReadLifecycle'],
    ['create', 'canCreateLifecycle'],
    ['update', 'canUpdateLifecycle'],
    ['assign', 'canAssignLifecycle'],
  ])('grants lifecycle %s with the matching permission', (action, key) => {
    const permissions = [`business:lifecycle:${action}`];
    expect(access({ permissions })).toHaveProperty(key, true);
    expect(
      access({ permissions: [`business:sales:${action}`] }),
    ).toHaveProperty(key, false);
  });

  it.each([
    ['commerce', 'canExportCommerce'],
    ['core', 'canExportBusinessCore'],
    ['sales', 'canExportBusinessSales'],
    ['lifecycle', 'canExportLifecycle'],
  ])(
    'requires both grants for %s CSV without platform tools',
    (domain, key) => {
      const read = `business:${domain}:read`;
      const download = `business:${domain}:export`;
      expect(access({ permissions: [download] })).toHaveProperty(key, false);
      expect(
        access({ permissions: [read, 'tool:export:read'] }),
      ).toHaveProperty(key, false);
      const employee = access({ permissions: [read, download] });
      expect(employee).toHaveProperty(key, true);
      expect(employee.canReadExportTools).toBe(false);
    },
  );

  it('does not grant formal routes without explicit permission codes', () => {
    const result = access(undefined);

    expect(result.canAccessDashboard).toBe(false);
    expect(result.canAssignUserRoles).toBe(false);
    expect(result.canExportUsers).toBe(false);
    expect(result.canReadUsers).toBe(false);
    expect(result.canReadAreaData).toBe(false);
    expect(result.canImportAreaData).toBe(false);
    expect(result.canManageAreaData).toBe(false);
    expect(result.canReadOpenForge).toBe(false);
    expect(result.canUpdateIntegrationProviders).toBe(false);
    expect(result.canManageIntegrationProviders).toBe(false);
    expect(result.hasAllShellPermissions).toBe(false);
  });
});
