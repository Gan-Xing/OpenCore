import { HttpStatusError } from './runtime';
import { strict as assert } from 'node:assert';
import type { TrialInput } from '@opencore/sdk';
import {
  withDeliveryActors,
  type DeliveryActors,
  release,
  acquisition,
  state,
  proposal,
} from './delivery-fixture';
import { expense, decide, draft, v1 } from './extension-fixture';
import { studio, expectStatus, smoke } from './studio-fixture';

async function suite(a: DeliveryActors) {
  const token = a.owner.token;
  const input = acquisition(a);
  const before = await state(a.tenantId);
  await expectStatus(studio.installProcurement(a.maker.token, input), 403);
  await expectStatus(
    studio.installProcurement(token, { ...input, financeReviewer: '' }),
    400,
  );
  await expectStatus(
    studio.installProcurement(token, { ...input, financeReviewer: a.other.id }),
    400,
  );
  await expectStatus(
    studio.installProcurement(token, { ...input, ...{ records: [{}] } }),
    400,
  );
  assert.deepEqual(await state(a.tenantId), before);
  const both = await Promise.all([
    studio.installProcurement(token, input),
    studio.installProcurement(token, input),
  ]);
  assert.deepEqual(both.map((r) => r.installed).sort(), [false, true]);
  assert.deepEqual(both[0].modules, both[1].modules);
  const retry = await studio.installProcurement(token, {
    ...input,
    readRoles: [...input.readRoles].reverse(),
  });
  assert.equal(retry.installed, false);
  assert.deepEqual(retry.modules, both[0].modules);
  const [supplier, purchase] = both[0].modules;
  assert.equal(supplier.code, 'supplier');
  assert.deepEqual(purchase.definition.dependencies, [supplier.code]);
  const [modules, versions, records] = await state(a.tenantId);
  assert.equal(modules.length, 2);
  assert.equal(versions, 2);
  assert.equal(records.length, 0);
  await expectStatus(
    studio.lifecycle(token, supplier.id, 'disable', supplier.revision),
    400,
  );
  await expectStatus(
    studio.installProcurement(token, {
      ...input,
      purchaseReviewer: a.finance.id,
    }),
    400,
  );
  assert.equal((await studio.catalog(a.other.token)).modules.length, 0);
  const local = {
    readRoles: ['tenant-owner'],
    writeRoles: ['tenant-owner'],
    supplierReviewer: a.other.id,
    purchaseReviewer: a.other.id,
    financeReviewer: a.other.id,
  };
  const partner = await studio.installProcurement(a.other.token, local);
  assert.ok(partner.installed);
  assert.ok(!JSON.stringify(partner).includes(a.reviewer.id));
  await expectStatus(studio.list(a.other.token, purchase.id), 404);
  console.log(
    'PASS procurement all-or-nothing bindings, concurrent retry, versions, dependency and independent company install',
  );
}
async function compare(a: DeliveryActors) {
  const {
    owner: { token },
    maker,
    other,
    tenantId,
  } = a;
  const base = release(a);
  const m = await studio.installExtension(token, {
    ...base,
    manifest: {
      ...base.manifest,
      engine: { min: '1.0.0', maxExclusive: '1.2.0' },
    },
  });
  await studio.installExtension(token, {
    ...base,
    manifest: {
      ...v1,
      code: 'accounting',
      requires: [{ code: v1.code, publisher: v1.publisher, range: v1.engine }],
    },
  });
  await studio.installExtension(other.token, {
    ...base,
    manifest: { ...v1, code: 'other_claims', workflow: undefined },
    readRoles: ['tenant-owner'],
    writeRoles: ['tenant-owner'],
    bindings: [],
  });
  const pending = await decide(
    maker,
    await draft(maker, m, expense('PENDING', 5000)),
    'submit',
  );
  const saved = await state(tenantId);
  await expectStatus(studio.impact(maker.token, { engine: '1.2.0' }), 403);
  await expectStatus(studio.impact(token, { engine: 'latest' }), 400);
  const old = await studio.impact(token, { engine: '1.1.0' });
  assert.equal(old.blocked, 0);
  const target = await studio.impact(token, { engine: '1.2.0' });
  assert.equal(target.blocked, 2);
  assert.equal(target.pending, 1);
  assert.deepEqual(
    target.steps.map((s) => [s.code, s.pending, s.issues]),
    [
      ['expenses', 1, ['engine']],
      ['accounting', 0, ['upstream']],
    ],
  );
  const otherReport = await studio.impact(other.token, { engine: '1.2.0' });
  assert.equal(otherReport.blocked, 0);
  assert.deepEqual(
    otherReport.steps.map((s) => s.code),
    ['other_claims'],
  );
  for (const value of [
    maker.id,
    a.reviewer.id,
    'PENDING',
    'other_claims',
    'claim_no',
  ])
    assert.ok(!JSON.stringify(target).includes(value));
  assert.deepEqual(await state(tenantId), saved);
  console.log(
    'PASS impact report dependency order, one conflicting company, live pending count and read-only state',
  );

  const original = await studio.setFeatures(token, m.id, {
    revision: m.revision,
    features: {
      pivots: [],
      workflow: { stages: proposal(a).workflow.stages.slice(0, 1) },
    },
  });
  const samples = [
    expense('UNDER', 4999.99),
    expense('EDGE', 5000),
    expense('EDU', 12, '培训'),
  ].map((values) => ({ label: String(values.claim_no), values }));
  const input: TrialInput = {
    applicantId: maker.id,
    samples,
    revision: original.revision,
    features: proposal(a),
  };
  const trial = (body: TrialInput) => studio.trialApprovals(token, m.id, body);
  const before = await state(tenantId);
  await expectStatus(studio.trialApprovals(maker.token, m.id, input), 403);
  await expectStatus(studio.trialApprovals(other.token, m.id, input), 404);
  await expectStatus(trial({ ...input, revision: m.revision }), 409);
  await expectStatus(trial({ ...input, applicantId: other.id }), 400);
  const broken = structuredClone(input);
  assert.ok(broken.features.workflow);
  broken.features.workflow.stages[1].reviewers[0] = other.id;
  const rejected = await trial(broken);
  assert.ok(
    rejected.cases.every(
      (x) => x.outcome === 'blocked' && x.proposed.error && !x.current.error,
    ),
  );
  const mixed = structuredClone(input);
  delete mixed.samples[1].values.receipt;
  assert.deepEqual(
    (await trial(mixed)).cases.map((c) => c.outcome),
    ['same', 'blocked', 'added'],
  );
  const result = await trial(input);
  assert.deepEqual(
    result.cases.map((c) => c.outcome),
    ['same', 'added', 'added'],
  );
  assert.equal(result.cases[1].proposed.stages[1].required, 2);
  assert.equal(result.cases[1].proposed.stages[1].reviewers.length, 3);
  assert.deepEqual(await state(tenantId), before);
  const updated = await studio.setFeatures(token, m.id, {
    revision: original.revision,
    features: input.features,
  });
  for (const [i, sample] of samples.entries()) {
    const row = await draft(maker, updated, sample.values);
    const path = await studio.reviewPlan(maker.token, m.id, row.id);
    const compareStages = (stages: typeof path.stages) =>
      stages.map((s) => ({ ...s, reviewers: s.reviewers.map((p) => p.id) }));
    assert.deepEqual(
      compareStages(path.stages),
      compareStages(result.cases[i].proposed.stages),
    );
    const submitted = await decide(maker, row, 'submit');
    const approved = await decide(a.reviewer, submitted);
    if (i === 0) assert.equal(approved.status, 'approved');
    else {
      const one = await decide(a.finance, approved);
      assert.equal(one.status, 'pending');
      assert.equal((await decide(a.audit, one)).status, 'approved');
    }
  }
  assert.deepEqual(
    (await studio.get(token, m.id, pending.id)).steps,
    pending.steps,
  );
  await smoke.clients.rbac.updateRole(token, 'finance', {
    permissionCodes: ['tool:studio:read'],
  });
  const noApprover = await trial({ ...input, revision: updated.revision });
  assert.ok(noApprover.cases.every((c) => c.outcome === 'blocked'));
  assert.ok(
    (await studio.impact(token, { engine: '1.1.0' })).steps
      .find((s) => s.code === 'expenses')
      ?.issues.includes('bindings'),
  );
  console.log(
    'PASS comparison before publishing, boundary and training paths, missing reviewers, preserved pending workflow and actual two-of-three votes',
  );
}
void withDeliveryActors(async (a) => {
  await suite(a);
  await compare(a);
}).catch((error) => {
  console.error(
    error instanceof HttpStatusError ? error.message.split(': ')[0] : error,
  );
  process.exitCode = 1;
});
