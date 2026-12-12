import { strict as assert } from 'node:assert';
import type {
  StudioAction,
  StudioDefinition,
  StudioModule,
  StudioRecord,
  StudioValues,
} from '@opencore/sdk';
import {
  expectStatus,
  studio,
  type StudioActor,
  type StudioActors,
} from './studio-fixture';
import { HttpStatusError } from './runtime';

const report = { name: '按设备状态统计', groupBy: 'state', sumField: 'cost' };
const high = {
  serial: 'A001',
  state: '在用',
  cost: 125.5,
  notes: 'Confidential inspection note',
};
const low = {
  serial: 'B002',
  state: '维护',
  cost: 30.25,
  notes: 'Private owner note',
};

function assertPeople(row: StudioRecord, ...expected: StudioActor[]) {
  assert.ok(row.people);
  const byId = (a: { id: string }, b: { id: string }) =>
    a.id.localeCompare(b.id);
  // Matching the complete objects also catches leaked usernames or extra fields.
  assert.deepEqual(
    [...row.people].sort(byId),
    expected
      .map(({ id, displayName }) => ({ id, name: displayName }))
      .sort(byId),
  );
}

function equipment({ owner, reviewer }: StudioActors): StudioDefinition {
  return {
    code: 'equipment',
    name: '设备台账',
    scope: 'all',
    readRoles: ['maker', 'observer', 'reviewer'],
    writeRoles: ['maker'],
    dependencies: ['supplier'],
    fields: [
      {
        key: 'serial',
        label: '设备编号',
        kind: 'text',
        required: true,
        unique: true,
      },
      {
        key: 'state',
        label: '设备状态',
        kind: 'select',
        options: ['在用', '维护'],
        required: true,
      },
      {
        key: 'cost',
        label: '采购金额',
        kind: 'number',
        required: true,
        min: 0,
      },
      { key: 'notes', label: '点检记录', kind: 'textarea' },
    ],
    steps: [
      { name: '设备主管', approverId: reviewer.id },
      {
        name: '财务复核',
        approverId: owner.id,
        condition: { field: 'cost', op: 'gte', value: 100 },
      },
    ],
    reports: [report],
  };
}

export async function publish(token: string, definition: StudioDefinition) {
  const draft = await studio.save(token, { definition, revision: 0 });
  assert.equal(draft.status, 'draft');
  const current = await studio.lifecycle(
    token,
    draft.id,
    'publish',
    draft.revision,
  );
  assert.equal(current.status, 'enabled');
  assert.equal(current.version, 1);
  return current;
}

async function revisionRace(token: string, module: StudioModule) {
  const values = { ...low, serial: 'C003' };
  const row = await studio.create(token, module.id, {
    version: module.version,
    values,
  });
  const writes = await Promise.allSettled(
    ['change A', 'change B'].map((notes) =>
      studio.update(token, module.id, row.id, {
        version: module.version,
        revision: row.revision,
        values: { ...values, notes },
      }),
    ),
  );
  const winner = writes.find((result) => result.status === 'fulfilled');
  const loser = writes.find((result) => result.status === 'rejected');
  assert.ok(winner && winner.status === 'fulfilled');
  assert.ok(
    loser &&
      loser.status === 'rejected' &&
      loser.reason instanceof HttpStatusError &&
      loser.reason.status === 409,
  );
  const saved = await studio.get(token, module.id, row.id);
  assert.deepEqual(saved.values, winner.value.values);
  assert.equal(saved.revision, row.revision + 1);
  await expectStatus(
    studio.remove(token, module.id, row.id, row.revision),
    409,
  );
  assert.equal(
    (await studio.remove(token, module.id, row.id, saved.revision)).deleted,
    true,
  );
  await expectStatus(studio.get(token, module.id, row.id), 404);
}

