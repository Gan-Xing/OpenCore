import { ApiProperty } from '@nestjs/swagger';
import type * as api from '@opencore/contracts';

export class SupplyQueryDto implements api.SupplyQuery {
  @ApiProperty({ required: false, type: Number, minimum: 1 })
  page?: number;
  @ApiProperty({ required: false, type: Number, minimum: 1, maximum: 100 })
  pageSize?: number;
  @ApiProperty({ required: false, type: String })
  id?: string;
  @ApiProperty({ required: false, type: String })
  contractId?: string;
  @ApiProperty({ required: false, type: String })
  search?: string;
  @ApiProperty({ required: false, type: String })
  warehouseId?: string;
  @ApiProperty({ required: false, type: String })
  productId?: string;
  @ApiProperty({ required: false, type: String })
  status?: string;
  @ApiProperty({ required: false, enum: ['purchase', 'sale'] })
  kind?: api.SupplyKind;
  @ApiProperty({ required: false, type: String, format: 'date' })
  from?: string;
  @ApiProperty({ required: false, type: String, format: 'date' })
  to?: string;
}

export class SupplyLookupDto implements api.SupplyLookup {
  @ApiProperty({
    enum: [
      'supplier',
      'warehouse',
      'product',
      'reviewer',
      'finance',
      'contract',
      'request',
      'sourceSupplier',
      'demand',
    ],
  })
  resource!: api.SupplyLookupKind;
  @ApiProperty({ required: false, type: String })
  search?: string;
  @ApiProperty({ required: false, type: String })
  id?: string;
  @ApiProperty({ required: false, type: Number, minimum: 1 })
  page?: number;
}

export class SupplySuggestionDto implements api.SupplySuggestion {
  @ApiProperty({ type: String })
  productId!: string;
  @ApiProperty({ type: String })
  label!: string;
  @ApiProperty({ type: String })
  quantity!: string;
}

export class SupplyChoiceDto implements api.SupplyChoice {
  @ApiProperty({ type: String })
  id!: string;
  @ApiProperty({ type: String })
  label!: string;
  @ApiProperty({ required: false, type: String })
  code?: string;
  @ApiProperty({ required: false, type: String })
  name?: string;
  @ApiProperty({ required: false, type: String })
  unit?: string;
  @ApiProperty({ required: false, type: String })
  date?: string;
  @ApiProperty({ required: false, type: String })
  amount?: string;
  @ApiProperty({ required: false, type: String })
  quantity?: string;
  @ApiProperty({ required: false, type: String })
  warehouseId?: string;
  @ApiProperty({ required: false, isArray: true, type: SupplySuggestionDto })
  suggestions?: api.SupplySuggestion[];
}

export class SupplyOptionPageDto implements api.SupplyOptionPage {
  @ApiProperty({ isArray: true, type: SupplyChoiceDto })
  items!: api.SupplyChoice[];
  @ApiProperty({ type: Boolean })
  more!: boolean;
}

export class SupplySupplierDto implements api.SupplySupplier {
  @ApiProperty({ type: String })
  id!: string;
  @ApiProperty({ type: String })
  code!: string;
  @ApiProperty({ type: String })
  name!: string;
  @ApiProperty({ type: Boolean })
  enabled!: boolean;
  @ApiProperty({ type: Number })
  revision!: number;
  @ApiProperty({ required: false, type: String })
  contact?: string;
  @ApiProperty({ required: false, type: String })
  phone?: string;
  @ApiProperty({ required: false, type: String, format: 'date' })
  expires?: string;
  @ApiProperty({ required: false, type: String })
  sourceRecordId?: string;
}

export class SupplyWarehouseDto implements api.SupplyWarehouse {
  @ApiProperty({ type: String })
  id!: string;
  @ApiProperty({ type: String })
  code!: string;
  @ApiProperty({ type: String })
  name!: string;
  @ApiProperty({ type: Boolean })
  enabled!: boolean;
  @ApiProperty({ type: Number })
  revision!: number;
  @ApiProperty({ required: false, type: String })
  location?: string;
}

