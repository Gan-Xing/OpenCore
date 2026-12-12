const assert = require('node:assert/strict');
const { test } = require('node:test');
const { spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { mkdtemp, readFile, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { Readable } = require('node:stream');
const { backup, restore, verify, digest } = require('./delivery.cjs');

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

async function snapshot(t) {
  const folder = await mkdtemp(join(tmpdir(), 'opencore-delivery-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const path = join(folder, 'backup');
  const source = new Map([
    ['runtime/tenant/tenant_a/notes.txt', Buffer.from('company A')],
    ['runtime/user-avatars/owner.png', Buffer.from([0, 1, 2, 255])],
  ]);
  const data = { users: 2, totals: { USD: ['100.85', '25.25'] } };
  const db = {
    metrics: () => data,
    dump: (file) =>
      require('node:fs').writeFileSync(file, Buffer.from('database archive')),
    async assertEmpty() {},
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
  const result = await restore(path, db, files, 'runtime/', async () => {});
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
      restore(path, db, files, 'runtime/', async () => {}),
      /checksum mismatch/,
    );
    assert.equal(db.restored, undefined);
    assert.equal(target.size, 0);
  });
}

test('a non-empty destination or different object prefix cannot be overwritten', async (t) => {
  const { path, db, files, target } = await snapshot(t);
  const empty = async () => {};
  const occupied = async () => {
    throw new Error('occupied');
  };
  await assert.rejects(
    restore(path, db, files, 'elsewhere/', empty),
    /S3_PREFIX/,
  );
  await assert.rejects(
    restore(path, { ...db, assertEmpty: occupied }, files, 'runtime/', empty),
    /occupied/,
  );
  await assert.rejects(
    restore(path, db, files, 'runtime/', occupied),
    /occupied/,
  );
  target.set('existing', Buffer.from('keep'));
  await assert.rejects(
    restore(path, db, files, 'runtime/', empty),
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
    restore(path, db, files, 'runtime/', async () => {}),
    /checksum mismatch/,
  );
  assert.equal(db.restored, undefined);
  assert.equal(target.size, 0);
});

test('post-restore balance drift prevents the installation being marked ready', async (t) => {
  const { path, db, files } = await snapshot(t);
  db.metrics = () => ({ users: 2, totals: { USD: ['100.85', '25.26'] } });
  await assert.rejects(
    restore(path, db, files, 'runtime/', async () => {}),
    /balances differ/,
  );
});
