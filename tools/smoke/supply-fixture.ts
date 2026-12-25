import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { createSupplyClient } from '@opencore/sdk';
import { withTestCompanies, smoke, type StudioActor } from './studio-fixture';

export const supply = createSupplyClient(smoke.apiRequest);
export const key = () => randomUUID();
export type SupplyActors = Record<
  | 'owner'
  | 'other'
  | 'sales'
  | 'buyer'
  | 'lead'
  | 'finance'
  | 'warehouse'
  | 'observer'
  | 'purchasing',
  StudioActor
>;
export const date = '2028-09-10';

function codes(resource: string, ...actions: string[]) {
  return actions.map((action) => 'business:' + resource + ':' + action);
}
const procurement = codes('procurement', 'read');
const oa = [
  'tool:studio:read',
  'tool:studio:assign',
  'collaboration:approval-lite:read',
  'collaboration:approval-lite:update',
];
export function withSupplyActors(
  run: (a: SupplyActors, password: string) => Promise<void>,
) {
  assert.equal(process.env.OPENCORE_SUPPLY_DISPOSABLE, 'true');
  return withTestCompanies(async ({ owner, other, password, employee }) => {
    const sales = await employee(owner, 'sales-ops', [
      ...codes('fulfillment', 'read', 'create', 'manage', 'export'),
      ...codes('commerce', 'read', 'create', 'update'),
      ...codes('core', 'read', 'create'),
    ]);
    const buyer = await employee(owner, 'buyer', [
      ...procurement,
      ...codes('procurement', 'create'),
      ...codes('inventory', 'read'),
      'collaboration:approval-lite:read',
      'collaboration:approval-lite:create',
      'tool:studio:read',
    ]);
    const lead = await employee(owner, 'lead', [
      ...procurement,
      ...codes('procurement', 'assign'),
      ...oa,
    ]);
    const finance = await employee(owner, 'finance', [
      ...procurement,
      ...codes('payables', 'read', 'assign', 'update', 'export'),
      ...oa,
    ]);
    const warehouse = await employee(owner, 'warehouse', [
      ...codes('inventory', 'read', 'create', 'update', 'manage', 'export'),
    ]);
    const purchasing = await employee(owner, 'purchasing', [
      ...procurement,
      ...codes('procurement', 'manage', 'export'),
    ]);
    const observer = await employee(owner, 'observer', [...procurement]);
    await run(
      {
        owner,
        other,
        sales,
        buyer,
        lead,
        finance,
        warehouse,
        purchasing,
        observer,
      },
      password,
    );
  });
}
export async function saleFixture(a: SupplyActors) {
  const { businessCore, businessCommerce: c } = smoke.clients;
  const { token, username: owner } = a.sales;
  const customer = await businessCore.createCustomer(token, {
    name: '澄海精密制造',
    owner,
    source: 'referral',
  });
  const product = await c.createProduct(token, {
    sku: 'AX-100',
    name: '精密轴承',
    listPrice: '1350',
    unit: '套',
    currency: 'CNY',
  });
  const quote = await c.createQuote(token, {
    customerId: customer.id,
    name: '装配线轴承报价',
    currency: 'CNY',
    owner,
    lines: [
      {
        productId: product.id,
        productName: product.name,
        productSku: product.sku,
        unit: product.unit,
        quantity: '10',
        unitPrice: '1350',
      },
    ],
  });
  await c.submitQuote(token, quote.id, { actor: owner });
  await c.acceptQuote(token, quote.id, { actor: owner });
  const draft = await c.createContract(token, {
    customerId: customer.id,
    quoteId: quote.id,
    name: '轴承供货合同',
    owner,
    currency: 'CNY',
    amount: '13500',
  });
  const contract = await c.activateContract(token, draft.id, { actor: owner });
  return { customer, product, quote, contract };
}
export async function basics(a: SupplyActors) {
  const store = await supply.saveWarehouse(a.warehouse.token, {
    code: 'SH01',
    name: '上海一号仓',
    location: '成品区 A1',
    enabled: true,
  });
  const branch = await supply.saveWarehouse(a.warehouse.token, {
    code: 'HZ02',
    name: '杭州二号仓',
    enabled: true,
  });
  const vendor = await supply.saveSupplier(a.purchasing.token, {
    code: 'SUP001',
    name: '海川工业零件',
    contact: '采购对接',
    phone: '00000000',
    expires: '2032-01-01',
    enabled: true,
  });
  return { ...(await saleFixture(a)), store, branch, vendor };
}
