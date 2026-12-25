import type { SdkRequest } from './rbac-client';
import type * as api from '@opencore/contracts';

const base = '/business/supply';
export function createSupplyClient(request: SdkRequest) {
  return {
    listPurchases: (token: string, body: api.SupplyQuery = {}) =>
      request<api.SupplyOrderPage>(`${base}/purchases/search`, {
        token,
        method: 'POST',
        body,
      }),
    exportPurchases: (token: string, body: api.SupplyQuery = {}) =>
      request<api.SupplyFile>(`${base}/purchases/export`, {
        token,
        method: 'POST',
        body,
      }),
    listSales: (token: string, body: api.SupplyQuery = {}) =>
      request<api.SupplyOrderPage>(`${base}/sales/search`, {
        token,
        method: 'POST',
        body,
      }),
    exportSales: (token: string, body: api.SupplyQuery = {}) =>
      request<api.SupplyFile>(`${base}/sales/export`, {
        token,
        method: 'POST',
        body,
      }),
    listTasks: (token: string, body: api.SupplyQuery = {}) =>
      request<api.SupplyOrderPage>(`${base}/tasks/search`, {
        token,
        method: 'POST',
        body,
      }),
    exportTasks: (token: string, body: api.SupplyQuery = {}) =>
      request<api.SupplyFile>(`${base}/tasks/export`, {
        token,
        method: 'POST',
        body,
      }),
    listPayables: (token: string, body: api.SupplyQuery = {}) =>
      request<api.SupplyOrderPage>(`${base}/payables/search`, {
        token,
        method: 'POST',
        body,
      }),
    exportPayables: (token: string, body: api.SupplyQuery = {}) =>
      request<api.SupplyFile>(`${base}/payables/export`, {
        token,
        method: 'POST',
        body,
      }),
    listSuppliers: (token: string, body: api.SupplyQuery = {}) =>
      request<api.SupplySupplierPage>(`${base}/suppliers/search`, {
        token,
        method: 'POST',
        body,
      }),
    exportSuppliers: (token: string, body: api.SupplyQuery = {}) =>
      request<api.SupplyFile>(`${base}/suppliers/export`, {
        token,
        method: 'POST',
        body,
      }),
    listWarehouses: (token: string, body: api.SupplyQuery = {}) =>
      request<api.SupplyWarehousePage>(`${base}/warehouses/search`, {
        token,
        method: 'POST',
        body,
      }),
    exportWarehouses: (token: string, body: api.SupplyQuery = {}) =>
      request<api.SupplyFile>(`${base}/warehouses/export`, {
        token,
        method: 'POST',
        body,
      }),
    listStocks: (token: string, body: api.SupplyQuery = {}) =>
      request<api.SupplyStockPage>(`${base}/stocks/search`, {
        token,
        method: 'POST',
        body,
      }),
    exportStocks: (token: string, body: api.SupplyQuery = {}) =>
      request<api.SupplyFile>(`${base}/stocks/export`, {
        token,
        method: 'POST',
        body,
      }),
    listMovements: (token: string, body: api.SupplyQuery = {}) =>
      request<api.SupplyMovementPage>(`${base}/movements/search`, {
        token,
        method: 'POST',
        body,
      }),
    exportMovements: (token: string, body: api.SupplyQuery = {}) =>
      request<api.SupplyFile>(`${base}/movements/export`, {
        token,
        method: 'POST',
        body,
      }),
    purchaseOptions: (token: string, body: api.SupplyLookup) =>
      request<api.SupplyOptionPage>(`${base}/purchases/options`, {
        token,
        method: 'POST',
        body,
      }),
    inventoryOptions: (token: string, body: api.SupplyLookup) =>
      request<api.SupplyOptionPage>(`${base}/inventory/options`, {
        token,
        method: 'POST',
        body,
      }),
    saleOptions: (token: string, body: api.SupplyLookup) =>
      request<api.SupplyOptionPage>(`${base}/sales/options`, {
        token,
        method: 'POST',
        body,
      }),
    contract: (token: string, id: string) =>
      request<api.SupplyContract>(
        `${base}/contracts/${encodeURIComponent(id)}`,
        { token },
      ),
    saveSupplier: (token: string, body: api.SupplySaveSupplier) =>
      request<api.SupplySupplier>(`${base}/suppliers/save`, {
        token,
        method: 'POST',
        body,
      }),
    saveWarehouse: (token: string, body: api.SupplySaveWarehouse) =>
      request<api.SupplyWarehouse>(`${base}/warehouses/save`, {
        token,
        method: 'POST',
        body,
      }),
    createPurchase: (token: string, body: api.SupplyPurchase) =>
      request<api.SupplyResult>(`${base}/purchases`, {
        token,
        method: 'POST',
        body,
      }),
    createSale: (token: string, body: api.SupplySale) =>
      request<api.SupplyResult>(`${base}/sales`, {
        token,
        method: 'POST',
        body,
      }),
    transitionPurchase: (
      token: string,
      id: string,
      body: api.SupplyTransition,
    ) =>
      request<api.SupplyResult>(
        `${base}/purchases/${encodeURIComponent(id)}/transition`,
        { token, method: 'POST', body },
      ),
    withdrawPurchase: (token: string, id: string, body: api.SupplyTransition) =>
      request<api.SupplyResult>(
        `${base}/purchases/${encodeURIComponent(id)}/withdraw`,
        { token, method: 'POST', body },
      ),
    transitionSale: (token: string, id: string, body: api.SupplyTransition) =>
      request<api.SupplyResult>(
        `${base}/sales/${encodeURIComponent(id)}/transition`,
        { token, method: 'POST', body },
      ),
    receive: (token: string, id: string, body: api.SupplyPosting) =>
      request<api.SupplyResult>(
        `${base}/inventory/${encodeURIComponent(id)}/receipts`,
        { token, method: 'POST', body },
      ),
    ship: (token: string, id: string, body: api.SupplyPosting) =>
      request<api.SupplyResult>(
        `${base}/inventory/${encodeURIComponent(id)}/shipments`,
        { token, method: 'POST', body },
      ),
    adjust: (token: string, body: api.SupplyAdjustment) =>
      request<api.SupplyResult>(`${base}/inventory/adjustments`, {
        token,
        method: 'POST',
        body,
      }),
    settle: (token: string, id: string, body: api.SupplySettlement) =>
      request<api.SupplyResult>(
        `${base}/payables/${encodeURIComponent(id)}/settlements`,
        { token, method: 'POST', body },
      ),
  };
}
export type SupplyClient = ReturnType<typeof createSupplyClient>;
