import { strict as assert } from 'node:assert';
import { setTimeout as delay } from 'node:timers/promises';
import {
  studioTemplateRef,
  type StudioModule,
  type StudioDefinition,
  type StudioTemplateFile,
  type StudioTemplateItem,
  type StudioInstallTemplate,
  type StudioRecord,
  type StudioValues,
} from '@opencore/sdk';
import { HttpStatusError } from './runtime';
import {
  expectStatus,
  studio,
  smoke,
  type StudioActor,
} from './studio-fixture';
import {
  withTemplateActors,
  equipmentValues,
  supplierValues,
  purchaseValues,
  type TemplateActors,
} from './template-fixture';

const publish = async (
  owner: StudioActor,
  module: StudioModule,
  definition: StudioDefinition,
) => {
  const draft = await studio.save(owner.token, {
    revision: module.revision,
    definition,
  });
  return studio.lifecycle(owner.token, draft.id, 'publish', draft.revision);
};

async function submit(
  user: StudioActor,
  m: StudioModule,
  values: StudioValues,
) {
  const row = await studio.create(user.token, m.id, {
    version: m.version,
    values,
  });
  return studio.transition(user.token, m.id, row.id, {
    revision: row.revision,
    action: 'submit',
  });
}
const approve = (user: StudioActor, row: StudioRecord) =>
  studio.transition(user.token, row.moduleId, row.id, {
    revision: row.revision,
    action: 'approve',
    comment: 'Reviewed',
  });

function installBody(
  item: StudioTemplateItem,
  reviewer: StudioActor,
  company: 'a' | 'b',
): StudioInstallTemplate {
  const { code, name, scope, steps } = item.template.definition;
  const [writer, reader] =
    company === 'a' ? ['maker', 'reviewer'] : ['buyer', 'lead'];
  return {
    ref: studioTemplateRef(item),
    code,
    name,
    scope,
    bindings: {
      readRoles: [writer, reader],
      writeRoles: [writer],
      approverIds: steps.map(() => reviewer.id),
      dependencies: [],
    },
  };
}

async function verifyAccess(a: TemplateActors, item: StudioTemplateItem) {
  const { owner, maker, observer, reviewer, other, lead } = a;
  const input = installBody(item, reviewer, 'a');
  const token = owner.token;
  await Promise.all(
    [
      studio.templates(maker.token),
      studio.installTemplate(maker.token, input),
      studio.exportTemplate(maker.token, input.ref),
      studio.importTemplate(maker.token, item.template),
    ].map((operation) => expectStatus(operation, 403)),
  );
  const catalog = await studio.catalog(token);
  assert.ok(catalog.approvers?.some((p) => p.id === reviewer.id));
  assert.ok(
    !catalog.approvers?.some((p) => p.id === maker.id || p.id === lead.id),
  );
  assert.equal((await studio.catalog(maker.token)).approvers, undefined);
  for (const patch of [
    { readRoles: [] },
    { writeRoles: [] },
    { writeRoles: ['reviewer'] },
    { approverIds: [other.id] },
    { approverIds: [lead.id] },
    { approverIds: [maker.id] },
    { readRoles: ['maker'] },
    { readRoles: ['maker', 'reviewer', 'foreign'] },
    { approverIds: [] },
    { dependencies: ['missing'] },
  ]) {
    await expectStatus(
      studio.installTemplate(token, {
        ...input,
        bindings: { ...input.bindings, ...patch },
      }),
      400,
    );
  }
  assert.deepEqual(
    (await studio.catalog(token)).modules,
    [],
    'invalid installs leave no partial drafts',
  );
  const race = await Promise.allSettled([
    studio.installTemplate(token, input),
    studio.installTemplate(token, input),
  ]);
  const winner = race.find((r) => r.status === 'fulfilled');
  const loser = race.find((r) => r.status === 'rejected');
  assert.ok(
    winner &&
      loser &&
      loser.reason instanceof HttpStatusError &&
      loser.reason.status === 400,
  );
  const m = winner.value;
  assert.equal(m.version, 1);
  assert.equal(m.status, 'enabled');
  assert.deepEqual(
    (await studio.versions(token, m.id)).map((v) => v.template),
    [input.ref],
  );
  assert.deepEqual(await studio.navigation(maker.token), [
    { code: m.code, name: m.definition.name },
  ]);
  assert.deepEqual(await studio.navigation(observer.token), []);
  assert.deepEqual(await studio.navigation(other.token), []);
  assert.equal(
    (await studio.catalog(maker.token)).modules[0].template,
    undefined,
  );
  await expectStatus(studio.list(observer.token, m.id), 404);
  await expectStatus(studio.list(other.token, m.id), 404);
  await expectStatus(
    studio.publishTemplate(other.token, m.id, {
      code: 'assets',
      revision: m.revision,
      previousVersion: 0,
    }),
    404,
  );
  await expectStatus(
    studio.publishTemplate(maker.token, m.id, {
      code: 'assets',
      revision: m.revision,
      previousVersion: 0,
    }),
    403,
  );
  const pending = await submit(maker, m, equipmentValues);
  assert.equal(pending.status, 'pending');
  await expectStatus(approve(lead, pending), 404);
  const approved = await approve(reviewer, pending);
  assert.equal(approved.status, 'approved');
  assert.equal(approved.history.length, 2);
  return {
    module: m,
    approved: await studio.get(owner.token, m.id, approved.id),
  };
}

