const { execFileSync } = require('node:child_process');
const { mkdtempSync, writeFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const { after, test } = require('node:test');

const sandbox = mkdtempSync(join(tmpdir(), 'opencore-release-test-'));
after(() => rmSync(sandbox, { recursive: true, force: true }));

// Exercise the real gate without starting a deployment or sending HTTP requests.
writeFileSync(
  join(sandbox, 'pnpm'),
  [
    '#!/bin/sh',
    'if [ "$1" = deploy:opencore ]; then echo "deploy $OPENCORE_DEPLOY_PUBLIC_API_BASE_URL $OPENCORE_DEPLOY_PUBLIC_ADMIN_BASE_URL"; fi',
    'if [ "$1" = smoke:api:local ]; then echo "local $OPENCORE_SMOKE_PORT ${OPENCORE_SMOKE_BASE_URL-unset}"; fi',
    '',
  ].join('\n'),
  { mode: 0o700 },
);
writeFileSync(join(sandbox, 'node'), '#!/bin/sh\necho "smoke $2 $3"\n', {
  mode: 0o700,
});
const envFile = join(sandbox, 'empty.env');
writeFileSync(envFile, '');

function runGate(env) {
  return execFileSync('bash', [join(__dirname, 'release-readiness-gate.sh')], {
    encoding: 'utf8',
    env: {
      PATH: `${sandbox}:${process.env.PATH}`,
      OPENCORE_ENV_FILE: envFile,
      OPENCORE_RELEASE_GATE_ALLOW_DIRTY: 'true',
      ...env,
    },
  }).split('\n');
}

function checkTargets(env, api, admin) {
  const lines = runGate(env);
  assert.ok(lines.includes(`deploy ${api} ${admin}`), lines.join('\n'));
  assert.ok(lines.includes(`smoke ${api} ${admin}`), lines.join('\n'));
}

test('a default release deploys and verifies the loopback endpoints', () => {
  checkTargets({}, 'http://127.0.0.1:39172', 'http://127.0.0.1:39174');
});

test('a deployed API URL cannot redirect tests away from the temporary smoke server', () => {
  const lines = runGate({
    OPENCORE_SMOKE_BASE_URL: 'http://127.0.0.1:39172',
    OPENCORE_SMOKE_PORT: '40173',
  });
  assert.ok(lines.includes('local 40173 unset'));
  assert.ok(
    lines.includes('smoke http://127.0.0.1:39172 http://127.0.0.1:39174'),
  );
});

test('a configured deployment host uses the configured API and Admin ports', () => {
  checkTargets(
    {
      OPENCORE_DEPLOY_PUBLIC_HOST: 'server.test',
      OPENCORE_DEPLOY_API_PORT: '3100',
      OPENCORE_DEPLOY_ADMIN_PORT: '3000',
    },
    'http://server.test:3100',
    'http://server.test:3000',
  );
});

test('release URL overrides take precedence and reach the deployment', () => {
  checkTargets(
    {
      OPENCORE_DEPLOY_PUBLIC_API_BASE_URL: 'https://old-api.test',
      OPENCORE_RELEASE_PUBLIC_API_BASE_URL: 'https://api.test',
      OPENCORE_DEPLOY_PUBLIC_ADMIN_BASE_URL: 'https://admin.test',
    },
    'https://api.test',
    'https://admin.test',
  );
});

test('an existing deployment can be verified without redeploying', () => {
  const lines = runGate({
    OPENCORE_RELEASE_GATE_DEPLOY: 'false',
    OPENCORE_RELEASE_PUBLIC_HOST: 'release.test',
    OPENCORE_DEPLOY_PUBLIC_HOST: 'old.test',
  });
  assert.ok(
    lines.includes('smoke http://release.test:39172 http://release.test:39174'),
  );
  assert.ok(!lines.some((line) => line.startsWith('deploy ')));
});

test('Prisma alignment is harmless but misplaced tenant collections fail', () => {
  require('ts-node').register({
    transpileOnly: true,
    skipProject: true,
    compilerOptions: { module: 'CommonJS', moduleResolution: 'node10' },
  });
  const { includesMarker } = require('./schema-markers.ts');
  const schema =
    'model Tenant {\n  roles      Role[]\n}\nmodel Other {\n   accounts    Account[]\n}\n';
  const file = 'prisma/schema.prisma';
  assert.equal(includesMarker(schema, file, 'roles Role[]'), true);
  assert.equal(includesMarker(schema, file, 'accounts Account[]'), false);
  assert.equal(includesMarker(schema, file, 'roles Other[]'), false);
  assert.equal(includesMarker(schema, 'api.ts', 'roles Role[]'), false);
});

test('batch smoke commands typecheck all scenarios before starting the first one', () => {
  const { readFileSync } = require('node:fs');
  for (const file of [
    'deploy-local-opencore.sh',
    'run-local-api-smoke.sh',
    'run-phase1-smoke.sh',
    'run-studio-smoke.sh',
    'run-supply-smoke.sh',
  ]) {
    const bash = readFileSync(join(__dirname, file), 'utf8');
    execFileSync('bash', ['-n', join(__dirname, file)]);
    const verify = bash.indexOf('\npnpm smoke:typed:check\n');
    const first = bash.search(
      /run_tools_ts_script "\$ROOT_DIR\/tools\/scripts\/run-typed-smoke.ts"|pnpm "smoke:\$suite"/,
    );
    assert.ok(verify > 0 && verify < first, file);
    assert.match(bash, /set -euo pipefail/);
  }
});

// Exercise the actual consumers of the workspace's cross-major security overrides.
function loadNestedPackage(...packages) {
  const { createRequire } = require('node:module');
  const leaf = packages.pop();
  const fromParent = packages.reduce(
    (parent, name) => createRequire(parent.resolve(name)),
    require,
  );
  return fromParent(leaf);
}

test('BullMQ still calculates a timezone-aware repeat with the updated cron parser', () => {
  const { defaultRepeatStrategy } = require('bullmq');
  const next = defaultRepeatStrategy(Date.parse('2026-04-22T23:50:00Z'), {
    pattern: '30 9 * * 1-5',
    tz: 'Asia/Shanghai',
  });
  assert.equal(next, Date.parse('2026-04-23T01:30:00Z'));
});

test('the federation toolchain can create and cancel calendar and cron jobs', () => {
  const schedule = loadNestedPackage(
    '@nx/react',
    '@nx/module-federation',
    '@module-federation/enhanced',
    '@module-federation/dts-plugin',
    'node-schedule',
  );
  for (const rule of ['0 0 * * *', { hour: 12, minute: 1, tz: 'UTC' }]) {
    const job = schedule.scheduleJob(rule, () => undefined);
    try {
      assert.ok(job?.nextInvocation()?.getTime() > Date.now());
    } finally {
      job?.cancel();
    }
  }
});

test('the Admin SVG optimizer can select and inline CSS after the DOM upgrade', () => {
  const { optimize } = loadNestedPackage(
    '@nx/react',
    '@svgr/webpack',
    '@svgr/plugin-svgo',
    'svgo',
  );
  const { data } = optimize(
    '<svg><style>.highlight{fill:red}</style><path class="highlight" d="M0 0L10 10"/></svg>',
  );
  assert.match(data, /<path[^>]+style="fill:red"/);
});
// A launcher like pnpm can exit on TERM while its Nx child is still
// listening. Exercise the actual shell trap with a disposable loopback API.
for (const scenarioExit of [0, 9]) {
  test(
    'local API smoke releases its child listener on exit ' + scenarioExit,
    async (t) => {
      const { spawnSync } = require('node:child_process');
      const { once } = require('node:events');
      const { createServer } = require('node:net');
      const { copyFileSync, existsSync, mkdirSync } = require('node:fs');
      const dir = mkdtempSync(join(sandbox, 'local-'));
      const scripts = join(dir, 'tools', 'scripts');
      mkdirSync(scripts, { recursive: true });
      const script = join(scripts, 'run-local-api-smoke.sh');
      copyFileSync(join(__dirname, 'run-local-api-smoke.sh'), script);
      const probe = createServer().listen(0, '127.0.0.1');
      await once(probe, 'listening');
      const port = String(probe.address().port);
      await new Promise((resolve) => probe.close(resolve));
      writeFileSync(
        join(dir, 'server.cjs'),
        `
      const fs=require('node:fs');
      const server=require('node:http').createServer((_req,res)=>res.end('OK'));
      server.listen(Number(process.env.PORT),'127.0.0.1',()=>{
        fs.writeFileSync('started',String(process.pid));
      });
      process.once('SIGTERM',()=>{
        fs.writeFileSync('stopping','yes');
        server.close(()=>process.exit(0));
      });
      setTimeout(()=>process.exit(2),20000).unref();
    `,
      );
      writeFileSync(
        join(dir, 'pnpm'),
        [
          '#!/bin/sh',
          'if [ "$1" = "dev:api" ]; then',
          '  "$REAL_NODE" server.cjs &',
          '  wait',
          'fi',
        ].join('\n'),
        { mode: 0o700 },
      );
      writeFileSync(
        join(dir, 'node'),
        [
          '#!/bin/sh',
          'if [ "$1" = "-r" ]; then exit "$SCENARIO_EXIT"; fi',
          'exec "$REAL_NODE" "$@"',
        ].join('\n'),
        { mode: 0o700 },
      );
      t.after(() => {
        if (
          existsSync(join(dir, 'started')) &&
          !existsSync(join(dir, 'stopping'))
        ) {
          const pid = Number(
            require('node:fs').readFileSync(join(dir, 'started'), 'utf8'),
          );
          try {
            process.kill(pid, 'SIGTERM');
          } catch (e) {
            if (e.code !== 'ESRCH') throw e;
          }
        }
      });
      const result = spawnSync('bash', [script], {
        timeout: 15000,
        encoding: 'utf8',
        env: {
          PATH: dir + ':' + process.env.PATH,
          REAL_NODE: process.execPath,
          SCENARIO_EXIT: String(scenarioExit),
          OPENCORE_ENV_FILE: envFile,
          OPENCORE_SMOKE_PORT: port,
          OPENCORE_SMOKE_SEED: 'false',
        },
      });
      assert.equal(result.status, scenarioExit, result.stderr);
      assert.ok(existsSync(join(dir, 'started')));
      assert.ok(
        existsSync(join(dir, 'stopping')),
        'Temporary API child missed TERM',
      );
      const released = createServer().listen(Number(port), '127.0.0.1');
      await once(released, 'listening');
      released.close();
    },
  );
}
