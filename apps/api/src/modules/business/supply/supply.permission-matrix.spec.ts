import 'reflect-metadata';
import { REQUIRED_PERMISSIONS_KEY } from '../../core/rbac/permissions.decorator';
import { SupplyController } from './supply.controller';

describe('Supply controller permissions', () => {
  const expected: Record<
    Exclude<keyof SupplyController, 'service'>,
    string[]
  > = {
    listPurchases: ['business:procurement:read'],
    exportPurchases: [
      'business:procurement:read',
      'business:procurement:export',
    ],
    listSales: ['business:fulfillment:read'],
    exportSales: ['business:fulfillment:read', 'business:fulfillment:export'],
    listTasks: ['business:inventory:read'],
    exportTasks: ['business:inventory:read', 'business:inventory:export'],
    listPayables: ['business:payables:read'],
    exportPayables: ['business:payables:read', 'business:payables:export'],
    listSuppliers: ['business:procurement:read'],
    exportSuppliers: [
      'business:procurement:read',
      'business:procurement:export',
    ],
    listWarehouses: ['business:inventory:read'],
    exportWarehouses: ['business:inventory:read', 'business:inventory:export'],
    listStocks: ['business:inventory:read'],
    exportStocks: ['business:inventory:read', 'business:inventory:export'],
    listMovements: ['business:inventory:read'],
    exportMovements: ['business:inventory:read', 'business:inventory:export'],
    purchaseOptions: ['business:procurement:read'],
    inventoryOptions: ['business:inventory:read'],
    saleOptions: ['business:fulfillment:read'],
    contract: [
      'business:fulfillment:read',
      'business:fulfillment:create',
      'business:commerce:read',
    ],
    saveSupplier: ['business:procurement:read', 'business:procurement:manage'],
    saveWarehouse: ['business:inventory:read', 'business:inventory:manage'],
    createPurchase: [
      'business:procurement:read',
      'business:procurement:create',
      'collaboration:approval-lite:read',
      'collaboration:approval-lite:create',
    ],
    createSale: [
      'business:fulfillment:read',
      'business:fulfillment:create',
      'business:commerce:read',
    ],
    transitionPurchase: [
      'business:procurement:read',
      'business:procurement:manage',
    ],
    withdrawPurchase: [
      'business:procurement:read',
      'business:procurement:create',
    ],
    transitionSale: [
      'business:fulfillment:read',
      'business:fulfillment:manage',
    ],
    receive: ['business:inventory:read', 'business:inventory:create'],
    ship: ['business:inventory:read', 'business:inventory:update'],
    adjust: ['business:inventory:read', 'business:inventory:manage'],
    settle: ['business:payables:read', 'business:payables:update'],
  };
  it.each(Object.entries(expected))(
    'requires the exact permission set on %s',
    (method, permissions) => {
      expect(
        Reflect.getMetadata(
          REQUIRED_PERMISSIONS_KEY,
          SupplyController.prototype[method as keyof SupplyController],
        ),
      ).toEqual(permissions);
    },
  );
});