async function verifyBuiltins(
  a: TemplateActors,
  supplier: StudioTemplateItem,
  purchase: StudioTemplateItem,
) {
  const { owner, maker, reviewer, other } = a;
  const directory = await studio.installTemplate(
    owner.token,
    installBody(supplier, reviewer, 'a'),
  );
  assert.equal(
    (await approve(reviewer, await submit(maker, directory, supplierValues)))
      .status,
    'approved',
  );
  await expectStatus(
    studio.create(maker.token, directory.id, {
      version: directory.version,
      values: supplierValues,
    }),
    400,
  );
  const xlsx = await studio.exportSheet(maker.token, directory.id, {
    query: {},
    format: 'xlsx',
  });
  const target = await studio.installTemplate(
    other.token,
    installBody(supplier, a.lead, 'b'),
  );
  const roundTrip = (commit: boolean) =>
    studio.importSheet(a.buyer.token, target.id, {
      version: target.version,
      contentBase64: xlsx.contentBase64,
      commit,
    });
  assert.deepEqual((await roundTrip(false)).preview, [supplierValues]);
  assert.equal((await studio.list(other.token, target.id)).total, 0);
  assert.equal((await roundTrip(true)).inserted, 1);
  assert.equal(
    (await studio.list(other.token, target.id)).items[0].status,
    'draft',
  );
  const body = installBody(purchase, reviewer, 'a');
  body.bindings.approverIds[1] = owner.id;
  const module = await studio.installTemplate(owner.token, body);
  const high = await submit(maker, module, purchaseValues);
  const low = await submit(maker, module, {
    ...purchaseValues,
    number: 'REQ-101',
    amount: 9999.99,
  });
  assert.equal(low.steps.length, 1);
  assert.equal(high.steps.length, 2);
  await expectStatus(approve(owner, high), 403);
  assert.equal((await approve(reviewer, low)).status, 'approved');
  const second = await approve(reviewer, high);
  assert.equal(second.status, 'pending');
  assert.equal((await studio.list(reviewer.token, module.id)).total, 0);
  assert.equal((await approve(owner, second)).status, 'approved');
  const result = await studio.report(maker.token, module.id, {
    query: {},
    report: module.definition.reports[0],
  });
  assert.equal(result.count, 2);
  assert.equal(result.sum, 19999.99);
  await expectStatus(
    studio.report(other.token, module.id, {
      query: {},
      report: module.definition.reports[0],
    }),
    404,
  );
}