async function upgrade(
  { owner, maker }: StudioActors,
  module: StudioModule,
  original: StudioRecord,
) {
  const { id, definition } = module;
  const destructive = {
    ...definition,
    fields: definition.fields.filter((field) => field.key !== 'notes'),
  };
  const unsafe = await studio.save(owner.token, {
    definition: destructive,
    revision: module.revision,
  });
  await expectStatus(
    studio.lifecycle(owner.token, id, 'publish', unsafe.revision),
    400,
  );
  assert.deepEqual(
    (await studio.get(maker.token, id, original.id)).values,
    original.values,
  );
  const next: StudioDefinition = {
    ...definition,
    scope: 'own',
    fields: [
      ...definition.fields,
      { key: 'site', label: '存放位置', kind: 'text' },
    ],
  };
  await expectStatus(
    studio.save(owner.token, { definition: next, revision: module.revision }),
    409,
  );
  const draft = await studio.save(owner.token, {
    definition: next,
    revision: unsafe.revision,
  });
  const before = (await studio.catalog(maker.token)).modules.find(
    (item) => item.id === id,
  );
  assert.equal(before?.definition.scope, 'all');
  assert.equal(before.draft, undefined);
  const upgraded = await studio.lifecycle(
    owner.token,
    id,
    'publish',
    draft.revision,
  );
  assert.equal(upgraded.version, 2);
  assert.equal(upgraded.definition.scope, 'own');
  const versions = await studio.versions(owner.token, id);
  assert.equal(versions.length, 2);
  assert.equal(versions.find((v) => v.version === 1)?.definition.scope, 'all');
  assert.equal(versions.find((v) => v.version === 2)?.definition.scope, 'own');
  assert.deepEqual(
    (await studio.get(maker.token, id, original.id)).values,
    original.values,
  );
  await expectStatus(
    studio.create(maker.token, id, {
      values: { ...low, serial: 'old' },
      version: 1,
    }),
    409,
  );
  return upgraded;
}

async function ownScope(
  { maker, owner, reviewer }: StudioActors,
  id: string,
  own: StudioRecord,
  hidden: StudioRecord,
) {
  await expectStatus(studio.get(maker.token, id, hidden.id), 404);
  await expectStatus(
    studio.remove(maker.token, id, hidden.id, hidden.revision),
    404,
  );
  await expectStatus(studio.list(maker.token, id, { assigned: true }), 403);
  await expectStatus(studio.get(reviewer.token, id, own.id), 404);
  const self = await studio.list(maker.token, id);
  assert.equal(self.total, 1);
  assert.equal(self.items[0].id, own.id);
  assert.equal(
    (
      await studio.list(maker.token, id, {
        search: hidden.values.serial.toString(),
      })
    ).total,
    0,
  );
  const all = await studio.report(owner.token, id, { query: {}, report });
  assert.equal(all.count, 2);
  assert.equal(all.sum, high.cost + low.cost);
  assert.equal(all.groups.length, 2);
  const mine = await studio.report(maker.token, id, { query: {}, report });
  assert.equal(mine.count, 1);
  assert.deepEqual(mine.groups, [
    { label: high.state, count: 1, sum: high.cost },
  ]);
  const csv = await studio.exportSheet(maker.token, id, {
    query: {},
    format: 'csv',
  });
  const contents = Buffer.from(csv.contentBase64, 'base64').toString('utf8');
  assert.ok(contents.includes(high.serial) && !contents.includes(low.serial));
}

