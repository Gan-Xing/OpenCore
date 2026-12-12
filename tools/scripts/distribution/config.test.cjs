const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const {
  initConfig,
  loadConfig,
  parseConfig,
  serializeConfig,
  validateConfig,
} = require('./config.cjs');

function newFile(t) {
  const dir = fs.mkdtempSync(join(tmpdir(), 'opencore-profile-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return join(dir, 'private.env');
}

function profile(t, demo = false) {
  const file = newFile(t);
  initConfig(file, { demo });
  const env = parseConfig(fs.readFileSync(file, 'utf8'));
  const name = demo ? 'opencore_demo_example_1' : 'opencore_example';
  Object.assign(env, {
    DATABASE_URL:
      'postgresql://owner:' +
      randomBytes(20).toString('hex') +
      '@127.0.0.1:45532/' +
      name +
      '?schema=public',
    REDIS_URL: 'redis://127.0.0.1:46379/9',
    S3_ENDPOINT: 'http://127.0.0.1:49323',
    S3_ACCESS_KEY_ID: 'isolated-access',
    S3_SECRET_ACCESS_KEY: randomBytes(28).toString('base64'),
    S3_BUCKET: demo ? 'opencore-demo-custom-1' : 'opencore-custom-1',
    BOOTSTRAP_ADMIN_EMAIL: 'owner@example.test',
  });
  fs.writeFileSync(file, serializeConfig(env));
  return { file, env };
}

test('init generates independent private secrets, cannot overwrite, and leaves required settings unset', (t) => {
  const rows = [newFile(t), newFile(t)].map((file) => {
    initConfig(file);
    const original = fs.readFileSync(file, 'utf8');
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.throws(() => initConfig(file));
    assert.equal(fs.readFileSync(file, 'utf8'), original);
    assert.throws(() => loadConfig(file), /DATABASE_URL/);
    return parseConfig(original);
  });
  for (const k of [
    'AUTH_TOKEN_SECRET',
    'OPENCORE_CONFIG_KMS_KEY',
    'BOOTSTRAP_ADMIN_PASSWORD',
    'OPENCORE_INSTALLATION_ID',
    'REDIS_KEY_PREFIX',
  ]) {
    assert.notEqual(rows[0][k], rows[1][k]);
  }
  assert.equal(rows[0].OPENCORE_DEPLOY_ADMIN_PORT, '39574');
  assert.equal(rows[0].OPENCORE_DEPLOY_API_PORT, '39572');
});

test('owner-only, single-link regular files outside the source tree only', (t) => {
  const { file } = profile(t);
  const alias = file + '.link';
  fs.symlinkSync(file, alias);
  assert.throws(() => loadConfig(alias));
  fs.unlinkSync(alias);
  fs.linkSync(file, alias);
  assert.throws(() => loadConfig(file));
  fs.unlinkSync(alias);
  fs.chmodSync(file, 0o640);
  assert.throws(() => loadConfig(file));
  fs.chmodSync(file, 0o400);
  assert.doesNotThrow(() => loadConfig(file));
  assert.throws(
    () => initConfig(join(__dirname, '..', '..', '..', 'package.json')),
    /outside/i,
  );
});

test('customer install accepts loopback ports and safe public HTTPS origins, ignoring the invoking environment', (t) => {
  const { env, file } = profile(t);
  const changed = {
    ...env,
    BOOTSTRAP_ADMIN_DISPLAY_NAME: '交付 管理员',
    OPENCORE_DEPLOY_PUBLIC_API_BASE_URL: 'https://api.example.test',
    OPENCORE_DEPLOY_PUBLIC_ADMIN_BASE_URL: 'https://panel.example.test',
    CORS_ORIGINS: 'https://panel.example.test',
  };
  fs.writeFileSync(file, serializeConfig(changed));
  assert.deepEqual({ ...loadConfig(file) }, changed);
  const response = spawnSync(
    process.execPath,
    [require.resolve('./config.cjs'), 'check', '--file', file],
    {
      encoding: 'utf8',
      env: {
        NODE_ENV: 'test',
        OPENCORE_OAUTH_TEST_CALLBACKS: 'true',
        DATABASE_URL: 'not-a-db',
      },
    },
  );
  assert.equal(response.status, 0, response.stderr);
  assert.ok(!response.stdout.includes(env.BOOTSTRAP_ADMIN_PASSWORD));
  assert.ok(!response.stdout.includes(env.S3_SECRET_ACCESS_KEY));
});

test('upgrade can omit bootstrap values and preserve an existing installation key', (t) => {
  const { env } = profile(t);
  for (const k of Object.keys(env))
    if (k.startsWith('BOOTSTRAP_')) delete env[k];
  assert.doesNotThrow(() => validateConfig(env, 'upgrade'));
  assert.throws(() => validateConfig(env, 'install'));
  assert.throws(() => validateConfig(env, 'unknown'));
});

test('omitting a required field never falls back to demo defaults', (t) => {
  const { env } = profile(t);
  for (const key of Object.keys(env)) {
    const copy = { ...env };
    delete copy[key];
    assert.throws(() => validateConfig(copy), undefined, key);
  }
  assert.throws(() =>
    validateConfig({ ...env, AUTH_TOKEN_SECRET: env.OPENCORE_CONFIG_KMS_KEY }),
  );
  assert.throws(() =>
    validateConfig({ ...env, BOOTSTRAP_ADMIN_PASSWORD: env.AUTH_TOKEN_SECRET }),
  );
});

test('parser treats values as data without running or expanding shell syntax', (t) => {
  const target = newFile(t);
  for (const value of [
    '$(touch ' + target + ')',
    '\x60touch ' + target + '\x60',
    '0; touch ' + target,
    'a | sh',
    '"$HOME"',
    "'xx'&&echo",
    'first\\\nnext',
    'a\u0000b',
    'val\rBAD=1',
    'A=1 B=2',
    'a # app',
  ]) {
    assert.throws(() => parseConfig('DATABASE_URL=' + value));
  }
  assert.equal(fs.existsSync(target), false);
  for (const text of [
    'export NODE_ENV=production',
    'LOG_LEVEL=info\nLOG_LEVEL=debug',
    'BASH_ENV=/tmp/path',
    'NODE_OPTIONS=--inspect',
    '__proto__=x',
    'DATABASE_URL=a\nOPENCORE_OAUTH_TEST_CALLBACKS=true',
  ]) {
    assert.throws(() => parseConfig(text));
  }
  assert.throws(() => serializeConfig({ ADMIN: "x'\ny='z" }));
  const env = {
    BOOTSTRAP_ADMIN_DISPLAY_NAME: '自定义 管理员',
    DATABASE_URL: 'postgresql://a:p%23x@pg/oc?schema=public&sslmode=require',
  };
  assert.deepEqual({ ...parseConfig(serializeConfig(env)) }, env);
  assert.deepEqual(
    { ...require('node:util').parseEnv(serializeConfig(env)) },
    env,
  );
});

test('errors redact invalid values and never print an untrusted line', (t) => {
  const { file, env } = profile(t);
  const privateMarker = 'do-not-log-this-value';
  for (const text of [
    serializeConfig({ ...env, DATABASE_URL: 'invalid:' + privateMarker }),
    'not a key ' + privateMarker,
  ]) {
    fs.writeFileSync(file, text);
    const result = spawnSync(
      process.execPath,
      [require.resolve('./config.cjs'), 'check', '--file', file],
      { encoding: 'utf8' },
    );
    assert.notEqual(result.status, 0);
    assert.equal(
      (result.stdout + result.stderr).includes(privateMarker),
      false,
    );
    assert.equal(
      (result.stdout + result.stderr).includes(env.AUTH_TOKEN_SECRET),
      false,
    );
  }
});

test('unsafe origins, test switches, demo resources and placeholders fail before deployment', (t) => {
  const { env } = profile(t);
  for (const overrides of [
    { NODE_ENV: 'development' },
    { API_SWAGGER_ENABLED: 'true' },
    { API_HOST: '0.0.0.0' },
    { OPENCORE_DEPLOY_ADMIN_HOST: '::' },
    { OPENCORE_DEPLOY_ADMIN_PORT: env.PORT },
    { OPENCORE_DEPLOY_API_PORT: '0' },
    { OPENCORE_DEPLOY_ADMIN_PORT: '70000' },
    { OPENCORE_DEPLOY_SEED: 'true' },
    { OPENCORE_SEED_PROFILE: 'demo' },
    { OPENCORE_PHASE1_DISPOSABLE: 'true' },
    { OPENCORE_DEPLOY_PUBLIC_API_BASE_URL: 'http://host.example.test:39572' },
    {
      OPENCORE_DEPLOY_PUBLIC_ADMIN_BASE_URL:
        'http://127.0.0.1.example.test:39574',
    },
    { OPENCORE_DEPLOY_PUBLIC_API_BASE_URL: 'https://api.example.test/api' },
    { OPENCORE_DEPLOY_PUBLIC_API_BASE_URL: 'https://user:pass@example.test' },
    { CORS_ORIGINS: '*' },
    { CORS_ORIGINS: env.CORS_ORIGINS + ',http://example.test' },
    { S3_BUCKET: 'opencore-demo-private' },
    { S3_PREFIX: '../escape' },
    { S3_ENDPOINT: 'http://127.0.0.1:9000/bucket' },
    { S3_ACCESS_KEY_ID: 'opencore-local-access-key' },
    { S3_SECRET_ACCESS_KEY: 'opencore-local-secret-key' },
    {
      DATABASE_URL: env.DATABASE_URL.replace(
        'opencore_example',
        'opencore_demo_1',
      ),
    },
    {
      DATABASE_URL: 'postgresql://a:opencore_local_password@localhost/opencore',
    },
    {
      DATABASE_URL: env.DATABASE_URL.replace('schema=public', 'schema=hidden'),
    },
    { REDIS_URL: 'redis://127.0.0.1:6379/not-an-index' },
    { FILE_STORAGE_DRIVER: 'local' },
    { AUTH_TOKEN_SECRET: 'opencore-development-auth-token-secret' },
    { AUTH_TOKEN_SECRET: 'a'.repeat(48) },
    { BOOTSTRAP_ADMIN_PASSWORD: 'change-me-local-bootstrap-password' },
    { BOOTSTRAP_ADMIN_PASSWORD: 'password123456' },
    { BOOTSTRAP_ADMIN_USERNAME: 'ROOT' },
    { BOOTSTRAP_ADMIN_EMAIL: 'invalid' },
    { OPENCORE_INSTALLATION_ID: 'bad' },
    { OPENCORE_LICENSE_FILE: '/srv/entitlement.json' },
    {
      OPENCORE_RECOVERY_SMTP_HOST: 'smtp.example.test',
      OPENCORE_RECOVERY_SMTP_FROM: 'ops@example.test',
      OPENCORE_RECOVERY_SMTP_TLS: 'plain',
    },
  ])
    assert.throws(
      () => validateConfig({ ...env, ...overrides }),
      undefined,
      Object.keys(overrides).join(','),
    );
});

test('customer can supply TLS recovery SMTP and a complete offline license group', (t) => {
  const { env } = profile(t);
  assert.doesNotThrow(() =>
    validateConfig({
      ...env,
      OPENCORE_LICENSE_FILE: '/secure/license.json',
      OPENCORE_LICENSE_PUBLIC_KEY: '/secure/public.pem',
      OPENCORE_LICENSE_CUSTOMER: '测试公司',
      OPENCORE_RECOVERY_SMTP_HOST: 'smtp.example.test',
      OPENCORE_RECOVERY_SMTP_FROM: 'ops@example.test',
      OPENCORE_RECOVERY_SMTP_TLS: 'starttls-required',
      OPENCORE_RECOVERY_SMTP_PORT: '587',
    }),
  );
});

test('demo profiles are explicit, constrained to local resources and cannot be reused for customer installs', (t) => {
  const { env, file } = profile(t, true);
  assert.equal(env.OPENCORE_DEPLOY_API_PORT, '39672');
  assert.equal(env.OPENCORE_DEPLOY_ADMIN_PORT, '39674');
  assert.equal(env.BOOTSTRAP_ADMIN_USERNAME, 'admin');
  assert.doesNotThrow(() => loadConfig(file, 'demo'));
  for (const mode of ['install', 'upgrade'])
    assert.throws(() => loadConfig(file, mode));
  assert.throws(() => validateConfig(profile(t).env, 'demo'));
  for (const overrides of [
    { DATABASE_URL: env.DATABASE_URL.replace('127.0.0.1', 'db.example.test') },
    {
      DATABASE_URL: env.DATABASE_URL.replace(
        'opencore_demo_example_1',
        'opencore_example',
      ),
    },
    { DATABASE_URL: env.DATABASE_URL + '&host=external' },
    { REDIS_URL: 'redis://127.0.0.1:6379/0' },
    { REDIS_URL: 'redis://127.0.0.1:6379/16' },
    { REDIS_URL: 'redis://127.0.0.1:6379/1?host=external' },
    { REDIS_URL: 'redis://redis.example.test:6379/1' },
    { S3_ENDPOINT: 'http://s3.example.test' },
    { S3_BUCKET: 'opencore-customer' },
    { S3_FORCE_PATH_STYLE: 'false' },
    {
      OPENCORE_DEPLOY_PUBLIC_ADMIN_BASE_URL: 'https://panel.example.test',
      CORS_ORIGINS: 'https://panel.example.test',
    },
    { OPENCORE_DEPLOY_PUBLIC_API_BASE_URL: 'http://localhost:39672' },
    { BOOTSTRAP_ADMIN_USERNAME: 'other' },
    {
      OPENCORE_RECOVERY_SMTP_HOST: '127.0.0.1',
      OPENCORE_RECOVERY_SMTP_FROM: 'ops@example.test',
    },
    {
      OPENCORE_LICENSE_FILE: '/secure/license.json',
      OPENCORE_LICENSE_PUBLIC_KEY: '/secure/public.pem',
      OPENCORE_LICENSE_CUSTOMER: '测试公司',
    },
  ])
    assert.throws(
      () => validateConfig({ ...env, ...overrides }, 'demo'),
      undefined,
      Object.keys(overrides).join(','),
    );
});

test('CLI creates explicit demo templates, never prints secrets or silently ignores unknown options', (t) => {
  const file = newFile(t);
  const cli = (...args) =>
    spawnSync(process.execPath, [require.resolve('./config.cjs'), ...args], {
      encoding: 'utf8',
    });
  assert.notEqual(cli('init', '--file', file, '--typo').status, 0);
  assert.notEqual(cli('init', '--file', file, '--file', file).status, 0);
  assert.equal(fs.existsSync(file), false);
  const result = cli('init', '--file', file, '--demo');
  assert.equal(result.status, 0, result.stderr);
  const env = parseConfig(fs.readFileSync(file, 'utf8'));
  assert.equal(env.OPENCORE_DISTRIBUTION_PROFILE, 'demo');
  const customerFile = newFile(t);
  initConfig(customerFile);
  const customer = parseConfig(fs.readFileSync(customerFile, 'utf8'));
  assert.notEqual(env.REDIS_URL, customer.REDIS_URL);
  assert.match(
    new URL(env.DATABASE_URL).pathname,
    /^\/opencore_demo_[a-z0-9_]+$/,
  );
  assert.match(env.S3_BUCKET, /^opencore-demo-[a-z0-9-]+$/);
  assert.ok(!result.stdout.includes(env.BOOTSTRAP_ADMIN_PASSWORD));
  assert.throws(() => loadConfig(file, 'demo'));
});

test('database IDs are canonicalized before comparison with UUID columns', (t) => {
  const { env } = profile(t);
  env.OPENCORE_INSTALLATION_ID = 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA';
  assert.equal(
    validateConfig(env).OPENCORE_INSTALLATION_ID,
    env.OPENCORE_INSTALLATION_ID.toLowerCase(),
  );
});
