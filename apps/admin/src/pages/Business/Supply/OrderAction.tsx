import type {
  SupplyOrder,
  SupplyArea,
  SupplyPostingKind,
  SupplyStep,
  SupplyPaymentKind,
} from '@opencore/sdk';
import { Alert, Button, Flex, Form, Input, Typography } from 'antd';
import { history } from '@umijs/max';
import {
  approveOpenCoreApprovalLiteRequest,
  rejectOpenCoreApprovalLiteRequest,
} from '@/services/opencore/platform';
import { api, token } from './client';
import { Popup, ruleFailure } from './Shared';
import {
  amount,
  numberRule,
  quantity,
  remaining,
  useSupply,
  verb,
} from './presentation';
import styles from './supply.less';

type Operation =
  | SupplyStep
  | SupplyPostingKind
  | SupplyPaymentKind
  | 'approve'
  | 'reject';
export type PendingAction = { row: SupplyOrder; action: Operation };
type ActionsProps = {
  area: SupplyArea;
  row: SupplyOrder;
  act: (item: PendingAction) => void;
  retry?: (row: SupplyOrder) => void;
  detail?: boolean;
};

export function Actions({ row, act, area, retry, detail }: ActionsProps) {
  const { t, can, permissions } = useSupply();
  const { status, kind, contractId } = row;
  const buy = kind === 'purchase';
  const toPost = status === 'ordered' || status === 'partial';
  const hasItems = row.lines.some((l) => Number(l.fulfilled) > 0);
  const canRequest =
    can('procurement', 'create') &&
    can('procurement', 'read') &&
    permissions.includes('collaboration:approval-lite:create') &&
    permissions.includes('collaboration:approval-lite:read');
  const button = (action: Operation, danger = false) => (
    <Button
      data-testid={`supply-do-${action}`}
      size={detail ? 'middle' : 'small'}
      danger={danger}
      type={detail && !danger ? 'primary' : 'link'}
      onClick={() => act({ row, action })}
    >
      {verb(t, action)}
    </Button>
  );
  const canApprove = row.approvals.some((a) => a.canDecide);
  const buyer = can('procurement', 'manage');
  return (
    <Flex align="center" wrap gap={detail ? 8 : 5}>
      {area === 'procurement' && (
        <>
          {canApprove && detail && (
            <>
              {button('approve')}
              {button('reject', true)}
            </>
          )}
          {buyer && status === 'approved' && button('place')}
          {retry &&
            canRequest &&
            ['rejected', 'cancelled'].includes(status) && (
              <Button size="small" type="link" onClick={() => retry(row)}>
                {t('重新申请', 'Reapply')}
              </Button>
            )}
          {detail &&
            ((['pending', 'review', 'approved'].includes(status) &&
              (buyer || (row.mine && canRequest))) ||
              (status === 'ordered' &&
                buyer &&
                !row.history.some((e) => e.action === 'receive'))) &&
            button('cancel', true)}
          {detail &&
            buyer &&
            ['partial', 'ordered', 'received'].includes(status) &&
            button('close')}
        </>
      )}
      {area === 'fulfillment' && (
        <>
          {toPost &&
            canRequest &&
            row.lines.some((l) => Number(l.shortage) > 0) && (
              <Button
                type="link"
                size="small"
                data-testid="supply-replenish"
                onClick={() =>
                  history.push(
                    '/business/procurement?demand=' +
                      encodeURIComponent(row.id),
                  )
                }
              >
                {t('缺货采购', 'Replenish')}
              </Button>
            )}
          {detail &&
            can(area, 'manage') &&
            status === 'ordered' &&
            !row.history.some((e) => e.action === 'ship') &&
            button('cancel', true)}
          {detail &&
            can(area, 'manage') &&
            ['ordered', 'partial', 'shipped'].includes(status) &&
            button('close')}
          {detail &&
            contractId &&
            permissions.includes('business:commerce:read') && (
              <Button
                data-testid="supply-show-receivables"
                onClick={() =>
                  history.push(
                    '/business/receivables?contractId=' +
                      encodeURIComponent(contractId),
                  )
                }
              >
                {t('查看应收', 'Receivables')}
              </Button>
            )}
        </>
      )}
      {area === 'inventory' && can(area, buy ? 'create' : 'update') && (
        <>
          {toPost && button(buy ? 'receive' : 'ship')}
          {hasItems && button(buy ? 'returnPurchase' : 'returnSale', true)}
        </>
      )}
      {area === 'payables' &&
        can(area, 'update') &&
        Number(row.balance) !== 0 &&
        button(Number(row.balance) > 0 ? 'pay' : 'refund')}
    </Flex>
  );
}
type Values = {
  amount?: string;
  reference?: string;
  note?: string;
  quantities?: string[];
};
export function OrderAction({
  item,
  close,
  done,
  updated,
}: {
  updated?: boolean;
  item: PendingAction;
  close: () => void;
  done: () => void;
}) {
  const { t, can, username } = useSupply();
  const { action, row } = item;
  const [form] = Form.useForm<Values>();
  const posting = ['receive', 'returnPurchase', 'ship', 'returnSale'].includes(
    action,
  );
  const returning = action === 'returnPurchase' || action === 'returnSale';
  const settlement = action === 'pay' || action === 'refund';
  const needNote = returning || ['reject', 'cancel', 'close'].includes(action);
  const step = action as SupplyPostingKind;
  const eligible = posting
    ? row.lines.filter((l) => Number(remaining(l, step)) > 0)
    : [];
  const submit = async (v: Values, commandKey: string) => {
    const common = {
      revision: row.revision,
      commandKey,
      note: v.note?.trim() || undefined,
    };
    if (posting) {
      const lines = eligible.flatMap((l, i) => {
        const qty = v.quantities?.[i];
        if (!qty || Number(qty) === 0) return [];
        if (Number(qty) > Number(remaining(l, step)))
          ruleFailure(
            t('数量超过剩余可操作数量', 'Quantity exceeds the remaining limit'),
          );
        return [{ productId: l.productId, quantity: qty }];
      });
      if (!lines.length)
        ruleFailure(t('请至少填写一项数量', 'Enter at least one quantity'));
      const method = row.kind === 'purchase' ? api.receive : api.ship;
      await method(token(), row.id, { ...common, lines, action: step });
    } else if (action === 'pay' || action === 'refund') {
      if (!v.reference?.trim() || !v.amount)
        ruleFailure(
          t('请填写凭证号和金额。', 'Enter the voucher number and amount.'),
        );
      if (Number(v.amount) > Math.abs(Number(row.balance)))
        ruleFailure(t('金额超过待结算余额', 'Amount exceeds the balance'));
      await api.settle(token(), row.id, {
        ...common,
        action,
        amount: v.amount,
        reference: v.reference,
      });
    } else if (action === 'approve' || action === 'reject') {
      const pending = row.approvals.find((a) => a.canDecide);
      if (!pending)
        ruleFailure(t('待办已变化，请刷新。', 'Refresh the approval queue.'));
      const decide =
        action === 'approve'
          ? approveOpenCoreApprovalLiteRequest
          : rejectOpenCoreApprovalLiteRequest;
      await decide(pending.id, { actor: username ?? '', comment: common.note });
    } else {
      const method =
        row.kind === 'sale'
          ? api.transitionSale
          : can('procurement', 'manage')
            ? api.transitionPurchase
            : api.withdrawPurchase;
      await method(token(), row.id, {
        ...common,
        action: action as SupplyStep,
      });
    }
  };
  return (
    <Popup
      title={verb(t, action)}
      label={
        action === 'approve' ? t('确认通过', 'Approve') : t('确认', 'Confirm')
      }
      form={form}
      close={close}
      done={done}
      submit={submit}
      initial={{
        quantities: eligible.map((l) => (returning ? '' : remaining(l, step))),
        amount: settlement ? row.balance?.replace(/^-/, '') : undefined,
      }}
    >
      <Flex vertical gap={4} style={{ marginBottom: 14 }}>
        <Typography.Text strong>{row.partner}</Typography.Text>
        <Typography.Text type="secondary">
          {row.number} · {row.warehouse}
        </Typography.Text>
      </Flex>
      {updated && (
        <Alert
          data-testid="supply-updated"
          type="info"
          showIcon
          title={t(
            '单据已更新，以下为最新数据，请核对后确认。',
            'This document changed. Check the latest figures below before confirming.',
          )}
        />
      )}
      {action === 'close' && (
        <Alert
          type="warning"
          showIcon
          title={t(
            '结单后，未完成的数量将不再收发。已发生的库存和应付记录保留。',
            'Closing ends the remaining deliveries. Posted movements and balances are kept.',
          )}
        />
      )}
      {action === 'cancel' && (
        <Alert
          type="warning"
          showIcon
          title={t(
            '撤销后，未完成的审批将失效。',
            'Cancellation withdraws any pending review.',
          )}
        />
      )}
      {posting && (
        <>
          <Typography.Text type="secondary">
            {t(
              '部分收发时，不处理的商品填 0 或留空。',
              'Leave unused items blank or enter zero.',
            )}
          </Typography.Text>
          {eligible.map((l, i) => (
            <div key={l.productId} className={styles.itemRow}>
              <div>
                <b>{l.name}</b>
                <div className={styles.sub}>
                  {l.sku} · {t('本次上限 ', 'Limit ')}
                  {quantity(remaining(l, step))} {l.unit} ·{' '}
                  {t('现存 ', 'Stock ')}
                  {quantity(l.available)}
                </div>
              </div>
              <Form.Item
                name={['quantities', i]}
                rules={[numberRule(t, true)]}
                style={{ width: 146, flexShrink: 0 }}
              >
                <Input
                  aria-label={l.name}
                  data-testid={`supply-post-${i}`}
                  inputMode="decimal"
                  maxLength={15}
                  suffix={l.unit}
                />
              </Form.Item>
            </div>
          ))}
        </>
      )}
      {settlement ? (
        <>
          <Alert
            showIcon
            type="info"
            title={t(
              '仅登记已完成的线下收付款，不会发起转账。',
              'Records an offline settlement. No money will be transferred.',
            )}
          />
          <div className={styles.total}>
            <span>
              {action === 'pay' ? t('待付', 'To pay') : t('待退', 'To recover')}
            </span>
            <strong>{amount(row.balance?.replace(/^-/, ''))}</strong>
          </div>
          <div className={styles.formGrid}>
            <Form.Item
              name="reference"
              label={t('凭证号', 'Voucher number')}
              rules={[{ required: true, whitespace: true }]}
            >
              <Input data-testid="supply-reference" maxLength={80} />
            </Form.Item>
            <Form.Item
              name="amount"
              label={t('金额（元）', 'Amount (CNY)')}
              rules={[{ required: true }, numberRule(t)]}
            >
              <Input
                inputMode="decimal"
                data-testid="supply-payment"
                maxLength={15}
              />
            </Form.Item>
          </div>
        </>
      ) : (
        !posting &&
        row.amount && (
          <div className={styles.total}>
            <span>{t('单据金额', 'Total')}</span>
            <strong>{amount(row.amount, row.currency)}</strong>
          </div>
        )
      )}
      <Form.Item
        name="note"
        label={needNote ? t('原因', 'Reason') : t('备注', 'Note')}
        rules={needNote ? [{ required: true, whitespace: true }] : []}
        style={{ marginTop: 16 }}
      >
        <Input.TextArea
          data-testid="supply-action-note"
          rows={3}
          maxLength={500}
        />
      </Form.Item>
    </Popup>
  );
}
