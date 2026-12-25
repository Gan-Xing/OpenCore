const fs = require('node:fs');
const { join, resolve } = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { buildKit } = require('./build.cjs');
const dir = resolve('.opencore/run');
let root, kit, cli, lib, sample;

before(() => {
  fs.mkdirSync(dir, { recursive: true });
  root = fs.mkdtempSync(join(dir, 'ext-kit-'));
  kit = buildKit(join(root, 'kit'));
  cli = join(kit, 'cli.cjs');
  lib = require(kit);
  sample = join(kit, 'examples/expenses-1.0.0.json');
});
after(() => {
  if (root) fs.rmSync(root, { force: true, recursive: true });
});
const run = (...args) =>
  JSON.parse(
    execFileSync(process.execPath, [cli, ...args], {
      cwd: root,
      encoding: 'utf8',
    }),
  );
const fail = (...args) =>
  assert.equal(
    spawnSync(process.execPath, [cli, ...args], { cwd: root }).status,
    1,
  );
test('an offline developer can create, test, pack, and compare two releases', () => {
  assert.equal(run('init', 'expense_demo', 'project').code, 'expense_demo');
  assert.deepEqual(run('check', 'project/extension.json').reviewers, [
    'lead',
    'finance',
    'audit',
  ]);
  assert.equal(
    run('simulate', 'project/extension.json', 'project/record.json').stages
      .length,
    2,
  );
  const a = run('pack', 'project/extension.json', 'one.json');
  const b = run('pack', 'project/extension.json', 'two.json');
  assert.equal(a.sha256, b.sha256);
  assert.equal(a.bytes, fs.statSync(join(root, 'one.json')).size);
  const diff = run(
    'compare',
    sample,
    join(kit, 'examples/expenses-1.1.0.json'),
  );
  assert.deepEqual(diff.added, ['project']);
  assert.equal(diff.pivotsChanged, true);
  assert.deepEqual(diff.removed, []);
  assert.equal(run('check', sample, '1.2.3').engine, '1.2.3');
  fail('check', sample, '2.0.0');
  fail('pack', sample, 'one.json');
  fail('init', 'travel', 'project');
  fail('init', 'bad-id', 'invalid');
  fail('compare', sample, sample);
  assert.equal(run('check', 'one.json').code, 'expense_demo');
});
test('the kit has no runtime packages and cannot publish script or tenant data', () => {
  const pkg = JSON.parse(fs.readFileSync(join(kit, 'package.json'), 'utf8'));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.version, lib.extensionEngine);
  for (const file of fs
    .readdirSync(join(kit, 'lib'), { recursive: true })
    .filter((v) => v.endsWith('.js'))) {
    const js = fs.readFileSync(join(kit, 'lib', file), 'utf8');
    assert.doesNotMatch(js, /require\(["'](?!\.)/);
  }
  fs.writeFileSync(
    join(root, 'unknown.json'),
    JSON.stringify({
      ...JSON.parse(fs.readFileSync(sample)),
      script: 'unknown',
      records: [{}],
    }),
  );
  fail('pack', 'unknown.json', 'unsafe.json');
  assert.ok(!fs.existsSync(join(root, 'unsafe.json')));
});
test('the reader rejects non-loopback HTTP, credentials in URLs, invalid IDs and cursors before network use', async () => {
  const opts = {
    apiUrl: 'https://example.org/api',
    moduleId: 'abc',
    token: 'session',
  };
  for (const part of [
    { apiUrl: 'http://example.org' },
    { apiUrl: 'https://a:b@example.org' },
    { apiUrl: 'file:///path' },
    { moduleId: '..' },
    { moduleId: 'a/b' },
    { token: '' },
  ]) {
    assert.throws(() => lib.createExtensionReader({ ...opts, ...part }));
  }
  const reader = lib.createExtensionReader(opts);
  await assert.rejects(reader.page('1.0'));
  await assert.rejects(reader.page('0', 101));
  await assert.rejects(reader.read('../foreign'));
});
test('partial handler failure checkpoints only committed events, preserves large cursors and disallows replay within a page', async (t) => {
  const events = ['9007199254740993', '9007199254740994'].map(
    (sequence, i) => ({
      sequence,
      recordId: 'r' + i,
      revision: 1,
      kind: 'approved',
    }),
  );
  const page = { items: events, cursor: events[1].sequence, more: true };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'http://127.0.0.1/api/tools/studio/modules/m1/signals');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, 'Bearer session');
    return Response.json(page);
  });
  const client = lib.createExtensionReader({
    apiUrl: 'http://127.0.0.1/api/',
    moduleId: 'm1',
    token: 'session',
  });
  const durable = [];
  await assert.rejects(
    client.consume(
      '0',
      async (e, key) => {
        assert.equal(key, 'm1:' + e.sequence);
        if (e.recordId === 'r1') throw Error('transient');
      },
      async (v) => {
        durable.push(v);
      },
    ),
    /transient/,
  );
  assert.deepEqual(durable, [events[0].sequence]);
  page.items = [events[1]];
  assert.deepEqual(
    await client.consume(
      durable[0],
      async () => {},
      async (v) => durable.push(v),
    ),
    { cursor: page.cursor, more: true },
  );
  assert.deepEqual(
    durable,
    events.map((e) => e.sequence),
  );
  await assert.rejects(client.page(page.cursor));
  page.items = [events[0], events[0]];
  await assert.rejects(client.page('0'));
  page.items = [];
  await assert.rejects(client.page('0'));
});
