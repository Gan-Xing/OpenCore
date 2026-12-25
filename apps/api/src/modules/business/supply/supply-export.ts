import type {
  SupplyFile,
  SupplyQuery,
  SupplyStatus,
  SupplyAction,
} from '@opencore/contracts';
import { createOpenCoreXlsxWorkbookBase64 } from '@opencore/system';
import { invalid, missing, type Session } from './supply-policy';
import {
  suppliers,
  warehouses,
  orders,
  stocks,
  movements,
} from './supply-read';

const names: Record<SupplyStatus, string> = {
  pending: '待主管审核',
  review: '待财务复核',
  approved: '待下单',
  rejected: '已驳回',
  ordered: '待收发',
  partial: '部分收发',
  received: '已收齐',
  shipped: '已发齐',
  closed: '已结单',
  cancelled: '已撤销',
};
const actions: Partial<Record<SupplyAction, string>> = {
  receive: '采购入库',
  returnPurchase: '采购退货',
  ship: '销售出库',
  returnSale: '销售退货',
  count: '盘点',
  transfer: '调拨',
};

type Sheet =
  | 'purchases'
  | 'sales'
  | 'payables'
  | 'tasks'
  | 'warehouses'
  | 'suppliers'
  | 'stocks'
  | 'movements';
export async function exportSheet(
  s: Session,
  sheet: Sheet,
  q: SupplyQuery,
): Promise<SupplyFile> {
  // Call the same tenant-, role- and filter-aware read path as the screen.
  // Export whitelist excludes approval comments, payment references and contacts.
  const table: string[][] = [];
  if (sheet === 'warehouses' || sheet === 'suppliers') {
    const page =
      sheet === 'warehouses'
        ? await warehouses(s, q, true)
        : await suppliers(s, q, true);
    table.push(
      ['编码', '名称', '状态'],
      ...page.items.map((r) => [r.code, r.name, r.enabled ? '启用' : '停用']),
    );
  } else if (sheet === 'stocks') {
    const page = await stocks(s, q, true);
    table.push(
      ['仓库', 'SKU', '商品', '单位', '现存量', '安全库存', '预警'],
      ...page.items.map((r) => [
        r.warehouse,
        r.sku,
        r.name,
        r.unit,
        r.onHand,
        r.minimum,
        r.low ? '需补货' : '正常',
      ]),
    );
  } else if (sheet === 'movements') {
    const page = await movements(s, q, true);
    table.push(
      [
        '业务时间 (UTC)',
        '凭单号',
        '来源单号',
        '类型',
        '仓库',
        'SKU',
        '商品',
        '单位',
        '期初',
        '变动',
        '结存',
        '登记人',
      ],
      ...page.items.map((r) => [
        r.createdAt,
        r.number,
        r.orderNumber ?? '',
        actions[r.action] ?? r.action,
        r.warehouse,
        r.sku,
        r.name,
        r.unit,
        r.before,
        r.change,
        r.after,
        r.actor,
      ]),
    );
  } else {
    const page = await orders(s, q, true);
    table.push([
      '单号',
      '往来单位',
      '仓库',
      '状态',
      '交付日',
      '明细行数',
      ...(sheet === 'tasks' ? [] : ['币种', '单据总额']),
      ...(sheet === 'payables' ? ['净入库额', '净付款', '待付余额'] : []),
      ...(sheet === 'sales' ? ['登记应收', '已回款'] : []),
    ]);
    for (const r of page.items)
      table.push([
        r.number,
        r.partner,
        r.warehouse,
        names[r.status],
        r.dueDate,
        String(r.lines.length),
        ...(sheet === 'tasks'
          ? []
          : [r.currency ?? missing(), r.amount ?? missing()]),
        ...(sheet === 'payables'
          ? [
              r.receivedValue ?? missing(),
              r.paid ?? missing(),
              r.balance ?? missing(),
            ]
          : []),
        ...(sheet === 'sales' ? [r.receivable ?? '', r.collected ?? ''] : []),
      ]);
  }
  if (table.length > 1001)
    invalid(
      'Narrow the export to 1,000 records.',
      '请将导出范围缩小至 1000 行以内。',
    );
  const generatedAt = new Date().toISOString();
  return {
    fileName: sheet + '-' + generatedAt.slice(0, 10) + '.xlsx',
    contentBase64: createOpenCoreXlsxWorkbookBase64({
      worksheetRows: table,
      sheetName: sheet,
      generatedAt,
    }),
  };
}