export class SupplySaveSupplierDto implements api.SupplySaveSupplier {
  @ApiProperty({ required: false, type: String })
  id?: string;
  @ApiProperty({ required: false, type: Number })
  revision?: number;
  @ApiProperty({ type: String })
  code!: string;
  @ApiProperty({ type: String })
  name!: string;
  @ApiProperty({ type: Boolean })
  enabled!: boolean;
  @ApiProperty({ required: false, type: String })
  contact?: string;
  @ApiProperty({ required: false, type: String })
  phone?: string;
  @ApiProperty({ required: false, type: String, format: 'date' })
  expires?: string;
  @ApiProperty({ required: false, type: String })
  sourceRecordId?: string;
}

export class SupplySaveWarehouseDto implements api.SupplySaveWarehouse {
  @ApiProperty({ required: false, type: String })
  id?: string;
  @ApiProperty({ required: false, type: Number })
  revision?: number;
  @ApiProperty({ type: String })
  code!: string;
  @ApiProperty({ type: String })
  name!: string;
  @ApiProperty({ type: Boolean })
  enabled!: boolean;
  @ApiProperty({ required: false, type: String })
  location?: string;
}

export class SupplyItemDto implements api.SupplyItem {
  @ApiProperty({ type: String })
  productId!: string;
  @ApiProperty({
    type: String,
    pattern: '^(0|[1-9][0-9]{0,11})([.][0-9]{1,2})?$',
  })
  quantity!: string;
}

export class SupplyPriceDto implements api.SupplyPrice {
  @ApiProperty({ type: String })
  productId!: string;
  @ApiProperty({
    type: String,
    pattern: '^(0|[1-9][0-9]{0,11})([.][0-9]{1,2})?$',
  })
  quantity!: string;
  @ApiProperty({
    type: String,
    pattern: '^(0|[1-9][0-9]{0,11})([.][0-9]{1,2})?$',
  })
  unitPrice!: string;
}

export class SupplyPurchaseDto implements api.SupplyPurchase {
  @ApiProperty({ type: String, pattern: '^[a-zA-Z0-9_-]{12,96}$' })
  commandKey!: string;
  @ApiProperty({ type: String })
  supplierId!: string;
  @ApiProperty({ type: String })
  warehouseId!: string;
  @ApiProperty({ type: String })
  reviewerId!: string;
  @ApiProperty({ required: false, type: String })
  financeId?: string;
  @ApiProperty({ type: String, format: 'date' })
  dueDate!: string;
  @ApiProperty({ type: String })
  note!: string;
  @ApiProperty({ required: false, type: String })
  sourceRecordId?: string;
  @ApiProperty({ required: false, type: String })
  demandId?: string;
  @ApiProperty({ isArray: true, type: SupplyPriceDto })
  lines!: api.SupplyPrice[];
}

export class SupplySaleDto implements api.SupplySale {
  @ApiProperty({ type: String, pattern: '^[a-zA-Z0-9_-]{12,96}$' })
  commandKey!: string;
  @ApiProperty({ type: String })
  contractId!: string;
  @ApiProperty({ type: String })
  warehouseId!: string;
  @ApiProperty({ type: String, format: 'date' })
  dueDate!: string;
  @ApiProperty({ required: false, type: String })
  note?: string;
  @ApiProperty({ isArray: true, type: SupplyItemDto })
  lines!: api.SupplyItem[];
}

export class SupplyTransitionDto implements api.SupplyTransition {
  @ApiProperty({ type: String, pattern: '^[a-zA-Z0-9_-]{12,96}$' })
  commandKey!: string;
  @ApiProperty({ type: Number })
  revision!: number;
  @ApiProperty({ enum: ['place', 'cancel', 'close'] })
  action!: api.SupplyStep;
  @ApiProperty({ required: false, type: String })
  note?: string;
}

