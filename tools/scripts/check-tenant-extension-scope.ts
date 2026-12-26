import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import {
  createStudioClient,
  parseExtension,
  assertEngine,
  extensionEngine,
} from '@opencore/sdk';
import { findModuleByCode, collectMenuTree } from '@opencore/module-registry';

const load = (file: string) => readFileSync(file, 'utf8');
const schema = load('prisma/schema.prisma');
const migration = load(
  'prisma/migrations/20261225220500_studio_extensions/migration.sql',
);
const studio = findModuleByCode('tool.studio');
assert.ok(studio?.enabledByDefault);
const entry = studio.menus.find((m) => m.path === '/tools/extensions');
assert.ok(entry);
const menu = collectMenuTree().find((m) => m.key === entry.key);
assert.ok(menu);
assert.equal(menu.permissionCode, 'tool:studio:install');
for (const field of [menu.key, menu.title, menu.component, menu.path])
  assert.ok(migration.includes("'" + field + "'"), field);
for (const code of ['tool:studio:install', 'tool:studio:subscribe']) {
  const permission = studio.permissions.find((p) => p.code === code);
  assert.ok(permission, code);
  assert.ok(
    migration.includes("'" + code + "', '" + permission.title + "'"),
    code,
  );
}
assert.ok(
  migration.includes("tp.code = 'system.full'") &&
    migration.includes('WHERE r.system'),
);
const record = schema.match(/^model StudioRecord\s*\{([^}]+)\}/m)?.[1];
assert.ok(record);
assert.match(record, /@@index\(\[coApprovers\], type: Gin\)/);
const stream = schema.match(/^model StudioSignal\s*\{([^}]+)\}/m)?.[1];
assert.ok(stream);
for (const required of [
  '@@id([tenantId, moduleId, sequence])',
  '@@unique([tenantId, moduleId, recordId, revision])',
  '@relation(fields: [tenantId, moduleId, recordId], references: [tenantId, moduleId, id], onDelete: Cascade)',
])
  assert.ok(stream.includes(required), required);
for (const marker of [
  'FOREIGN KEY ("tenantId", "moduleId", "recordId") REFERENCES "StudioRecord"("tenantId", "moduleId", "id") ON DELETE CASCADE',
  'PRIMARY KEY ("tenantId","moduleId","sequence")',
  '"StudioSignal_tenantId_moduleId_recordId_revision_key"',
  '"StudioModule_one_source"',
  '"StudioRecord_parallel_assignees"',
  '"StudioSignal_positive"',
])
  assert.ok(migration.includes(marker), marker);
const policy = load('apps/api/src/modules/tool/studio/studio-policy.ts');
const service = load('apps/api/src/modules/tool/studio/studio.service.ts');
assert.match(policy, /ctx.accessMode\s*===\s*'platform-visit'/);
assert.ok(
  service.includes('tx.tenantMembership.findFirst(') &&
    service.includes("moduleCode: 'tool.studio'"),
);
const implementation = load(
  'apps/api/src/modules/tool/studio/studio-extensions.ts',
);
assert.ok(implementation.includes('record: { is: recordScope(u, m.id, def) }'));
assert.ok(implementation.includes('tenantId: u.tenantId'));
assert.ok(implementation.includes('requireInstaller(u)'));
const newMigration = load(
  'prisma/migrations/20261226005000_studio_delivery/migration.sql',
);
const archive = studio.permissions.find(
  (p) => p.code === 'tool:studio:archive',
);
assert.ok(archive?.dangerous);
assert.ok(
  newMigration.includes("'tool:studio:archive', '" + archive.title + "'"),
);
assert.ok(
  newMigration.includes("tp.code = 'system.full'") &&
    newMigration.includes('WHERE r.system'),
);
for (const marker of [
  'FOREIGN KEY ("tenantId", "moduleId", "version") REFERENCES "StudioVersion"("tenantId", "moduleId", "version") ON DELETE CASCADE',
  'FOREIGN KEY ("tenantId", "moduleId") REFERENCES "StudioModule"("tenantId", "id") ON DELETE CASCADE',
  'PRIMARY KEY ("tenantId","moduleId","userId")',
  '"StudioArchive_tenantId_moduleId_month_reportName_key"',
  '"StudioSubscription_progress"',
  '"StudioArchive_valid"',
])
  assert.ok(newMigration.includes(marker), marker);
