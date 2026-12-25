import { runWithRequestContext } from '@opencore/core';
import {
  actor,
  assertLifecycle,
  canEdit,
  canRead,
  filterFor,
  validateBody,
  type Actor,
} from './studio-policy';
import type { StudioDefinition } from '@opencore/contracts';
const user: Actor = {
  tenantId: 't1',
  id: 'u1',
  permissions: ['tool:studio:read'],
  roles: ['sales'],
  manager: false,
};
const def: StudioDefinition = {
  code: 'devices',
  name: 'Devices',
  fields: [
    { key: 'online', kind: 'boolean', label: 'Online' },
    { key: 'cost', kind: 'number', label: 'Cost' },
  ],
  steps: [],
  reports: [],
  scope: 'own',
  dependencies: [],
  readRoles: ['sales'],
  writeRoles: ['admin'],
} as StudioDefinition;
describe('Studio tenant policy', () => {
  it('fails closed without a tenant and identity, even if a permission is present', () => {
    expect(() => actor()).toThrow();
    expect(() =>
      runWithRequestContext(
        {
          requestId: 'q',
          traceId: 't',
          actorPermissionCodes: user.permissions,
          actorUserId: user.id,
        },
        actor,
      ),
    ).toThrow();
  });
  it('keeps Studio data and installations unavailable to a platform visitor', () => {
    expect(() =>
      runWithRequestContext(
        {
          requestId: 'v',
          traceId: 'trace',
          tenantId: 't1',
          accessMode: 'platform-visit',
          actorUserId: 'admin',
          actorPermissionCodes: [
            'tool:studio:read',
            'tool:studio:manage',
            'tool:studio:install',
          ],
        },
        actor,
      ),
    ).toThrow();
  });
  it('requires both role lists to write and never invents a membership', () => {
    expect(canRead(user, def)).toBe(true);
    expect(canEdit(user, def)).toBe(false);
    expect(canEdit({ ...user, roles: ['admin'] }, def)).toBe(false);
    expect(canEdit({ ...user, manager: true }, def)).toBe(true);
    expect(canRead({ ...user, roles: [] }, def)).toBe(false);
  });
  it('keeps tenant, module and own scope in every query even with false and zero filters', () => {
    expect(
      filterFor(user, 'm', def, { field: 'online', value: 'false' }),
    ).toMatchObject({
      tenantId: 't1',
      moduleId: 'm',
      createdBy: 'u1',
      values: { path: ['online'], equals: false },
    });
    expect(
      filterFor(user, 'm', def, { field: 'cost', value: '0' }),
    ).toMatchObject({ values: { equals: 0 } });
    expect(
      filterFor(
        { ...user, permissions: [...user.permissions, 'tool:studio:assign'] },
        'm',
        def,
        {},
      ),
    ).toMatchObject({
      OR: [
        { createdBy: 'u1' },
        { approverId: 'u1' },
        { coApprovers: { has: 'u1' } },
      ],
    });
    const assigned = filterFor(
      { ...user, permissions: [...user.permissions, 'tool:studio:assign'] },
      'm',
      def,
      { assigned: true },
    );
    expect(assigned.AND).toEqual([
      { OR: [{ approverId: 'u1' }, { coApprovers: { has: 'u1' } }] },
    ]);
    expect(() => filterFor(user, 'm', def, { assigned: true })).toThrow();
  });
  it('rejects malformed requests and filters', () => {
    for (const query of [
      { field: 'unknown', value: 'a' },
      { pageSize: 600 },
      { page: -2 },
      { field: 'cost', value: 'NaN' },
      { status: 'open' },
      { tenantId: 't2' },
      { assigned: 'true' },
    ])
      expect(() => filterFor(user, 'm', def, query as never)).toThrow();
    for (const input of [[], null, { id: 0, unknown: 1 }, undefined])
      expect(() => validateBody(input, ['id'])).toThrow();
  });
  it('prevents skipping publication, disabling dependencies and introducing cycles', () => {
    const a = { ...def, dependencies: ['m'] },
      b = { ...def, code: 'm', dependencies: ['devices'] };
    expect(() => assertLifecycle('draft', 'enable', def, [])).toThrow();
    expect(() =>
      assertLifecycle('enabled', 'disable', def, [
        { definition: b, status: 'enabled' },
      ]),
    ).toThrow();
    expect(() =>
      assertLifecycle('draft', 'publish', a, [
        { definition: b, status: 'enabled' },
      ]),
    ).toThrow();
    expect(() =>
      assertLifecycle('disabled', 'uninstall', def, [
        { definition: b, status: 'disabled' },
      ]),
    ).toThrow();
    expect(assertLifecycle('enabled', 'disable', def, [])).toBe('disabled');
    expect(assertLifecycle('uninstalled', 'install', def, [])).toBe('disabled');
  });
});
