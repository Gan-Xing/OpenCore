import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { createSupplyClient } from '@opencore/sdk';
import { findModuleByCode } from '@opencore/module-registry';

const load = (file: string) => readFileSync(file, 'utf8');
const schema = load('prisma/schema.prisma');
const sql = load(
  'prisma/migrations/20261225200000_business_supply/migration.sql',
);
const models: Record<string, string[]> = {
  BusinessSupplier: [],
  BusinessWarehouse: [],
  BusinessOrder: ['warehouseId', 'supplierId', 'contractId', 'demandId'],
  BusinessOrderLine: ['orderId', 'productId'],
  BusinessOrderEvent: ['orderId'],
  BusinessStock: ['warehouseId', 'productId'],
  BusinessMovement: ['stockId', 'eventId', 'lineId'],
};
function checkKeys(model: string, keys: string[]) {
  const body = schema.match(
    new RegExp('^model ' + model + '\\s*\\{([^}]+)\\}', 'm'),
  )?.[1];
  assert.ok(body, model);
  if (model !== 'CollaborationApprovalLite') {
    assert.match(
      body,
      /^\s*tenantId\s+String\s*$/m,
      model + ' must explicitly require the company',
    );
    assert.match(
      body,
      /tenant\s+Tenant\s+@relation\(fields: \[tenantId\], references: \[id\]/,
      model + ' tenant relation',
    );
    for (const match of body.matchAll(/@@unique\(\[([^\]]+)\]/g))
      assert.ok(match[1].startsWith('tenantId, '), model + ' unique scope');
  }
  for (const key of keys) {
    assert.ok(
      body.includes(
        'fields: [tenantId, ' + key + '], references: [tenantId, id]',
      ),
      model + ' relation ' + key,
    );
    assert.ok(
      sql.includes(
        'ALTER TABLE "' +
          model +
          '" ADD CONSTRAINT "' +
          model +
          '_tenantId_' +
          key +
          '_fkey" FOREIGN KEY ("tenantId", "' +
          key +
          '")',
      ),
      model + ' migration ' + key,
    );
  }
}
for (const [model, keys] of Object.entries(models)) checkKeys(model, keys);
checkKeys('CollaborationApprovalLite', ['supplyOrderId']);
for (const constraint of [
  'BusinessOrder_active_contract',
  'BusinessOrder_active_request',
  'BusinessStock_nonnegative',
  'BusinessOrderLine_quantities',
  'BusinessMovement_balanced',
  'CollaborationApprovalLite_supply_binding',
  'BusinessOrderEvent_tenantId_commandKey_key',
  'BusinessOrderEvent_tenantId_reference_key',
]) {
  assert.ok(sql.includes('"' + constraint + '"'), 'Missing ' + constraint);
}
const definition = findModuleByCode('business.supply');
assert.ok(definition?.enabledByDefault);
assert.equal(definition.permissions.length, 18);
assert.equal(definition.menus.length, 4);
const catalog = load(
  'prisma/migrations/20261225210000_business_supply_catalog/migration.sql',
);
for (const permission of definition.permissions) {
  assert.ok(
    catalog.includes("('" + permission.code + "', '" + permission.title + "')"),
    'Missing upgrade grant: ' + permission.code,
  );
}
for (const menu of definition.menus) {
  const area = menu.path.split('/').at(-1);
  assert.ok(
    catalog.includes(
      "('" + area + "', '" + menu.title + "', " + menu.order + ')',
    ),
    'Missing upgrade menu: ' + menu.key,
  );
  assert.ok(
    load('apps/admin/config/routes.ts').includes(
      "component: './" + menu.component + "'",
    ),
    'Incorrect menu component: ' + menu.key,
  );
}
const service = load('apps/api/src/modules/business/supply/supply.service.ts');
for (const marker of [
  "ctx.accessMode === 'platform-visit'",
  'await lockBusinessWrites(tx, tenantId)',
  "requireModule(s, 'business.supply')",
  "if (!has(s, area, 'read')) denied()",
  'await tx.tenantMembership.findFirst(',
]) {
  assert.ok(service.includes(marker), 'Supply membership check: ' + marker);
}

type Operation = {
  operationId: string;
  tags: string[];
  security: { bearer?: string[] }[];
  responses: Record<string, unknown>;
};
const doc = JSON.parse(
  load('packages/contracts/openapi/opencore-api.json'),
) as {
  paths: Record<string, Record<string, Operation>>;
  components: {
    schemas: Record<string, { properties?: Record<string, unknown> }>;
  };
};
for (const [name, dto] of Object.entries(doc.components.schemas)) {
  if (!name.startsWith('Supply')) continue;
  const properties = Object.keys(dto.properties ?? {});
  for (const field of ['tenantId', 'actorId', 'creatorId', 'requesterId'])
    assert.ok(!properties.includes(field), name + ' must not expose ' + field);
}
async function checkCalls() {
  const calls: Array<{ url: string; method: string; token?: string }> = [];
  const client = createSupplyClient(async (url, opts) => {
    calls.push({ url, method: opts?.method ?? 'GET', token: opts?.token });
    return {} as never;
  });
  const names = new Set(Object.keys(client));
  for (const [path, methods] of Object.entries(doc.paths)) {
    if (!path.startsWith('/api/business/supply/')) continue;
    for (const [method, op] of Object.entries(methods)) {
      assert.deepEqual(op.tags, ['Business Supply'], path);
      assert.ok(
        op.security.some((item) => item.bearer),
        path + ' requires login',
      );
      assert.ok(op.responses['200'], path + ' requires a typed response');
      const name = op.operationId.replace(/^SupplyController_/, '');
      assert.ok(
        names.delete(name),
        'Missing or duplicate client operation ' + op.operationId,
      );
      const input = path.includes('{id}')
        ? ['session', 'order/1', {}]
        : ['session', {}];
      await Reflect.apply(
        client[name as keyof typeof client],
        undefined,
        input,
      );
      assert.deepEqual(
        calls.splice(0),
        [
          {
            url: path.slice(4).replace('{id}', 'order%2F1'),
            method: method.toUpperCase(),
            token: 'session',
          },
        ],
        op.operationId,
      );
    }
  }
  assert.deepEqual([...names], []);
  assert.equal(Object.keys(client).length, 31);
  console.log(
    'Supply guard passed for seven tenant tables, approval bindings, 18 permissions and 31 authenticated SDK operations.',
  );
}
void checkCalls().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
