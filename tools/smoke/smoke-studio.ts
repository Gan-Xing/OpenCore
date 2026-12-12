#!/usr/bin/env node
// Run against an isolated API and its local test DB with OPENCORE_STUDIO_DISPOSABLE=true.
import { strict as assert } from 'node:assert';
import { randomBytes } from 'node:crypto';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { StudioDefinition } from '@opencore/sdk';
import { delay, HttpStatusError } from './runtime';
import {
  expectStatus,
  smoke,
  studio,
  withStudioActors,
  type StudioActors,
} from './studio-fixture';
import { publish, verifyEquipment } from './studio-workflows';

const supplier: StudioDefinition = {
  code: 'supplier',
  name: '供应商台账',
  scope: 'all',
  readRoles: [],
  writeRoles: [],
  dependencies: [],
  reports: [],
  steps: [],
  fields: [
    {
      key: 'number',
      label: '供应商编号',
      kind: 'text',
      unique: true,
      required: true,
    },
    { key: 'name', label: '企业名称', kind: 'text', required: true },
    { key: 'tier', label: '等级', kind: 'select', options: ['普通', '优先'] },
    { key: 'since', label: '首次合作', kind: 'date' },
    { key: 'rating', label: '得分', kind: 'number', min: 0, max: 100 },
    { key: 'preferred', label: '优先', kind: 'boolean' },
  ],
};

async function verifyExchange({ owner, other, maker, observer }: StudioActors) {
  const a = await publish(owner.token, {
    ...supplier,
    readRoles: ['maker'],
    writeRoles: ['maker'],
  });
  const b = await publish(other.token, supplier);
  assert.notEqual(a.id, b.id);
  const catalog = await studio.catalog(owner.token);
  assert.ok(catalog.people.some((entry) => entry.id === maker.id));
  assert.ok(!catalog.people.some((entry) => entry.id === other.id));
  const staff = await studio.catalog(maker.token);
  assert.deepEqual(staff.people, []);
  assert.deepEqual(staff.roles, []);
  // Equal codes and labels intentionally: tenant scoping must still use the
  // authenticated membership, including in reporting and downloads.
  await expectStatus(studio.list(owner.token, b.id), 404);
  await expectStatus(studio.list(other.token, a.id), 404);
  await expectStatus(studio.list(observer.token, a.id), 404);
  assert.ok(
    !(await studio.catalog(observer.token)).modules.some((m) => m.id === a.id),
  );
  const values = {
    number: '000013',
    name: '少山机电',
    tier: '普通',
    since: '2024-02-29',
    rating: 84.25,
    preferred: false,
  };
  const source = await studio.create(other.token, b.id, {
    version: b.version,
    values,
  });
  await expectStatus(studio.get(owner.token, a.id, source.id), 404);
  await expectStatus(
    studio.exportSheet(owner.token, b.id, { query: {}, format: 'xlsx' }),
    404,
  );
  await expectStatus(
    studio.report(owner.token, b.id, {
      query: {},
      report: { name: '分组', groupBy: 'tier' },
    }),
    404,
  );
  const download = () =>
    studio.exportSheet(other.token, b.id, { query: {}, format: 'xlsx' });
  const template = await studio.exportSheet(other.token, b.id, {
    query: {},
    format: 'xlsx',
    template: true,
  });
  const file = await download();
  assert.match(file.fileName, /\.xlsx$/);
  assert.equal(
    Buffer.from(template.contentBase64, 'base64').toString('ascii', 0, 2),
    'PK',
  );
  assert.notEqual(template.contentBase64, file.contentBase64);
  const upload = (commit: boolean, contentBase64 = file.contentBase64) =>
    studio.importSheet(maker.token, a.id, {
      version: a.version,
      contentBase64,
      commit,
    });
  const preview = await upload(false);
  assert.deepEqual(preview.errors, []);
  assert.equal(preview.inserted, 0);
  assert.equal(preview.valid, 1);
  assert.deepEqual(preview.preview, [values]);
  assert.equal((await studio.list(owner.token, a.id)).total, 0);
  assert.equal((await upload(true)).inserted, 1);
  const duplicate = await upload(false);
  assert.equal(duplicate.errors[0].row, 2);
  assert.ok(duplicate.errors[0].message);
  assert.equal((await upload(true)).inserted, 0);
  await studio.create(other.token, b.id, {
    version: b.version,
    values: { ...values, number: '000014', name: '天朗材料' },
  });
  const mixed = await upload(true, (await download()).contentBase64);
  assert.equal(mixed.inserted, 0);
  assert.equal(mixed.errors.length, 1);
  assert.equal(mixed.valid, 1);
  const result = await studio.list(maker.token, a.id);
  assert.equal(
    result.total,
    1,
    'Invalid imports cannot apply a subset of rows',
  );
  assert.deepEqual(result.items[0].values, values);
  assert.equal(result.items[0].createdBy, maker.id);
  assert.notEqual(result.items[0].id, source.id);
  return { dependency: a, workbook: file.contentBase64 };
}

