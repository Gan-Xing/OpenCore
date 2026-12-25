import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { AuditOperation } from '@opencore/audit';
import { RequirePermission } from '../../core/rbac/permissions.decorator';
import * as dto from './supply.dto';
import * as read from './supply-read';
import { SupplyService } from './supply.service';
import {
  createPurchase,
  createSale,
  transition,
  settle,
} from './supply-orders';
import { post, adjust } from './supply-stock';
import {
  lookups,
  saveSupplier,
  saveWarehouse,
  contractPreview,
} from './supply-directory';
import { exportSheet } from './supply-export';

@ApiBearerAuth()
@ApiTags('Business Supply')
@Controller('business/supply')
export class SupplyController {
  constructor(private readonly service: SupplyService) {}

  @Post('purchases/search')
  @HttpCode(200)
  @RequirePermission('business:procurement:read')
  @ApiOkResponse({ type: dto.SupplyOrderPageDto })
  listPurchases(
    @Body() body: dto.SupplyQueryDto,
  ): Promise<dto.SupplyOrderPageDto> {
    return this.service.run('procurement', false, (s) => read.orders(s, body));
  }

  @Post('purchases/export')
  @HttpCode(200)
  @RequirePermission('business:procurement:read', 'business:procurement:export')
  @AuditOperation({
    resource: 'business.supply',
    action: 'exportPurchases',
    redactBody: true,
  })
  @ApiOkResponse({ type: dto.SupplyFileDto })
  exportPurchases(
    @Body() body: dto.SupplyQueryDto,
  ): Promise<dto.SupplyFileDto> {
    return this.service.run('procurement', false, (s) =>
      exportSheet(s, 'purchases', body),
    );
  }

  @Post('sales/search')
  @HttpCode(200)
  @RequirePermission('business:fulfillment:read')
  @ApiOkResponse({ type: dto.SupplyOrderPageDto })
  listSales(@Body() body: dto.SupplyQueryDto): Promise<dto.SupplyOrderPageDto> {
    return this.service.run('fulfillment', false, (s) => read.orders(s, body));
  }

  @Post('sales/export')
  @HttpCode(200)
  @RequirePermission('business:fulfillment:read', 'business:fulfillment:export')
  @AuditOperation({
    resource: 'business.supply',
    action: 'exportSales',
    redactBody: true,
  })
  @ApiOkResponse({ type: dto.SupplyFileDto })
  exportSales(@Body() body: dto.SupplyQueryDto): Promise<dto.SupplyFileDto> {
    return this.service.run('fulfillment', false, (s) =>
      exportSheet(s, 'sales', body),
    );
  }

  @Post('tasks/search')
  @HttpCode(200)
  @RequirePermission('business:inventory:read')
  @ApiOkResponse({ type: dto.SupplyOrderPageDto })
  listTasks(@Body() body: dto.SupplyQueryDto): Promise<dto.SupplyOrderPageDto> {
    return this.service.run('inventory', false, (s) => read.orders(s, body));
  }

  @Post('tasks/export')
  @HttpCode(200)
  @RequirePermission('business:inventory:read', 'business:inventory:export')
  @AuditOperation({
    resource: 'business.supply',
    action: 'exportTasks',
    redactBody: true,
  })
  @ApiOkResponse({ type: dto.SupplyFileDto })
  exportTasks(@Body() body: dto.SupplyQueryDto): Promise<dto.SupplyFileDto> {
    return this.service.run('inventory', false, (s) =>
      exportSheet(s, 'tasks', body),
    );
  }

  @Post('payables/search')
  @HttpCode(200)
  @RequirePermission('business:payables:read')
  @ApiOkResponse({ type: dto.SupplyOrderPageDto })
  listPayables(
    @Body() body: dto.SupplyQueryDto,
  ): Promise<dto.SupplyOrderPageDto> {
    return this.service.run('payables', false, (s) => read.orders(s, body));
  }

