const assert = require('node:assert/strict');
const { test } = require('node:test');
const { spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { mkdtemp, readFile, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { Readable } = require('node:stream');
const {
  backup,
  restore,
  verify,
  digest,
  readMetrics,
} = require('./delivery.cjs');

test('Prisma CLI ignores local demo settings in delivery and production', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'opencore-prisma-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const demoUrl = 'postgresql://localhost:5432/demo';
  await writeFile(
    join(cwd, '.env.opencore.local'),
    `DATABASE_URL=${demoUrl}\nLOCAL_MARKER=demo\n`,
  );
  function config(env) {
    const result = spawnSync(
      process.execPath,
      [
        '-r',
        require.resolve('ts-node/register/transpile-only'),
        '-e',
        `const config = require(process.argv[1]).default;
         console.log(JSON.stringify([config.datasource, process.env.LOCAL_MARKER]));`,
        join(__dirname, '../../prisma.config.ts'),
      ],
      {
        cwd,
        encoding: 'utf8',
        env: {
          TS_NODE_SKIP_PROJECT: 'true',
          TS_NODE_COMPILER_OPTIONS:
            '{"module":"commonjs","moduleResolution":"node10"}',
          ...env,
        },
      },
    );
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  }
  assert.deepEqual(config({ OPENCORE_SEED_PROFILE: 'delivery' }), [null, null]);
  assert.deepEqual(config({ NODE_ENV: 'production' }), [null, null]);
  assert.deepEqual(config({ NODE_ENV: 'development' }), [
    { url: demoUrl },
    'demo',
  ]);
});

test('deployment reports the final failed smoke check exit status', () => {
  const script = readFileSync(
    join(__dirname, 'deploy-local-opencore.sh'),
    'utf8',
  );
  const [retry] = script.match(/^run_with_retry\(\) \{[\s\S]*?^\}/m);
  const result = spawnSync('bash', [
    '-c',
    retry + '\nrun_with_retry example 1 bash -c "exit 42"',
  ]);
  assert.equal(result.status, 42);
});

const emptyDestination = async () => undefined;

async function snapshot(t, extra = {}) {
  const folder = await mkdtemp(join(tmpdir(), 'opencore-delivery-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const path = join(folder, 'backup');
  const source = new Map([
    ['runtime/tenant/tenant_a/notes.txt', Buffer.from('company A')],
    ['runtime/user-avatars/owner.png', Buffer.from([0, 1, 2, 255])],
  ]);
  const data = { ...extra, users: 2, totals: { USD: ['100.85', '25.25'] } };
  const db = {
    metrics: () => data,
    dump: (file) =>
      require('node:fs').writeFileSync(file, Buffer.from('database archive')),
    assertEmpty: emptyDestination,
    restore() {
      this.restored = true;
    },
  };
  const target = new Map();
  const files = {
    async *list() {
      yield* target.keys();
    },
    async upload(entry, file) {
      target.set(entry.key, await readFile(file));
    },
    async checksum(key) {
      return digest(Readable.from([target.get(key)]));
    },
    async remove(key) {
      target.delete(key);
    },
  };
  const origin = {
    async *list() {
      yield* source.keys();
    },
    async download(key, file) {
      await writeFile(file, source.get(key));
    },
  };
  await backup(path, db, origin, 'runtime/');
  return { db, files, origin, path, source, target };
}

test('snapshot restores binary data, avatars, and exact decimal values', async (t) => {
  const { path, db, files, source, target } = await snapshot(t);
  const result = await restore(path, db, files, 'runtime/', emptyDestination);
  assert.equal(db.restored, true);
  assert.deepEqual(target, source);
  assert.deepEqual(result.metrics, db.metrics());
});

test('reusing an archive path cannot replace a prior backup', async (t) => {
  const { path, db, origin } = await snapshot(t);
  await assert.rejects(backup(path, db, origin, 'runtime/'), {
    code: 'EEXIST',
  });
  assert.equal((await verify(path)).objects.length, 2);
});

for (const file of ['database.dump', 'objects/1']) {
  test('damaged ' + file + ' stops before any writes', async (t) => {
    const { path, db, files, target } = await snapshot(t);
    await writeFile(join(path, file), 'truncated');
    await assert.rejects(
      restore(path, db, files, 'runtime/', emptyDestination),
      /checksum mismatch/,
    );
    assert.equal(db.restored, undefined);
    assert.equal(target.size, 0);
  });
}

test('a non-empty destination or different object prefix cannot be overwritten', async (t) => {
  const { path, db, files, target } = await snapshot(t);
  const occupied = async () => {
    throw new Error('occupied');
  };
  await assert.rejects(
    restore(path, db, files, 'elsewhere/', emptyDestination),
    /S3_PREFIX/,
  );
  await assert.rejects(
    restore(
      path,
      { ...db, assertEmpty: occupied },
      files,
      'runtime/',
      emptyDestination,
    ),
    /occupied/,
  );
  await assert.rejects(
    restore(path, db, files, 'runtime/', occupied),
    /occupied/,
  );
  target.set('existing', Buffer.from('keep'));
  await assert.rejects(
    restore(path, db, files, 'runtime/', emptyDestination),
    /empty bucket/,
  );
  assert.equal(db.restored, undefined);
  assert.equal(target.size, 1);
  assert.equal(target.get('existing').toString(), 'keep');
});

test('failed remote object verification cleans up staged files before database import', async (t) => {
  const { path, db, files, target } = await snapshot(t);
  files.checksum = async () => 'incorrect';
  await assert.rejects(
    restore(path, db, files, 'runtime/', emptyDestination),
    /checksum mismatch/,
  );
  assert.equal(db.restored, undefined);
  assert.equal(target.size, 0);
});

test('post-restore balance drift prevents the installation being marked ready', async (t) => {
  const { path, db, files } = await snapshot(t);
  db.metrics = () => ({ users: 2, totals: { USD: ['100.85', '25.26'] } });
  await assert.rejects(
    restore(path, db, files, 'runtime/', emptyDestination),
    /balances differ/,
  );
});

const studio = {
  templateVersions: 3,
  modules: 2,
  enabled: 1,
  versions: 5,
  records: 17,
  pending: 4,
  events: 23,
};
test('collection reads only the Studio tables present on each generation of database', () => {
  for (const version of [0, 1, 2]) {
    let queries = 0;
    const result = readMetrics((sql) => {
      if (++queries === 1) {
        assert.match(sql, /to_regclass/);
        assert.doesNotMatch(sql, /FROM public\."Studio/);
        return JSON.stringify({ studioSchema: version, users: 1 });
      }
      assert.match(sql, /FROM public\."StudioRecord"/);
      assert.equal(
        sql.includes('FROM public."StudioTemplateVersion"'),
        version === 2,
      );
      return JSON.stringify({
        ...studio,
        templateVersions: version === 2 ? 3 : null,
      });
    });
    assert.equal(queries, version === 0 ? 1 : 2);
    assert.equal(Object.hasOwn(result, 'studioSchema'), false);
    if (version === 0) assert.deepEqual(result, { users: 1 });
    else
      assert.deepEqual(result.studio, {
        ...studio,
        templateVersions: version === 2 ? 3 : null,
      });
  }
});
test('original archives still restore on a version that collects Studio counters', async (t) => {
  const { path, db, files } = await snapshot(t);
  const baseline = db.metrics();
  db.metrics = () => ({ ...baseline, studio });
  const result = await restore(path, db, files, 'runtime/', emptyDestination);
  assert.deepEqual(result.metrics, baseline);
  assert.equal(db.restored, true);
});
for (const key of Object.keys(studio)) {
  test(
    'restored Studio ' + key + ' count must match the snapshot',
    async (t) => {
      const { path, db, files } = await snapshot(t, { studio });
      const baseline = db.metrics();
      db.metrics = () => ({
        ...baseline,
        studio: { ...studio, [key]: studio[key] - 1 },
      });
      await assert.rejects(
        restore(path, db, files, 'runtime/', emptyDestination),
        /balances differ/,
      );
      assert.equal(db.restored, true);
    },
  );
}

const extensions = {
  installations: 2,
  companySettings: 1,
  activeBallots: 1,
  signals: 5,
  fingerprint: 'a'.repeat(64),
};
test('extension integrity includes settings, assignments and event cursors only when the migration is present', () => {
  const result = readMetrics((sql) => {
    if (sql.includes('to_regclass'))
      return JSON.stringify({
        studioSchema: 2,
        extensionSchema: true,
        users: 1,
      });
    if (sql.includes('activeBallots')) {
      for (const table of [
        'StudioModule',
        'StudioVersion',
        'StudioRecord',
        'StudioSignal',
      ])
        assert.ok(sql.includes('public."' + table + '"'));
      assert.match(sql, /ORDER BY h/);
      assert.match(sql, /sha256/);
      return JSON.stringify(extensions);
    }
    return JSON.stringify(studio);
  });
  assert.deepEqual(result, { users: 1, studio, extensions });
});
test('archives created before extension integrity checks still restore', async (t) => {
  const { path, db, files } = await snapshot(t, { studio });
  const baseline = db.metrics();
  db.metrics = () => ({ ...baseline, extensions });
  assert.deepEqual(
    (await restore(path, db, files, 'runtime/', emptyDestination)).metrics,
    baseline,
  );
});
for (const key of Object.keys(extensions)) {
  test(
    'extension ' + key + ' drift keeps restored services offline',
    async (t) => {
      const { path, db, files } = await snapshot(t, { studio, extensions });
      const baseline = db.metrics();
      db.metrics = () => ({
        ...baseline,
        extensions: { ...extensions, [key]: null },
      });
      await assert.rejects(
        restore(path, db, files, 'runtime/', emptyDestination),
        /balances differ/,
      );
    },
  );
}
const supply = {
  suppliers: 2,
  warehouses: 3,
  stocks: 2,
  stockFingerprint: 'd'.repeat(64),
  movements: 6,
  events: 12,
  lines: 4,
  reviews: 3,
  pending: 1,
  sales: 1,
  purchases: 2,
  receivedCny: '1000000000000000.03',
  paidCny: '1000000000000000.02',
  outstandingCny: '1.01',
  refundCny: '1.00',
};
test('supply metrics include the warehouse, product, safety threshold and exact per-order balances', () => {
  const calls = [];
  const result = readMetrics((sql) => {
    calls.push(sql);
    if (calls.length === 1)
      return JSON.stringify({ users: 2, studioSchema: 2, supplySchema: true });
    if (sql.includes('FROM public."BusinessOrder"'))
      return JSON.stringify(supply);
    return JSON.stringify(studio);
  });
  assert.deepEqual(result, { users: 2, studio, supply });
  assert.match(
    calls[1],
    /"tenantId","warehouseId","productId","onHand"::text,"minimum"::text,revision/,
  );
  assert.match(calls[1], /sum\(greatest\(paid-"receivedValue",0\)\)/);
  assert.match(calls[1], /sum\(greatest\("receivedValue"-paid,0\)\)/);
  assert.equal(calls.length, 3);
});
test('a pre-supply archive still compares Studio, files and account totals', async (t) => {
  const { path, db, files } = await snapshot(t, { studio });
  const baseline = db.metrics();
  db.metrics = () => ({ ...baseline, supply });
  assert.deepEqual(
    (await restore(path, db, files, 'runtime/', emptyDestination)).metrics,
    baseline,
  );
});
for (const key of Object.keys(supply)) {
  test('restore detects drift in supply ' + key, async (t) => {
    const { path, db, files } = await snapshot(t, { studio, supply });
    const base = db.metrics();
    db.metrics = () => ({ ...base, supply: { ...supply, [key]: null } });
    await assert.rejects(
      restore(path, db, files, 'runtime/', emptyDestination),
      /balances differ/,
    );
  });
}

const delivery = {
  archives: 3,
  subscriptions: 2,
  paused: 1,
  fingerprint: 'c'.repeat(64),
};
test('report snapshots and acknowledged grant state are fingerprinted only after migration', () => {
  const result = readMetrics((sql) => {
    if (sql.includes('to_regclass'))
      return JSON.stringify({ studioSchema: 2, deliverySchema: true });
    if (sql.includes('StudioArchive')) {
      assert.match(sql, /StudioSubscription/);
      assert.match(sql, /sha256/);
      assert.match(sql, /ORDER BY h/);
      return JSON.stringify(delivery);
    }
    return JSON.stringify(studio);
  });
  assert.deepEqual(result, { studio, delivery });
});
for (const key of Object.keys(delivery)) {
  test(
    'restores fail closed when monthly archive or grant ' + key + ' differs',
    async (t) => {
      const { path, db, files } = await snapshot(t, { studio, delivery });
      const original = db.metrics();
      db.metrics = () => ({
        ...original,
        delivery: { ...delivery, [key]: null },
      });
      await assert.rejects(
        restore(path, db, files, 'runtime/', emptyDestination),
        /balances differ/,
      );
    },
  );
}
test('older backups without subscription or archive counters remain recoverable', async (t) => {
  const { path, db, files } = await snapshot(t, { studio, extensions });
  const baseline = db.metrics();
  db.metrics = () => ({ ...baseline, delivery });
  assert.deepEqual(
    (await restore(path, db, files, 'runtime/', emptyDestination)).metrics,
    baseline,
  );
});
