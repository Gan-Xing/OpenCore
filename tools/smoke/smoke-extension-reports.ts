import { strict as assert } from 'node:assert';
import { createOpenCoreXlsxWorkbookBase64 } from '../../packages/system/src/export-xlsx';
import type { PivotInput, StudioFeatures, StudioValues } from '@opencore/sdk';
import { HttpStatusError } from './runtime';
import { expectStatus, studio } from './studio-fixture';
import {
  withExtensionActors,
  draft,
  expense,
  decide,
  install,
  v1,
  v2,
  type ExtensionActors,
} from './extension-fixture';
import { readSupplySheet } from './supply-workbook';

function sheet(rows: StudioValues[]) {
  return createOpenCoreXlsxWorkbookBase64({
    sheetName: 'Expenses',
    generatedAt: new Date().toISOString(),
    worksheetRows: [
      v1.fields.map((f) => f.label),
      ...rows.map((row) => v1.fields.map((f) => row[f.key] ?? '')),
    ],
  });
}
async function verify(a: ExtensionActors) {
  const { maker, observer, other, owner, finance, reviewer, audit } = a;
  const token = owner.token;
  const installBody = install(a);
  const m = await studio.installExtension(token, installBody);
  const pivot: PivotInput = {
    version: m.version,
    query: {},
    report: v1.pivots[0],
  };
  const all = () => studio.pivot(token, m.id, pivot);
  const valid = [
    expense('A', 0.1),
    expense('B', 0.2),
    expense('C', 10, '办公', '2026-02-28'),
    expense('D', 84.5, '差旅', '2026-03-01'),
  ];
  const broken = expense('E', 1000, '培训');
  delete broken.receipt;
  const rejected = await studio.importSheet(maker.token, m.id, {
    version: 1,
    commit: true,
    contentBase64: sheet([...valid, broken]),
  });
  assert.equal(rejected.errors.length, 1);
  assert.equal(rejected.errors[0].row, 6);
  assert.equal(rejected.inserted, 0);
  assert.equal((await all()).total.count, 0);
  const result = await studio.importSheet(maker.token, m.id, {
    version: 1,
    commit: true,
    contentBase64: sheet(valid),
  });
  assert.equal(result.inserted, 4);
  await draft(owner, m, expense('PRIVATE', 10000, '培训'));
  assert.equal((await all()).total.value, '10094.8');
  assert.equal(
    (await studio.pivot(maker.token, m.id, pivot)).total.value,
    '94.8',
  );
  assert.equal(
    (await studio.pivot(observer.token, m.id, pivot)).total.count,
    0,
  );
  const query = {
    ...pivot,
    date: { field: 'spent_on', from: '2026-01-02', to: '2026-02-28' },
  };
  const matrix = await studio.pivot(maker.token, m.id, query);
  assert.deepEqual(
    matrix.rows.map((r) => [r.label, r.total.value]),
    [
      ['2026-01', '0.3'],
      ['2026-02', '10'],
    ],
  );
  assert.equal(matrix.total.value, '10.3');
  const average = await studio.pivot(maker.token, m.id, {
    ...query,
    report: { ...pivot.report, metric: 'avg' },
  });
  assert.equal(average.total.value, '3.433333');
  const drill = {
    ...query,
    selection: { row: '2026-01', column: '差旅' },
    page: 1,
    pageSize: 1,
  };
  const one = await studio.pivotDrill(maker.token, m.id, drill);
  const two = await studio.pivotDrill(maker.token, m.id, { ...drill, page: 2 });
  assert.equal(one.total, 2);
  assert.equal(two.total, 2);
  assert.notEqual(one.items[0].id, two.items[0].id);
  assert.deepEqual(
    [one.items[0], two.items[0]].map((r) => r.values.claim_no).sort(),
    ['A', 'B'],
  );
  const blocked = await studio.pivotDrill(observer.token, m.id, {
    ...drill,
    selection: {},
  });
  assert.equal(blocked.total, 0);
  const file = await studio.pivotExport(maker.token, m.id, query);
  const table = readSupplySheet(Buffer.from(file.contentBase64, 'base64'));
  assert.equal(table[1][0], '2026-01');
  assert.equal(table[1].at(-1), '0.3');
  assert.equal(table.at(-1)?.at(-1), '10.3');
  assert.ok(!JSON.stringify(table).includes('10000'));
  await expectStatus(studio.pivotExport(observer.token, m.id, pivot), 403);
  await expectStatus(studio.pivot(other.token, m.id, pivot), 404);
  await expectStatus(studio.pivotDrill(other.token, m.id, drill), 404);
  await expectStatus(studio.pivotExport(other.token, m.id, pivot), 404);
  await expectStatus(studio.pivot(token, m.id, { ...pivot, version: 0 }), 409);
  await expectStatus(
    studio.pivot(token, m.id, { ...pivot, query: { page: 1 } }),
    400,
  );
  await expectStatus(
    studio.pivotDrill(token, m.id, { ...drill, pageSize: 0 }),
    400,
  );
  await expectStatus(
    studio.pivot(token, m.id, {
      ...query,
      date: { ...query.date, from: '2025-02-29' },
    }),
    400,
  );
  assert.equal(
    (
      await studio.pivot(token, m.id, {
        ...pivot,
        query: { field: 'category', value: '办公' },
      })
    ).total.value,
    '10',
  );
  console.log(
    'PASS conditional XLSX import, full-scope decimal pivots, date filtering, drill pages, cell-level Excel and isolation',
  );

  const local: StudioFeatures = {
    workflow: {
      stages: [
        {
          name: '三人两票通过',
          mode: 'quorum',
          required: 2,
          reviewers: [reviewer.id, audit.id, finance.id],
        },
        {
          name: '主管终审',
          mode: 'any',
          reviewers: [owner.id, a.delegate.id],
          when: {
            match: 'all',
            conditions: [
              { field: 'category', op: 'eq', value: '差旅' },
              { field: 'amount', op: 'gte', value: 100 },
            ],
          },
        },
      ],
    },
    pivots: [{ name: '费用笔数', row: { field: 'category' }, metric: 'count' }],
  };
  await expectStatus(
    studio.setFeatures(maker.token, m.id, {
      revision: m.revision,
      features: local,
    }),
    403,
  );
  await expectStatus(
    studio.setFeatures(token, m.id, {
      revision: m.revision,
      features: { pivots: v1.pivots },
    }),
    400,
  );
  const configured = await studio.setFeatures(token, m.id, {
    revision: m.revision,
    features: local,
  });
  await expectStatus(
    studio.setFeatures(token, m.id, { revision: m.revision, features: local }),
    409,
  );
  const submitted = await decide(
    maker,
    await draft(maker, configured, expense('FOR-VOTE', 100)),
    'submit',
  );
  assert.equal(submitted.steps[0].ballot?.required, 2);
  assert.equal(submitted.steps.length, 2);
  await expectStatus(decide(reviewer, submitted, 'return', ''), 400);
  const returned = await decide(reviewer, submitted, 'return', '补充说明');
  const second = await decide(maker, returned, 'submit');
  const first = await decide(finance, second);
  const next = await decide(audit, first);
  assert.equal(next.status, 'pending');
  assert.equal(next.stepIndex, 1);
  assert.equal(
    (await studio.list(reviewer.token, m.id, { assigned: true })).total,
    0,
  );
  const approved = await decide(owner, next);
  assert.equal(approved.status, 'approved');
  assert.equal(
    (await studio.list(a.delegate.token, m.id, { assigned: true })).total,
    0,
  );
  assert.equal(
    (
      await studio.pivot(maker.token, m.id, {
        version: configured.version,
        report: local.pivots[0],
        query: { status: 'approved' },
      })
    ).total.value,
    '1',
  );
  const upgrade = {
    ...installBody,
    revision: configured.revision,
    manifest: v2,
  };
  assert.ok((await studio.previewExtension(token, upgrade)).localWorkflow);
  const v = await studio.installExtension(token, upgrade);
  assert.deepEqual(v.features, local);
  assert.equal(v.pivots?.length, 4);
  const member = (await studio.catalog(maker.token)).modules[0];
  assert.equal(member.features, undefined);
  assert.equal(member.pivots?.length, 4);
  const plain = await studio.save(token, {
    revision: 0,
    definition: { ...v.definition, code: 'local_claims' },
  });
  const published = await studio.lifecycle(
    token,
    plain.id,
    'publish',
    plain.revision,
  );
  const enabled = await studio.setFeatures(token, plain.id, {
    revision: published.revision,
    features: local,
  });
  assert.equal(
    (
      await decide(
        maker,
        await draft(maker, enabled, expense('LOCAL', 20)),
        'submit',
      )
    ).steps.length,
    1,
  );
  const st = await studio.save(token, {
    revision: enabled.revision,
    definition: {
      ...enabled.definition,
      fields: enabled.definition.fields.filter((f) => f.key !== 'category'),
    },
  });
  await expectStatus(
    studio.lifecycle(token, plain.id, 'publish', st.revision),
    400,
  );
  assert.equal((await studio.list(token, plain.id, {})).total, 1);
  console.log(
    'PASS configurable voting, conditional stages, send-back, current inbox, local workflow and views retained across releases',
  );
}

void withExtensionActors(verify).catch((error) => {
  console.error(
    error instanceof HttpStatusError ? error.message.split(': ')[0] : error,
  );
  process.exitCode = 1;
});