  @Post('payables/export')
  @HttpCode(200)
  @RequirePermission('business:payables:read', 'business:payables:export')
  @AuditOperation({
    resource: 'business.supply',
    action: 'exportPayables',
    redactBody: true,
  })
  @ApiOkResponse({ type: dto.SupplyFileDto })
  exportPayables(@Body() body: dto.SupplyQueryDto): Promise<dto.SupplyFileDto> {
    return this.service.run('payables', false, (s) =>
      exportSheet(s, 'payables', body),
    );
  }

  @Post('suppliers/search')
  @HttpCode(200)
  @RequirePermission('business:procurement:read')
  @ApiOkResponse({ type: dto.SupplySupplierPageDto })
  listSuppliers(
    @Body() body: dto.SupplyQueryDto,
  ): Promise<dto.SupplySupplierPageDto> {
    return this.service.run('procurement', false, (s) =>
      read.suppliers(s, body),
    );
  }

  @Post('suppliers/export')
  @HttpCode(200)
  @RequirePermission('business:procurement:read', 'business:procurement:export')
  @AuditOperation({
    resource: 'business.supply',
    action: 'exportSuppliers',
    redactBody: true,
  })
  @ApiOkResponse({ type: dto.SupplyFileDto })
  exportSuppliers(
    @Body() body: dto.SupplyQueryDto,
  ): Promise<dto.SupplyFileDto> {
    return this.service.run('procurement', false, (s) =>
      exportSheet(s, 'suppliers', body),
    );
  }

  @Post('warehouses/search')
  @HttpCode(200)
  @RequirePermission('business:inventory:read')
  @ApiOkResponse({ type: dto.SupplyWarehousePageDto })
  listWarehouses(
    @Body() body: dto.SupplyQueryDto,
  ): Promise<dto.SupplyWarehousePageDto> {
    return this.service.run('inventory', false, (s) =>
      read.warehouses(s, body),
    );
  }

  @Post('warehouses/export')
  @HttpCode(200)
  @RequirePermission('business:inventory:read', 'business:inventory:export')
  @AuditOperation({
    resource: 'business.supply',
    action: 'exportWarehouses',
    redactBody: true,
  })
  @ApiOkResponse({ type: dto.SupplyFileDto })
  exportWarehouses(
    @Body() body: dto.SupplyQueryDto,
  ): Promise<dto.SupplyFileDto> {
    return this.service.run('inventory', false, (s) =>
      exportSheet(s, 'warehouses', body),
    );
  }

  @Post('stocks/search')
  @HttpCode(200)
  @RequirePermission('business:inventory:read')
  @ApiOkResponse({ type: dto.SupplyStockPageDto })
  listStocks(
    @Body() body: dto.SupplyQueryDto,
  ): Promise<dto.SupplyStockPageDto> {
    return this.service.run('inventory', false, (s) => read.stocks(s, body));
  }

  @Post('stocks/export')
  @HttpCode(200)
  @RequirePermission('business:inventory:read', 'business:inventory:export')
  @AuditOperation({
    resource: 'business.supply',
    action: 'exportStocks',
    redactBody: true,
  })
  @ApiOkResponse({ type: dto.SupplyFileDto })
  exportStocks(@Body() body: dto.SupplyQueryDto): Promise<dto.SupplyFileDto> {
    return this.service.run('inventory', false, (s) =>
      exportSheet(s, 'stocks', body),
    );
  }

  @Post('movements/search')
  @HttpCode(200)
  @RequirePermission('business:inventory:read')
  @ApiOkResponse({ type: dto.SupplyMovementPageDto })
  listMovements(
    @Body() body: dto.SupplyQueryDto,
  ): Promise<dto.SupplyMovementPageDto> {
    return this.service.run('inventory', false, (s) => read.movements(s, body));
  }

  @Post('movements/export')
  @HttpCode(200)
  @RequirePermission('business:inventory:read', 'business:inventory:export')
  @AuditOperation({
    resource: 'business.supply',
    action: 'exportMovements',
    redactBody: true,
  })
  @ApiOkResponse({ type: dto.SupplyFileDto })
  exportMovements(
    @Body() body: dto.SupplyQueryDto,
  ): Promise<dto.SupplyFileDto> {
    return this.service.run('inventory', false, (s) =>
      exportSheet(s, 'movements', body),
    );
  }

