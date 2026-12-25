import {
  withStudioActors,
  type StudioActor,
  type StudioActors,
} from './studio-fixture';

export type TemplateActors = StudioActors & {
  buyer: StudioActor;
  lead: StudioActor;
};
export const equipmentValues = {
  serial: 'EQ-007',
  name: '精密检测仪',
  location: '一车间',
  state: '在用',
  amount: 12800,
  purchased: '2026-01-03',
  notes: 'Private inspection 401',
};
export const supplierValues = {
  code: 'V-100',
  name: '北岸测试设备',
  category: '设备',
  contact: '测试联系人',
  phone: '0123456',
  preferred: true,
  expires: '2029-12-31',
};
export const purchaseValues = {
  number: 'REQ-100',
  department: '生产部',
  item: '设备配件',
  quantity: 3,
  amount: 10000,
  needed: '2027-02-04',
  reason: '更新生产线配件',
};
export function withTemplateActors(
  verify: (actors: TemplateActors, password: string) => Promise<void>,
) {
  return withStudioActors(async (actors, password, employee) => {
    const buyer = await employee(actors.other, 'buyer', [
      'read',
      'create',
      'update',
      'import',
      'export',
    ]);
    const lead = await employee(actors.other, 'lead', ['read', 'assign']);
    await verify({ ...actors, buyer, lead }, password);
  });
}
