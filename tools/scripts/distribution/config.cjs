#!/usr/bin/env node
const { randomBytes, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} = require('node:path');
const { parseArgs } = require('node:util');

// This file crosses the Node, Prisma and Bash boundary. Only these data fields
// may reach the deployment process. Never evaluate shell code or expand env vars.
const fixed = {
  NODE_ENV: 'production',
  OPENCORE_DEPLOY_NODE_ENV: 'production',
  API_HOST: '127.0.0.1',
  OPENCORE_DEPLOY_API_HOST: '127.0.0.1',
  OPENCORE_DEPLOY_ADMIN_HOST: '127.0.0.1',
  OPENCORE_DEPLOY_PUBLIC_HOST: '127.0.0.1',
  API_GLOBAL_PREFIX: 'api',
  API_SWAGGER_ENABLED: 'false',
  OPENCORE_DEPLOY_SEED: 'false',
  FILE_STORAGE_DRIVER: 's3',
};
const licenseKeys = [
  'OPENCORE_LICENSE_FILE',
  'OPENCORE_LICENSE_PUBLIC_KEY',
  'OPENCORE_LICENSE_CUSTOMER',
];
const smtpKeys = ['HOST', 'PORT', 'TLS', 'FROM', 'USERNAME', 'PASSWORD'].map(
  (k) => 'OPENCORE_RECOVERY_SMTP_' + k,
);
const allowed = new Set([
  ...Object.keys(fixed),
  ...licenseKeys,
  ...smtpKeys,
  'OPENCORE_INSTALLATION_ID',
  'OPENCORE_DISTRIBUTION_PROFILE',
  'LOG_LEVEL',
  'PORT',
  'OPENCORE_DEPLOY_API_PORT',
  'OPENCORE_DEPLOY_ADMIN_PORT',
  'OPENCORE_DEPLOY_PUBLIC_API_BASE_URL',
  'OPENCORE_DEPLOY_PUBLIC_ADMIN_BASE_URL',
  'CORS_ORIGINS',
  'AUTH_TOKEN_SECRET',
  'OPENCORE_CONFIG_KMS_KEY',
  'OPENCORE_PG_CONTAINER',
  'DATABASE_URL',
  'REDIS_URL',
  'REDIS_KEY_PREFIX',
  'BULLMQ_QUEUE_PREFIX',
  'S3_ENDPOINT',
  'S3_REGION',
  'S3_BUCKET',
  'S3_PREFIX',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
  'S3_FORCE_PATH_STYLE',
  'BOOTSTRAP_ADMIN_USERNAME',
  'BOOTSTRAP_ADMIN_DISPLAY_NAME',
  'BOOTSTRAP_ADMIN_EMAIL',
  'BOOTSTRAP_ADMIN_PASSWORD',
]);
const plain = /^[\p{L}\p{N}_:.@%+=?,/-]+$/u;
const safeValue = (s) =>
  typeof s === 'string' &&
  s.length > 0 &&
  s.trim() === s &&
  !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}$'"\x60\\;()<>|]/u.test(s);

function entry(key, value) {
  if (!allowed.has(key)) throw new Error('Unknown configuration key.');
  if (!safeValue(value))
    throw new Error('Unsafe or empty value for ' + key + '.');
  return key + '=' + (plain.test(value) ? value : "'" + value + "'");
}

function serializeConfig(env) {
  return (
    Object.entries(env)
      .map(([key, value]) => entry(key, value))
      .join('\n') + '\n'
  );
}

