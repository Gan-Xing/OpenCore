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
  '#!/bin/sh\nif [ "$1" = deploy:opencore ]; then echo "deploy $OPENCORE_DEPLOY_PUBLIC_API_BASE_URL $OPENCORE_DEPLOY_PUBLIC_ADMIN_BASE_URL"; fi\n',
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
