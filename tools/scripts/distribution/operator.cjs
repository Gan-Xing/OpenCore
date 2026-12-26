const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { verifyLicense } = require('./license.cjs');

function readVersion(dir) {
  const file = path.join(dir, 'opencore-release.json');
  if (!fs.existsSync(file)) {
    if (!fs.existsSync(path.join(dir, '.git')))
      throw Error('Release metadata is missing.');
    return {
      product: 'opencore',
      version: '0.0.0-dev',
      commit: execFileSync('git', ['rev-parse', 'HEAD'], {
        cwd: dir,
        encoding: 'utf8',
      }).trim(),
    };
  }
  const metadata = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (
    metadata?.product !== 'opencore' ||
    typeof metadata.version !== 'string' ||
    !/^[0-9]+\.[0-9]+\.[0-9]+(?:-[a-z0-9]+(?:[.-][a-z0-9]+)*)?$/.test(
      metadata.version,
    ) ||
    !/^[a-f0-9]{40}$/.test(metadata.commit)
  )
    throw Error('Invalid release metadata.');
  return metadata;
}

// No token, database, storage or SMTP secrets in the build or static server.
function buildEnv(config, file, source = process.env) {
  const env = { OPENCORE_ENV_FILE: file, NX_DAEMON: 'false', NX_PARALLEL: '2' };
  for (const key of [
    'PATH',
    'HOME',
    'USER',
    'LANG',
    'LC_ALL',
    'COREPACK_HOME',
    'PNPM_HOME',
    'XDG_CACHE_HOME',
    'NX_ISOLATE_PLUGINS',
    'NODE_EXTRA_CA_CERTS',
    'HTTPS_PROXY',
    'HTTP_PROXY',
    'NO_PROXY',
    'https_proxy',
    'http_proxy',
    'no_proxy',
  ]) {
    if (source[key]) env[key] = source[key];
  }
  for (const key of [
    'OPENCORE_DISTRIBUTION_PROFILE',
    'OPENCORE_DEPLOY_PUBLIC_HOST',
    'OPENCORE_DEPLOY_API_HOST',
    'OPENCORE_DEPLOY_ADMIN_HOST',
    'OPENCORE_DEPLOY_API_PORT',
    'OPENCORE_DEPLOY_ADMIN_PORT',
    'OPENCORE_DEPLOY_PUBLIC_API_BASE_URL',
    'OPENCORE_DEPLOY_PUBLIC_ADMIN_BASE_URL',
  ]) {
    if (config[key]) env[key] = config[key];
  }
  return env;
}
function checkPort(port) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', () =>
      reject(
        Error(
          'Loopback port ' +
            port +
            ' unavailable. Stop its owner or use another port.',
        ),
      ),
    );
    server.listen(Number(port), '127.0.0.1', () => server.close(resolve));
  });
}
function inspectProcess(dir, kind) {
  const file = path.join(dir, '.opencore/run/opencore-' + kind + '.pid');
  if (!fs.existsSync(file)) return;
  const value = fs.readFileSync(file, 'utf8').trim();
  if (!/^\d+$/.test(value) || Number(value) <= 1 || Number(value) > 2147483647)
    throw Error('Invalid service PID.');
  const pid = Number(value);
  try {
    const proc = '/proc/' + pid;
    const args = fs.readFileSync(proc + '/cmdline', 'utf8').split('\0');
    if (!args[0]) return; // An exited process can wait briefly for its parent.
    const command =
      kind === 'api'
        ? 'dist/apps/api/main.js'
        : path.join(dir, 'tools/scripts/serve-admin-static.ts');
    if (
      fs.readlinkSync(proc + '/cwd') !== dir ||
      path.basename(args[0]) !== 'node' ||
      !args.includes(command)
    )
      throw Error('PID does not belong to this installation.');
    return pid;
  } catch (e) {
    if (e.code === 'ENOENT') return;
    throw e;
  }
}

function checkScope(dir, { assessment = false } = {}) {
  if (process.platform !== 'linux' || !fs.existsSync('/proc/self/cmdline'))
    throw Error('Linux with /proc is required.');
  for (let parent = dir; ; parent = path.dirname(parent)) {
    if (fs.existsSync(path.join(parent, '.env.opencore.local')))
      throw Error('Isolate the release from .env.opencore.local files.');
    if (parent === path.dirname(parent)) break;
  }
  for (const nested of ['', 'apps/admin', 'prisma']) {
    if (
      fs
        .readdirSync(path.join(dir, nested), { recursive: false })
        .some((name) => /^\.env(?:\.|$)/.test(name) && name !== '.env.example')
    )
      throw Error('Remove local .env overrides from the extracted release.');
  }
  // Read-only comparisons are safe alongside this installation. They never
  // start, inspect or signal processes and never reserve a service port.
  if (assessment) return;
  for (const kind of ['api', 'admin'])
    if (inspectProcess(dir, kind))
      throw Error('Existing process in this directory. Stop it first.');
}

function checkIdentity(record, env, adopt) {
  if (!record) {
    if (env.OPENCORE_DISTRIBUTION_PROFILE !== 'customer' || !adopt)
      throw Error(
        'Unbound installation. Check your legacy backup before --adopt.',
      );
    return;
  }
  if (
    record.profile !== env.OPENCORE_DISTRIBUTION_PROFILE ||
    record.installationId !== env.OPENCORE_INSTALLATION_ID
  )
    throw Error('Database identity mismatch.');
}
function validateCatalog(tables, mode) {
  if (mode !== 'upgrade') {
    if (tables.length) throw Error('Use an empty PostgreSQL schema.');
  } else if (
    !['User', 'Tenant', 'SystemConfig', '_prisma_migrations'].every((t) =>
      tables.includes(t),
    )
  )
    throw Error('Upgrade requires an existing OpenCore database.');
}
function checkLicense(env) {
  if (!env.OPENCORE_LICENSE_FILE) return 'unconfigured';
  const license = verifyLicense({
    publicKeyPath: env.OPENCORE_LICENSE_PUBLIC_KEY,
    licensePath: env.OPENCORE_LICENSE_FILE,
    customer: env.OPENCORE_LICENSE_CUSTOMER,
    installationId: env.OPENCORE_INSTALLATION_ID,
  });
  return { verified: true, validUntil: license.validUntil };
}
module.exports = {
  readVersion,
  buildEnv,
  checkPort,
  inspectProcess,
  checkScope,
  checkIdentity,
  validateCatalog,
  checkLicense,
};
