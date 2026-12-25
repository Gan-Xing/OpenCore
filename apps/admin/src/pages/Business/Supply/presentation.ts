import type {
  SupplyAction,
  SupplyKind,
  SupplyStatus,
  SupplyOrder,
  SupplyPostingKind,
  SupplyArea,
} from '@opencore/sdk';
import { useIntl, useModel } from '@umijs/max';
import dayjs from 'dayjs';

export type Translate = (zh: string, en: string) => string;
export function useSupply() {
  const { locale } = useIntl();
  const { initialState } = useModel('@@initialState');
  const permissions = initialState?.permissions ?? [];
  const t: Translate = (zh, en) => (locale?.startsWith('en') ? en : zh);
  const can = (area: SupplyArea, action: string) =>
    permissions.includes(`business:${area}:${action}`);
  return { t, can, permissions, username: initialState?.currentUser?.username };
}
const stages: Record<SupplyStatus, [string, string, string]> = {
  pending: ['待主管审批', 'Manager review', 'gold'],
  review: ['待财务复核', 'Finance review', 'gold'],
  approved: ['待下单', 'Approved', 'blue'],
  rejected: ['已驳回', 'Rejected', 'red'],
  ordered: ['待收发', 'Ready', 'blue'],
  partial: ['部分收发', 'Partial', 'cyan'],
  received: ['已收齐', 'Received', 'green'],
  shipped: ['已发齐', 'Shipped', 'green'],
  closed: ['已结单', 'Closed', 'default'],
  cancelled: ['已撤销', 'Cancelled', 'default'],
};
export function stage(t: Translate, status: SupplyStatus, kind?: SupplyKind) {
  const [zh, en, color] = stages[status];
  if (status === 'ordered' && kind)
    return {
      label:
        kind === 'sale'
          ? t('待发货', 'Ready to ship')
          : t('待收货', 'Awaiting receipt'),
      color,
    };
  if (status === 'partial' && kind)
    return {
      label:
        kind === 'sale'
          ? t('部分发货', 'Partly shipped')
          : t('部分到货', 'Partly received'),
      color,
    };
  return { label: t(zh, en), color };
}
const verbs: Record<SupplyAction, [string, string]> = {
  submit: ['提交', 'Submit'],
  approve: ['主管通过', 'Manager approved'],
  review: ['财务复核通过', 'Finance approved'],
  reject: ['驳回', 'Reject'],
  place: ['确认下单', 'Place order'],
  cancel: ['撤销', 'Cancel order'],
  close: ['结单', 'Close order'],
  receive: ['采购入库', 'Receive goods'],
  ship: ['销售出库', 'Ship goods'],
  returnPurchase: ['采购退货', 'Return to supplier'],
  returnSale: ['销售退货', 'Customer return'],
  pay: ['登记付款', 'Record payment'],
  refund: ['登记退款', 'Record refund'],
  count: ['盘点', 'Count stock'],
  transfer: ['调拨', 'Transfer'],
  minimum: ['安全库存', 'Safety stock'],
};
export function verb(t: Translate, value: SupplyAction) {
  return t(...verbs[value]);
}
export function amount(value?: string, currency = 'CNY') {
  if (value == null) return '—';
  const [whole, fraction] = value.replace(/^-/, '').split('.');
  const sign = value.startsWith('-') ? '-' : '';
  return (
    sign +
    (currency === 'CNY' ? '¥' : currency + ' ') +
    whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') +
    '.' +
    (fraction ?? '').padEnd(2, '0')
  );
}
export function quantity(v?: string) {
  return v?.replace(/\.00$/, '').replace(/(\.\d)0$/, '$1') ?? '—';
}
export function today() {
  return dayjs().format('YYYY-MM-DD');
}
export function dayText(at: string) {
  return dayjs(at).format('YYYY-MM-DD HH:mm');
}
export function overdue(o: SupplyOrder) {
  return (
    o.dueDate < today() &&
    ['ordered', 'partial', 'approved', 'pending', 'review'].includes(o.status)
  );
}
export function remaining(
  line: SupplyOrder['lines'][number],
  action: SupplyPostingKind,
) {
  return ['returnSale', 'returnPurchase'].includes(action)
    ? line.fulfilled
    : (
        (Math.round(Number(line.quantity) * 100) -
          Math.round(Number(line.fulfilled) * 100)) /
        100
      ).toFixed(2);
}
export function keyForCommand() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return Array.from(
    globalThis.crypto.getRandomValues(new Uint8Array(16)),
    (v) => v.toString(16).padStart(2, '0'),
  ).join('');
}
export const decimals = /^(0|[1-9][0-9]{0,11})([.][0-9]{1,2})?$/;
export function numberRule(t: Translate, allowZero = false) {
  return {
    validator: async (_: unknown, v?: string) => {
      if (v == null || v === '') return;
      if (!decimals.test(v) || (!allowZero && Number(v) <= 0))
        throw new Error(
          allowZero
            ? t(
                '请输入非负数，最多两位小数',
                'Use a non-negative number with up to two decimals',
              )
            : t(
                '请输入正数，最多两位小数',
                'Use a positive number with up to two decimals',
              ),
        );
    },
  };
}
