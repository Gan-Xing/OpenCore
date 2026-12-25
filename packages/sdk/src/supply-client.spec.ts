import { createSupplyClient } from './index';
import type { SdkRequest } from './rbac-client';

function setup() {
  const calls: Parameters<SdkRequest>[] = [];
  const request: SdkRequest = async (...args) => {
    calls.push(args);
    return {} as never;
  };
  return { calls, client: createSupplyClient(request) };
}
const token = 'employee';
const post = (path: string, body: unknown) => [
  '/business/supply/' + path,
  { method: 'POST', body, token },
];

describe('Business Supply SDK', () => {
  it('retains the exact user-selected filters on all eight list and export pairs', async () => {
    const { client, calls } = setup();
    const filter = { page: 2, pageSize: 10, search: 'AX-100' };
    for (const [suffix, resource] of [
      ['Purchases', 'purchases'],
      ['Sales', 'sales'],
      ['Payables', 'payables'],
      ['Tasks', 'tasks'],
      ['Suppliers', 'suppliers'],
      ['Warehouses', 'warehouses'],
      ['Stocks', 'stocks'],
      ['Movements', 'movements'],
    ] as const) {
      await client[`list${suffix}`](token, filter);
      await client[`export${suffix}`](token, filter);
      expect(calls.splice(0)).toEqual([
        post(resource + '/search', filter),
        post(resource + '/export', filter),
      ]);
    }
    await client.listTasks(token);
    expect(calls).toEqual([post('tasks/search', {})]);
  });
  it('uses separate authorized catalogs and encodes CRM references', async () => {
    const { client, calls } = setup();
    await client.purchaseOptions(token, { resource: 'reviewer' });
    await client.saleOptions(token, { resource: 'contract' });
    await client.inventoryOptions(token, { resource: 'product' });
    await client.contract(token, 'a/b# c');
    const entry = { code: 'CODE', name: 'Location', enabled: true };
    await client.saveWarehouse(token, entry);
    await client.saveSupplier(token, entry);
    expect(calls).toEqual([
      post('purchases/options', { resource: 'reviewer' }),
      post('sales/options', { resource: 'contract' }),
      post('inventory/options', { resource: 'product' }),
      ['/business/supply/contracts/a%2Fb%23%20c', { token }],
      post('warehouses/save', entry),
      post('suppliers/save', entry),
    ]);
  });
  it('keeps the original idempotency key, revision and decimal strings through every command', async () => {
    const { client, calls } = setup();
    const id = 'doc/01#';
    const commandKey = 'request-123456';
    const product = { productId: 'ax', quantity: '0.10' };
    const source = { commandKey, warehouseId: 'wh', dueDate: '2027-02-05' };
    const buy = {
      ...source,
      note: 'request',
      supplierId: 's1',
      reviewerId: 'r',
      lines: [{ ...product, unitPrice: '1.25' }],
    };
    const sale = { ...source, contractId: 'contract', lines: [product] };
    const step = {
      commandKey,
      revision: 2,
      action: 'cancel' as const,
      note: 'Duplicate',
    };
    const receipt = {
      commandKey,
      revision: 2,
      action: 'receive' as const,
      lines: [product],
    };
    const shipment = { ...receipt, action: 'ship' as const };
    const payment = {
      commandKey,
      revision: 12,
      action: 'pay' as const,
      reference: 'R-001',
      amount: '0.13',
    };
    const adjustment = {
      ...product,
      warehouseId: 'wh',
      commandKey,
      revision: 4,
      action: 'count' as const,
      note: 'count',
    };
    await client.createPurchase(token, buy);
    await client.createSale(token, sale);
    await client.transitionPurchase(token, id, step);
    await client.withdrawPurchase(token, id, step);
    await client.transitionSale(token, id, step);
    await client.receive(token, id, receipt);
    await client.ship(token, id, shipment);
    await client.adjust(token, adjustment);
    await client.settle(token, id, payment);
    expect(calls).toEqual([
      post('purchases', buy),
      post('sales', sale),
      post('purchases/doc%2F01%23/transition', step),
      post('purchases/doc%2F01%23/withdraw', step),
      post('sales/doc%2F01%23/transition', step),
      post('inventory/doc%2F01%23/receipts', receipt),
      post('inventory/doc%2F01%23/shipments', shipment),
      post('inventory/adjustments', adjustment),
      post('payables/doc%2F01%23/settlements', payment),
    ]);
    expect(Object.keys(client)).toHaveLength(31);
  });
});