async function checkAudit(a: TemplateActors, m: StudioModule) {
  const system = smoke.clients.system;
  for (let n = 0; n < 20; n++) {
    const logs = await system.listAuditLogs(a.other.token, {
      resource: 'tool.studio',
      actorUsername: a.other.username,
      pageSize: 100,
    });
    const upgrade = logs.items.find(
      (l) =>
        l.action === 'upgradeTemplate' &&
        l.resourceId === m.id &&
        l.statusCode === 200,
    );
    if (upgrade) {
      for (const action of [
        'installTemplate',
        'importTemplate',
        'exportTemplate',
        'upgradeTemplate',
      ]) {
        const log = logs.items.find(
          (l) => l.action === action && l.statusCode === 200,
        );
        assert.ok(log);
        const detail = await system.getAuditLog(a.other.token, log.id);
        assert.equal((detail.metadata as { body: unknown }).body, '[REDACTED]');
        assert.ok(!JSON.stringify(detail).includes(a.lead.id));
        await expectStatus(system.getAuditLog(a.owner.token, log.id), 404);
      }
      return;
    }
    await delay(100);
  }
  throw Error('Missing template operation logs');
}

async function verifyTransfer(
  a: TemplateActors,
  source: StudioModule,
  original: StudioRecord,
) {
  const { owner, other, lead, buyer, reviewer } = a;
  const make = (module: StudioModule, previousVersion: number) =>
    studio.publishTemplate(owner.token, module.id, {
      code: 'factory_assets',
      revision: module.revision,
      previousVersion,
    });
  const first = await make(source, 0);
  await expectStatus(make(source, 0), 409);
  const ref = studioTemplateRef(first);
  await expectStatus(studio.exportTemplate(other.token, ref), 404);
  await expectStatus(
    studio.installTemplate(other.token, installBody(first, lead, 'b')),
    404,
  );
  const portable = await studio.exportTemplate(owner.token, ref);
  const raw = JSON.stringify(portable);
  for (const marker of [
    owner.id,
    reviewer.id,
    original.id,
    'readRoles',
    'maker',
    'approverId',
    equipmentValues.notes,
  ]) {
    assert.ok(
      !raw.includes(marker),
      'Customer identity or record appeared in file',
    );
  }
  const incoming = (extra: Record<string, unknown>) =>
    studio.importTemplate(other.token, {
      ...portable,
      ...extra,
    } as StudioTemplateFile);
  await expectStatus(incoming({ records: [original] }), 400);
  await expectStatus(incoming({ definition: source.definition }), 400);
  await expectStatus(incoming({ format: 'legacy' }), 400);
  assert.deepEqual(
    (await studio.templates(other.token)).map((i) => i.source),
    ['builtin', 'builtin', 'builtin'],
  );
  const imported = await incoming({});
  await expectStatus(incoming({}), 400);
  const body = installBody(imported, lead, 'b');
  body.code = source.code;
  body.name = '乙公司设备';
  body.scope = 'own';
  await expectStatus(
    studio.installTemplate(other.token, {
      ...body,
      bindings: { ...body.bindings, approverIds: [reviewer.id] },
    }),
    400,
  );
  const installed = await studio.installTemplate(other.token, body);
  assert.notEqual(installed.id, source.id);
  assert.equal((await studio.list(other.token, installed.id)).total, 0);
  assert.equal(installed.definition.steps[0].approverId, lead.id);
  await expectStatus(studio.get(other.token, installed.id, original.id), 404);
  await expectStatus(studio.get(owner.token, installed.id, original.id), 404);
  const local = await publish(other, installed, {
    ...installed.definition,
    fields: [
      ...installed.definition.fields,
      { key: 'line', kind: 'text', label: '本厂产线' },
    ],
  });
  const row = await submit(buyer, local, {
    ...equipmentValues,
    name: '乙公司设备记录',
    line: '乙厂三号线',
  });
  assert.equal(row.steps[0].approverId, lead.id);
  const changed = await publish(owner, source, {
    ...source.definition,
    fields: [
      ...source.definition.fields,
      { key: 'inspection', label: '巡检日期', kind: 'date' },
    ],
  });
  const v2 = await make(changed, 1);
  assert.equal(v2.template.version, 2);
  assert.equal(
    (await studio.templates(other.token)).find((t) => t.source === 'company')
      ?.template.version,
    1,
  );
  await studio.importTemplate(
    other.token,
    await studio.exportTemplate(owner.token, studioTemplateRef(v2)),
  );
  const listing = (await studio.templates(other.token)).find(
    (t) => t.source === 'company',
  );
  assert.deepEqual(listing?.versions, [2, 1]);
  assert.deepEqual(await studio.exportTemplate(other.token, ref), portable);
  await expectStatus(
    studio.installTemplate(other.token, { ...body, code: 'stale' }),
    409,
  );
  const upgrade = {
    revision: local.revision,
    ref: studioTemplateRef(v2),
    approverIds: [lead.id],
    dependencies: [],
  };
  await expectStatus(
    studio.upgradeTemplate(buyer.token, local.id, upgrade),
    403,
  );
  await expectStatus(
    studio.upgradeTemplate(owner.token, local.id, upgrade),
    404,
  );
  await expectStatus(
    studio.upgradeTemplate(other.token, local.id, {
      ...upgrade,
      ref: { source: 'builtin', code: 'equipment', version: 1 },
    }),
    400,
  );
  await expectStatus(
    studio.upgradeTemplate(other.token, local.id, {
      ...upgrade,
      approverIds: [reviewer.id],
    }),
    400,
  );
  const upgraded = await studio.upgradeTemplate(other.token, local.id, upgrade);
  await expectStatus(
    studio.upgradeTemplate(other.token, local.id, upgrade),
    409,
  );
  assert.equal(upgraded.definition.name, body.name);
  assert.equal(upgraded.definition.scope, 'own');
  assert.deepEqual(upgraded.definition.readRoles, body.bindings.readRoles);
  assert.deepEqual(
    upgraded.definition.fields.slice(-2).map((f) => f.key),
    ['line', 'inspection'],
  );
  const approved = await approve(lead, row);
  assert.equal(approved.status, 'approved');
  assert.equal(approved.version, local.version);
  assert.equal(approved.values.line, '乙厂三号线');
  assert.equal(approved.history.length, 2);
  const history = await studio.versions(other.token, local.id);
  assert.deepEqual(
    history.map((v) => v.template?.version),
    [2, undefined, 1],
  );

  // An edition that invalidates populated fields cannot alter the installation.
  const broken: StudioTemplateFile = {
    ...v2.template,
    version: 3,
    definition: {
      ...v2.template.definition,
      fields: v2.template.definition.fields.filter((f) => f.key !== 'serial'),
    },
  };
  const v3 = await studio.importTemplate(other.token, broken);
  const request = {
    ...upgrade,
    revision: upgraded.revision,
    ref: studioTemplateRef(v3),
  };
  await expectStatus(
    studio.upgradeTemplate(other.token, local.id, request),
    400,
  );
  assert.deepEqual(await studio.versions(other.token, local.id), history);
  assert.deepEqual(
    (await studio.catalog(other.token)).modules.find((m) => m.id === local.id),
    upgraded,
  );
  assert.deepEqual(
    (await studio.get(other.token, local.id, row.id)).values,
    approved.values,
  );
  let current = upgraded;
  for (const action of ['disable', 'uninstall', 'install', 'enable'] as const) {
    current = await studio.lifecycle(
      other.token,
      current.id,
      action,
      current.revision,
    );
    const visible = (await studio.navigation(buyer.token)).some(
      (m) => m.code === current.code,
    );
    assert.equal(visible, action === 'enable');
    if (!visible)
      await expectStatus(studio.get(buyer.token, current.id, row.id), 404);
  }
  assert.deepEqual(
    (await studio.get(other.token, current.id, row.id)).history,
    approved.history,
  );
  const draft = await studio.save(other.token, {
    revision: current.revision,
    definition: { ...current.definition, name: 'Local draft' },
  });
  await expectStatus(
    studio.upgradeTemplate(other.token, current.id, {
      ...request,
      revision: draft.revision,
    }),
    400,
  );
  assert.equal(
    (await studio.catalog(other.token)).modules.find((m) => m.id === current.id)
      ?.draft?.name,
    'Local draft',
  );
  assert.deepEqual(
    await studio.get(owner.token, source.id, original.id),
    original,
  );
  await checkAudit(a, upgraded);
}

