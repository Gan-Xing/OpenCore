const test = require('node:test');
const assert = require('node:assert/strict');
const { probeExtensions } = require('./extensions.cjs');
const sample = require('../../../packages/contracts/src/extension-examples/expenses-1.0.0.json');
const base = { ...sample, workflow: undefined };
function row(code, tenantId = 'a', extra = {}) {
  return {
    id: code,
    tenantId,
    code,
    status: 'enabled',
    published: {
      name: base.name,
      description: base.description,
      code,
      fields: base.fields,
      dependencies: (extra.requires ?? []).map((d) => d.code),
      steps: [],
      reports: [],
      scope: 'own',
      readRoles: ['reader'],
      writeRoles: ['reader'],
    },
    extension: { manifest: { ...base, code, ...extra }, bindings: [] },
  };
}
function source(records) {
  return {
    async query(text, args) {
      assert.match(text, /^SELECT/);
      if (text.includes('pg_catalog.pg_attribute'))
        return { rows: [{ installed: !!records }] };
      assert.doesNotMatch(text, /StudioRecord/);
      const first =
        args[0] === null
          ? 0
          : records.findIndex(
              (r) => r.tenantId === args[0] && r.id === args[1],
            ) + 1;
      return { rows: records.slice(first, first + 40) };
    },
  };
}
test('pre-extension deployments and active portable versions can upgrade', async () => {
  assert.equal(await probeExtensions(source()), undefined);
  const records = Array.from({ length: 44 }, (_, i) => row('claim_' + i));
  const result = await probeExtensions(source(records));
  assert.equal(result.active, 44);
  assert.equal(result.inactive, 0);
});
test('impact cannot mistake a hidden extension column for a pre-extension deployment', async (t) => {
  const { writeImpact } = require('./extensions.cjs');
  const fs = require('node:fs');
  const path = require('node:path');
  const tmp = fs.mkdtempSync(
    path.join(require('node:os').tmpdir(), 'impact-grants-'),
  );
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const dir = path.join(tmp, 'reports');
  const commands = [];
  const db = {
    async query(sql) {
      commands.push(sql);
      // PostgreSQL filters information_schema by the current role's grants.
      if (sql.includes('information_schema'))
        return { rows: [{ installed: false }] };
      if (sql.includes('pg_catalog.pg_attribute'))
        return { rows: [{ installed: true }] };
      if (sql.includes('FROM public."StudioModule"'))
        throw Object.assign(new Error('denied'), { code: '42501' });
      return { rows: [] };
    },
  };
  await assert.rejects(
    writeImpact(db, dir, undefined, async () => {}),
    { code: '42501' },
  );
  assert.equal(commands.at(-1), 'ROLLBACK');
  assert.ok(!fs.existsSync(dir));
  await assert.rejects(probeExtensions(db, { live: true }), { code: '42501' });
});
test('preflight fails closed on incompatible API or bad data and never echoes tenant bindings', async () => {
  const entry = row('claims', 'secret_company', {
    engine: { min: '1.0.0', maxExclusive: '1.1.0' },
  });
  await assert.rejects(
    probeExtensions(source([entry])),
    (e) =>
      e.message.includes('incompatible') &&
      !e.message.includes('secret_company'),
  );
  assert.equal(
    (await probeExtensions(source([{ ...entry, status: 'disabled' }])))
      .inactive,
    1,
  );
  await assert.rejects(
    probeExtensions(source([{ ...entry, extension: { script: 'bad' } }])),
    /incompatible/,
  );
});
test('a different company cannot satisfy an extension dependency across page boundaries', async () => {
  const available = row('lib');
  const need = (id) =>
    row('expense', id, {
      requires: [
        { code: 'lib', publisher: base.publisher, range: base.engine },
      ],
    });
  const first = [
    available,
    ...Array.from({ length: 39 }, (_, i) => row('f' + i)),
  ];
  assert.equal(
    (await probeExtensions(source([...first, need('a')]))).active,
    41,
  );
  await assert.rejects(
    probeExtensions(source([...first, need('b')])),
    /dependency/,
  );
  await assert.rejects(
    probeExtensions(source([need('a'), row('lib', 'b')])),
    /dependency/,
  );
});

test('preflight uses the published schema and preserves local workflows even outside extensions', async () => {
  const entry = row('claims');
  const local = {
    ...entry,
    extension: null,
    features: { pivots: base.pivots },
  };
  assert.equal((await probeExtensions(source([local]))).active, 0);
  await assert.rejects(
    probeExtensions(
      source([
        {
          ...local,
          features: { pivots: [{ ...base.pivots[0], field: 'missing' }] },
        },
      ]),
    ),
    /Studio configuration claims is incompatible/,
  );
  await assert.rejects(
    probeExtensions(source([{ ...entry, features: local.features }])),
    /incompatible/,
  );
  await assert.rejects(
    probeExtensions(
      source([{ ...entry, published: { ...entry.published, name: 'drift' } }]),
    ),
    /incompatible/,
  );
  await assert.rejects(
    probeExtensions(
      source([
        { ...entry, features: { pivots: [], workflow: { stages: [] } } },
      ]),
    ),
    /incompatible/,
  );
});

test('impact produces private company files inside a read-only snapshot and never prints local bindings', async (t) => {
  const { writeImpact } = require('./extensions.cjs');
  const fs = require('node:fs'),
    path = require('node:path');
  const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'impact-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const dir = path.join(tmp, 'reports');
  const commands = [];
  const db = {
    query: async (sql, args) => {
      commands.push(sql);
      if (sql.includes('pg_catalog.pg_attribute'))
        return { rows: [{ installed: true }] };
      if (sql.includes('FROM public."StudioModule"'))
        return {
          rows: ['a', 'b'].map((company, i) => ({
            ...row('test_' + company, company),
            company,
            pending: i + 1,
          })),
        };
      if (sql.includes('public."RolePermission"'))
        return {
          rows:
            args[0] === 'a'
              ? [
                  {
                    code: 'reader',
                    grants: [
                      'tool:studio:read',
                      'tool:studio:create',
                      'tool:studio:update',
                    ],
                  },
                ]
              : [],
        };
      return { rows: [] };
    },
  };
  const counts = await writeImpact(db, dir, undefined, async () => {
    assert.match(commands[0], /REPEATABLE READ READ ONLY/);
  });
  assert.equal(commands.at(-1), 'COMMIT');
  assert.equal(counts.companies, 2);
  assert.equal(counts.blocked, 1);
  const reports = fs
    .readdirSync(dir)
    .sort()
    .map((name) => {
      const file = path.join(dir, name);
      assert.equal(fs.statSync(file).mode & 0o777, 0o600);
      const data = fs.readFileSync(file, 'utf8');
      assert.doesNotMatch(data, /claim_no|"reader"|tenantId|userId/);
      return JSON.parse(data);
    });
  assert.deepEqual(
    reports.map((r) => [r.company, r.pending, r.steps.map((s) => s.code)]),
    [
      ['a', 1, ['test_a']],
      ['b', 2, ['test_b']],
    ],
  );
  assert.ok(reports[1].steps[0].actions[0].zh);
  await assert.rejects(
    writeImpact(db, dir, undefined, async () => {}),
    /EEXIST/,
  );
  const failed = dir + '-failed';
  await assert.rejects(
    writeImpact(db, failed, undefined, async () => {
      throw Error('identity');
    }),
    /identity/,
  );
  assert.equal(commands.at(-1), 'ROLLBACK');
  assert.ok(!fs.existsSync(failed));
});
