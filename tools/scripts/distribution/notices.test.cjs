const assert = require('node:assert/strict');
const {
  mkdtempSync,
  mkdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} = require('node:fs');
const { tmpdir } = require('node:os');
const { dirname, join } = require('node:path');
const { test } = require('node:test');
const { inventory } = require('./notices.cjs');

function project(t) {
  const root = mkdtempSync(join(tmpdir(), 'opencore-notices-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  function put(path, value) {
    const filename = join(root, path);
    mkdirSync(dirname(filename), { recursive: true });
    writeFileSync(
      filename,
      typeof value === 'string' ? value : JSON.stringify(value),
    );
  }
  put('package.json', { dependencies: { alias: 'npm:pkg@^1' } });
  put('apps/ui/package.json', { devDependencies: { build: '2' } });
  const lock = {
    lockfileVersion: '9.0',
    importers: {
      '.': { dependencies: { alias: { version: 'pkg@1.0.0' } } },
      'apps/ui': { devDependencies: { build: { version: '2.0.0' } } },
    },
    packages: {
      'pkg@1.0.0': {},
      'build@2.0.0': {},
      '@s/dep@1.0.0': {},
      'darwin@1.0.0': { os: ['darwin'] },
    },
    snapshots: {
      'pkg@1.0.0': { dependencies: { '@s/dep': '1.0.0(pkg@1.0.0)' } },
      'build@2.0.0': { dependencies: { '@s/dep': '1.0.0(pkg@1.0.0)' } },
      '@s/dep@1.0.0(pkg@1.0.0)': { dependencies: { pkg: '1.0.0' } },
      'darwin@1.0.0': {},
    },
    patchedDependencies: { 'build@2.0.0': { path: 'DO_NOT_INCLUDE' } },
  };
  put('pnpm-lock.yaml', lock);
  const store = 'node_modules/.pnpm/';
  function install(slot, name, version, metadata) {
    const location = store + slot + '/node_modules/' + name + '/';
    put(location + 'package.json', { name, version, ...metadata });
    return location;
  }
  install('a', 'pkg', '1.0.0', { license: 'MIT' });
  install('b', 'build', '2.0.0', { license: 'AGPL-3.0-only' });
  const dep = install('c', '@s/dep', '1.0.0', {});
  put(dep + 'LICENSE.md', 'DO_NOT_INCLUDE');
  return { root, store, install, lock, put };
}

test('sorts installed versions, handles aliases, cycles, patches, direct and inherited origins, and lists lock-only targets', (t) => {
  const { root, install } = project(t);
  install('d', '@s/dep', '1.0.0', {});
  install('z', 'other', '3.0.0', { license: 'DO_NOT_INCLUDE' });
  const result = inventory(root);
  assert.deepEqual(result, inventory(root));
  assert.deepEqual(
    result.packages.map((p) => p.id),
    ['@s/dep@1.0.0', 'build@2.0.0', 'pkg@1.0.0'],
  );
  const [dep, build, pkg] = result.packages;
  assert.deepEqual(dep.origins, ['dependencies', 'devDependencies']);
  assert.deepEqual(dep.direct, []);
  assert.deepEqual(pkg.direct, ['.']);
  assert.deepEqual(build.direct, ['apps/ui']);
  assert.deepEqual(dep.noticeFiles, ['LICENSE.md']);
  assert.equal(dep.status, 'undeclared');
  assert.equal(build.status, 'review');
  assert.ok(build.reasons.includes('patched'));
  assert.equal(pkg.status, 'declared');
  assert.deepEqual(result.notInstalled, ['darwin@1.0.0']);
  assert.deepEqual(result.summary, {
    locked: 4,
    installed: 3,
    notInstalled: 1,
    declared: 1,
    review: 1,
    undeclared: 1,
  });
  assert.doesNotMatch(
    JSON.stringify(result),
    /DO_NOT_INCLUDE|opencore-notices-/,
  );
});

test('flags conflicting, legacy and unrecognized metadata without echoing arbitrary values', (t) => {
  const { root, install } = project(t);
  install('variant', 'pkg', '1.0.0', { license: 'Apache-2.0' });
  install('c', '@s/dep', '1.0.0', {
    licenses: [{ type: 'BSD-3-Clause', url: 'https://DO_NOT_INCLUDE' }],
  });
  install('b', 'build', '2.0.0', {
    license: '/private/DO_NOT_INCLUDE',
    _authToken: 'DO_NOT_INCLUDE',
  });
  const report = inventory(root);
  assert.equal(report.summary.review, 3);
  assert.deepEqual(report.packages[0].licenses, ['BSD-3-Clause']);
  assert.deepEqual(report.packages[2].licenses, ['Apache-2.0', 'MIT']);
  assert.doesNotMatch(JSON.stringify(report), /DO_NOT_INCLUDE/);
});

test('does not follow linked package directories or linked metadata outside the store', (t) => {
  const { root, store, put } = project(t);
  put('foreign/package.json', {
    name: 'darwin',
    version: '1.0.0',
    license: 'MIT',
  });
  symlinkSync(
    join(root, 'foreign'),
    join(root, store, 'a/node_modules/darwin'),
  );
  mkdirSync(join(root, store, 'b/node_modules/darwin'));
  symlinkSync(
    join(root, 'foreign/package.json'),
    join(root, store, 'b/node_modules/darwin/package.json'),
  );
  assert.deepEqual(inventory(root).notInstalled, ['darwin@1.0.0']);
});

test('refuses unsupported lock versions, unsafe importer paths and stale workspace manifests', (t) => {
  const { root, put, lock } = project(t);
  put('pnpm-lock.yaml', { ...lock, lockfileVersion: '6.0' });
  assert.throws(() => inventory(root));
  put('pnpm-lock.yaml', { ...lock, importers: { '../../other': {} } });
  assert.throws(() => inventory(root));
  put('pnpm-lock.yaml', lock);
  put('package.json', { dependencies: { unknown: '1' } });
  assert.throws(() => inventory(root));
});

test('refuses symlinked lockfiles and an empty installation', (t) => {
  const { root, lock, put, store } = project(t);
  const lockPath = join(root, 'pnpm-lock.yaml');
  put('other-lock', lock);
  rmSync(lockPath);
  symlinkSync(join(root, 'other-lock'), lockPath);
  assert.throws(() => inventory(root), /regular lockfile/);
  rmSync(lockPath);
  put('pnpm-lock.yaml', lock);
  rmSync(join(root, store), { recursive: true });
  assert.throws(() => inventory(root), /No installed packages/);
});