async function approvals(
  { maker, owner, reviewer }: StudioActors,
  module: StudioModule,
  own: StudioRecord,
  small: StudioRecord,
) {
  const { id, version } = module;
  const act = (
    token: string,
    row: StudioRecord,
    action: StudioAction,
    comment?: string,
  ) =>
    studio.transition(token, id, row.id, {
      action,
      comment,
      revision: row.revision,
    });
  const pending = await act(maker.token, own, 'submit');
  assert.equal(pending.status, 'pending');
  assert.deepEqual(
    pending.steps.map((s) => s.approverId),
    [reviewer.id, owner.id],
  );
  const assigned = await studio.list(reviewer.token, id, { assigned: true });
  assert.deepEqual(
    assigned.items.map((row) => row.id),
    [pending.id],
  );
  assertPeople(assigned.items[0], maker, reviewer, owner);
  assertPeople(
    await studio.get(reviewer.token, id, pending.id),
    maker,
    reviewer,
    owner,
  );
  await expectStatus(act(owner.token, pending, 'approve'), 403);
  await expectStatus(act(owner.token, pending, 'withdraw'), 403);
  await expectStatus(
    studio.remove(maker.token, id, pending.id, pending.revision),
    400,
  );
  const returned = await act(
    reviewer.token,
    pending,
    'return',
    '请补充存放位置',
  );
  assert.equal(returned.status, 'returned');
  await expectStatus(studio.get(reviewer.token, id, pending.id), 404);
  const edit = await studio.update(maker.token, id, returned.id, {
    values: { ...returned.values, site: '车间' },
    version,
    revision: returned.revision,
  });
  const retried = await act(maker.token, edit, 'submit');
  const finance = await act(reviewer.token, retried, 'approve');
  assert.equal(finance.status, 'pending');
  assert.equal(finance.steps[finance.stepIndex].approverId, owner.id);
  assert.equal(
    (await studio.list(reviewer.token, id, { assigned: true })).total,
    0,
  );
  const approved = await act(owner.token, finance, 'approve');
  assert.equal(approved.status, 'approved');
  assert.equal(approved.values.site, '车间');
  assert.deepEqual(
    approved.history.map((h) => [h.action, h.actorId]),
    [
      ['submit', maker.id],
      ['return', reviewer.id],
      ['submit', maker.id],
      ['approve', reviewer.id],
      ['approve', owner.id],
    ],
  );
  assert.equal(approved.history[1].comment, '请补充存放位置');
  await expectStatus(
    studio.update(maker.token, id, approved.id, {
      values: high,
      version,
      revision: approved.revision,
    }),
    400,
  );
  const lowCost = await act(owner.token, small, 'submit');
  assert.deepEqual(
    lowCost.steps.map((s) => s.approverId),
    [reviewer.id],
  );
  const withdrawn = await act(owner.token, lowCost, 'withdraw');
  assert.equal(withdrawn.status, 'draft');
  const again = await act(owner.token, withdrawn, 'submit');
  const rejected = await act(reviewer.token, again, 'reject', '请调整');
  assert.equal(rejected.status, 'rejected');

  // After a lower quote removes finance from the active steps, their earlier
  // decision must still display the right name, without a directory lookup.
  const quote = await studio.create(maker.token, id, {
    values: { ...high, serial: 'D004' },
    version,
  });
  const sent = await act(maker.token, quote, 'submit');
  const checked = await act(reviewer.token, sent, 'approve');
  const revise = await act(owner.token, checked, 'return', '请调整报价');
  const reduced = await studio.update(maker.token, id, revise.id, {
    values: { ...revise.values, cost: 40 },
    version,
    revision: revise.revision,
  });
  const resent = await act(maker.token, reduced, 'submit');
  const queue = await studio.list(reviewer.token, id, { assigned: true });
  assert.equal(queue.total, 1);
  assert.deepEqual(
    queue.items[0].steps.map((s) => s.approverId),
    [reviewer.id],
  );
  assertPeople(queue.items[0], maker, reviewer, owner);
  assertPeople(
    await studio.get(maker.token, id, resent.id),
    maker,
    reviewer,
    owner,
  );
  const closed = await act(maker.token, resent, 'withdraw');
  await studio.remove(maker.token, id, closed.id, closed.revision);

  const filtered = await studio.report(owner.token, id, {
    query: { status: 'approved' },
    report,
  });
  assert.equal(filtered.count, 1);
  assert.equal(filtered.sum, high.cost);
  return approved;
}