async function verifyAudit(
  { owner, maker, other }: StudioActors,
  id: string,
  marker: string,
  workbook: string,
) {
  const { system } = smoke.clients;
  const audit = () =>
    system.listAuditLogs(owner.token, {
      resource: 'tool.studio',
      actorUsername: maker.username,
      status: 'success',
      pageSize: 50,
    });
  // The operation interceptor stores events asynchronously.
  for (let i = 0; i < 30; i++) {
    const page = await audit();
    const write = page.items.find(
      (item) =>
        item.path.endsWith('/' + id + '/records') && item.method === 'POST',
    );
    const upload = page.items.find((item) => item.path.endsWith('/import'));
    if (write && upload) {
      assert.equal(write.actorUsername, maker.username);
      const log = await system.getAuditLog(owner.token, write.id);
      assert.ok(log.requestId);
      assert.equal(log.resourceId, id);
      assert.equal(log.action, 'create');
      assert.ok(
        log.metadata &&
          typeof log.metadata === 'object' &&
          'body' in log.metadata &&
          log.metadata.body === '[REDACTED]',
      );
      assert.ok(
        !JSON.stringify(log).includes(marker),
        'Studio values exposed in audit metadata',
      );
      const importLog = await system.getAuditLog(owner.token, upload.id);
      assert.ok(
        importLog.metadata &&
          typeof importLog.metadata === 'object' &&
          'body' in importLog.metadata &&
          importLog.metadata.body === '[REDACTED]',
      );
      assert.ok(
        !JSON.stringify(importLog).includes(workbook.slice(0, 80)),
        'Raw workbook exposed in audit metadata',
      );
      await expectStatus(system.getAuditLog(other.token, write.id), 404);
      return;
    }
    await delay(100);
  }
  assert.fail('Missing record creation or spreadsheet import in tenant audit');
}

// Exercise the route-specific body parser and a second database cursor page
// with a real workbook well above the default 100 KiB JSON limit.
async function verifyBatch({ owner, maker }: StudioActors) {
  const definition: StudioDefinition = {
    ...supplier,
    code: 'batch',
    name: '巡检日志',
    fields: [
      {
        key: 'serial',
        label: '编号',
        kind: 'text',
        required: true,
        unique: true,
      },
      { key: 'notes', label: '记录', kind: 'textarea' },
    ],
    steps: [{ name: '主管确认', approverId: owner.id }],
  };
  const m = await publish(owner.token, definition);
  const file = await studio.exportSheet(owner.token, m.id, {
    query: {},
    format: 'xlsx',
    template: true,
  });
  const book = unzipSync(Buffer.from(file.contentBase64, 'base64'));
  const sheet = 'xl/worksheets/sheet1.xml';
  const xml = Array.from({ length: 105 }, (_, i) => {
    const r = i + 2;
    const cell = (col: string, v: string) =>
      `<c r="${col}${r}" t="inlineStr"><is><t>${v}</t></is></c>`;
    return `<row r="${r}">${cell('A', 'CHECK-' + i)}${cell('B', randomBytes(1024).toString('hex'))}</row>`;
  }).join('');
  book[sheet] = strToU8(
    strFromU8(book[sheet]).replace('</sheetData>', xml + '</sheetData>'),
  );
  const contentBase64 = Buffer.from(zipSync(book)).toString('base64');
  assert.ok(contentBase64.length > 102400);
  const upload = (commit: boolean) =>
    studio.importSheet(maker.token, m.id, {
      commit,
      contentBase64,
      version: m.version,
    });
  assert.equal((await upload(false)).valid, 105);
  assert.equal((await upload(true)).inserted, 105);
  assert.equal((await upload(false)).valid, 0);
  const before = await studio.list(maker.token, m.id, {
    pageSize: 100,
    page: 2,
  });
  assert.equal(before.total, 105);
  assert.equal(before.items.length, 5);
  const row = before.items[0];
  const pending = await studio.transition(maker.token, m.id, row.id, {
    action: 'submit',
    revision: row.revision,
  });
  const draft = await studio.save(owner.token, {
    definition: { ...definition, scope: 'own' },
    revision: m.revision,
  });
  await expectStatus(
    studio.lifecycle(owner.token, m.id, 'publish', draft.revision),
    400,
  );
  await studio.transition(maker.token, m.id, row.id, {
    action: 'withdraw',
    revision: pending.revision,
  });
  const current = await studio.lifecycle(
    owner.token,
    m.id,
    'publish',
    draft.revision,
  );
  assert.equal(current.version, 2);
  const result = await studio.report(maker.token, m.id, {
    query: {},
    report: { name: '巡检', groupBy: 'serial' },
  });
  assert.equal(result.count, 105);
  assert.equal(result.groups.length, 105);
  assert.equal(
    (
      await studio.list(owner.token, m.id, {
        field: 'serial',
        value: 'CHECK-104',
      })
    ).total,
    1,
  );
}

async function main() {
  await withStudioActors(async (actors) => {
    const { dependency, workbook } = await verifyExchange(actors);
    const { id, marker } = await verifyEquipment(actors, dependency);
    await verifyAudit(actors, id, marker, workbook);
    await verifyBatch(actors);
  });
  console.log(
    JSON.stringify({
      status: 'pass',
      baseUrl: smoke.baseUrl,
      checks: [
        'studio.tenants.identical-code',
        'studio.module.role-read-write',
        'studio.draft-publish',
        'studio.schema.lossless-upgrade',
        'studio.schema.stale',
        'studio.records.crud',
        'studio.records.revision-race',
        'studio.records.scope-own',
        'studio.records.people-minimization',
        'studio.approval.conditional-steps',
        'studio.approval.assignment',
        'studio.approval.return-resubmit',
        'studio.approval.reject-withdraw',
        'studio.reports.summary',
        'studio.export.scoped-csv',
        'studio.xlsx.template',
        'studio.xlsx.large-upload-pagination',
        'studio.approval.pending-policy-lock',
        'studio.xlsx.preview-roundtrip',
        'studio.xlsx.atomic-duplicates',
        'studio.module.dependencies',
        'studio.module.uninstall-reinstall',
        'studio.audit.redaction',
        'studio.role.revocation',
      ],
    }),
  );
}
main().catch((error: unknown) => {
  // Do not print response bodies, tokens, private configuration, or file contents.
  if (error instanceof HttpStatusError)
    console.error(error.message.split(': ')[0]);
  else
    console.error(error instanceof Error ? error.stack : 'Studio smoke failed');
  process.exitCode = 1;
});
