import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { parseExtension, type ExtensionInstall } from '@opencore/sdk';
import { HttpStatusError } from './runtime';
import { smoke, studio, expectStatus } from './studio-fixture';
import {
  install,
  withExtensionActors,
  draft,
  expense,
  decide,
} from './extension-fixture';

// Use the public CLI, emitted TypeScript declarations, and the actual worker in
// a separate process. The consumer receives only its own short-lived token.
async function verify() {
  await withExtensionActors(async (a) => {
    const base = resolve(
      process.env.OPENCORE_EXTENSION_TEST_DIR || '.opencore/run',
    );
    mkdirSync(base, { recursive: true, mode: 0o700 });
    const root = mkdtempSync(join(base, 'extension-acceptance-'));
    const kit = join(root, 'kit'),
      project = join(root, 'independent');
    try {
      execFileSync(process.execPath, ['tools/extension-kit/build.cjs', kit]);
      const cli = (...args: string[]) =>
        JSON.parse(
          execFileSync(process.execPath, [join(kit, 'cli.cjs'), ...args], {
            cwd: root,
            encoding: 'utf8',
          }),
        );
      cli('init', 'travel_claims', project);
      const schema = join(project, 'extension.json');
      const packed = join(root, 'travel.ocx.json');
      const custom = parseExtension(JSON.parse(readFileSync(schema, 'utf8')));
      custom.name = '出差费用';
      custom.requires = [];
      custom.events = ['created', 'submitted', 'approved'];
      custom.fields.push({
        key: 'destination',
        label: '到达城市',
        kind: 'text',
        required: true,
      });
      writeFileSync(schema, JSON.stringify(custom));
      const demo = join(project, 'record.json');
      writeFileSync(
        demo,
        JSON.stringify({ ...expense('BX-01', 5700), destination: '苏州' }),
      );
      assert.equal(cli('simulate', schema, demo).stages.length, 2);
      cli('pack', schema, packed);
      assert.deepEqual(cli('check', packed).events, custom.events);
      const manifest = parseExtension(JSON.parse(readFileSync(packed, 'utf8')));
      const body: ExtensionInstall = { ...install(a), manifest, scope: 'all' };
      const m = await studio.installExtension(a.owner.token, body);
      await expectStatus(draft(a.maker, m, expense('INCOMPLETE', 100)), 400);
      const start = await draft(a.maker, m, {
        ...expense('BX-01', 5700),
        destination: '苏州',
      });
      const lead = await decide(a.maker, start, 'submit');
      const review = await decide(a.reviewer, lead);
      const partial = await decide(a.finance, review);
      const done = await decide(a.audit, partial);
      assert.equal(done.status, 'approved');
      const page1 = await studio.signals(a.worker.token, m.id, {
        after: '0',
        limit: 2,
      });
      assert.equal(page1.more, true);
      assert.deepEqual(
        page1.items.map((e) => e.kind),
        ['created', 'submitted'],
      );
      const page2 = await studio.signals(a.worker.token, m.id, {
        after: page1.cursor,
        limit: 2,
      });
      assert.equal(page2.more, false);
      assert.deepEqual(
        page2.items.map((e) => e.kind),
        ['approved'],
      );
      assert.equal(page2.items[0].revision, done.revision);
      const worker = (cursor: string, managed = false) =>
        execFileSync(
          process.execPath,
          ['--experimental-strip-types', join(project, 'worker.mts')],
          {
            cwd: project,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
            env: {
              OPENCORE_MODULE_ID: m.id,
              OPENCORE_TOKEN: a.worker.token,
              OPENCORE_CURSOR: cursor,
              OPENCORE_MANAGED: String(managed),
              OPENCORE_API_URL: smoke.baseUrl + smoke.apiPrefix,
            },
          },
        )
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line));
      const first = worker('0');
      assert.deepEqual(
        first.filter((s) => s.kind).map((s) => s.kind),
        ['created', 'submitted', 'approved'],
      );
      assert.equal(first.at(-2).checkpoint, page2.cursor);
      assert.equal(
        first.filter((s) => s.currentStatus === 'approved').length,
        3,
      );
      assert.deepEqual(worker(page2.cursor), [
        { cursor: page2.cursor, more: false },
      ]);
      const dropped = await draft(a.maker, m, {
        ...expense('DRAFT', 10),
        destination: '北京',
      });
      assert.equal(
        (
          await studio.signals(a.worker.token, m.id, {
            after: page2.cursor,
            limit: 2,
          })
        ).items.length,
        1,
      );
      await studio.remove(a.maker.token, m.id, dropped.id, dropped.revision);
      assert.deepEqual(worker(page2.cursor), [
        { cursor: page2.cursor, more: false },
      ]);
      const next = { ...custom, version: '1.1.0', description: '新版' };
      writeFileSync(schema, JSON.stringify(next));
      assert.deepEqual(cli('compare', packed, schema).added, []);
      const release = join(root, 'travel-next.ocx.json');
      cli('pack', schema, release);
      const upgrade = await studio.installExtension(a.owner.token, {
        ...body,
        revision: m.revision,
        manifest: parseExtension(JSON.parse(readFileSync(release, 'utf8'))),
      });
      assert.equal(upgrade.id, m.id);
      assert.equal(worker('0').at(-1).cursor, page2.cursor);
      await studio.grantSubscription(a.owner.token, m.id, {
        userId: a.worker.id,
        name: 'Managed test',
        events: ['approved'],
        revision: 0,
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
      });
      const managed = worker('0', true);
      assert.deepEqual(managed.map((r) => r.kind).filter(Boolean), [
        'approved',
      ]);
      assert.deepEqual(worker('0', true), [
        { cursor: page2.cursor, more: false },
      ]);
      assert.ok(!JSON.stringify(managed).includes('BX-01'));
      await studio.lifecycle(a.owner.token, m.id, 'disable', upgrade.revision);
      await expectStatus(
        studio.signals(a.worker.token, m.id, { after: '0', limit: 2 }),
        404,
      );
      console.log(
        'PASS independent developer scaffold, change to schema, dry run, package, real TypeScript worker, cursor, deletion, upgrade and disable',
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
void verify().catch((error) => {
  console.error(
    error instanceof HttpStatusError
      ? error.message.split(': ')[0]
      : error instanceof Error
        ? error.message.slice(0, 300)
        : 'Kit check failed',
  );
  process.exitCode = 1;
});