  @Post('purchases/options')
  @HttpCode(200)
  @RequirePermission('business:procurement:read')
  @ApiOkResponse({ type: dto.SupplyOptionPageDto })
  purchaseOptions(
    @Body() body: dto.SupplyLookupDto,
  ): Promise<dto.SupplyOptionPageDto> {
    return this.service.run('procurement', false, (s) => lookups(s, body));
  }

  @Post('inventory/options')
  @HttpCode(200)
  @RequirePermission('business:inventory:read')
  @ApiOkResponse({ type: dto.SupplyOptionPageDto })
  inventoryOptions(
    @Body() body: dto.SupplyLookupDto,
  ): Promise<dto.SupplyOptionPageDto> {
    return this.service.run('inventory', false, (s) => lookups(s, body));
  }

  @Post('sales/options')
  @HttpCode(200)
  @RequirePermission('business:fulfillment:read')
  @ApiOkResponse({ type: dto.SupplyOptionPageDto })
  saleOptions(
    @Body() body: dto.SupplyLookupDto,
  ): Promise<dto.SupplyOptionPageDto> {
    return this.service.run('fulfillment', false, (s) => lookups(s, body));
  }

  @Get('contracts/:id')
  @RequirePermission(
    'business:fulfillment:read',
    'business:fulfillment:create',
    'business:commerce:read',
  )
  @ApiOkResponse({ type: dto.SupplyContractDto })
  contract(@Param('id') id: string): Promise<dto.SupplyContractDto> {
    return this.service.run('fulfillment', false, (s) =>
      contractPreview(s, id),
    );
  }

  @Post('suppliers/save')
  @HttpCode(200)
  @RequirePermission('business:procurement:read', 'business:procurement:manage')
  @AuditOperation({
    resource: 'business.supply',
    action: 'saveSupplier',
    redactBody: true,
  })
  @ApiOkResponse({ type: dto.SupplySupplierDto })
  saveSupplier(
    @Body() body: dto.SupplySaveSupplierDto,
  ): Promise<dto.SupplySupplierDto> {
    return this.service.run('procurement', true, (s) => saveSupplier(s, body));
  }

  @Post('warehouses/save')
  @HttpCode(200)
  @RequirePermission('business:inventory:read', 'business:inventory:manage')
  @AuditOperation({
    resource: 'business.supply',
    action: 'saveWarehouse',
    redactBody: true,
  })
  @ApiOkResponse({ type: dto.SupplyWarehouseDto })
  saveWarehouse(
    @Body() body: dto.SupplySaveWarehouseDto,
  ): Promise<dto.SupplyWarehouseDto> {
    return this.service.run('inventory', true, (s) => saveWarehouse(s, body));
  }

  @Post('purchases')
  @HttpCode(200)
  @RequirePermission(
    'business:procurement:read',
    'business:procurement:create',
    'collaboration:approval-lite:read',
    'collaboration:approval-lite:create',
  )
  @AuditOperation({
    resource: 'business.supply',
    action: 'createPurchase',
    redactBody: true,
  })
  @ApiOkResponse({ type: dto.SupplyResultDto })
  createPurchase(
    @Body() body: dto.SupplyPurchaseDto,
  ): Promise<dto.SupplyResultDto> {
    return this.service.run('procurement', true, (s) =>
      createPurchase(s, body),
    );
  }

  @Post('sales')
  @HttpCode(200)
  @RequirePermission(
    'business:fulfillment:read',
    'business:fulfillment:create',
    'business:commerce:read',
  )
  @AuditOperation({
    resource: 'business.supply',
    action: 'createSale',
    redactBody: true,
  })
  @ApiOkResponse({ type: dto.SupplyResultDto })
  createSale(@Body() body: dto.SupplySaleDto): Promise<dto.SupplyResultDto> {
    return this.service.run('fulfillment', true, (s) => createSale(s, body));
  }