async function lifecycle(
  actors: StudioActors,
  equipment: StudioModule,
  supplier: StudioModule,
  approved: StudioRecord,
) {
  const { owner, maker, reviewer } = actors;
  const { id } = equipment;
  await expectStatus(
    studio.lifecycle(owner.token, supplier.id, 'disable', supplier.revision),
    400,
  );
  const paused = await studio.lifecycle(
    owner.token,
    id,
    'disable',
    equipment.revision,
  );
  assert.equal(paused.status, 'disabled');
  await expectStatus(studio.list(maker.token, id), 404);
  assert.ok(
    !(await studio.catalog(maker.token)).modules.some((m) => m.id === id),
  );
  const dependency = await studio.lifecycle(
    owner.token,
    supplier.id,
    'disable',
    supplier.revision,
  );
  await expectStatus(
    studio.lifecycle(owner.token, id, 'enable', paused.revision),
    400,
  );
  await studio.lifecycle(
    owner.token,
    supplier.id,
    'enable',
    dependency.revision,
  );
  const removed = await studio.lifecycle(
    owner.token,
    id,
    'uninstall',
    paused.revision,
  );
  assert.equal(removed.status, 'uninstalled');
  const installed = await studio.lifecycle(
    owner.token,
    id,
    'install',
    removed.revision,
  );
  assert.equal(installed.status, 'disabled');
  const active = await studio.lifecycle(
    owner.token,
    id,
    'enable',
    installed.revision,
  );
  assert.equal(active.status, 'enabled');
  const restored = await studio.get(maker.token, id, approved.id);
  assertPeople(restored, maker, reviewer, owner);
  assert.deepEqual(restored, { ...approved, people: restored.people });
}

export async function verifyEquipment(
  actors: StudioActors,
  supplier: StudioModule,
) {
  const { owner, other, maker, observer } = actors;
  const definition = equipment(actors);
  await expectStatus(
    studio.save(maker.token, { definition, revision: 0 }),
    403,
  );
  const invalid = await studio.save(owner.token, {
    revision: 0,
    definition: {
      ...definition,
      code: 'invalid_approver',
      steps: [{ name: '跨企业审批人', approverId: other.id }],
    },
  });
  await expectStatus(
    studio.lifecycle(owner.token, invalid.id, 'publish', invalid.revision),
    400,
  );
  await expectStatus(studio.list(maker.token, invalid.id), 404);
  const module = await publish(owner.token, definition);
  const { id, version } = module;
  const create = (token: string, values: StudioValues) =>
    studio.create(token, id, { values, version });
  await expectStatus(studio.list(other.token, id), 404);
  await expectStatus(studio.versions(other.token, id), 404);
  await expectStatus(
    studio.lifecycle(other.token, id, 'disable', module.revision),
    404,
  );
  await expectStatus(create(observer.token, high), 403);
  await expectStatus(create(maker.token, { ...low, cost: -1 }), 400);
  await expectStatus(create(maker.token, { ...low, state: 'unknown' }), 400);
  const one = await create(maker.token, high);
  assert.equal(one.createdBy, maker.id);
  await expectStatus(create(maker.token, high), 400);
  const two = await create(owner.token, low);
  const visible = await studio.get(observer.token, id, one.id);
  assert.equal(visible.id, one.id);
  assertPeople(visible, maker);
  const both = await studio.list(observer.token, id);
  assert.equal(both.items.length, 2);
  for (const row of both.items) {
    assertPeople(row, row.id === one.id ? maker : owner);
  }
  await expectStatus(
    studio.exportSheet(observer.token, id, { format: 'xlsx', query: {} }),
    403,
  );
  await expectStatus(studio.get(other.token, id, one.id), 404);
  await revisionRace(maker.token, module);
  const page = await studio.list(maker.token, id, { page: 1, pageSize: 1 });
  assert.equal(page.total, 2);
  assert.equal(page.items.length, 1);
  const matches = await studio.list(maker.token, id, {
    search: 'A001',
    field: 'state',
    value: '在用',
    status: 'draft',
  });
  assert.deepEqual(
    matches.items.map((row) => row.id),
    [one.id],
  );
  const upgraded = await upgrade(actors, module, one);
  await ownScope(actors, id, one, two);
  const approved = await approvals(actors, upgraded, one, two);
  await lifecycle(actors, upgraded, supplier, approved);
  return { id, marker: high.notes };
}
