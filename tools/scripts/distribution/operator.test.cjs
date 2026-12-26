const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const {
  checkPort,
  checkIdentity,
  buildEnv,
  readVersion,
  checkScope,
  inspectProcess,
  checkLicense,
  validateCatalog,
} = require('./operator.cjs');
const installed = {
  OPENCORE_INSTALLATION_ID: 'customer-one',
  OPENCORE_DISTRIBUTION_PROFILE: 'customer',
};
const owner = { installationId: 'customer-one', profile: 'customer' };
function dir(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'opencore-operator-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
}
test('release metadata works in a checkout without Git and rejects version injection', (t) => {
  const here = dir(t);
  const file = path.join(here, 'opencore-release.json');
  const v = {
    version: '0.2.0-rc.1',
    commit: 'e'.repeat(40),
    product: 'opencore',
  };
  fs.writeFileSync(file, JSON.stringify(v));
  assert.deepEqual(readVersion(here), v);
  for (const other of [
    { product: 'other' },
    { commit: 'HEAD' },
    { version: '0.2.0\nA=1' },
  ]) {
    fs.writeFileSync(file, JSON.stringify({ ...v, ...other }));
    assert.throws(() => readVersion(here), /metadata/);
  }
});
test('no credentials or test overrides are inherited by the client build', () => {
  const env = buildEnv(
    {
      ...installed,
      AUTH_TOKEN_SECRET: 'hidden',
      OPENCORE_DEPLOY_ADMIN_PORT: '39574',
      DATABASE_URL: 'private',
    },
    '/tmp/path',
    {
      PATH: '/bin',
      HOME: '/test',
      NODE_ENV: 'test',
      NODE_OPTIONS: '--inspect',
      BOOTSTRAP_ADMIN_PASSWORD: 'secret',
      S3_SECRET_ACCESS_KEY: 'hidden',
      OPENCORE_OAUTH_TEST_CALLBACKS: 'true',
    },
  );
  assert.equal(env.OPENCORE_DEPLOY_ADMIN_PORT, '39574');
  assert.equal(env.OPENCORE_ENV_FILE, '/tmp/path');
  assert.equal(env.PATH, '/bin');
  for (const k of [
    'NODE_OPTIONS',
    'NODE_ENV',
    'DATABASE_URL',
    'S3_SECRET_ACCESS_KEY',
    'AUTH_TOKEN_SECRET',
    'BOOTSTRAP_ADMIN_PASSWORD',
    'OPENCORE_OAUTH_TEST_CALLBACKS',
  ])
    assert.ok(!(k in env), k);
});
test('a busy port fails preflight before any migration', async (t) => {
  const server = net.createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  await assert.rejects(checkPort(server.address().port), /unavailable/);
});
test('a local workspace with development defaults or an active process is rejected', (t) => {
  const d = dir(t);
  fs.writeFileSync(path.join(d, '.env.opencore.local'), '');
  assert.throws(() => checkScope(d), /\.env/);
  assert.throws(() => checkScope(d, { assessment: true }), /\.env/);
  fs.unlinkSync(path.join(d, '.env.opencore.local'));
  for (const sub of ['prisma', 'apps/admin'])
    fs.mkdirSync(path.join(d, sub), { recursive: true });
  assert.doesNotThrow(() => checkScope(d));
  const run = path.join(d, '.opencore/run');
  fs.mkdirSync(run, { recursive: true });
  const file = path.join(run, 'opencore-api.pid');
  for (const text of [String(process.pid), '-1', '0', '1', 'not-an-id']) {
    fs.writeFileSync(file, text);
    assert.throws(() => checkScope(d));
    assert.doesNotThrow(() => checkScope(d, { assessment: true }));
    assert.throws(() => inspectProcess(d, 'api'));
  }
});
test('existing installs reject accidental adoption, mismatched instance IDs and demo conversion', () => {
  assert.doesNotThrow(() => checkIdentity(owner, installed, false));
  assert.throws(() => checkIdentity(null, installed, false), /adopt/);
  assert.doesNotThrow(() => checkIdentity(null, installed, true));
  assert.throws(() =>
    checkIdentity(
      null,
      { ...installed, OPENCORE_DISTRIBUTION_PROFILE: 'demo' },
      true,
    ),
  );
  for (const value of [
    { ...owner, profile: 'demo' },
    { ...owner, installationId: 'customer-two' },
  ]) {
    assert.throws(() => checkIdentity(value, installed, true), /identity/);
  }
});
test('fresh installs require an empty database, upgrades require completed OpenCore migrations', () => {
  for (const relation of ['CustomerRecord', 'User', '_prisma_migrations'])
    assert.throws(() => validateCatalog([relation], 'install'), /empty/);
  assert.throws(() => validateCatalog(['Other'], 'demo'), /empty/);
  assert.throws(() => validateCatalog(['User'], 'upgrade'), /OpenCore/);
  assert.doesNotThrow(() => validateCatalog([], 'demo'));
  assert.doesNotThrow(() =>
    validateCatalog(
      ['User', 'Tenant', 'SystemConfig', '_prisma_migrations'],
      'upgrade',
    ),
  );
});
test('optional license is distinct from verified authorization', () => {
  assert.equal(checkLicense(installed), 'unconfigured');
  assert.throws(
    () =>
      checkLicense({ ...installed, OPENCORE_LICENSE_FILE: '/does-not-exist' }),
    /OPENCORE_LICENSE/,
  );
});
