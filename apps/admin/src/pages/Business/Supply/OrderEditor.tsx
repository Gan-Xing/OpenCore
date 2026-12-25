import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import {
  purchaseAmount,
  requiresFinance,
  type SupplyChoice,
  type SupplyContract,
  type SupplyOrder,
  type SupplyPrice,
} from '@opencore/sdk';
import { Alert, Button, DatePicker, Form, Input, Spin } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useEffect, useState } from 'react';
import { api, token } from './client';
import { amount, numberRule, quantity, useSupply } from './presentation';
import { Failed, Lookup, Popup, ruleFailure } from './Shared';
import styles from './supply.less';

type Draft = {
  contractId?: string;
  demandId?: string;
  supplierId?: string;
  warehouseId: string;
  sourceRecordId?: string;
  dueDate: Dayjs;
  reviewerId?: string;
  financeId?: string;
  note?: string;
  lines: SupplyPrice[];
};
export type StartOrder = {
  contractId?: string;
  contractLabel?: string;
  demandId?: string;
  original?: SupplyOrder;
};
export function OrderEditor({
  area,
  start,
  done,
  close,
}: {
  area: 'procurement' | 'fulfillment';
  start: StartOrder;
  done: () => void;
  close: () => void;
}) {
  const { t, can, permissions } = useSupply();
  const [form] = Form.useForm<Draft>();
  const purchase = area === 'procurement';
  const [request, setRequest] = useState<SupplyChoice>();
  const [link, setLink] = useState<SupplyContract | SupplyChoice>();
  const [busy, setBusy] = useState(false);
  const [failed, fail] = useState(false);
  const [stamp, retry] = useState(0);
  const watched = Form.useWatch('lines', form) as SupplyPrice[] | undefined;
  const reviewer = Form.useWatch('reviewerId', form);
  const contractId = Form.useWatch('contractId', form);
  const demandId = Form.useWatch('demandId', form);
  const { original } = start;
  const initial: Partial<Draft> = {
    contractId: start.contractId,
    demandId: start.demandId,
    supplierId: original?.supplierId,
    warehouseId: original?.warehouseId,
    note: original?.note,
    dueDate: original ? dayjs(original.dueDate) : dayjs().add(7, 'day'),
    lines: original?.lines.map((l) => ({
      productId: l.productId,
      quantity: l.quantity,
      unitPrice: l.unitPrice ?? '',
    })) ?? [{ quantity: '1', productId: '', unitPrice: '' }],
  };
  const ref = purchase ? demandId : contractId;
  useEffect(() => {
    let active = true;
    setLink(undefined);
    fail(false);
    setBusy(!!ref);
    if (!ref) return;
    const task: Promise<SupplyChoice | SupplyContract | undefined> = purchase
      ? api
          .purchaseOptions(token(), { resource: 'demand', id: ref })
          .then((p) => p.items[0])
      : api.contract(token(), ref);
    task
      .then((value) => {
        if (!active) return;
        if (!value) {
          fail(true);
          return;
        }
        setLink(value);
        if ('lines' in value) {
          form.setFieldsValue({
            lines: value.lines.length
              ? value.lines.map((l) => ({
                  productId: l.productId,
                  quantity: l.quantity,
                  unitPrice: '',
                }))
              : [{ productId: '', quantity: '1', unitPrice: '' }],
          });
        } else {
          form.setFieldsValue({
            warehouseId: value.warehouseId,
            dueDate: value.date ? dayjs(value.date) : dayjs().add(7, 'day'),
            lines:
              value.suggestions?.map((l) => ({
                productId: l.productId,
                quantity: l.quantity,
                unitPrice: '',
              })) ?? [],
          });
        }
      })
      .catch(() => {
        if (active) fail(true);
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [ref, form, purchase, stamp]);
  const contract = link && 'lines' in link ? link : undefined;
  const demand = link && 'suggestions' in link ? link : undefined;
  const locked = !!contract?.quoteNumber;
  const noDemand = !!demand && !demand.suggestions?.length;
  const total = previewPurchase(watched);
  const doubleCheck = total !== undefined && requiresFinance(total);
  const lineLabel = (i: number) => {
    const productId = watched?.[i]?.productId;
    const item = (contract?.lines ?? original?.lines)?.find(
      (l) => l.productId === productId,
    );
    return item
      ? item.sku + ' · ' + item.name + ' (' + item.unit + ')'
      : demand?.suggestions?.find((a) => a.productId === productId)?.label;
  };
  const submit = async (v: Draft, commandKey: string) => {
    if (
      !v.lines?.length ||
      new Set(v.lines.map((l) => l.productId)).size !== v.lines.length
    )
      ruleFailure(
        t(
          '请至少选择一件商品，相同商品请合并数量。',
          'Enter one or more products without duplicates.',
        ),
      );
    const common = {
      commandKey,
      warehouseId: v.warehouseId,
      dueDate: v.dueDate.format('YYYY-MM-DD'),
    };
    if (purchase) {
      if (
        !v.supplierId ||
        !v.reviewerId ||
        !v.note?.trim() ||
        (doubleCheck && !v.financeId)
      )
        ruleFailure(
          t(
            '请补全供应商、采购事由和审批人。',
            'Complete the supplier, reason and reviewers.',
          ),
        );
      if (!total || Number(total) <= 0)
        ruleFailure(
          t('请核对数量和单价。', 'Check the quantities and prices.'),
        );
      if (v.reviewerId === v.financeId && doubleCheck)
        ruleFailure(
          t('财务复核人须与主管不同。', 'Choose a different finance reviewer.'),
        );
      await api.createPurchase(token(), {
        ...common,
        supplierId: v.supplierId,
        note: v.note,
        reviewerId: v.reviewerId,
        financeId: doubleCheck ? v.financeId : undefined,
        sourceRecordId: v.sourceRecordId,
        demandId: v.demandId,
        lines: v.lines.map(({ quantity, unitPrice, productId }) => ({
          productId,
          quantity,
          unitPrice,
        })),
      });
    } else {
      if (!v.contractId)
        ruleFailure(t('请选择生效合同。', 'Select an active contract.'));
      await api.createSale(token(), {
        ...common,
        contractId: v.contractId,
        note: v.note,
        lines: v.lines.map(({ quantity, productId }) => ({
          productId,
          quantity,
        })),
      });
    }
  };
  const required = [{ required: true }];
  return (
    <Popup
      width={790}
      form={form}
      initial={initial}
      close={close}
      done={done}
      submit={submit}
      disabled={busy || failed || noDemand || (!!ref && !link)}
      title={
        purchase
          ? t('发起采购', 'Request a purchase')
          : t('新建销售发货单', 'Schedule a shipment')
      }
      label={
        purchase
          ? t('提交审批', 'Submit for approval')
          : t('通知仓库发货', 'Send to warehouse')
      }
    >
      {purchase ? (
        <div className={styles.formGrid}>
          <Form.Item
            name="supplierId"
            label={t('供应商', 'Supplier')}
            rules={required}
          >
            <Lookup
              area={area}
              resource="supplier"
              initialLabel={original?.partner}
            />
          </Form.Item>
          {permissions.includes('tool:studio:read') && (
            <Form.Item
              name="sourceRecordId"
              label={t('已批采购申请', 'Approved Studio request')}
            >
              <Lookup
                area={area}
                resource="request"
                placeholder={t('可选，引用工作台申请', 'Optional request')}
                onPick={(choice) => {
                  setRequest(choice);
                  if (choice)
                    form.setFieldsValue({
                      note: choice.name,
                      dueDate: choice.date
                        ? dayjs(choice.date)
                        : form.getFieldValue('dueDate'),
                    });
                }}
              />
            </Form.Item>
          )}
          {(can('inventory', 'read') || can('fulfillment', 'read')) && (
            <Form.Item
              name="demandId"
              label={t('关联销售缺口', 'Sales shortage')}
            >
              <Lookup
                area={area}
                resource="demand"
                placeholder={t('可选，按销售单补货', 'Optional sales order')}
                initialLabel={demand?.label}
                onPick={(v) => {
                  if (!v)
                    form.setFieldsValue({
                      lines: [{ productId: '', quantity: '1', unitPrice: '' }],
                    });
                }}
              />
            </Form.Item>
          )}
        </div>
      ) : (
        <Form.Item
          name="contractId"
          label={t('生效合同', 'Active contract')}
          rules={required}
        >
          <Lookup
            area={area}
            resource="contract"
            initialLabel={
              contract
                ? contract.number + ' · ' + contract.customer
                : start.contractLabel
            }
            clear={false}
          />
        </Form.Item>
      )}
      {request && (
        <Alert
          type="info"
          showIcon
          title={
            t('已批上限', 'Approved limit') +
            ' · ' +
            amount(request.amount) +
            ' / ' +
            t('数量 ', 'Quantity ') +
            request.quantity
          }
        />
      )}
      {busy && <Spin />}
      {failed && <Failed retry={() => retry((i) => i + 1)} />}
      {noDemand && (
        <Alert
          type="warning"
          showIcon
          title={t(
            '当前库存和在途采购已覆盖本单。',
            'Available stock and incoming purchases cover this order.',
          )}
        />
      )}
      {contract && (
        <Alert
          type="info"
          showIcon
          title={[
            contract.customer,
            amount(contract.amount, contract.currency),
            contract.quoteNumber
              ? t('已同步报价 ', 'From quote ') + contract.quoteNumber
              : t('请按合同添加商品', 'Enter products from the contract'),
          ].join(' · ')}
        />
      )}
      <div className={styles.formGrid}>
        <Form.Item
          name="warehouseId"
          label={t('仓库', 'Warehouse')}
          rules={required}
        >
          <Lookup
            area={area}
            resource="warehouse"
            disabled={!!demand}
            initialLabel={
              demand?.label.split(' · ').slice(1).join(' · ') ??
              original?.warehouse
            }
          />
        </Form.Item>
        <Form.Item
          name="dueDate"
          label={
            purchase
              ? t('预计到货日', 'Expected delivery')
              : t('约定发货日', 'Ship by')
          }
          rules={required}
        >
          <DatePicker data-testid="supply-due" />
        </Form.Item>
      </div>
      <Form.List name="lines">
        {(fields, { add, remove }) => (
          <>
            {fields.map(({ key, name }) => (
              <div key={key} className={styles.productLine}>
                <Form.Item
                  name={[name, 'productId']}
                  rules={required}
                  label={t('商品', 'Product')}
                >
                  <Lookup
                    area={area}
                    resource="product"
                    test={'product-' + name}
                    disabled={locked || !!demand}
                    initialLabel={lineLabel(name)}
                    clear={false}
                  />
                </Form.Item>
                <Form.Item
                  name={[name, 'quantity']}
                  label={t('数量', 'Quantity')}
                  rules={[...required, numberRule(t)]}
                >
                  <Input
                    data-testid={'supply-quantity-' + name}
                    inputMode="decimal"
                    disabled={locked}
                    maxLength={15}
                  />
                </Form.Item>
                {purchase ? (
                  <Form.Item
                    name={[name, 'unitPrice']}
                    label={t('含税单价（元）', 'Unit price (CNY)')}
                    rules={[...required, numberRule(t)]}
                  >
                    <Input
                      inputMode="decimal"
                      maxLength={15}
                      data-testid={'supply-price-' + name}
                    />
                  </Form.Item>
                ) : (
                  <div />
                )}
                {!locked && (
                  <Button
                    style={{ marginTop: 30 }}
                    disabled={fields.length < 2}
                    type="text"
                    aria-label={t('删除明细', 'Remove item')}
                    icon={<DeleteOutlined />}
                    onClick={() => remove(name)}
                  />
                )}
              </div>
            ))}
            {!locked && !demand && fields.length < 50 && (
              <Button
                icon={<PlusOutlined />}
                onClick={() => add({ quantity: '1' })}
              >
                {t('添加商品', 'Add product')}
              </Button>
            )}
          </>
        )}
      </Form.List>
      {purchase && (
        <>
          <div className={styles.total} data-testid="supply-total">
            <span>{t('采购总额', 'Purchase total')}</span>
            <strong>{amount(total)}</strong>
          </div>
          <div className={styles.formGrid}>
            <Form.Item
              name="reviewerId"
              label={t('主管审批人', 'Manager')}
              rules={required}
            >
              <Lookup area={area} resource="reviewer" />
            </Form.Item>
            {doubleCheck && (
              <Form.Item
                name="financeId"
                preserve={false}
                label={t('财务复核人 · 满一万元', 'Finance review · ¥10,000+')}
                rules={required}
              >
                <Lookup area={area} resource="finance" exclude={reviewer} />
              </Form.Item>
            )}
          </div>
        </>
      )}
      <Form.Item
        label={
          purchase ? t('采购事由', 'Reason') : t('发货说明', 'Shipment note')
        }
        name="note"
        rules={purchase ? [{ required: true, whitespace: true }] : []}
      >
        <Input.TextArea data-testid="supply-note" maxLength={500} rows={2} />
      </Form.Item>
    </Popup>
  );
}
export function previewPurchase(lines?: SupplyPrice[]) {
  if (!lines?.length) return undefined;
  try {
    return purchaseAmount(lines);
  } catch {
    return undefined;
  }
}
