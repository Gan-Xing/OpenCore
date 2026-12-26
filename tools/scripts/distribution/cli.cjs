#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { parseArgs } = require('node:util');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: sleep } = require('node:timers/promises');
const {
  assertHealthResponse,
} = require('../../../packages/sdk/src/health.cjs');
const { initConfig, loadConfig, serializeConfig } = require('./config.cjs');
const {
  readVersion,
  checkPort,
  checkScope,
  checkIdentity,
  checkLicense,
  buildEnv,
  inspectProcess,
  validateCatalog,
} = require('./operator.cjs');
const dir = path.resolve(__dirname, '../../..');
const usage =
  'Usage: pnpm opencore init --file PATH [--demo] | check --file PATH [--mode install|demo|upgrade] | impact --file PATH --out DIRECTORY [--engine X.Y.Z] | install --file PATH | demo --file PATH [--resume] | upgrade --file PATH [--adopt] | status | stop';

function parseOptions([action, ...args]) {
  const { values, tokens } = parseArgs({
    args,
    tokens: true,
    options: {
      file: { type: 'string' },
      mode: { type: 'string' },
      out: { type: 'string' },
      engine: { type: 'string' },
      adopt: { type: 'boolean' },
      demo: { type: 'boolean' },
      resume: { type: 'boolean' },
    },
  });
  if (tokens.length !== Object.keys(values).length) throw Error(usage);
  if (['status', 'stop'].includes(action) && !args.length) return { action };
  if (action === 'impact') {
    if (
      !values.file ||
      !path.isAbsolute(values.file) ||
      !values.out ||
      !path.isAbsolute(values.out) ||
      (values.engine !== undefined &&
        !/^(0|[1-9][0-9]{0,5})(\.(0|[1-9][0-9]{0,5})){2}$/.test(
          values.engine,
        )) ||
      values.demo ||
      values.mode !== undefined ||
      values.adopt ||
      values.resume
    )
      throw Error(usage);
    return {
      action,
      file: values.file,
      mode: 'upgrade',
      out: values.out,
      engine: values.engine,
    };
  }
  if (values.out !== undefined || values.engine !== undefined)
    throw Error(usage);
  const mode = action === 'check' ? (values.mode ?? 'install') : action;
  if (
    !values.file ||
    !path.isAbsolute(values.file) ||
    !['init', 'check', 'install', 'demo', 'upgrade'].includes(action) ||
    (values.mode !== undefined && action !== 'check') ||
    (values.adopt && mode !== 'upgrade') ||
    (values.demo && action !== 'init') ||
    (values.resume && mode !== 'demo') ||
    (action === 'check' && !['install', 'demo', 'upgrade'].includes(mode))
  )
    throw Error(usage);
  if (action === 'init')
    return { action, file: values.file, demo: !!values.demo };
  return {
    action,
    mode,
    file: values.file,
    adopt: !!values.adopt,
    ...(values.resume ? { resume: true } : {}),
  };
}

const ownerSql =
  'SELECT "installationId", profile FROM public."OpenCoreInstallation" WHERE id=1';
