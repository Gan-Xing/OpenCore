import {
  createStudioTemplate,
  type StudioCatalog,
  type StudioDefinition,
  type StudioModule,
  type StudioTemplateItem,
} from '@opencore/sdk';
import { describe, expect, it } from 'vitest';
import {
  installedModules,
  localApprovers,
  prepareTemplate,
  templateChanges,
  unclaimedCode,
} from './template-state';

const def: StudioDefinition = {
  code: 'floor',
  name: 'Production',
  fields: [{ key: 'serial', label: 'No.', kind: 'text', unique: true }],
  steps: [{ name: 'Review', approverId: 'local' }],
  reports: [],
  scope: 'own',
  dependencies: ['base'],
  readRoles: ['staff', 'reviewer'],
  writeRoles: ['staff'],
};
const first: StudioTemplateItem = {
  source: 'company',
  template: createStudioTemplate(def, 'shared', 1),
};
const module: StudioModule = {
  code: def.code,
  id: '1',
  version: 1,
  revision: 3,
  status: 'enabled',
  updatedAt: 'today',
  definition: def,
  template: first,
  canWrite: true,
};
const catalog: StudioCatalog = {
  userId: 'admin',
  people: [],
  roles: [],
  approvers: [
    { id: 'admin', name: 'Admin', manager: true, roles: [] },
    { id: 'local', name: 'Reviewer', roles: ['reviewer'], manager: false },
  ],
  modules: [module, { ...module, id: '2', code: 'base', template: undefined }],
};
describe('template installation plan', () => {
  it('matches the origin as well as code and never installs over an occupied code', () => {
    expect(installedModules(catalog, first)).toEqual([module]);
    expect(installedModules(catalog, { ...first, source: 'builtin' })).toEqual(
      [],
    );
    expect(unclaimedCode(catalog, 'floor')).toBe('floor_2');
    const code = 'x'.repeat(48);
    expect(
      unclaimedCode({ ...catalog, modules: [{ ...module, code }] }, code),
    ).toBe('x'.repeat(46) + '_2');
  });
  it('suggests enabled dependencies only and never preselects a foreign identity', () => {
    const prepared = prepareTemplate(catalog, first);
    expect(prepared.approvers).toEqual(['']);
    expect(prepared.dependencies).toEqual(['base']);
    expect(
      prepareTemplate({ ...catalog, modules: [module] }, first).dependencies,
    ).toEqual(['']);
    expect(localApprovers(catalog, ['staff']).map((p) => p.id)).toEqual([
      'admin',
    ]);
    expect(localApprovers(catalog, ['reviewer'])).toEqual(catalog.approvers);
  });
  it('describes reordered fields and dependency changes without counting insertions as moves', () => {
    const extra = { kind: 'text' as const, key: 'site', label: 'Site' };
    const next = {
      ...first.template.definition,
      fields: [extra, ...def.fields],
    };
    expect(templateChanges(module, next)).toMatchObject({
      added: [extra],
      reordered: false,
      dependenciesChanged: false,
      descriptionChanged: false,
    });
    const current = {
      ...module,
      definition: { ...def, fields: [...def.fields, extra] },
    };
    expect(
      templateChanges(current, {
        ...next,
        description: 'New details',
        dependencies: [],
      }),
    ).toMatchObject({
      added: [],
      removed: [],
      changed: [],
      reordered: true,
      dependenciesChanged: true,
      descriptionChanged: true,
    });
  });
  it('uses local bindings for named steps, requiring selection for new steps', () => {
    const next: StudioTemplateItem = {
      ...first,
      template: createStudioTemplate(
        {
          ...def,
          fields: [
            { ...def.fields[0], label: 'Serial' },
            { key: 'area', kind: 'text', label: 'Site' },
          ],
          steps: [...def.steps, { name: 'Finance', approverId: 'another' }],
          reports: [{ groupBy: 'area', name: 'Sites' }],
        },
        'shared',
        2,
      ),
    };
    const prepared = prepareTemplate(catalog, next, module);
    expect(prepared.code).toBe('floor');
    expect(prepared.approvers).toEqual(['local', '']);
    expect(prepared.enabled.map((m) => m.code)).toEqual(['base']);
    expect(templateChanges(module, prepared.def)).toMatchObject({
      added: [{ key: 'area' }],
      changed: [{ key: 'serial' }],
      removed: [],
      workflow: true,
      reports: true,
    });
  });
});
