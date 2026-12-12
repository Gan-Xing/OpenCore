const assert = require('node:assert/strict');
const { test } = require('node:test');
const { execFileSync, spawnSync } = require('node:child_process');
const {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const script = join(__dirname, 'bundle.cjs');
const version = '0.2.0-rc.1';
const name = 'opencore-' + version;
const archive = name + '.tar.gz';
const manifest = name + '.manifest.json';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'oc-release-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cwd = join(dir, 'repo');
  const out = join(dir, 'delivery');
  mkdirSync(cwd);
  const git = (...args) =>
    execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  function commit() {
    git('add', '--all', '--force');
    git(
      '-c',
      'user.name=OpenCore Test',
      '-c',
      'user.email=release@example.test',
      '-c',
      'commit.gpgSign=false',
      'commit',
      '-qm',
      'source',
    );
  }
  git('init', '--quiet');
  writeFileSync(join(cwd, 'package.json'), '{"name":"opencore"}');
  writeFileSync(join(cwd, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n');
  writeFileSync(join(cwd, '.gitignore'), '.env.local\ndist/\n');
  mkdirSync(join(cwd, '.opencore', 'quality-cycle'), { recursive: true });
  writeFileSync(join(cwd, '.opencore', 'quality-cycle', 'state.json'), '{}');
  writeFileSync(join(cwd, '.env.example'), 'PORT=39172\n');
  commit();
  function cli(...args) {
    const r = spawnSync(process.execPath, [script, ...args], {
      cwd,
      encoding: 'utf8',
    });
    if (r.status !== 0) throw new Error(r.stderr);
    return JSON.parse(r.stdout);
  }
  const build = (target = out, v = version) =>
    cli('build', '--version', v, '--out', target);
  const file = join(out, archive);
  const verify = (...args) => cli('verify', '--file', file, ...args);
  return { dir, cwd, out, git, commit, cli, build, file, verify };
}

test('two exports of the same commit are identical and extract without ignored local state', (t) => {
  const { dir, cwd, out, git, build, file, verify } = fixture(t);
  writeFileSync(join(cwd, '.env.local'), 'private data');
  mkdirSync(join(cwd, 'dist'));
  writeFileSync(join(cwd, 'dist', 'logs'), 'private data');
  const first = build();
  const second = build(join(dir, 'second'));
  assert.deepEqual(first, second);
  assert.equal(first.archive, archive);
  assert.equal(first.commit, git('rev-parse', 'HEAD'));
  assert.equal(first.version, version);
  assert.equal(first.bytes, readFileSync(file).length);
  assert.match(first.sha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(first, JSON.parse(readFileSync(join(out, manifest))));
  assert.deepEqual(verify('--sha256', first.sha256), first);
  execFileSync('tar', ['-xzf', file, '-C', out]);
  const released = join(out, name);
  for (const excluded of ['.git', '.env.local', '.opencore', 'dist']) {
    assert.ok(!existsSync(join(released, excluded)));
  }
  for (const included of ['package.json', '.env.example', 'pnpm-lock.yaml']) {
    assert.deepEqual(
      readFileSync(join(released, included)),
      readFileSync(join(cwd, included)),
    );
  }
  assert.deepEqual(
    JSON.parse(readFileSync(join(released, 'opencore-release.json'))),
    {
      product: 'opencore',
      version,
      commit: first.commit,
    },
  );
});

test('dirty and untracked source, ambiguous options and unsafe versions cannot produce an archive', (t) => {
  const { cwd, out, build, file, cli } = fixture(t);
  for (const v of [
    '../bad',
    '1.1',
    '0.2.0;echo',
    '1.2.3-..',
    '1.2.3/foo',
    '1.2.3\n',
  ]) {
    assert.throws(() => build(out, v), /version/i);
  }
  assert.throws(
    () =>
      cli('build', '--out', out, '--version', version, '--version', '2.0.0'),
    /duplicate/i,
  );
  assert.throws(() => build(join(cwd, 'dist')), /outside/i);
  writeFileSync(join(cwd, 'new'), 'uncommitted');
  assert.throws(() => build(), /clean/i);
  rmSync(join(cwd, 'new'));
  writeFileSync(join(cwd, 'package.json'), '{}');
  assert.throws(() => build(), /clean/i);
  assert.ok(!existsSync(file));
});

test('committed credentials, backups, package metadata and symlinks are rejected', (t) => {
  const { cwd, commit, build, file } = fixture(t);
  let previous;
  for (const path of [
    '.env.local',
    'customer.env',
    'customer-license.json',
    'config.private.json',
    'customer-secret.json',
    'private.pem',
    'data.dump',
    'project.bak',
    'credentials.json',
    'storage.zip',
    'opencore-release.json',
    'README.key',
    'unsafe link',
    'notes.txt',
  ]) {
    if (previous) rmSync(join(cwd, previous));
    previous = path;
    if (path === 'unsafe link') symlinkSync('package.json', join(cwd, path));
    else
      writeFileSync(
        join(cwd, path),
        path === 'notes.txt'
          ? ['-----BEGIN', 'PRIVATE KEY-----'].join(' ')
          : 'protected',
      );
    commit();
    assert.throws(
      () => build(),
      /unsafe|sensitive|private|reserved|link/i,
      path,
    );
    assert.ok(!existsSync(file));
  }
});

test('a local export rule cannot silently remove a tracked file', (t) => {
  const { cwd, build, file } = fixture(t);
  writeFileSync(
    join(cwd, '.git', 'info', 'attributes'),
    'pnpm-lock.yaml export-ignore\n',
  );
  assert.throws(() => build(), /missing|different|mismatch/i);
  assert.ok(!existsSync(file));
});

test('existing archive and manifest files are never replaced', (t) => {
  const { out, file, build } = fixture(t);
  mkdirSync(out);
  const sidecar = join(out, manifest);
  writeFileSync(sidecar, 'preserve');
  assert.throws(() => build(), /exist/i);
  assert.equal(readFileSync(sidecar, 'utf8'), 'preserve');
  assert.ok(!existsSync(file));
  rmSync(sidecar);
  build();
  const original = readFileSync(file);
  assert.throws(() => build(), /exist/i);
  assert.deepEqual(readFileSync(file), original);
});

test('verification rejects unexpected trusted digest, edited metadata and damaged archives', (t) => {
  const { dir, out, file, build, verify } = fixture(t);
  const original = build();
  assert.throws(() => verify('--sha256', '0'.repeat(64)), /digest|sha256/i);
  const sidecar = join(out, manifest);
  for (const changed of [
    { commit: 'a'.repeat(40) },
    { archive: '../other.tar.gz' },
    { bytes: 1 },
    { version: '1.2.3' },
  ]) {
    writeFileSync(sidecar, JSON.stringify({ ...original, ...changed }));
    assert.throws(() => verify(), /mismatch|invalid/i);
  }
  writeFileSync(sidecar, JSON.stringify(original));
  const data = readFileSync(file);
  data[50] ^= 1;
  writeFileSync(file, data);
  assert.throws(() => verify(), /digest|sha256/i);
  const other = join(dir, 'other.tar.gz');
  writeFileSync(other, data);
  rmSync(file);
  symlinkSync(other, file);
  assert.throws(() => verify(), /regular|link/i);
});

test('a symbolic parent directory cannot create a release folder in the repository', (t) => {
  const { dir, cwd, build } = fixture(t);
  const alias = join(dir, 'inside');
  symlinkSync(cwd, alias);
  assert.throws(() => build(join(alias, 'dist')), /outside/i);
  assert.ok(!existsSync(join(cwd, 'dist')));
});

test('exporting the wrong workspace or a committed token in the admin npm config fails', (t) => {
  const { cwd, commit, build } = fixture(t);
  writeFileSync(join(cwd, 'package.json'), '{"name":"unrelated"}');
  commit();
  assert.throws(() => build(), /opencore workspace/i);
  writeFileSync(join(cwd, 'package.json'), '{"name":"opencore"}');
  mkdirSync(join(cwd, 'apps', 'admin'), { recursive: true });
  writeFileSync(
    join(cwd, 'apps', 'admin', '.npmrc'),
    'registry=https://user:private@example.invalid/\n',
  );
  commit();
  assert.throws(() => build(), /npmrc/i);
});