const delivery = load(
  'apps/api/src/modules/tool/studio/studio-subscriptions.ts',
);
assert.ok(
  delivery.includes('key(u.tenantId, m.id, u.id)') &&
    service.includes('streams.legacySignals('),
);
const archives = load('apps/api/src/modules/tool/studio/studio-archives.ts');
assert.ok(
  archives.includes("u.permissions.includes('tool:studio:archive')") &&
    archives.includes("def.scope !== 'all'"),
);
const routes = load('apps/admin/config/routes.ts');
assert.match(
  routes,
  /path: '\/tools\/extensions',\s*component: '\.\/Studio\/Extensions',\s*access: 'canInstallStudio'/,
);
for (const release of ['1.0.0', '1.1.0']) {
  const manifest = parseExtension(
    JSON.parse(
      load(
        'packages/contracts/src/extension-examples/expenses-' +
          release +
          '.json',
      ),
    ),
  );
  assert.equal(manifest.version, release);
  assertEngine(manifest, extensionEngine);
}
type Op = {
  operationId: string;
  tags: string[];
  security: { bearer?: string[] }[];
  responses: Record<string, unknown>;
};
const doc = JSON.parse(
  load('packages/contracts/openapi/opencore-api.json'),
) as {
  paths: Record<string, Record<string, Op>>;
  components: {
    schemas: Record<string, { properties?: Record<string, unknown> }>;
  };
};
const properties = (name: string) =>
  Object.keys(doc.components.schemas[name].properties ?? {});
for (const dto of Object.keys(doc.components.schemas)) {
  if (
    !/^(Extension|Pivot|Review|StudioSignal|Signal|StudioGrant|Subscription|Archive|Trial|Procurement|Impact)/.test(
      dto,
    )
  )
    continue;
  for (const key of ['tenantId', 'actorId', 'createdBy', 'operatorId'])
    assert.ok(!properties(dto).includes(key), dto + ' must not accept ' + key);
}
assert.deepEqual(properties('StudioSignalDto').sort(), [
  'at',
  'kind',
  'recordId',
  'release',
  'revision',
  'sequence',
]);
for (const key of [
  'extension',
  'advanced',
  'customWorkflow',
  'features',
  'pivots',
  'rules',
])
  assert.ok(properties('StudioModuleDto').includes(key), key);

async function checkStudio() {
  const pending = new Set([
    'impact',
    'installProcurement',
    'trialApprovals',
    'archivePivot',
    'archives',
    'archive',
    'exportArchive',
    'recalculateArchive',
    'subscriptions',
    'grantSubscription',
    'pauseSubscription',
    'pullSubscription',
    'confirmSubscription',
    'extensions',
    'previewExtension',
    'installExtension',
    'rebindExtension',
    'setFeatures',
    'reviewPlan',
    'reassign',
    'signals',
    'pivot',
    'pivotDrill',
    'pivotExport',
  ]);
  const calls: { url: string; method: string; token?: string }[] = [];
  const sdk = createStudioClient(async (url, options) => {
    calls.push({
      url,
      method: options?.method ?? 'GET',
      token: options?.token,
    });
    return {} as never;
  });
  for (const [path, methods] of Object.entries(doc.paths)) {
    if (!path.startsWith('/api/tools/studio/')) continue;
    for (const [method, op] of Object.entries(methods)) {
      assert.deepEqual(op.tags, ['Business Studio']);
      assert.ok(
        op.security.some((entry) => entry.bearer),
        path + ' must require login',
      );
      const name = op.operationId.replace(/^StudioController_/, '');
      if (!pending.delete(name)) continue;
      assert.ok(op.responses['200']);
      const args = [
        'session',
        ...(path.includes('{moduleId}') ? ['m/1'] : []),
        ...(path.includes('{id}') ? ['r 2'] : []),
        ...(method === 'post' ? [{}] : []),
      ];
      await Reflect.apply(sdk[name as keyof typeof sdk], undefined, args);
      assert.deepEqual(
        calls.splice(0),
        [
          {
            url: path
              .slice(4)
              .replace('{moduleId}', 'm%2F1')
              .replace('{id}', 'r%202'),
            method: method.toUpperCase(),
            token: 'session',
          },
        ],
        op.operationId,
      );
    }
  }
  assert.deepEqual([...pending], []);
  console.log(
    'Studio guard passed for extension scope, three grants, archive and subscriber scope, two manifest versions, event privacy and 24 SDK operations.',
  );
}
void checkStudio().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