export class SupplyPostingDto implements api.SupplyPosting {
  @ApiProperty({ type: String, pattern: '^[a-zA-Z0-9_-]{12,96}$' })
  commandKey!: string;
  @ApiProperty({ type: Number })
  revision!: number;
  @ApiProperty({ enum: ['receive', 'returnPurchase', 'ship', 'returnSale'] })
  action!: api.SupplyPostingKind;
  @ApiProperty({ isArray: true, type: SupplyItemDto })
  lines!: api.SupplyItem[];
  @ApiProperty({ required: false, type: String })
  note?: string;
}

export class SupplyAdjustmentDto implements api.SupplyAdjustment {
  @ApiProperty({ type: String, pattern: '^[a-zA-Z0-9_-]{12,96}$' })
  commandKey!: string;
  @ApiProperty({ type: Number })
  revision!: number;
  @ApiProperty({ enum: ['count', 'transfer', 'minimum'] })
  action!: api.SupplyStockKind;
  @ApiProperty({ type: String })
  warehouseId!: string;
  @ApiProperty({ type: String })
  productId!: string;
  @ApiProperty({
    type: String,
    pattern: '^(0|[1-9][0-9]{0,11})([.][0-9]{1,2})?$',
  })
  quantity!: string;
  @ApiProperty({ required: false, type: String })
  destinationId?: string;
  @ApiProperty({ type: String })
  note!: string;
}

export class SupplySettlementDto implements api.SupplySettlement {
  @ApiProperty({ type: String, pattern: '^[a-zA-Z0-9_-]{12,96}$' })
  commandKey!: string;
  @ApiProperty({ type: Number })
  revision!: number;
  @ApiProperty({ enum: ['pay', 'refund'] })
  action!: api.SupplyPaymentKind;
  @ApiProperty({ type: String })
  reference!: string;
  @ApiProperty({
    type: String,
    pattern: '^(0|[1-9][0-9]{0,11})([.][0-9]{1,2})?$',
  })
  amount!: string;
  @ApiProperty({ required: false, type: String })
  note?: string;
}

export class SupplyResultDto implements api.SupplyResult {
  @ApiProperty({ type: String })
  id!: string;
  @ApiProperty({ type: String })
  number!: string;
  @ApiProperty({ type: Boolean })
  replay!: boolean;
}

export class SupplyLineDto implements api.SupplyLine {
  @ApiProperty({ type: String })
  productId!: string;
  @ApiProperty({ type: String })
  sku!: string;
  @ApiProperty({ type: String })
  name!: string;
  @ApiProperty({ type: String })
  unit!: string;
  @ApiProperty({ type: String })
  quantity!: string;
  @ApiProperty({ required: false, type: String })
  unitPrice?: string;
  @ApiProperty({ type: String })
  fulfilled!: string;
  @ApiProperty({ required: false, type: String })
  available?: string;
  @ApiProperty({ required: false, type: String })
  shortage?: string;
  @ApiProperty({ required: false, type: String })
  incoming?: string;
}

export class SupplyApprovalDto implements api.SupplyApproval {
  @ApiProperty({ type: String })
  id!: string;
  @ApiProperty({ enum: ['pending', 'review'] })
  stage!: api.SupplyStage;
  @ApiProperty({ type: String })
  approver!: string;
  @ApiProperty({ type: Boolean })
  canDecide!: boolean;
  @ApiProperty({ type: String })
  status!: string;
  @ApiProperty({ required: false, type: String })
  comment?: string;
  @ApiProperty({ required: false, type: String })
  decidedAt?: string;
}

export class SupplyHistoryDto implements api.SupplyHistory {
  @ApiProperty({ type: String })
  id!: string;
  @ApiProperty({ type: String })
  number!: string;
  @ApiProperty({ type: String })
  actor!: string;
  @ApiProperty({
    enum: [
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
    ],
  })
  action!: api.SupplyAction;
  @ApiProperty({ required: false, type: String })
  note?: string;
  @ApiProperty({ required: false, type: String })
  amount?: string;
  @ApiProperty({ required: false, type: String })
  reference?: string;
  @ApiProperty({ type: String })
  createdAt!: string;
  @ApiProperty({ isArray: true, type: SupplyItemDto })
  items!: api.SupplyItem[];
}