async function probeDatabase(db, mode, config, adopt, identityOnly = false) {
  const { rows } =
    await db.query(`SELECT c.relname AS name FROM pg_catalog.pg_class c
 JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relkind IN ('r','p','v','f','m','S')`);
  const tables = rows.map((r) => r.name);
  validateCatalog(tables, mode);
  if (mode !== 'upgrade') return;
  const check = await db.query(
    'SELECT count(*)::int AS unfinished FROM public."_prisma_migrations" WHERE finished_at IS NULL AND rolled_back_at IS NULL',
  );
  if (check.rows[0].unfinished)
    throw Error('Resolve the unfinished migration before upgrading.');
  const owner = tables.includes('OpenCoreInstallation')
    ? (await db.query(ownerSql)).rows[0]
    : undefined;
  checkIdentity(owner, config, adopt);
  if (!identityOnly && tables.includes('StudioModule')) {
    const { probeExtensions } = require('./extensions.cjs');
    return probeExtensions(db, { live: true });
  }
}
async function recordInstallation(db, config) {
  await db.query(
    'INSERT INTO public."OpenCoreInstallation" ("installationId",profile) VALUES ($1,$2) ON CONFLICT (id) DO NOTHING',
    [config.OPENCORE_INSTALLATION_ID, config.OPENCORE_DISTRIBUTION_PROFILE],
  );
  checkIdentity((await db.query(ownerSql)).rows[0], config, false);
}
async function probeResources(config, mode) {
  const delivery = require('../delivery.cjs');
  await delivery.preflightDelivery(
    config,
    mode === 'upgrade' ? '--delivery-upgrade' : '--delivery-install',
  );
  if (mode !== 'upgrade') return;
  const Redis = require('ioredis');
  const redis = new Redis(config.REDIS_URL, {
    lazyConnect: true,
    connectTimeout: 5000,
    commandTimeout: 5000,
    retryStrategy: () => null,
  });
  redis.on('error', () => {});
  try {
    await redis.connect();
    if ((await redis.ping()) !== 'PONG') throw Error('Redis unavailable');
  } finally {
    redis.disconnect();
  }
  // Prove list access on the destination bucket without creating or removing anything.
  for await (const _entry of delivery.storage(config).list()) break;
}
async function operate(action, run) {
  const services = ['api', 'admin'];
  const state = () => services.map((kind) => inspectProcess(dir, kind));
  const pids = state();
  if (action === 'stop') {
    for (const [i, pid] of pids.entries()) {
      if (pid && inspectProcess(dir, services[i]) === pid)
        process.kill(pid, 'SIGTERM');
    }
    for (let i = 0; i < 50 && state().some(Boolean); i++) await sleep(200);
    if (state().some(Boolean))
      throw Error('Stop timed out. Check the process owner.');
    return { stopped: true };
  }
  const info = JSON.parse(
    fs.readFileSync(path.join(run, 'delivery.json'), 'utf8'),
  );
  if (!pids.every(Boolean)) throw Error('Not running.');
  for (const [port, route] of [
    [info.apiPort, '/health/ready'],
    [info.adminPort, '/health/ready'],
    [info.adminPort, '/user/login'],
  ]) {
    if (!Number.isInteger(port) || port < 1 || port > 65535)
      throw Error('Invalid service state.');
    const response = await fetch('http://127.0.0.1:' + port + route, {
      signal: AbortSignal.timeout(5000),
      redirect: 'error',
    });
    if (route === '/health/ready')
      await assertHealthResponse(response, 'ready');
    else {
      if (response.status !== 200) throw Error('Not ready.');
      await response.body?.cancel();
    }
  }
  return {
    ready: true,
    version: info.version,
    commit: info.commit,
    apiPort: info.apiPort,
    adminPort: info.adminPort,
    profile: info.profile,
  };
}