function parseConfig(text) {
  const env = {};
  for (const [i, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    const fields = /^([A-Z][A-Z0-9_]*)=(.*)$/u.exec(line);
    const key = fields?.[1];
    if (!allowed.has(key) || Object.hasOwn(env, key))
      throw new Error(
        'Unknown, duplicate or malformed setting on line ' + (i + 1) + '.',
      );
    const raw = fields[2];
    const value =
      raw.startsWith("'") && raw.endsWith("'")
        ? raw.slice(1, -1)
        : plain.test(raw)
          ? raw
          : null;
    entry(key, value);
    env[key] = value;
  }
  return env;
}

function configPath(file) {
  if (!file || !isAbsolute(file))
    throw new Error('Use an absolute configuration file path.');
  const parent = fs.realpathSync(dirname(file));
  const location = relative(resolve(__dirname, '../../..'), parent);
  if (location !== '..' && !location.startsWith('..' + sep))
    throw new Error('Store configuration outside the source tree.');
  return join(parent, basename(file));
}

function loadConfig(file, mode = 'install') {
  const fd = fs.openSync(
    configPath(file),
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK,
  );
  try {
    const stat = fs.fstatSync(fd);
    if (
      !stat.isFile() ||
      stat.nlink !== 1 ||
      stat.uid !== process.getuid() ||
      ![0o400, 0o600].includes(stat.mode & 0o7777) ||
      stat.size > 65536
    )
      throw new Error(
        'Use a private regular configuration file owned by this user (0600 or 0400, max 64 KiB).',
      );
    const text = new TextDecoder('utf-8', { fatal: true }).decode(
      fs.readFileSync(fd),
    );
    return validateConfig(parseConfig(text), mode);
  } finally {
    fs.closeSync(fd);
  }
}

function initConfig(file, { demo = false } = {}) {
  const id = randomUUID();
  const suffix = id.slice(0, 8);
  const api = demo ? '39672' : '39572',
    admin = demo ? '39674' : '39574';
  const db = demo ? 'opencore_demo_' + suffix : 'opencore_' + suffix;
  const adminOrigin = 'http://127.0.0.1:' + admin;
  const header = demo
    ? '# Isolated, disposable loopback demo. Never connect customer resources.'
    : '# Customer installation. Keep this file private, outside the source tree.';
  const template = [
    header,
    serializeConfig({
      ...fixed,
      OPENCORE_INSTALLATION_ID: id,
      OPENCORE_DISTRIBUTION_PROFILE: demo ? 'demo' : 'customer',
      PORT: api,
      OPENCORE_DEPLOY_API_PORT: api,
      OPENCORE_DEPLOY_ADMIN_PORT: admin,
      OPENCORE_DEPLOY_PUBLIC_API_BASE_URL: 'http://127.0.0.1:' + api,
      OPENCORE_DEPLOY_PUBLIC_ADMIN_BASE_URL: adminOrigin,
      CORS_ORIGINS: adminOrigin,
      AUTH_TOKEN_SECRET: randomBytes(32).toString('hex'),
      OPENCORE_CONFIG_KMS_KEY: randomBytes(32).toString('hex'),
    }),
    '# Replace credentials and check all addresses. Use dedicated resources.',
    serializeConfig({
      DATABASE_URL:
        'postgresql://REPLACE_USER:REPLACE_PASSWORD@127.0.0.1:5432/' +
        db +
        '?schema=public',
      REDIS_URL: demo ? 'redis://127.0.0.1:6379/2' : 'redis://127.0.0.1:6379/1',
      REDIS_KEY_PREFIX: 'oc-' + suffix + ':',
      BULLMQ_QUEUE_PREFIX: 'oc-' + suffix,
      S3_ENDPOINT: 'http://127.0.0.1:9002',
      S3_BUCKET: (demo ? 'opencore-demo-' : 'opencore-') + suffix,
      S3_REGION: 'us-east-1',
      S3_PREFIX: 'runtime/',
      S3_ACCESS_KEY_ID: 'REPLACE_ACCESS_KEY',
      S3_SECRET_ACCESS_KEY: 'REPLACE_SECRET_KEY',
      S3_FORCE_PATH_STYLE: 'true',
    }),
    '# First installation only. Replace the customer email, then remove the password after handover.',
    serializeConfig({
      BOOTSTRAP_ADMIN_USERNAME: demo ? 'admin' : 'owner',
      BOOTSTRAP_ADMIN_DISPLAY_NAME: demo ? '演示管理员' : '交付管理员',
      BOOTSTRAP_ADMIN_EMAIL: demo ? 'admin@example.test' : 'REPLACE_EMAIL',
      BOOTSTRAP_ADMIN_PASSWORD: randomBytes(24).toString('base64url'),
    }),
  ].join('\n');
  fs.writeFileSync(configPath(file), template, { flag: 'wx', mode: 0o600 });
}

const validPort = (s) => /^[1-9]\d{0,4}$/.test(s) && Number(s) <= 65535;
const email = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const placeholder =
  /REPLACE_|change[-_]?me|local-bootstrap|local-password|opencore_local_password|opencore[-_](?:local|development)|local-opencore|placeholder/i;

function invalid(key) {
  throw new Error('Missing or invalid ' + key + '.');
}

function checkSecret(env, key, min) {
  const s = env[key];
  if (
    !s ||
    s.length < min ||
    placeholder.test(s) ||
    new Set(s).size < 8 ||
    /^(?:password|admin|qwerty|letmein|opencore|123456|test[-_]?secret)/i.test(
      s,
    )
  )
    invalid(key);
}

function urlFor(env, key, protocols, demo) {
  const value = env[key];
  let url;
  try {
    url = new URL(value);
    if (placeholder.test(decodeURIComponent(value))) invalid(key);
  } catch {
    invalid(key);
  }
  if (
    !protocols.includes(url.protocol) ||
    !url.hostname ||
    url.hash ||
    url.port === '0' ||
    (demo && url.hostname !== '127.0.0.1')
  )
    invalid(key);
  return url;
}

function checkOrigin(env, key, port, demo) {
  const url = urlFor(env, key, ['http:', 'https:'], demo);
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (
    url.origin !== env[key] ||
    url.hostname.includes('*') ||
    (!local && url.protocol !== 'https:') ||
    (local &&
      (url.port || (url.protocol === 'http:' ? '80' : '443')) !== port) ||
    (demo && url.protocol !== 'http:')
  )
    invalid(key);
  return url;
}

function checkStorage(env, demo) {
  const db = urlFor(env, 'DATABASE_URL', ['postgres:', 'postgresql:'], demo);
  // Reject driver-specific query options able to override the parsed host,
  // database or credentials before making any network connections.
  if (
    !db.username ||
    !db.password ||
    !/^\/[a-z0-9_-]*opencore[a-z0-9_-]*$/i.test(db.pathname) ||
    [...db.searchParams.keys()].some(
      (k) => k !== 'schema' && (demo || k !== 'sslmode'),
    ) ||
    db.searchParams.getAll('schema').some((s) => s !== 'public') ||
    db.searchParams
      .getAll('sslmode')
      .some((s) => !['require', 'verify-ca', 'verify-full'].includes(s)) ||
    (demo
      ? !/^\/opencore_demo_[a-z0-9_]+$/i.test(db.pathname)
      : /^\/opencore_demo_/i.test(db.pathname))
  )
    invalid('DATABASE_URL');
  const redis = urlFor(env, 'REDIS_URL', ['redis:', 'rediss:'], demo);
  if (
    redis.search ||
    !/^\/(0|[1-9]\d*)$/.test(redis.pathname) ||
    (demo && !/^\/([1-9]|1[0-5])$/.test(redis.pathname))
  )
    invalid('REDIS_URL');
  for (const key of ['REDIS_KEY_PREFIX', 'BULLMQ_QUEUE_PREFIX'])
    if (
      !env[key] ||
      !/^[a-z0-9][a-z0-9:_-]{1,63}$/i.test(env[key]) ||
      /nestweb/i.test(env[key])
    )
      invalid(key);
  const s3 = urlFor(env, 'S3_ENDPOINT', ['http:', 'https:'], demo);
  if (s3.origin !== env.S3_ENDPOINT) invalid('S3_ENDPOINT');
  if (
    !env.S3_BUCKET ||
    !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(env.S3_BUCKET) ||
    /nestweb|\.\./i.test(env.S3_BUCKET) ||
    (demo
      ? !/^opencore-demo-[a-z0-9-]+$/.test(env.S3_BUCKET)
      : env.S3_BUCKET.startsWith('opencore-demo-'))
  )
    invalid('S3_BUCKET');
  if (
    !env.S3_PREFIX ||
    !/^[A-Za-z0-9._/-]+$/.test(env.S3_PREFIX) ||
    env.S3_PREFIX.startsWith('/') ||
    /nestweb|\.\./i.test(env.S3_PREFIX)
  )
    invalid('S3_PREFIX');
  if (!env.S3_REGION || !/^[a-z0-9-]+$/i.test(env.S3_REGION))
    invalid('S3_REGION');
  if (
    env.S3_FORCE_PATH_STYLE !== 'true' &&
    (demo || env.S3_FORCE_PATH_STYLE !== 'false')
  )
    invalid('S3_FORCE_PATH_STYLE');
  if (!env.S3_ACCESS_KEY_ID || placeholder.test(env.S3_ACCESS_KEY_ID))
    invalid('S3_ACCESS_KEY_ID');
  checkSecret(env, 'S3_SECRET_ACCESS_KEY', 8);
  if (
    env.OPENCORE_PG_CONTAINER &&
    !/^[a-z0-9][a-z0-9_.-]*$/i.test(env.OPENCORE_PG_CONTAINER)
  )
    invalid('OPENCORE_PG_CONTAINER');
}

function checkOptional(env, demo) {
  if (licenseKeys.some((k) => env[k])) {
    if (
      demo ||
      !env.OPENCORE_LICENSE_CUSTOMER ||
      licenseKeys.slice(0, 2).some((k) => !env[k] || !isAbsolute(env[k]))
    )
      invalid(
        'OPENCORE_LICENSE_FILE / OPENCORE_LICENSE_PUBLIC_KEY / OPENCORE_LICENSE_CUSTOMER',
      );
  }
  if (smtpKeys.some((k) => env[k])) {
    if (
      demo ||
      !env.OPENCORE_RECOVERY_SMTP_HOST ||
      !email(env.OPENCORE_RECOVERY_SMTP_FROM) ||
      !['implicit-tls', 'starttls-required'].includes(
        env.OPENCORE_RECOVERY_SMTP_TLS,
      ) ||
      (env.OPENCORE_RECOVERY_SMTP_PORT &&
        !validPort(env.OPENCORE_RECOVERY_SMTP_PORT)) ||
      Boolean(env.OPENCORE_RECOVERY_SMTP_USERNAME) !==
        Boolean(env.OPENCORE_RECOVERY_SMTP_PASSWORD)
    )
      invalid('OPENCORE_RECOVERY_SMTP settings');
  }
}

function validateConfig(input, mode = 'install') {
  if (!['install', 'upgrade', 'demo'].includes(mode))
    throw new Error('Expected install, upgrade or demo mode.');
  const demo = mode === 'demo';
  const env = { ...input };
  for (const [k, v] of Object.entries(env)) entry(k, v);
  for (const [k, v] of Object.entries(fixed)) if (env[k] !== v) invalid(k);
  if (env.OPENCORE_DISTRIBUTION_PROFILE !== (demo ? 'demo' : 'customer'))
    invalid('OPENCORE_DISTRIBUTION_PROFILE');
  if (
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
      env.OPENCORE_INSTALLATION_ID,
    )
  )
    invalid('OPENCORE_INSTALLATION_ID');
  env.OPENCORE_INSTALLATION_ID = env.OPENCORE_INSTALLATION_ID.toLowerCase();
  if (env.LOG_LEVEL && !['info', 'warn', 'error'].includes(env.LOG_LEVEL))
    invalid('LOG_LEVEL');
  if (!validPort(env.PORT) || env.PORT !== env.OPENCORE_DEPLOY_API_PORT)
    invalid('OPENCORE_DEPLOY_API_PORT / PORT');
  if (
    !validPort(env.OPENCORE_DEPLOY_ADMIN_PORT) ||
    env.PORT === env.OPENCORE_DEPLOY_ADMIN_PORT
  )
    invalid('OPENCORE_DEPLOY_ADMIN_PORT');
  const admin = checkOrigin(
    env,
    'OPENCORE_DEPLOY_PUBLIC_ADMIN_BASE_URL',
    env.OPENCORE_DEPLOY_ADMIN_PORT,
    demo,
  );
  const api = checkOrigin(
    env,
    'OPENCORE_DEPLOY_PUBLIC_API_BASE_URL',
    env.PORT,
    demo,
  );
  if (admin.protocol === 'https:' && api.protocol !== 'https:')
    invalid('OPENCORE_DEPLOY_PUBLIC_API_BASE_URL');
  if (env.CORS_ORIGINS !== admin.origin) invalid('CORS_ORIGINS');
  checkSecret(env, 'AUTH_TOKEN_SECRET', 32);
  if (mode !== 'upgrade' || env.OPENCORE_CONFIG_KMS_KEY)
    checkSecret(env, 'OPENCORE_CONFIG_KMS_KEY', 32);
  if (env.OPENCORE_CONFIG_KMS_KEY === env.AUTH_TOKEN_SECRET)
    invalid('OPENCORE_CONFIG_KMS_KEY');
  checkStorage(env, demo);
  if (mode !== 'upgrade') {
    if (
      !env.BOOTSTRAP_ADMIN_USERNAME ||
      !/^[a-z][a-z0-9_.-]*$/.test(env.BOOTSTRAP_ADMIN_USERNAME) ||
      (demo && env.BOOTSTRAP_ADMIN_USERNAME !== 'admin')
    )
      invalid('BOOTSTRAP_ADMIN_USERNAME');
    if (!env.BOOTSTRAP_ADMIN_DISPLAY_NAME)
      invalid('BOOTSTRAP_ADMIN_DISPLAY_NAME');
    if (!email(env.BOOTSTRAP_ADMIN_EMAIL)) invalid('BOOTSTRAP_ADMIN_EMAIL');
    checkSecret(env, 'BOOTSTRAP_ADMIN_PASSWORD', 12);
    if (
      [env.AUTH_TOKEN_SECRET, env.OPENCORE_CONFIG_KMS_KEY].includes(
        env.BOOTSTRAP_ADMIN_PASSWORD,
      )
    )
      invalid('BOOTSTRAP_ADMIN_PASSWORD');
  }
  checkOptional(env, demo);
  return env;
}