export class SupplyOrderDto implements api.SupplyOrder {
  @ApiProperty({ type: String })
  id!: string;
  @ApiProperty({ type: String })
  number!: string;
  @ApiProperty({ enum: ['purchase', 'sale'] })
  kind!: api.SupplyKind;
  @ApiProperty({
    enum: [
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
    ],
  })
  status!: api.SupplyStatus;
  @ApiProperty({ type: Number })
  revision!: number;
  @ApiProperty({ type: String })
  warehouseId!: string;
  @ApiProperty({ type: String })
  warehouse!: string;
  @ApiProperty({ type: String })
  partner!: string;
  @ApiProperty({ type: String, format: 'date' })
  dueDate!: string;
  @ApiProperty({ type: String })
  createdAt!: string;
  @ApiProperty({ type: String })
  creator!: string;
  @ApiProperty({ type: Boolean })
  mine!: boolean;
  @ApiProperty({ required: false, type: String })
  supplierId?: string;
  @ApiProperty({ required: false, type: String })
  contractId?: string;
  @ApiProperty({ required: false, type: String })
  sourceNumber?: string;
  @ApiProperty({ required: false, type: String })
  demandNumber?: string;
  @ApiProperty({ required: false, type: String })
  amount?: string;
  @ApiProperty({ required: false, type: String })
  currency?: string;
  @ApiProperty({ required: false, type: String })
  paid?: string;
  @ApiProperty({ required: false, type: String })
  receivable?: string;
  @ApiProperty({ required: false, type: String })
  collected?: string;
  @ApiProperty({ required: false, type: String })
  receivedValue?: string;
  @ApiProperty({ required: false, type: String })
  balance?: string;
  @ApiProperty({ required: false, type: String })
  note?: string;
  @ApiProperty({ isArray: true, type: SupplyLineDto })
  lines!: api.SupplyLine[];
  @ApiProperty({ isArray: true, type: SupplyApprovalDto })
  approvals!: api.SupplyApproval[];
  @ApiProperty({ isArray: true, type: SupplyHistoryDto })
  history!: api.SupplyHistory[];
}

export class SupplyStockDto implements api.SupplyStock {
  @ApiProperty({ type: String })
  id!: string;
  @ApiProperty({ type: String })
  warehouseId!: string;
  @ApiProperty({ type: String })
  warehouse!: string;
  @ApiProperty({ type: String })
  productId!: string;
  @ApiProperty({ type: String })
  sku!: string;
  @ApiProperty({ type: String })
  name!: string;
  @ApiProperty({ type: String })
  unit!: string;
  @ApiProperty({ type: String })
  onHand!: string;
  @ApiProperty({ type: String })
  minimum!: string;
  @ApiProperty({ type: Boolean })
  low!: boolean;
  @ApiProperty({ type: Number })
  revision!: number;
  @ApiProperty({ type: String })
  updatedAt!: string;
}

export class SupplyMovementDto implements api.SupplyMovement {
  @ApiProperty({ type: String })
  id!: string;
  @ApiProperty({ type: String })
  number!: string;
  @ApiProperty({
    enum: [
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
    ],
  })
  action!: api.SupplyAction;
  @ApiProperty({ type: String })
  warehouse!: string;
  @ApiProperty({ type: String })
  sku!: string;
  @ApiProperty({ type: String })
  name!: string;
  @ApiProperty({ type: String })
  unit!: string;
  @ApiProperty({ type: String })
  before!: string;
  @ApiProperty({ type: String })
  change!: string;
  @ApiProperty({ type: String })
  after!: string;
  @ApiProperty({ type: String })
  actor!: string;
  @ApiProperty({ required: false, type: String })
  orderNumber?: string;
  @ApiProperty({ type: String })
  createdAt!: string;
  @ApiProperty({ required: false, type: String })
  note?: string;
}

