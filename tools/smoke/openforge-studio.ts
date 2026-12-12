import { strict as assert } from 'node:assert';
import { randomBytes } from 'node:crypto';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  parseDefinition,
  type StudioDefinition,
  type StudioModule,
  type StudioPage,
  type StudioRecord,
  type StudioReportInput,
  type StudioResult,
  type StudioValues,
} from '@opencore/contracts';
import {
  applyOpenForgeStudio,
  rollbackOpenForgeStudio,
} from '@opencore/generator-core';
import type { SdkRequest } from '@opencore/sdk';
import { smoke, withStudioActors, type StudioActors } from './studio-fixture';

// Generated field types are exercised by the isolated tsc tests. At runtime
// the two generated libraries share this interface, with different field sets.
type Generated = {
  installModule(
    request: SdkRequest,
    token: string,
    revision?: number,
  ): Promise<StudioModule>;
  createHandler(request: SdkRequest): (request: Request) => Promise<Response>;
  openModule(
    request: SdkRequest,
    token: string,
  ): Promise<{
    list(): Promise<StudioPage>;
    get(id: string): Promise<StudioRecord>;
    create(values: StudioValues): Promise<StudioRecord>;
    update(
      id: string,
      values: StudioValues,
      revision: number,
    ): Promise<StudioRecord>;
    report(input: StudioReportInput): Promise<StudioResult>;
  }>;
};

function generate(root: string, definition: StudioDefinition) {
  const schemaPath = 'definition.json';
  writeFileSync(join(root, schemaPath), JSON.stringify(definition));
  const applied = applyOpenForgeStudio({
    sourceRoot: root,
    repoRoot: root,
    schemaPath,
    mode: 'write',
    yes: true,
  });
  assert.ok(
    applied.applied && applied.manifestPath,
    JSON.stringify(applied.errors),
  );
  const manifestPath = applied.manifestPath;
  const output = join(root, 'generated', 'studio', definition.code);
  const load = createRequire(__filename);
  for (const name of ['model', 'install', 'client', 'controller', 'index']) {
    delete load.cache[join(output, name + '.ts')];
  }
  const kit = load(join(output, 'index.ts')) as Generated;
  return {
    kit,
    model: () => readFileSync(join(output, 'model.ts'), 'utf8'),
    rollback() {
      const result = rollbackOpenForgeStudio({
        repoRoot: root,
        manifestPath,
        mode: 'write',
        yes: true,
      });
      assert.ok(result.rolledBack, JSON.stringify(result.errors));
    },
  };
}

async function exercise(
  root: string,
  actors: StudioActors,
  example: string,
  values: StudioValues,
) {
  const schema = parseDefinition(
    JSON.parse(
      readFileSync(
        'tools/generator/examples/studio-' + example + '.json',
        'utf8',
      ),
    ),
  );
  const code = example + '_' + randomBytes(6).toString('hex');
  const definition = { ...schema, code, writeRoles: ['maker'] };
  const { owner, maker, observer, other } = actors;
  const request = smoke.apiRequest;
  const first = generate(root, definition);
  const original = first.model();
  const installed = await first.kit.installModule(request, owner.token);
  assert.equal(installed.code, code);
  assert.equal(installed.status, 'enabled');
  assert.equal(installed.version, 1);
  const handler = first.kit.createHandler(request);
  function route(
    token: string,
    method: string,
    suffix = '',
    input?: StudioValues,
  ) {
    return handler(
      new Request(smoke.baseUrl + '/' + code + suffix, {
        method,
        headers: { authorization: 'Bearer ' + token },
        body: JSON.stringify(input),
      }),
    );
  }
  assert.equal((await route(other.token, 'GET')).status, 404);
  assert.equal((await route(observer.token, 'POST', '', values)).status, 403);
  assert.equal(
    (await route(maker.token, 'POST', '', { ...values, bogus: true })).status,
    400,
  );
  const client = await first.kit.openModule(request, maker.token);
  const row = await client.create(values);
  assert.deepEqual((await client.get(row.id)).values, values);
  assert.equal((await route(maker.token, 'GET', '/' + row.id)).status, 200);
  const updated = await client.update(
    row.id,
    { ...values, name: 'Updated' },
    row.revision,
  );
  assert.equal(updated.values.name, 'Updated');
  assert.equal(
    (
      await route(
        maker.token,
        'DELETE',
        '/' + row.id + '?revision=' + row.revision,
      )
    ).status,
    409,
  );
  const report = await client.report({
    query: {},
    report: definition.reports[0],
  });
  assert.equal(report.count, 1);
  assert.equal((await client.list()).total, 1);

  const upgraded = generate(root, {
    ...definition,
    fields: [
      ...definition.fields,
      { key: 'extra', label: '附注', kind: 'text' },
    ],
  });
  assert.notEqual(upgraded.model(), original);
  await assert.rejects(
    upgraded.kit.installModule(request, owner.token),
    /exact revision/,
  );
  const second = await upgraded.kit.installModule(
    request,
    owner.token,
    installed.revision,
  );
  assert.equal(second.id, installed.id);
  assert.equal(second.version, 2);
  assert.equal((await route(maker.token, 'GET')).status, 409);
  const next = await upgraded.kit.openModule(request, maker.token);
  const previous = await next.get(row.id);
  assert.deepEqual(previous.values, updated.values);
  const changed = await next.update(
    row.id,
    { ...previous.values, extra: 'v2' },
    previous.revision,
  );
  assert.equal(changed.values.extra, 'v2');
  const response = await upgraded.kit.createHandler(request)(
    new Request(
      smoke.baseUrl +
        '/' +
        code +
        '/' +
        row.id +
        '?revision=' +
        changed.revision,
      { method: 'DELETE', headers: { authorization: 'Bearer ' + maker.token } },
    ),
  );
  assert.equal(response.status, 200);
  assert.equal((await next.list()).total, 0);

  upgraded.rollback();
  assert.equal(first.model(), original);
  // File rollback never changes live data. Publish v1 as a new revision
  // only now, after removing the fixture row that uses the v2 field.
  const restored = await first.kit.installModule(
    request,
    owner.token,
    second.revision,
  );
  assert.equal(restored.version, 3);
  assert.equal((await route(maker.token, 'GET')).status, 200);
  first.rollback();
  assert.equal(
    existsSync(join(root, 'generated', 'studio', code, 'index.ts')),
    false,
  );
  process.stdout.write(
    'OpenForge Studio ' +
      example +
      ' passed (install, permissions, CRUD, report, upgrade, rollback).\n',
  );
}

// The shared fixture rejects non-loopback API/DB hosts and requires
// OPENCORE_STUDIO_DISPOSABLE=true before creating isolated tenants and users.
async function main() {
  await withStudioActors(async (actors) => {
    const root = mkdtempSync(join(tmpdir(), 'openforge-smoke-'));
    try {
      await exercise(root, actors, 'equipment', {
        asset_no: 'E-1',
        name: 'Drill',
        status: 'active',
        cost: 20,
      });
      await exercise(root, actors, 'supplier', {
        supplier_no: 'S-1',
        name: 'Partner',
        category: 'parts',
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
  process.stdout.write(
    'OpenForge Studio regression passed and fixtures removed.\n',
  );
}

main().catch((error: unknown) => {
  const failure =
    error instanceof Error ? error.message.split('\n')[0] : 'unknown failure';
  process.stderr.write('OpenForge Studio smoke failed: ' + failure + '\n');
  process.exitCode = 1;
});