  @Post('purchases/:id/transition')
  @HttpCode(200)
  @RequirePermission('business:procurement:read', 'business:procurement:manage')
  @AuditOperation({
    resource: 'business.supply',
    action: 'transitionPurchase',
    redactBody: true,
    resourceIdField: 'id',
  })
  @ApiOkResponse({ type: dto.SupplyResultDto })
  transitionPurchase(
    @Param('id') id: string,
    @Body() body: dto.SupplyTransitionDto,
  ): Promise<dto.SupplyResultDto> {
    return this.service.run('procurement', true, (s) =>
      transition(s, id, body, 'purchase'),
    );
  }

  @Post('purchases/:id/withdraw')
  @HttpCode(200)
  @RequirePermission('business:procurement:read', 'business:procurement:create')
  @AuditOperation({
    resource: 'business.supply',
    action: 'withdrawPurchase',
    redactBody: true,
    resourceIdField: 'id',
  })
  @ApiOkResponse({ type: dto.SupplyResultDto })
  withdrawPurchase(
    @Param('id') id: string,
    @Body() body: dto.SupplyTransitionDto,
  ): Promise<dto.SupplyResultDto> {
    return this.service.run('procurement', true, (s) =>
      transition(s, id, body, 'purchase', true),
    );
  }

  @Post('sales/:id/transition')
  @HttpCode(200)
  @RequirePermission('business:fulfillment:read', 'business:fulfillment:manage')
  @AuditOperation({
    resource: 'business.supply',
    action: 'transitionSale',
    redactBody: true,
    resourceIdField: 'id',
  })
  @ApiOkResponse({ type: dto.SupplyResultDto })
  transitionSale(
    @Param('id') id: string,
    @Body() body: dto.SupplyTransitionDto,
  ): Promise<dto.SupplyResultDto> {
    return this.service.run('fulfillment', true, (s) =>
      transition(s, id, body, 'sale'),
    );
  }

  @Post('inventory/:id/receipts')
  @HttpCode(200)
  @RequirePermission('business:inventory:read', 'business:inventory:create')
  @AuditOperation({
    resource: 'business.supply',
    action: 'receive',
    redactBody: true,
    resourceIdField: 'id',
  })
  @ApiOkResponse({ type: dto.SupplyResultDto })
  receive(
    @Param('id') id: string,
    @Body() body: dto.SupplyPostingDto,
  ): Promise<dto.SupplyResultDto> {
    return this.service.run('inventory', true, (s) =>
      post(s, id, body, 'purchase'),
    );
  }

  @Post('inventory/:id/shipments')
  @HttpCode(200)
  @RequirePermission('business:inventory:read', 'business:inventory:update')
  @AuditOperation({
    resource: 'business.supply',
    action: 'ship',
    redactBody: true,
    resourceIdField: 'id',
  })
  @ApiOkResponse({ type: dto.SupplyResultDto })
  ship(
    @Param('id') id: string,
    @Body() body: dto.SupplyPostingDto,
  ): Promise<dto.SupplyResultDto> {
    return this.service.run('inventory', true, (s) =>
      post(s, id, body, 'sale'),
    );
  }

  @Post('inventory/adjustments')
  @HttpCode(200)
  @RequirePermission('business:inventory:read', 'business:inventory:manage')
  @AuditOperation({
    resource: 'business.supply',
    action: 'adjust',
    redactBody: true,
  })
  @ApiOkResponse({ type: dto.SupplyResultDto })
  adjust(@Body() body: dto.SupplyAdjustmentDto): Promise<dto.SupplyResultDto> {
    return this.service.run('inventory', true, (s) => adjust(s, body));
  }

  @Post('payables/:id/settlements')
  @HttpCode(200)
  @RequirePermission('business:payables:read', 'business:payables:update')
  @AuditOperation({
    resource: 'business.supply',
    action: 'settle',
    redactBody: true,
    resourceIdField: 'id',
  })
  @ApiOkResponse({ type: dto.SupplyResultDto })
  settle(
    @Param('id') id: string,
    @Body() body: dto.SupplySettlementDto,
  ): Promise<dto.SupplyResultDto> {
    return this.service.run('payables', true, (s) => settle(s, id, body));
  }
}
