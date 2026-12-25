// Monetary values and quantities are decimal strings. Reuse commandKey only for
// retrying the same operation. Dates are calendar days, timestamps are UTC.
export const supplyReviewThreshold = '10000.00';
export const purchaseApprovalType = 'business.purchase';
export const supplyKinds = ['purchase', 'sale'] as const;
export type SupplyKind = (typeof supplyKinds)[number];
export const supplyStatuses = [
  'pending',
  'review',
  'approved',
  'rejected',
  'ordered',
  'partial',
  'received',
  'shipped',
  'closed',
  'cancelled',
] as const;
export type SupplyStatus = (typeof supplyStatuses)[number];
export const supplyActions = [
  'submit',
  'approve',
  'reject',
  'review',
  'place',
  'close',
  'cancel',
  'receive',
  'ship',
  'returnPurchase',
  'returnSale',
  'pay',
  'refund',
  'count',
  'transfer',
  'minimum',
] as const;
export type SupplyAction = (typeof supplyActions)[number];
export const supplyLookupKinds = [
  'supplier',
  'warehouse',
  'product',
  'reviewer',
  'finance',
  'contract',
  'request',
  'sourceSupplier',
  'demand',
] as const;
export type SupplyLookupKind = (typeof supplyLookupKinds)[number];
export const supplyAreas = [
  'procurement',
  'fulfillment',
  'inventory',
  'payables',
] as const;
export type SupplyArea = (typeof supplyAreas)[number];
export const supplyStages = ['pending', 'review'] as const;
export type SupplyStage = (typeof supplyStages)[number];
export const supplySteps = ['place', 'cancel', 'close'] as const;
export type SupplyStep = (typeof supplySteps)[number];
export const supplyPostingKinds = [
  'receive',
  'returnPurchase',
  'ship',
  'returnSale',
] as const;
export type SupplyPostingKind = (typeof supplyPostingKinds)[number];
export const supplyStockKinds = ['count', 'transfer', 'minimum'] as const;
export type SupplyStockKind = (typeof supplyStockKinds)[number];
export const supplyPaymentKinds = ['pay', 'refund'] as const;
export type SupplyPaymentKind = (typeof supplyPaymentKinds)[number];
export type SupplyQuery = {
  page?: number;
  pageSize?: number;
  id?: string;
  contractId?: string;
  search?: string;
  warehouseId?: string;
  productId?: string;
  status?: string;
  kind?: SupplyKind;
  from?: string;
  to?: string;
};
export type SupplyLookup = {
  resource: SupplyLookupKind;
  search?: string;
  id?: string;
  page?: number;
};
export type SupplySuggestion = {
  productId: string;
  label: string;
  quantity: string;
};
export type SupplyChoice = {
  id: string;
  label: string;
  code?: string;
  name?: string;
  unit?: string;
  date?: string;
  amount?: string;
  quantity?: string;
  warehouseId?: string;
  suggestions?: SupplySuggestion[];
};
export type SupplyOptionPage = {
  items: SupplyChoice[];
  more: boolean;
};
export type SupplySupplier = {
  id: string;
  code: string;
  name: string;
  enabled: boolean;
  revision: number;
  contact?: string;
  phone?: string;
  expires?: string;
  sourceRecordId?: string;
};
export type SupplyWarehouse = {
  id: string;
  code: string;
  name: string;
  enabled: boolean;
  revision: number;
  location?: string;
};
export type SupplySaveSupplier = {
  id?: string;
  revision?: number;
  code: string;
  name: string;
  enabled: boolean;
  contact?: string;
  phone?: string;
  expires?: string;
  sourceRecordId?: string;
};
export type SupplySaveWarehouse = {
  id?: string;
  revision?: number;
  code: string;
  name: string;
  enabled: boolean;
  location?: string;
};
export type SupplyItem = {
  productId: string;
  quantity: string;
};
export type SupplyPrice = {
  productId: string;
  quantity: string;
  unitPrice: string;
};
export type SupplyPurchase = {
  commandKey: string;
  supplierId: string;
  warehouseId: string;
  reviewerId: string;
  financeId?: string;
  dueDate: string;
  note: string;
  sourceRecordId?: string;
  demandId?: string;
  lines: SupplyPrice[];
};
export type SupplySale = {
  commandKey: string;
  contractId: string;
  warehouseId: string;
  dueDate: string;
  note?: string;
  lines: SupplyItem[];
};
export type SupplyTransition = {
  commandKey: string;
  revision: number;
  action: SupplyStep;
  note?: string;
};
export type SupplyPosting = {
  commandKey: string;
  revision: number;
  action: SupplyPostingKind;
  lines: SupplyItem[];
  note?: string;
};
export type SupplyAdjustment = {
  commandKey: string;
  revision: number;
  action: SupplyStockKind;
  warehouseId: string;
  productId: string;
  quantity: string;
  destinationId?: string;
  note: string;
};
export type SupplySettlement = {
  commandKey: string;
  revision: number;
  action: SupplyPaymentKind;
  reference: string;
  amount: string;
  note?: string;
};
export type SupplyResult = {
  id: string;
  number: string;
  replay: boolean;
};
export type SupplyLine = {
  productId: string;
  sku: string;
  name: string;
  unit: string;
  quantity: string;
  unitPrice?: string;
  fulfilled: string;
  available?: string;
  shortage?: string;
  incoming?: string;
};
export type SupplyApproval = {
  id: string;
  stage: SupplyStage;
  approver: string;
  canDecide: boolean;
  status: string;
  comment?: string;
  decidedAt?: string;
};
export type SupplyHistory = {
  id: string;
  number: string;
  actor: string;
  action: SupplyAction;
  note?: string;
  amount?: string;
  reference?: string;
  createdAt: string;
  items: SupplyItem[];
};
export type SupplyOrder = {
  id: string;
  number: string;
  kind: SupplyKind;
  status: SupplyStatus;
  revision: number;
  warehouseId: string;
  warehouse: string;
  partner: string;
  dueDate: string;
  createdAt: string;
  creator: string;
  mine: boolean;
  supplierId?: string;
  contractId?: string;
  sourceNumber?: string;
  demandNumber?: string;
  amount?: string;
  currency?: string;
  paid?: string;
  receivable?: string;
  collected?: string;
  receivedValue?: string;
  balance?: string;
  note?: string;
  lines: SupplyLine[];
  approvals: SupplyApproval[];
  history: SupplyHistory[];
};
export type SupplyStock = {
  id: string;
  warehouseId: string;
  warehouse: string;
  productId: string;
  sku: string;
  name: string;
  unit: string;
  onHand: string;
  minimum: string;
  low: boolean;
  revision: number;
  updatedAt: string;
};
export type SupplyMovement = {
  id: string;
  number: string;
  action: SupplyAction;
  warehouse: string;
  sku: string;
  name: string;
  unit: string;
  before: string;
  change: string;
  after: string;
  actor: string;
  orderNumber?: string;
  createdAt: string;
  note?: string;
};
export type SupplyContract = {
  id: string;
  number: string;
  customer: string;
  currency: string;
  amount: string;
  quoteNumber?: string;
  lines: SupplyLine[];
};
export type SupplyTotals = {
  waiting?: number;
  open?: number;
  complete?: number;
  received?: string;
  paid?: string;
  outstanding?: string;
  refund?: string;
  low?: number;
};
export type SupplyFile = {
  fileName: string;
  contentBase64: string;
};
export type SupplySupplierPage = {
  items: SupplySupplier[];
  page: number;
  pageSize: number;
  total: number;
  totals: SupplyTotals;
};
export type SupplyWarehousePage = {
  items: SupplyWarehouse[];
  page: number;
  pageSize: number;
  total: number;
  totals: SupplyTotals;
};
export type SupplyOrderPage = {
  items: SupplyOrder[];
  page: number;
  pageSize: number;
  total: number;
  totals: SupplyTotals;
};
export type SupplyStockPage = {
  items: SupplyStock[];
  page: number;
  pageSize: number;
  total: number;
  totals: SupplyTotals;
};
export type SupplyMovementPage = {
  items: SupplyMovement[];
  page: number;
  pageSize: number;
  total: number;
  totals: SupplyTotals;
};