async function verifyMappings(a: TemplateActors, item: StudioTemplateItem) {
  const { token } = a.owner;
  const base = item.template;
  // The file size check counts UTF-8 bytes, including repeated multi-byte options.
  const oversized = {
    ...base,
    definition: {
      ...base.definition,
      code: 'large_file',
      steps: [],
      reports: [],
      fields: Array.from({ length: 40 }, (_, i) => ({
        key: 'field_' + i,
        kind: 'select' as const,
        label: 'Column ' + i,
        options: Array.from({ length: 100 }, (_, n) => '站'.repeat(96) + n),
      })),
    },
  };
  assert.ok(Buffer.byteLength(JSON.stringify(oversized)) > 1024 * 1024);
  await expectStatus(studio.importTemplate(token, oversized), 400);
  assert.ok(
    !(await studio.templates(token)).some(
      (entry) => entry.template.definition.code === 'large_file',
    ),
  );
  const dependent = await studio.importTemplate(token, {
    ...base,
    definition: {
      ...base.definition,
      code: 'linked_assets',
      dependencies: ['list_at_source'],
    },
  });
  const input = installBody(dependent, a.reviewer, 'a');
  input.code = 'linked_assets_local';
  for (const dependencies of [[], ['missing'], [input.code]]) {
    await expectStatus(
      studio.installTemplate(token, {
        ...input,
        bindings: { ...input.bindings, dependencies },
      }),
      400,
    );
  }
  input.bindings.dependencies = ['supplier'];
  const first = await studio.installTemplate(token, input);
  const second = await studio.installTemplate(token, {
    ...input,
    code: 'second_location',
  });
  assert.notEqual(first.id, second.id);
  assert.deepEqual(first.definition.dependencies, ['supplier']);
  await submit(a.maker, first, equipmentValues);
  assert.equal((await studio.list(token, second.id)).total, 0);
  const supplier = (await studio.catalog(token)).modules.find(
    (m) => m.code === 'supplier',
  );
  assert.ok(supplier);
  await expectStatus(
    studio.lifecycle(token, supplier.id, 'disable', supplier.revision),
    400,
  );
  const disabled = await studio.lifecycle(
    token,
    second.id,
    'disable',
    second.revision,
  );
  const next = await studio.importTemplate(token, {
    ...dependent.template,
    version: 2,
    definition: {
      ...dependent.template.definition,
      description: 'New description',
    },
  });
  const upgrade = {
    revision: disabled.revision,
    ref: studioTemplateRef(next),
    approverIds: input.bindings.approverIds,
    dependencies: input.bindings.dependencies,
  };
  await expectStatus(
    studio.upgradeTemplate(token, disabled.id, {
      ...upgrade,
      dependencies: ['missing'],
    }),
    400,
  );
  const upgraded = await studio.upgradeTemplate(token, disabled.id, upgrade);
  assert.equal(upgraded.status, 'disabled');
  assert.equal(upgraded.definition.description, 'New description');
  assert.deepEqual(upgraded.definition.dependencies, ['supplier']);
  const visible = await studio.navigation(a.maker.token);
  assert.ok(visible.some((m) => m.code === first.code));
  assert.ok(!visible.some((m) => m.code === second.code));
  assert.equal((await studio.versions(token, first.id)).length, 1);
  assert.equal((await studio.list(token, first.id)).items[0].status, 'pending');
}

async function main() {
  await withTemplateActors(async (a) => {
    const items = await studio.templates(a.owner.token);
    assert.deepEqual(
      items.map((t) => t.template.definition.code),
      ['equipment', 'supplier', 'purchase_request'],
    );
    console.log('==> templates.access-atomic-install');
    const { module, approved } = await verifyAccess(a, items[0]);
    console.log('==> templates.supplier-xlsx-and-conditional-purchase');
    await verifyBuiltins(a, items[1], items[2]);
    console.log('==> templates.cross-company-transfer-and-safe-upgrade');
    await verifyTransfer(a, module, approved);
    console.log('==> templates.size-dependencies-and-independent-copies');
    await verifyMappings(a, items[0]);
    console.log(
      'Template API passed: two companies, seven users, three built-ins, permissions, duplicate installs, private editions, spreadsheet, money threshold, scoped reports, merge, rollback, recovery, redacted logs.',
    );
  });
}
void main().catch((error) => {
  console.error(
    error instanceof HttpStatusError ? error.message.split(': ')[0] : error,
  );
  process.exitCode = 1;
});
