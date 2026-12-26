const assert = require('node:assert/strict');
const test = require('node:test');
const {
  parseOptions,
  probeDatabase,
  recordInstallation,
} = require('./cli.cjs');
test('CLI never interprets missing mode or ambiguous flags as a deployment', () => {
  assert.deepEqual(parseOptions(['check', '--file', '/tmp/f']), {
    action: 'check',
    mode: 'install',
    file: '/tmp/f',
    adopt: false,
  });
  assert.deepEqual(parseOptions(['upgrade', '--adopt', '--file', '/tmp/f']), {
    action: 'upgrade',
    mode: 'upgrade',
    file: '/tmp/f',
    adopt: true,
  });
  for (const a of [
    [],
    ['install'],
    ['demo', '--adopt'],
    ['upgrade', '--mode', 'demo'],
    ['check', '--mode', 'invalid'],
    ['install', '--file', '/tmp/x'],
    ['stop', '--demo'],
  ])
    assert.throws(() =>
      parseOptions(a.length === 1 ? a : [...a, '--file', '/tmp/f']),
    );
});
function database({
  migrations = 0,
  owner = null,
  tables = [
    'User',
    'Tenant',
    'SystemConfig',
    '_prisma_migrations',
    'OpenCoreInstallation',
  ],
} = {}) {
  const calls = [];
  return {
    calls,
    async query(text, values) {
      calls.push({ text, values });
      if (text.includes('pg_catalog.pg_class'))
        return { rows: tables.map((name) => ({ name })) };
      if (text.includes('_prisma_migrations'))
        return { rows: [{ unfinished: migrations }] };
      if (text.includes('OpenCoreInstallation'))
        return { rows: owner ? [owner] : [] };
      throw Error('unexpected query');
    },
  };
}
const config = {
  OPENCORE_INSTALLATION_ID: '17ef6f2a-e8b5-49b3-89e9-c38c44fab014',
  OPENCORE_DISTRIBUTION_PROFILE: 'customer',
};
test('resource check never writes while rejecting failed migrations, unbound upgrades or foreign records', async () => {
  for (const db of [
    database({ migrations: 1 }),
    database(),
    database({
      owner: {
        installationId: config.OPENCORE_INSTALLATION_ID,
        profile: 'demo',
      },
    }),
  ]) {
    await assert.rejects(probeDatabase(db, 'upgrade', config, false));
    assert.ok(db.calls.every(({ text }) => text.trim().startsWith('SELECT')));
  }
  await probeDatabase(database(), 'upgrade', config, true);
  await assert.rejects(
    probeDatabase(database(), 'install', config, false),
    /empty/,
  );
});
test('the marker is single-instance and cannot be rewritten during upgrade', async () => {
  const db = database({
    owner: {
      installationId: config.OPENCORE_INSTALLATION_ID,
      profile: 'customer',
    },
  });
  await recordInstallation(db, config);
  assert.match(db.calls[0].text, /ON CONFLICT.*DO NOTHING/);
  assert.deepEqual(db.calls[0].values, [
    config.OPENCORE_INSTALLATION_ID,
    'customer',
  ]);
  await assert.rejects(
    recordInstallation(
      database({
        owner: { installationId: 'someone-else', profile: 'customer' },
      }),
      config,
    ),
  );
});

test('demo resume uses only the matching bound installation and forbids adoption', () => {
  const opts = parseOptions(['demo', '--file', '/tmp/local', '--resume']);
  assert.equal(opts.resume, true);
  for (const mode of ['upgrade', 'install', 'init'])
    assert.throws(() =>
      parseOptions([mode, '--file', '/tmp/local', '--resume']),
    );
  assert.throws(() =>
    parseOptions(['demo', '--resume', '--adopt', '--file', '/tmp/local']),
  );
});

test('distribution writes its binding after migration but before seeding or launching', () => {
  const script = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../deploy-local-opencore.sh'),
    'utf8',
  );
  const migrate = script.indexOf('run_with_env pnpm prisma:migrate');
  const bind = script.indexOf('await recordInstallation(');
  assert.ok(
    migrate > 0 &&
      bind > migrate &&
      bind <
        script.indexOf('echo "Initializing the installation administrator"'),
  );
  assert.ok(
    bind < script.indexOf('OPENCORE_SEED_PROFILE=demo pnpm prisma:seed'),
  );
});

test('only impact accepts a private directory and a target engine, never migration flags', () => {
  const args = ['impact', '--file', '/private/conf', '--out', '/private/new'];
  assert.deepEqual(parseOptions([...args, '--engine', '2.0.0']), {
    action: 'impact',
    file: '/private/conf',
    out: '/private/new',
    engine: '2.0.0',
    mode: 'upgrade',
  });
  for (const bad of [
    ['impact', '--file', '/conf'],
    ['check', '--file', '/conf', '--out', '/tmp/a'],
    [...args, '--adopt'],
    [...args, '--resume'],
    [...args, '--mode', 'upgrade'],
    [...args, '--engine', 'latest'],
    [...args, '--engine', '1.0.0', '--engine', '1.1.0'],
  ])
    assert.throws(() => parseOptions(bad));
});
