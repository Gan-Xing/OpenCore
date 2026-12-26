import { HttpStatusError } from './runtime';
import { strict as assert } from 'node:assert';
import { strFromU8, unzipSync } from 'fflate';
import type { PivotInput, StudioGrant, StudioModule } from '@opencore/sdk';
import {
  type DeliveryActors,
  release,
  state,
  withDeliveryActors,
} from './delivery-fixture';
import { draft, expense, decide, v1 } from './extension-fixture';
import { studio, expectStatus, smoke } from './studio-fixture';
import { getSmokePrisma } from './prisma';
import { readSupplySheet } from './supply-workbook';

async function approve(
  a: DeliveryActors,
  m: StudioModule,
  number: string,
  amount: number,
  date = '2026-01-12',
  category = '差旅',
) {
  const saved = await draft(
    a.maker,
    m,
    expense(number, amount, category, date),
  );
  const result = await decide(
    a.reviewer,
    await decide(a.maker, saved, 'submit'),
  );
  assert.equal(result.status, 'approved');
  return result;
}
async function archive(a: DeliveryActors) {
  const {
    owner: { token },
    observer,
    other,
    worker,
  } = a;
  const m = await studio.installExtension(token, release(a));
  await approve(a, m, 'PRIVATE-001', 0.1);
  await approve(a, m, 'PRIVATE-002', 0.2);
  await approve(a, m, 'EXCLUDED', 999, '2026-02-01');
  await approve(a, m, 'ALSO-EXCLUDED', 27, '2026-01-14', '办公');
  await draft(a.maker, m, expense('UNAPPROVED', 24));
  const input: PivotInput = {
    report: v1.pivots[0],
    date: { field: 'spent_on', from: '2026-01-01', to: '2026-01-31' },
    version: m.version,
    query: {
      status: 'approved',
      field: 'category',
      value: '差旅',
      search: 'PRIVATE-',
    },
  };
  const save = (body: PivotInput) => studio.archivePivot(token, m.id, body);
  assert.ok(input.date);
  await expectStatus(save({ ...input, date: undefined }), 400);
  await expectStatus(
    save({ ...input, date: { ...input.date, to: '2026-01-30' } }),
    400,
  );
  await expectStatus(save({ ...input, query: { assigned: true } }), 400);
  await expectStatus(
    save({ ...input, ...{ result: { total: { value: '99999' } } } }),
    400,
  );
  await expectStatus(studio.archivePivot(observer.token, m.id, input), 403);
  const original = await save(input);
  const id = original.id;
  assert.deepEqual(original.input, input);
  assert.deepEqual(original.total, { value: '0.3', count: 2, samples: 2 });
  assert.ok(!JSON.stringify(original).includes('PRIVATE-001'));
  await expectStatus(save(input), 400);
  const page = { page: 1, pageSize: 10 };
  assert.equal((await studio.archives(observer.token, m.id, page)).total, 1);
  assert.deepEqual(await studio.archive(observer.token, m.id, id), original);
  await expectStatus(studio.archive(other.token, m.id, id), 404);
  await expectStatus(studio.exportArchive(other.token, m.id, id), 404);
  await expectStatus(studio.archives(worker.token, m.id, page), 403);
  await expectStatus(studio.archive(worker.token, m.id, id), 403);
  const frozenFile = await studio.exportArchive(observer.token, m.id, id);
  await approve(a, m, 'PRIVATE-003', 41.75);
  const before = await state(a.tenantId);
  const today = await studio.recalculateArchive(observer.token, m.id, id);
  assert.deepEqual(today.total, { value: '42.05', count: 3, samples: 3 });
  const data = await studio.exportArchive(observer.token, m.id, id);
  assert.equal(data.contentBase64 === frozenFile.contentBase64, true);
  const sheet = readSupplySheet(data);
  assert.equal(sheet.at(-1)?.at(-1), '0.3');
  const notes = strFromU8(
    unzipSync(Buffer.from(data.contentBase64, 'base64'))[
      'xl/worksheets/sheet2.xml'
    ],
  );
  for (const phrase of [
    '2026-01-31',
    'approved',
    'category',
    '差旅',
    'PRIVATE-',
    'v1',
  ])
    assert.ok(notes.includes(phrase));
  assert.ok(!notes.includes('PRIVATE-001'));
  assert.deepEqual(await studio.archive(token, m.id, id), original);
  assert.deepEqual(await state(a.tenantId), before);
  const { rbac } = smoke.clients;
  await rbac.updateRole(token, 'observer', {
    permissionCodes: ['tool:studio:read', 'tool:studio:export'],
  });
  await expectStatus(studio.archive(observer.token, m.id, id), 401);
  const fresh = await a.signIn(observer.username);
  for (const call of [
    studio.archive,
    studio.exportArchive,
    studio.recalculateArchive,
  ])
    await expectStatus(call(fresh.token, m.id, id), 403);
  await expectStatus(studio.archives(fresh.token, m.id, page), 403);
  const narrow = await studio.rebindExtension(token, m.id, {
    revision: m.revision,
    scope: 'own',
    readRoles: m.definition.readRoles,
    writeRoles: m.definition.writeRoles,
    bindings: release(a).bindings,
  });
  await expectStatus(studio.archive(a.maker.token, m.id, id), 403);
  await expectStatus(studio.exportArchive(a.maker.token, m.id, id), 403);
  assert.deepEqual(await studio.archive(token, m.id, id), original);
  assert.equal(
    (await studio.recalculateArchive(token, m.id, id)).total.value,
    '42.05',
  );
  const off = await studio.lifecycle(token, m.id, 'disable', narrow.revision);
  await expectStatus(studio.archive(token, off.id, id), 404);
  console.log(
    'PASS exact frozen totals, whole-month status and filters, second Excel sheet, independent recalculation, scope narrowing and revocation',
  );
}

