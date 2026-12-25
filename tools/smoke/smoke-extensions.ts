import { strict as assert } from 'node:assert';
import { pendingReviewers, type StudioModule } from '@opencore/sdk';
import { HttpStatusError } from './runtime';
import { studio, smoke, expectStatus } from './studio-fixture';
import {
  withExtensionActors,
  install,
  expense,
  draft,
  decide,
  v1,
  v2,
  type ExtensionActors,
} from './extension-fixture';

async function lifecycle(a: ExtensionActors) {
  const {
    owner,
    other,
    maker,
    reviewer,
    finance,
    audit,
    delegate,
    worker,
    observer,
  } = a;
  const token = owner.token;
  const input = install(a);
  const inventory = () => studio.extensions(token);
  assert.deepEqual((await inventory()).items, []);
  for (const actor of [maker, delegate, observer, worker]) {
    await expectStatus(studio.extensions(actor.token), 403);
    await expectStatus(studio.installExtension(actor.token, input), 403);
  }
  const preview = await studio.previewExtension(token, input);
  assert.deepEqual(
    preview.added,
    v1.fields.map((f) => f.key),
  );
  assert.equal(preview.records, 0);
  assert.equal((await inventory()).items.length, 0);
  const invalid = [
    {
      ...input,
      bindings: input.bindings.map((b, i) =>
        i ? b : { ...b, userId: other.id },
      ),
    },
    { ...input, readRoles: ['maker'] },
    { ...input, writeRoles: ['finance'] },
    {
      ...input,
      manifest: { ...v1, engine: { min: '3.0.0', maxExclusive: '4.0.0' } },
    },
    {
      ...input,
      manifest: {
        ...v1,
        requires: [
          { code: 'missing', publisher: v1.publisher, range: v1.engine },
        ],
      },
    },
    { ...input, manifest: { ...v1, script: 'untrusted' } },
    { ...input, tenantId: other.id },
  ];
  for (const body of invalid) {
    await expectStatus(studio.previewExtension(token, body), 400);
    await expectStatus(studio.installExtension(token, body), 400);
    assert.equal((await inventory()).items.length, 0);
  }
  const concurrent = await Promise.allSettled([
    studio.installExtension(token, input),
    studio.installExtension(token, input),
  ]);
  const success = concurrent.filter((r) => r.status === 'fulfilled');
  if (!success.length && concurrent[0].status === 'rejected')
    throw concurrent[0].reason;
  assert.equal(success.length, 1);
  assert.ok(
    concurrent.some(
      (r) =>
        r.status === 'rejected' &&
        r.reason instanceof HttpStatusError &&
        r.reason.status === 409,
    ),
  );
  const m = success[0].value;
  assert.equal(m.extension?.version, '1.0.0');
  assert.equal(m.status, 'enabled');
  assert.equal(m.advanced, true);
  assert.deepEqual((await inventory()).items[0].issues, []);
  assert.equal((await studio.navigation(maker.token))[0].code, v1.code);
  assert.equal((await studio.extensions(other.token)).items.length, 0);
  const ownModule = await studio.installExtension(other.token, {
    revision: 0,
    scope: 'own',
    manifest: { ...v1, workflow: undefined },
    bindings: [],
    readRoles: ['tenant-owner'],
    writeRoles: ['tenant-owner'],
  });
  assert.notEqual(m.id, ownModule.id);
  assert.equal(ownModule.code, m.code);
  await expectStatus(
    studio.save(token, { revision: m.revision, definition: m.definition }),
    400,
  );
  await expectStatus(
    studio.lifecycle(delegate.token, m.id, 'disable', m.revision),
    403,
  );
  await expectStatus(
    studio.setFeatures(delegate.token, m.id, {
      revision: m.revision,
      features: { pivots: [] },
    }),
    403,
  );
  await expectStatus(
    studio.publishTemplate(token, m.id, {
      code: 'private_copy',
      revision: m.revision,
      previousVersion: 0,
    }),
    400,
  );
  await expectStatus(draft(observer, m, expense('DENY', 1)), 403);
  await expectStatus(draft(other, m, expense('CROSS', 1)), 404);
  const noReceipt = expense('NO', 1000);
  delete noReceipt.receipt;
  await expectStatus(draft(maker, m, noReceipt), 400);
  await expectStatus(
    studio.signals(other.token, m.id, { after: '0', limit: 1 }),
    404,
  );
  const start = await draft(maker, m, expense('EXP-001', 5000));
  await expectStatus(studio.get(other.token, m.id, start.id), 404);
  await expectStatus(
    studio.remove(other.token, m.id, start.id, start.revision),
    404,
  );
  await expectStatus(
    studio.update(maker.token, m.id, start.id, {
      version: m.version,
      values: noReceipt,
      revision: start.revision,
    }),
    400,
  );
  const plan = await studio.reviewPlan(maker.token, m.id, start.id);
  assert.equal(plan.stages[1].required, 2);
  assert.deepEqual(
    plan.stages[1].reviewers.map((p) => p.name),
    [a.finance.displayName, a.audit.displayName],
  );
  await expectStatus(studio.reviewPlan(token, m.id, start.id), 403);
  await expectStatus(studio.reviewPlan(other.token, m.id, start.id), 404);
  await expectStatus(
    studio.transition(maker.token, m.id, start.id, {
      action: 'submit',
      revision: start.revision,
      moduleVersion: plan.version + 1,
    }),
    409,
  );
  const lead = await decide(maker, start, 'submit');
  assert.equal(lead.steps.length, 2);
  const active = await decide(reviewer, lead);
  assert.equal(active.stepIndex, 1);
  assert.deepEqual(pendingReviewers(active.steps[1]), [finance.id, audit.id]);
  const inbox = async (user: typeof finance) =>
    (await studio.list(user.token, m.id, { assigned: true })).items.map(
      (r) => r.id,
    );
  for (const actor of [finance, audit])
    assert.deepEqual(await inbox(actor), [active.id]);
  await expectStatus(decide(other, active), 404);
  await expectStatus(decide(reviewer, active), 404);
  await expectStatus(
    studio.signals(maker.token, m.id, { after: '0', limit: 10 }),
    403,
  );
  await expectStatus(
    studio.signals(token, m.id, { after: '-1', limit: 10 }),
    400,
  );
  const update = { ...input, revision: m.revision, manifest: v2 };
  const upgrade = await studio.previewExtension(token, update);
  assert.equal(upgrade.pending, 1);
  assert.deepEqual(upgrade.added, ['project']);
  await expectStatus(
    studio.installExtension(token, { ...update, scope: 'all' }),
    400,
  );
  await expectStatus(
    studio.installExtension(token, {
      ...update,
      manifest: {
        ...v2,
        fields: v2.fields.map((f) =>
          f.key === 'project' ? { ...f, required: true } : f,
        ),
      },
    }),
    400,
  );
  await expectStatus(
    studio.installExtension(token, {
      ...update,
      manifest: { ...v2, publisher: 'imposter' },
    }),
    400,
  );
  assert.equal((await inventory()).items[0].manifest.version, '1.0.0');
  const next = await studio.installExtension(token, update);
  assert.equal(next.version, 2);
  await expectStatus(studio.installExtension(token, update), 409);
  await expectStatus(
    studio.installExtension(token, { ...input, revision: next.revision }),
    400,
  );
  assert.equal((await studio.get(token, m.id, start.id)).version, 1);
  const votes = await Promise.allSettled([
    decide(finance, active),
    decide(audit, active),
  ]);
  assert.equal(votes.filter((v) => v.status === 'fulfilled').length, 1);
  assert.ok(
    votes.some(
      (v) =>
        v.status === 'rejected' &&
        v.reason instanceof HttpStatusError &&
        v.reason.status === 409,
    ),
  );
  const partial = await studio.get(token, m.id, active.id);
  assert.equal(partial.status, 'pending');
  const remaining = pendingReviewers(partial.steps[1]);
  const [outstanding, finished] =
    remaining[0] === audit.id ? [audit, finance] : [finance, audit];
  assert.deepEqual(remaining, [outstanding.id]);
  assert.deepEqual(await inbox(finished), []);
  assert.deepEqual(await inbox(outstanding), [partial.id]);
  await expectStatus(decide(finished, partial), 404);
  const transfer = {
    revision: partial.revision,
    from: outstanding.id,
    to: delegate.id,
    reason: '出差代审',
  };
  await expectStatus(
    studio.reassign(maker.token, m.id, partial.id, transfer),
    403,
  );
  await expectStatus(
    studio.reassign(token, m.id, partial.id, { ...transfer, to: other.id }),
    400,
  );
  await expectStatus(
    studio.reassign(token, m.id, partial.id, { ...transfer, to: maker.id }),
    400,
  );
  const changed = await studio.reassign(token, m.id, partial.id, transfer);
  assert.deepEqual(await inbox(outstanding), []);
  assert.deepEqual(await inbox(delegate), [partial.id]);
  await expectStatus(decide(outstanding, changed), 404);
  const approved = await decide(delegate, changed);
  assert.equal(approved.status, 'approved');
  assert.equal(approved.version, 1);
  assert.equal(
    approved.history.filter((h) => h.action === 'reassign').length,
    1,
  );
  assert.equal(
    approved.history.filter((h) => h.action === 'approve').length,
    3,
  );
  assert.deepEqual(
    (await studio.signals(worker.token, m.id, { after: '0', limit: 20 })).items,
    [],
  );
  const events = await studio.signals(token, m.id, { after: '0', limit: 20 });
  assert.equal(events.items.length, 1);
  assert.equal(events.items[0].kind, 'approved');
  assert.equal(events.items[0].recordId, start.id);
  assert.deepEqual(Object.keys(events.items[0]).sort(), [
    'at',
    'kind',
    'recordId',
    'release',
    'revision',
    'sequence',
  ]);
  assert.equal(
    (await studio.signals(token, m.id, { after: events.cursor, limit: 20 }))
      .items.length,
    0,
  );
  assert.equal(
    (await studio.get(maker.token, m.id, start.id)).values.amount,
    5000,
  );
  const existingVersion = await studio.versions(token, m.id);
  assert.deepEqual(
    existingVersion.map((v) => v.extension?.version),
    ['1.1.0', '1.0.0'],
  );
  console.log(
    'PASS installation, employee bindings, scope, concurrent votes, upgrade, transfer and event feed',
  );
  return next;
}
async function dependencies(a: ExtensionActors, next: StudioModule) {
  const {
    owner: { token },
    maker,
  } = a;
  const input = install(a);
  const extension = {
    ...v1,
    code: 'expense_summary',
    requires: [{ publisher: v1.publisher, code: v1.code, range: v1.engine }],
  };
  const dependent = await studio.installExtension(token, {
    ...input,
    manifest: extension,
  });
  const action = (
    m: StudioModule,
    op: 'disable' | 'enable' | 'uninstall' | 'install',
  ) => studio.lifecycle(token, m.id, op, m.revision);
  const all = await studio.extensions(token);
  assert.deepEqual(
    all.items.map((i) => i.issues),
    [[], []],
  );
  await expectStatus(action(next, 'disable'), 400);
  await expectStatus(
    studio.installExtension(token, {
      ...input,
      manifest: { ...v2, version: '2.0.0' },
      revision: next.revision,
    }),
    400,
  );
  const disabled = await action(dependent, 'disable');
  const off = await action(next, 'disable');
  assert.deepEqual(await studio.navigation(maker.token), []);
  await expectStatus(studio.list(token, next.id, {}), 404);
  await expectStatus(
    studio.signals(token, next.id, { after: '0', limit: 10 }),
    404,
  );
  await expectStatus(action(off, 'uninstall'), 400);
  await expectStatus(action(disabled, 'enable'), 400);
  const archived = await action(disabled, 'uninstall');
  const removed = await action(off, 'uninstall');
  const repair = await action(archived, 'install');
  assert.equal(repair.status, 'disabled');
  const warning = (await studio.extensions(token)).items.find(
    (e) => e.moduleId === repair.id,
  );
  assert.ok(warning?.issues.some((issue) => issue.includes('dependency')));
  await expectStatus(action(repair, 'enable'), 400);
  await expectStatus(studio.list(maker.token, repair.id, {}), 404);
  assert.deepEqual(await studio.navigation(maker.token), []);
  await action(repair, 'uninstall');
  const back = await action(removed, 'install');
  assert.equal(back.status, 'disabled');
  const enabled = await action(back, 'enable');
  assert.equal((await studio.list(token, next.id, {})).total, 1);
  assert.equal(
    (await studio.signals(token, next.id, { after: '0', limit: 1 })).items
      .length,
    1,
  );
  const { manifest: _, ...bindings } = input;
  const rebound = await studio.rebindExtension(token, next.id, {
    ...bindings,
    revision: enabled.revision,
    scope: 'all',
  });
  assert.equal(rebound.definition.scope, 'all');
  assert.equal(rebound.version, 3);
  assert.equal(
    (await studio.signals(a.worker.token, next.id, { after: '0', limit: 1 }))
      .items.length,
    1,
  );
  await accessChanges(a, rebound);
  console.log(
    'PASS dependency ranges, disable, uninstall, safe restore and rebind',
  );
}
async function accessChanges(a: ExtensionActors, m: StudioModule) {
  const { rbac } = smoke.clients;
  const { owner, maker, finance, audit, delegate } = a;
  const session = (await smoke.login()).accessToken;
  const tenantId = (await rbac.me(owner.token)).user.activeTenant?.id;
  assert.ok(tenantId);
  const visit = await rbac.visitTenantAsPlatform(session, {
    tenantId,
    reason: 'Verify company extension isolation',
  });
  assert.ok(visit.accessToken);
  await expectStatus(studio.catalog(visit.accessToken), 403);
  await expectStatus(studio.extensions(visit.accessToken), 403);
  await expectStatus(
    studio.signals(visit.accessToken, m.id, { after: '0', limit: 1 }),
    403,
  );
  const form = await draft(maker, m, expense('STALE-PREVIEW', 85));
  const previous = await studio.reviewPlan(maker.token, m.id, form.id);
  const updated = await studio.setFeatures(owner.token, m.id, {
    revision: m.revision,
    features: {
      workflow: {
        stages: [
          { name: 'Finance', mode: 'all', reviewers: [finance.id, audit.id] },
        ],
      },
      pivots: [],
    },
  });
  assert.equal(updated.customWorkflow, true);
  const publicView = (await studio.catalog(maker.token)).modules.find(
    (it) => it.id === m.id,
  );
  assert.equal(publicView?.customWorkflow, true);
  assert.equal(publicView?.features, undefined);
  assert.deepEqual(publicView?.rules, v2.rules);
  await expectStatus(
    studio.transition(maker.token, m.id, form.id, {
      revision: form.revision,
      moduleVersion: previous.version,
      action: 'submit',
    }),
    409,
  );
  assert.deepEqual((await studio.get(owner.token, m.id, form.id)).history, []);
  const active = await studio.transition(maker.token, m.id, form.id, {
    revision: form.revision,
    moduleVersion: updated.version,
    action: 'submit',
  });
  const first = await decide(audit, active);
  await rbac.assignUserRoles(owner.token, finance.id, {
    roleCodes: ['observer'],
  });
  await expectStatus(decide(finance, first), 401);
  const warning = (await studio.extensions(owner.token)).items.find(
    (i) => i.moduleId === m.id,
  );
  assert.ok(warning?.issues.some((s) => s.includes('approvers')));
  const rerouted = await studio.reassign(owner.token, m.id, form.id, {
    revision: first.revision,
    from: finance.id,
    to: delegate.id,
    reason: 'Original reviewer no longer has approval rights',
  });
  assert.deepEqual(rerouted.steps[0].ballot?.approved, [audit.id]);
  const closed = await decide(delegate, rerouted);
  assert.equal(closed.status, 'approved');
  assert.deepEqual(closed.steps[0].ballot?.approved, [audit.id, delegate.id]);
  const newRow = await draft(maker, updated, expense('REVOKED', 15));
  await expectStatus(studio.reviewPlan(maker.token, m.id, newRow.id), 400);
  await expectStatus(decide(maker, newRow, 'submit'), 400);
  assert.equal(
    (await studio.get(owner.token, m.id, newRow.id)).status,
    'draft',
  );
  await rbac.assignUserRoles(owner.token, finance.id, {
    roleCodes: ['finance'],
  });
  assert.equal(
    (await studio.reviewPlan(maker.token, m.id, newRow.id)).stages[0].reviewers
      .length,
    2,
  );
  console.log(
    'PASS platform-visit isolation, stale previews, revoked reviewer access, reassignment and recovery',
  );
}
void withExtensionActors(async (a) =>
  dependencies(a, await lifecycle(a)),
).catch((error) => {
  console.error(
    error instanceof HttpStatusError ? error.message.split(': ')[0] : error,
  );
  process.exitCode = 1;
});