async function deploy(config, mode, version, run) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'opencore-install-'));
  const file = path.join(tmp, 'deployment.env');
  try {
    const runtime = Object.fromEntries(
      Object.entries(config).filter(
        ([key]) =>
          !key.startsWith('OPENCORE_LICENSE_') &&
          !(mode === 'upgrade' && key.startsWith('BOOTSTRAP_')),
      ),
    );
    fs.writeFileSync(file, serializeConfig(runtime), {
      flag: 'wx',
      mode: 0o600,
    });
    const env = buildEnv(config, file);
    env.OPENCORE_DISTRIBUTION_MODE = mode;
    env.OPENCORE_DISTRIBUTION_COMMIT = version.commit;
    env.OPENCORE_DISTRIBUTION_VERSION = version.version;
    const log = fs.openSync(
      path.join(run, 'distribution-' + Date.now() + '.log'),
      'wx',
      0o600,
    );
    try {
      const child = spawn(
        'bash',
        ['tools/scripts/deploy-local-opencore.sh', '--delivery-' + mode],
        { cwd: dir, env, stdio: ['ignore', log, log] },
      );
      const [code] = await once(child, 'exit');
      if (code !== 0)
        throw Error(
          'Deployment failed. Review private logs in .opencore/run before retrying.',
        );
    } finally {
      fs.closeSync(log);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function main(args) {
  process.umask(0o077);
  let options;
  try {
    options = parseOptions(args);
  } catch {
    throw Error(usage);
  }
  const { action, file, adopt } = options;
  const mode = options.resume ? 'upgrade' : options.mode;
  if (action === 'init') {
    initConfig(file, { demo: options.demo });
    return {
      created: true,
      profile: options.demo ? 'demo' : 'customer',
      next: 'Complete the private file, then run check.',
    };
  }
  const run = path.join(dir, '.opencore/run');
  if (action === 'status' || action === 'stop') return operate(action, run);
  const config = loadConfig(file, options.mode);
  const authorization = checkLicense(config);
  const version = readVersion(dir);
  checkScope(dir, { assessment: action === 'impact' });
  if (action === 'impact') {
    const { Client } = require('pg');
    const { writeImpact } = require('./extensions.cjs');
    const db = new Client({
      connectionString: config.DATABASE_URL,
      connectionTimeoutMillis: 8000,
      statement_timeout: 30000,
    });
    db.on('error', () => {});
    try {
      await db.connect();
      return await writeImpact(db, options.out, options.engine, () =>
        probeDatabase(db, 'upgrade', config, false, true),
      );
    } catch (error) {
      if (error?.code === '42501') {
        throw Error(
          'Impact assessment requires database read access to the installation, modules, roles and pending counts.',
        );
      }
      throw Error(
        'Impact assessment failed. Check the installation identity, database and new private output directory.',
      );
    } finally {
      await db.end();
    }
  }
  const profile = config.OPENCORE_DISTRIBUTION_PROFILE;
  const apiPort = Number(config.OPENCORE_DEPLOY_API_PORT),
    adminPort = Number(config.OPENCORE_DEPLOY_ADMIN_PORT);
  await checkPort(apiPort);
  await checkPort(adminPort);
  const info = { ...version, profile, apiPort, adminPort };
  fs.mkdirSync(run, { recursive: true, mode: 0o700 });
  const lock = path.join(run, 'distribution.lock');
  try {
    fs.mkdirSync(lock);
  } catch {
    throw Error(
      'Another deployment may own this directory. Check distribution.lock.',
    );
  }
  try {
    const { Client } = require('pg');
    const db = new Client({
      connectionString: config.DATABASE_URL,
      connectionTimeoutMillis: 8000,
      statement_timeout: 10000,
    });
    db.on('error', () => {});
    try {
      await db.connect().catch(() => {
        throw Error('PostgreSQL connection failed.');
      });
      const { rows } = await db.query(
        'SELECT pg_try_advisory_lock(778541362) AS acquired',
      );
      if (!rows[0].acquired)
        throw Error('Another deployment owns this database.');
      const extensions = await probeDatabase(db, mode, config, adopt);
      if (extensions) info.extensions = extensions;
      await probeResources(config, mode).catch(() => {
        throw Error(
          'Resource check failed. Check PostgreSQL accounts, Redis and the dedicated S3 bucket.',
        );
      });
      if (action === 'check')
        return { ...info, authorization, mode, preflight: 'passed' };
      console.error(
        'Preflight passed. Building and deploying. See private logs under .opencore/run.',
      );
      const state = path.join(run, 'delivery.json');
      fs.rmSync(state, { force: true });
      try {
        await deploy(config, mode, version, run);
        checkIdentity((await db.query(ownerSql)).rows[0], config, false);
        fs.writeFileSync(state, JSON.stringify(info) + '\n', {
          mode: 0o600,
          flag: 'wx',
        });
        return { ...(await operate('status', run)), authorization, mode };
      } catch (error) {
        fs.rmSync(state, { force: true });
        await operate('stop', run);
        throw error;
      }
    } finally {
      await db.end();
    }
  } finally {
    fs.rmdirSync(lock);
  }
}
module.exports = { parseOptions, probeDatabase, recordInstallation };
if (require.main === module)
  main(process.argv.slice(2))
    .then((out) => console.log(JSON.stringify(out)))
    .catch((error) => {
      console.error(
        error.code || error instanceof SyntaxError
          ? 'Cannot complete operation. Check prerequisites and private configuration.'
          : error.message,
      );
      process.exitCode = 1;
    });