export class SupplyContractDto implements api.SupplyContract {
  @ApiProperty({ type: String })
  id!: string;
  @ApiProperty({ type: String })
  number!: string;
  @ApiProperty({ type: String })
  customer!: string;
  @ApiProperty({ type: String })
  currency!: string;
  @ApiProperty({ type: String })
  amount!: string;
  @ApiProperty({ required: false, type: String })
  quoteNumber?: string;
  @ApiProperty({ isArray: true, type: SupplyLineDto })
  lines!: api.SupplyLine[];
}

export class SupplyTotalsDto implements api.SupplyTotals {
  @ApiProperty({ required: false, type: Number })
  waiting?: number;
  @ApiProperty({ required: false, type: Number })
  open?: number;
  @ApiProperty({ required: false, type: Number })
  complete?: number;
  @ApiProperty({ required: false, type: String })
  received?: string;
  @ApiProperty({ required: false, type: String })
  paid?: string;
  @ApiProperty({ required: false, type: String })
  outstanding?: string;
  @ApiProperty({ required: false, type: String })
  refund?: string;
  @ApiProperty({ required: false, type: Number })
  low?: number;
}

export class SupplyFileDto implements api.SupplyFile {
  @ApiProperty({ type: String })
  fileName!: string;
  @ApiProperty({ type: String })
  contentBase64!: string;
}

export class SupplySupplierPageDto implements api.SupplySupplierPage {
  @ApiProperty({ isArray: true, type: SupplySupplierDto })
  items!: api.SupplySupplier[];
  @ApiProperty({ type: Number, minimum: 1 })
  page!: number;
  @ApiProperty({ type: Number, minimum: 1, maximum: 100 })
  pageSize!: number;
  @ApiProperty({ type: Number })
  total!: number;
  @ApiProperty({ type: SupplyTotalsDto })
  totals!: api.SupplyTotals;
}

export class SupplyWarehousePageDto implements api.SupplyWarehousePage {
  @ApiProperty({ isArray: true, type: SupplyWarehouseDto })
  items!: api.SupplyWarehouse[];
  @ApiProperty({ type: Number, minimum: 1 })
  page!: number;
  @ApiProperty({ type: Number, minimum: 1, maximum: 100 })
  pageSize!: number;
  @ApiProperty({ type: Number })
  total!: number;
  @ApiProperty({ type: SupplyTotalsDto })
  totals!: api.SupplyTotals;
}

export class SupplyOrderPageDto implements api.SupplyOrderPage {
  @ApiProperty({ isArray: true, type: SupplyOrderDto })
  items!: api.SupplyOrder[];
  @ApiProperty({ type: Number, minimum: 1 })
  page!: number;
  @ApiProperty({ type: Number, minimum: 1, maximum: 100 })
  pageSize!: number;
  @ApiProperty({ type: Number })
  total!: number;
  @ApiProperty({ type: SupplyTotalsDto })
  totals!: api.SupplyTotals;
}

export class SupplyStockPageDto implements api.SupplyStockPage {
  @ApiProperty({ isArray: true, type: SupplyStockDto })
  items!: api.SupplyStock[];
  @ApiProperty({ type: Number, minimum: 1 })
  page!: number;
  @ApiProperty({ type: Number, minimum: 1, maximum: 100 })
  pageSize!: number;
  @ApiProperty({ type: Number })
  total!: number;
  @ApiProperty({ type: SupplyTotalsDto })
  totals!: api.SupplyTotals;
}

export class SupplyMovementPageDto implements api.SupplyMovementPage {
  @ApiProperty({ isArray: true, type: SupplyMovementDto })
  items!: api.SupplyMovement[];
  @ApiProperty({ type: Number, minimum: 1 })
  page!: number;
  @ApiProperty({ type: Number, minimum: 1, maximum: 100 })
  pageSize!: number;
  @ApiProperty({ type: Number })
  total!: number;
  @ApiProperty({ type: SupplyTotalsDto })
  totals!: api.SupplyTotals;
}