function cli() {
  const [command, ...args] = process.argv.slice(2);
  let values;
  try {
    const parsed = parseArgs({
      args,
      tokens: true,
      options: {
        file: { type: 'string' },
        mode: { type: 'string' },
        demo: { type: 'boolean' },
      },
    });
    values = parsed.values;
    if (parsed.tokens.length !== Object.keys(values).length)
      throw new Error('Duplicate option.');
  } catch {
    throw new Error(
      'Expected init --file PATH [--demo] or check --file PATH [--mode install|upgrade|demo].',
    );
  }
  if (command === 'init' && values.mode === undefined) {
    initConfig(values.file, { demo: values.demo });
    console.log(
      'Created private configuration. Fill in the service credentials before running check.',
    );
  } else if (command === 'check' && !values.demo) {
    const mode = values.mode ?? 'install';
    const env = loadConfig(values.file, mode);
    console.log(
      JSON.stringify({
        mode,
        installationId: env.OPENCORE_INSTALLATION_ID,
        offlineCheck: 'passed',
      }),
    );
  } else
    throw new Error(
      'Expected init --file PATH [--demo] or check --file PATH [--mode install|upgrade|demo].',
    );
}

module.exports = {
  initConfig,
  loadConfig,
  parseConfig,
  serializeConfig,
  validateConfig,
};
if (require.main === module) {
  try {
    cli();
  } catch (error) {
    console.error(
      error.code
        ? 'Cannot open configuration safely. Check the path, ownership and existing file.'
        : error.message,
    );
    process.exitCode = 1;
  }
}
