import { validateModuleDefinition } from '@opencore/contracts';
import {
  FORBIDDEN_S3_S8_MODULE_PREFIXES,
  collectMenuTree,
  collectMenus,
  collectPermissionCodes,
  findModuleByCode,
  listModules,
  validateModuleRegistry,
} from './index';

describe('@opencore/module-registry', () => {
  it('keeps the S3 registry internally valid', () => {
    expect(validateModuleRegistry()).toEqual({
      valid: true,
      issues: [],
    });
  });

  it('covers the S6-S9 core, monitor, and tool module drafts', () => {
    expect(
      listModules().map((moduleDefinition) => moduleDefinition.code),
    ).toEqual(
      expect.arrayContaining([
        'core.user',
        'core.role',
        'core.permission',
        'core.menu',
        'core.dict',
        'core.config',
        'core.notice',
        'core.dept',
        'core.post',
        'core.file',
        'core.audit-log',
        'core.login-log',
        'monitor.status',
        'monitor.version',
        'monitor.queue',
        'tool.openapi',
        'tool.export',
        'tool.openforge',
      ]),
    );
  });

  it('registers separate procurement, fulfillment, warehouse and finance menus with their own permissions', () => {
    const supply = findModuleByCode('business.supply');
    expect(supply?.apiTags).toEqual(['Business Supply']);
    const permissions = supply?.permissions.map((p) => p.code).sort();
    const areas = {
      procurement: ['read', 'create', 'manage', 'assign', 'export'],
      fulfillment: ['read', 'create', 'manage', 'export'],
      inventory: ['read', 'create', 'update', 'manage', 'export'],
      payables: ['read', 'assign', 'update', 'export'],
    };
    expect(permissions).toEqual(
      Object.entries(areas)
        .flatMap(([area, actions]) =>
          actions.map((a) => 'business:' + area + ':' + a),
        )
        .sort(),
    );
    for (const area of Object.keys(areas)) {
      const entry = {
        path: '/business/' + area,
        permissionCode: 'business:' + area + ':read',
      };
      expect(supply?.menus).toContainEqual(expect.objectContaining(entry));
      expect(supply?.admin?.routes).toContainEqual(
        expect.objectContaining(entry),
      );
    }
  });

  it('rejects permissions outside the four declared areas, generic grants and cross-layer permissions', () => {
    const supply = findModuleByCode('business.supply');
    if (!supply) throw new Error('Supply module missing');
    for (const code of [
      'business:core:read',
      'business:supply:read',
      'platform:inventory:read',
    ] as const) {
      const result = validateModuleDefinition({
        ...supply,
        permissions: [{ ...supply.permissions[0], code }],
      });
      expect(result.valid).toBe(false);
      expect(result.issues[0].path).toBe(
        'business.supply.permissions.' + code + '.code',
      );
    }
    expect(
      validateModuleDefinition({ ...supply, code: 'business.commerce' }).valid,
    ).toBe(false);
  });

  it('seeds the Studio tool under Tools and separates configuration, approval and data permissions', () => {
    const studio = findModuleByCode('tool.studio');
    expect(studio?.apiTags).toEqual(['Business Studio']);
    expect(studio?.permissions.map((p) => p.code).sort()).toEqual(
      [
        'archive',
        'assign',
        'create',
        'delete',
        'export',
        'import',
        'install',
        'manage',
        'read',
        'subscribe',
        'update',
      ].map((a) => 'tool:studio:' + a),
    );
    expect(
      collectMenuTree().find((m) => m.key === 'tools.extensions'),
    ).toMatchObject({
      path: '/tools/extensions',
      component: 'Tools/Extensions',
      parentKey: 'tools',
      permissionCode: 'tool:studio:install',
    });
    expect(
      collectMenuTree().find((m) => m.key === 'tools.studio'),
    ).toMatchObject({
      path: '/tools/studio',
      parentKey: 'tools',
      permissionCode: 'tool:studio:read',
      component: 'Tools/Studio',
    });
  });

  it.each([
    [
      'optional.export-job',
      'optional:export-job:read',
      '/optional/export-jobs',
    ],
    ['integration.wechat', 'integration:wechat:read', '/integrations/wechat'],
    [
      'integration.billing-design',
      'integration:billing-design:read',
      '/integrations/billing-design',
    ],
  ])(
    'keeps the %s design API without shipping a menu or route',
    (code, permission, path) => {
      const definition = findModuleByCode(code);
      expect(definition?.permissions.map((entry) => entry.code)).toContain(
        permission,
      );
      expect(definition?.admin).toBeUndefined();
      expect(collectMenuTree().map((entry) => entry.path)).not.toContain(path);
    },
  );

  it('keeps live ticket reporting and WebSocket diagnostics reachable', () => {
    expect(collectMenuTree().map((entry) => entry.path)).toEqual(
      expect.arrayContaining(['/optional/reports', '/integrations/websocket']),
    );
  });

  it('traces every menu permission to a registered permission code', () => {
    const permissionCodes = new Set(collectPermissionCodes());

    for (const menu of collectMenus()) {
      if (!menu.permissionCode) {
        throw new Error(`Menu ${menu.key} is missing a permission code.`);
      }

      expect(permissionCodes.has(menu.permissionCode)).toBe(true);
    }
  });

  it('derives a tree-shaped menu control plane from registry menus', () => {
    expect(collectMenuTree()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: 'system',
          type: 'directory',
          icon: 'SettingOutlined',
          path: '/system',
        }),
        expect.objectContaining({
          key: 'system.menus',
          parentKey: 'system',
          type: 'menu',
          component: 'System/Menus',
          status: 'enabled',
          cache: false,
          hidden: false,
        }),
      ]),
    );
  });

  it('keeps P4/P5 modules out of the S3-S8 registry', () => {
    const moduleCodes = listModules().map(
      (moduleDefinition) => moduleDefinition.code,
    );

    for (const forbiddenPrefix of FORBIDDEN_S3_S8_MODULE_PREFIXES) {
      expect(moduleCodes.some((code) => code.startsWith(forbiddenPrefix))).toBe(
        false,
      );
    }
  });

  it('allows API and Admin consumers to locate modules by stable code', () => {
    expect(findModuleByCode('tool.openapi')).toMatchObject({
      code: 'tool.openapi',
      layer: 'tool',
      stage: 'S8',
      admin: {
        basePath: '/tools/openapi',
      },
    });

    expect(findModuleByCode('core.notice')).toMatchObject({
      code: 'core.notice',
      admin: {
        basePath: '/system/notices',
      },
    });

    expect(findModuleByCode('core.dept')).toMatchObject({
      code: 'core.dept',
      admin: {
        basePath: '/system/depts',
      },
    });

    expect(findModuleByCode('core.post')).toMatchObject({
      code: 'core.post',
      admin: {
        basePath: '/system/posts',
      },
    });
  });

  it('registers system area as the S12 master-data capability', () => {
    expect(findModuleByCode('system.area')).toMatchObject({
      code: 'system.area',
      layer: 'system',
      priority: 'P1',
      status: 'active',
      stage: 'S12',
      enabledByDefault: true,
      apiTags: ['System Area'],
      admin: {
        basePath: '/system/area',
      },
    });

    expect(collectPermissionCodes()).toEqual(
      expect.arrayContaining([
        'system:area:read',
        'system:area:import',
        'system:area:manage',
      ]),
    );

    expect(collectMenus()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: 'system.area',
          path: '/system/area',
          permissionCode: 'system:area:read',
        }),
      ]),
    );
  });

  it('registers OpenForge as the S9 read-only planning tool', () => {
    expect(findModuleByCode('tool.openforge')).toMatchObject({
      code: 'tool.openforge',
      layer: 'tool',
      priority: 'P0',
      status: 'active',
      stage: 'S9',
      enabledByDefault: true,
      apiTags: ['Tool OpenForge'],
      admin: {
        basePath: '/tools/openforge',
      },
    });

    expect(collectPermissionCodes()).toEqual(
      expect.arrayContaining(['tool:openforge:read', 'tool:openforge:manage']),
    );

    expect(collectMenus()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: 'tools.openforge',
          path: '/tools/openforge',
          permissionCode: 'tool:openforge:read',
        }),
      ]),
    );
  });

  it('registers user import as an explicit permission action', () => {
    expect(collectPermissionCodes()).toEqual(
      expect.arrayContaining(['core:user:import', 'core:user:manage']),
    );

    expect(findModuleByCode('core.user')?.permissions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'core:user:import',
          title: 'Import users',
          stage: 'S6',
        }),
        expect.objectContaining({
          code: 'core:user:manage',
          title: 'Assign roles to users',
          stage: 'S6',
          dangerous: true,
        }),
      ]),
    );
  });

  it('registers login-log management for account unlock actions', () => {
    expect(collectPermissionCodes()).toEqual(
      expect.arrayContaining([
        'core:login-log:delete',
        'core:login-log:manage',
      ]),
    );

    expect(findModuleByCode('core.login-log')?.permissions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'core:login-log:delete',
          title: 'Delete login logs',
          stage: 'S7',
          dangerous: true,
        }),
        expect.objectContaining({
          code: 'core:login-log:manage',
          title: 'Manage login logs',
          stage: 'S7',
          dangerous: true,
        }),
      ]),
    );
  });

  it('registers audit-log cleanup as a dangerous permission action', () => {
    expect(collectPermissionCodes()).toEqual(
      expect.arrayContaining(['core:audit-log:delete']),
    );

    expect(findModuleByCode('core.audit-log')?.permissions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'core:audit-log:delete',
          title: 'Delete operation logs',
          stage: 'S7',
          dangerous: true,
        }),
      ]),
    );
  });
});
