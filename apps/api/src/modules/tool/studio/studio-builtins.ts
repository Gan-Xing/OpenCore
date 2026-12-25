import {
  parseStudioTemplate,
  studioTemplateFormat,
  type StudioTemplateDefinition,
  type StudioTemplateItem,
} from '@opencore/contracts';

function builtin(
  definition: Omit<StudioTemplateDefinition, 'dependencies'>,
): StudioTemplateItem {
  return {
    source: 'builtin',
    template: parseStudioTemplate({
      format: studioTemplateFormat,
      version: 1,
      definition: { ...definition, dependencies: [] },
    }),
  };
}

// These are portable data definitions only. No pre-created records, accounts,
// tenant roles or global permissions are required or granted.
export const builtinTemplates: readonly StudioTemplateItem[] = [
  builtin({
    code: 'equipment',
    name: '设备管理',
    description: '登记设备、地点和原值，按使用状态汇总。',
    scope: 'all',
    fields: [
      {
        key: 'serial',
        label: '设备编号',
        kind: 'text',
        required: true,
        unique: true,
      },
      { key: 'name', label: '设备名称', kind: 'text', required: true },
      { key: 'location', label: '使用地点', kind: 'text', required: true },
      {
        key: 'state',
        label: '使用状态',
        kind: 'select',
        required: true,
        options: ['在用', '闲置', '维修', '报废'],
      },
      {
        key: 'amount',
        label: '设备原值（元）',
        kind: 'number',
        min: 0,
        required: true,
      },
      { key: 'purchased', label: '购置日期', kind: 'date' },
      { key: 'notes', label: '备注', kind: 'textarea' },
    ],
    steps: [{ name: '设备主管审核' }],
    reports: [
      { name: '设备状态与原值', groupBy: 'state', sumField: 'amount' },
      { name: '按使用地点统计', groupBy: 'location', sumField: 'amount' },
    ],
  }),
  builtin({
    code: 'supplier',
    name: '供应商管理',
    description: '维护供应商名录、联系人和准入信息。',
    scope: 'all',
    fields: [
      {
        key: 'code',
        label: '供应商编号',
        kind: 'text',
        required: true,
        unique: true,
      },
      {
        key: 'name',
        label: '供应商名称',
        kind: 'text',
        required: true,
        unique: true,
      },
      {
        key: 'category',
        label: '供应类别',
        kind: 'select',
        required: true,
        options: ['原材料', '设备', '服务', '其他'],
      },
      { key: 'contact', label: '联系人', kind: 'text', required: true },
      { key: 'phone', label: '联系电话', kind: 'text' },
      { key: 'preferred', label: '优先合作', kind: 'boolean' },
      { key: 'expires', label: '资质到期日', kind: 'date' },
      { key: 'notes', label: '准入说明', kind: 'textarea' },
    ],
    steps: [{ name: '供应商准入审核' }],
    reports: [
      { name: '供应商分类', groupBy: 'category' },
      { name: '合作优先级', groupBy: 'preferred' },
    ],
  }),
  builtin({
    code: 'purchase_request',
    name: '采购申请',
    description:
      '员工提交采购需求，主管审核，预算达到 10,000 元时追加财务复核。',
    scope: 'own',
    fields: [
      {
        key: 'number',
        label: '申请单号',
        kind: 'text',
        required: true,
        unique: true,
      },
      { key: 'department', label: '申请部门', kind: 'text', required: true },
      { key: 'item', label: '采购内容', kind: 'text', required: true },
      {
        key: 'quantity',
        label: '采购数量',
        kind: 'number',
        min: 1,
        required: true,
      },
      {
        key: 'amount',
        label: '预算总额（元）',
        kind: 'number',
        min: 0.01,
        required: true,
      },
      { key: 'needed', label: '期望到货日', kind: 'date', required: true },
      { key: 'supplier', label: '意向供应商', kind: 'text' },
      { key: 'reason', label: '申请事由', kind: 'textarea', required: true },
    ],
    steps: [
      { name: '部门主管审核' },
      {
        name: '财务复核',
        condition: { field: 'amount', op: 'gte', value: 10000 },
      },
    ],
    reports: [
      { name: '按部门汇总预算', groupBy: 'department', sumField: 'amount' },
      { name: '按采购内容汇总', groupBy: 'item', sumField: 'amount' },
    ],
  }),
];
