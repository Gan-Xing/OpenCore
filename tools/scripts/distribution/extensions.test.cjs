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
      if (text.includes('information_schema'))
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