async function partners(a: DeliveryActors) {
  const {
    owner: { token },
    worker,
    second,
    other,
  } = a;
  const base = release(a);
  const m = await studio.installExtension(token, {
    ...base,
    manifest: {
      ...v1,
      code: 'travel',
      events: ['created', 'submitted', 'approved'],
    },
  });
  const moduleId = m.id;
  const grant: StudioGrant = {
    name: '账务系统',
    userId: worker.id,
    revision: 0,
    events: ['approved'],
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
  };
  const authorize = (data: StudioGrant) =>
    studio.grantSubscription(token, moduleId, data);
  const legacy = (key: string) =>
    studio.signals(key, moduleId, { after: '0', limit: 20 });
  const pull = (key: string) =>
    studio.pullSubscription(key, moduleId, { limit: 10 });
  const confirm = (key: string, cursor: string, revision = 1) =>
    studio.confirmSubscription(key, moduleId, { revision, cursor });
  await expectStatus(pull(worker.token), 403);
  assert.deepEqual((await legacy(worker.token)).items, []);
  await expectStatus(authorize({ ...grant, userId: other.id }), 400);
  await expectStatus(authorize({ ...grant, userId: a.finance.id }), 400);
  await expectStatus(authorize({ ...grant, events: ['rejected'] }), 400);
  await expectStatus(
    authorize({ ...grant, expiresAt: new Date(0).toISOString() }),
    400,
  );
  await expectStatus(authorize({ ...grant, ...{ cursor: '1' } }), 400);
  await expectStatus(
    studio.grantSubscription(worker.token, moduleId, grant),
    403,
  );
  const active = await authorize(grant);
  assert.equal(active.revision, 1);
  await expectStatus(legacy(second.token), 403);
  await expectStatus(authorize(grant), 409);
  const independent = {
    ...grant,
    userId: second.id,
    name: '归档系统',
    events: ['submitted', 'approved'] as StudioGrant['events'],
  };
  await authorize(independent);
  const list = await studio.subscriptions(token);
  assert.equal(list.items.length, 2);
  assert.ok(
    list.items.every((v) => v.status === 'active' && v.moduleId === moduleId),
  );
  assert.deepEqual((await studio.subscriptions(other.token)).items, []);
  await expectStatus(studio.subscriptions(worker.token), 403);
  await expectStatus(
    studio.pullSubscription(other.token, moduleId, { limit: 10 }),
    404,
  );
  await expectStatus(
    studio.pauseSubscription(other.token, moduleId, {
      userId: worker.id,
      revision: 1,
    }),
    404,
  );
  const first = await approve(a, m, 'PRIVATE-EVENT-1', 18);
  const firstPage = await pull(worker.token);
  assert.deepEqual(
    firstPage.items.map((e) => [e.recordId, e.kind]),
    [[first.id, 'approved']],
  );
  assert.deepEqual((await legacy(worker.token)).items, firstPage.items);
  assert.deepEqual(await pull(worker.token), firstPage);
  assert.equal(firstPage.cursor, '3');
  assert.ok(!JSON.stringify(firstPage).includes('PRIVATE-EVENT'));
  await expectStatus(confirm(worker.token, '999'), 400);
  await expectStatus(confirm(worker.token, '2'), 400);
  await Promise.all([confirm(worker.token, '3'), confirm(worker.token, '3')]);
  assert.deepEqual((await pull(worker.token)).items, []);
  const next = await approve(a, m, 'PRIVATE-EVENT-2', 19);
  const unconfirmed = await pull(worker.token);
  const paused = await studio.pauseSubscription(token, moduleId, {
    userId: worker.id,
    revision: active.revision,
  });
  assert.equal(paused.status, 'paused');
  assert.equal(paused.cursor, '3');
  await expectStatus(pull(worker.token), 403);
  await expectStatus(legacy(worker.token), 403);
  await expectStatus(confirm(worker.token, unconfirmed.cursor), 403);
  const last = await approve(a, m, 'PRIVATE-EVENT-3', 20);
  const otherPage = await pull(second.token);
  assert.deepEqual(
    otherPage.items.map((e) => e.kind),
    Array(3).fill(['submitted', 'approved']).flat(),
  );
  await confirm(second.token, otherPage.cursor);
  assert.equal((await pull(second.token)).items.length, 0);
  const renewed = await authorize({ ...grant, revision: paused.revision });
  assert.equal(renewed.cursor, '3');
  await expectStatus(confirm(worker.token, unconfirmed.cursor), 409);
  const delivery = await pull(worker.token);
  assert.deepEqual(
    delivery.items.map((e) => e.recordId),
    [next.id, last.id],
  );
  await confirm(worker.token, delivery.cursor, renewed.revision);
  assert.equal((await pull(worker.token)).items.length, 0);
  const expiry = Date.now() + 1800;
  const expiring = await authorize({
    ...grant,
    revision: renewed.revision,
    expiresAt: new Date(expiry).toISOString(),
  });
  assert.equal(expiring.status, 'active');
  await new Promise((done) =>
    setTimeout(done, Math.max(0, expiry - Date.now() + 50)),
  );
  await expectStatus(legacy(worker.token), 403);
  await expectStatus(pull(worker.token), 403);
  assert.equal(
    (await studio.subscriptions(token)).items.find(
      (s) => s.userId === worker.id,
    )?.status,
    'expired',
  );
  const restored = await authorize({ ...grant, revision: expiring.revision });
  assert.equal(restored.cursor, '9');
  await smoke.clients.rbac.assignUserRoles(token, worker.id, {
    roleCodes: ['employee'],
  });
  await expectStatus(pull(worker.token), 401);
  await expectStatus(pull((await a.signIn(worker.username)).token), 403);
  assert.equal(
    (await studio.subscriptions(token)).items.find(
      (s) => s.userId === worker.id,
    )?.status,
    'unavailable',
  );
  // An operator may suspend an unavailable account before restoring its role.
  const suspended = await studio.pauseSubscription(token, moduleId, {
    userId: worker.id,
    revision: restored.revision,
  });
  assert.equal(suspended.status, 'paused');
  await smoke.clients.rbac.assignUserRoles(token, worker.id, {
    roleCodes: ['worker'],
  });
  const returning = await a.signIn(worker.username);
  await expectStatus(pull(returning.token), 403);
  await expectStatus(legacy(returning.token), 403);
  const logs = await getSmokePrisma().auditLog.findMany({
    where: { tenantId: a.tenantId, resource: 'tool.studio' },
  });
  for (const action of [
    'grantSubscription',
    'pauseSubscription',
    'confirmSubscription',
    'pullSubscription',
    'exportArchive',
    'archivePivot',
  ]) {
    const records = logs.filter((l) => l.action === action);
    assert.ok(records.length > 0, action);
  }
  const raw = JSON.stringify(logs);
  for (const secret of [
    'PRIVATE-EVENT',
    'PRIVATE-00',
    '供应商现场验收',
    '账务系统',
    token,
    worker.token,
    second.token,
  ])
    assert.ok(!raw.includes(secret));
  console.log(
    'PASS event allow-list, independent pause, expiry, renewal, monotonic acknowledgement, redelivery, revoked account and redacted logs',
  );
}
void withDeliveryActors(async (a) => {
  await archive(a);
  await partners(a);
}).catch((error) => {
  console.error(
    error instanceof HttpStatusError ? error.message.split(': ')[0] : error,
  );
  process.exitCode = 1;
});
