import {
  CheckCircleOutlined,
  EditOutlined,
  EyeOutlined,
  MinusOutlined,
  PlusOutlined,
  ReloadOutlined,
  SendOutlined,
} from '@ant-design/icons';
import {
  type ActionType,
  PageContainer,
  ProTable,
  type ProColumns,
} from '@ant-design/pro-components';
import type {
  BusinessCommerceSummary,
  BusinessContractSummary,
  BusinessCustomerSummary,
  BusinessProductSummary,
  BusinessQuoteSummary,
  BusinessReceivableSummary,
  ReceivableAgingBucket,
} from '@opencore/sdk';
import { history, useLocation, useAccess, useIntl, useModel } from '@umijs/max';
import {
  Alert,
  Button,
  Card,
  Col,
  DatePicker,
  Form,
  Input,
  Modal,
  Popconfirm,
  Row,
  Select,
  Statistic,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import zhMessages from '@/locales/zh-CN';
import { formatRequestErrorMessage } from '@/requestErrorConfig';
import {
  acceptOpenCoreBusinessQuote,
  activateOpenCoreBusinessContract,
  archiveOpenCoreBusinessContract,
  archiveOpenCoreBusinessProduct,
  archiveOpenCoreBusinessQuote,
  cancelOpenCoreBusinessReceivable,
  completeOpenCoreBusinessContract,
  createOpenCoreBusinessContract,
  createOpenCoreBusinessProduct,
  createOpenCoreBusinessQuote,
  createOpenCoreBusinessReceivable,
  getOpenCoreBusinessCommerceSummary,
  getOpenCoreBusinessContract,
  pageOpenCoreBusinessContracts,
  pageOpenCoreBusinessCustomers,
  pageOpenCoreBusinessProducts,
  pageOpenCoreBusinessQuotes,
  pageOpenCoreBusinessReceivables,
  recordOpenCoreBusinessReceivablePayment,
  submitOpenCoreBusinessQuote,
  updateOpenCoreBusinessContract,
  updateOpenCoreBusinessProduct,
  updateOpenCoreBusinessQuote,
  updateOpenCoreBusinessReceivable,
} from '@/services/opencore/platform';
import {
  CurrentPageExportButton,
  type CurrentPageExportColumn,
} from '../../shared/CurrentPageExportButton';
import { CustomerPicker } from './CustomerPicker';
import { ReadOnlyDetailDrawer } from '../../shared/ReadOnlyDetailDrawer';

import {
  agingBuckets,
  currencyAmounts,
  ReceivableAging,
} from './ReceivableOverview';

type DirectoryName = 'products' | 'contracts' | 'quotes';
type Lookup = (directory: DirectoryName, keyword: string) => void;
function includeMatches<T extends { id: string }>(
  items: readonly T[],
  additional: readonly T[],
) {
  return [
    ...new Map(
      [...items, ...additional].map((item) => [item.id, item]),
    ).values(),
  ];
}

type CommerceResourceKey = 'contracts' | 'products' | 'quotes' | 'receivables';
type CommerceRow = Record<string, unknown> & {
  id: string;
  resource: CommerceResourceKey;
  tenantId: string;
};
type FormatMessage = (
  id: string,
  defaultMessage: string,
  values?: Record<string, number | string>,
) => string;

const COMMERCE_MESSAGE_PREFIX = 'pages.business.commerce.';
const PRODUCT_STATUSES = ['active', 'inactive', 'archived'] as const;
const QUOTE_STATUSES = [
  'draft',
  'sent',
  'accepted',
  'rejected',
  'expired',
  'archived',
] as const;
const CONTRACT_STATUSES = [
  'draft',
  'active',
  'completed',
  'terminated',
  'archived',
] as const;
const RECEIVABLE_STATUSES = [
  'pending',
  'partial',
  'paid',
  'overdue',
  'canceled',
] as const;

const COMMERCE_ROUTE_TITLE_FALLBACKS: Record<CommerceResourceKey, string> = {
  contracts: 'Contracts',
  products: 'Products',
  quotes: 'Quotes',
  receivables: 'Receivables',
};

function commerceMessageId(suffix: string): string {
  return `${COMMERCE_MESSAGE_PREFIX}${suffix}`;
}

function interpolateMessage(
  template: string,
  values?: Record<string, number | string>,
): string {
  if (!values) return template;

  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

function datePickerValue(value: unknown): Dayjs | undefined {
  if (!value) return undefined;
  if (typeof value === 'string' || value instanceof Date) {
    const parsed = dayjs(value);
    return parsed.isValid() ? parsed : undefined;
  }
  return dayjs.isDayjs(value) ? value : undefined;
}

function dateText(
  values: Record<string, unknown>,
  key: string,
): string | undefined {
  const value = values[key];
  if (!value) return undefined;
  if (typeof value === 'string') return value;
  if (dayjs.isDayjs(value)) return value.toISOString();
  if (value instanceof Date) return value.toISOString();
  return undefined;
}

function textValue(values: Record<string, unknown>, key: string): string {
  const value = values[key];
  if (typeof value === 'number') return String(value);
  return typeof value === 'string' ? value.trim() : '';
}

function optionalText(
  values: Record<string, unknown>,
  key: string,
): string | undefined {
  return textValue(values, key) || undefined;
}

function nullableText(
  values: Record<string, unknown>,
  key: string,
): string | null | undefined {
  return key in values ? (optionalText(values, key) ?? null) : undefined;
}

function pageNumber(value: unknown, fallback: number): number {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : fallback;
}

function getString(
  row: CommerceRow | undefined,
  key: string,
): string | undefined {
  const value = row?.[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function statusColor(value?: string): string {
  if (!value) return 'default';
  if (['accepted', 'active', 'paid'].includes(value)) return 'green';
  if (
    ['archived', 'canceled', 'overdue', 'rejected', 'terminated'].includes(
      value,
    )
  ) {
    return 'red';
  }
  if (['draft', 'pending'].includes(value)) return 'blue';
  if (['partial', 'sent'].includes(value)) return 'gold';
  return 'default';
}

function valueEnum(
  values: readonly string[],
  formatMessage: FormatMessage,
  scope: string,
) {
  return Object.fromEntries(
    values.map((value) => [
      value,
      {
        text: formatMessage(commerceMessageId(`${scope}.${value}`), value),
      },
    ]),
  );
}

function enumOptions(
  values: readonly string[],
  formatMessage: FormatMessage,
  scope: string,
) {
  return values.map((value) => ({
    label: formatMessage(commerceMessageId(`${scope}.${value}`), value),
    value,
  }));
}

function rowify<T extends { id: string; tenantId: string }>(
  resource: CommerceResourceKey,
  rows: readonly T[],
): CommerceRow[] {
  return rows.map((row) => ({
    ...(row as Record<string, unknown>),
    id: row.id,
    resource,
    tenantId: row.tenantId,
  }));
}

function resourceLabel(
  resource: CommerceResourceKey,
  formatMessage: FormatMessage,
): string {
  return formatMessage(
    commerceMessageId(`tabs.${resource}`),
    COMMERCE_ROUTE_TITLE_FALLBACKS[resource],
  );
}

function resourceStatusScope(resource: CommerceResourceKey): string {
  if (resource === 'products') return 'productStatus';
  if (resource === 'quotes') return 'quoteStatus';
  if (resource === 'contracts') return 'contractStatus';
  return 'receivableStatus';
}

function statusText(row: CommerceRow, formatMessage: FormatMessage): string {
  const status = getString(row, 'status');
  return status
    ? formatMessage(
        commerceMessageId(`${resourceStatusScope(row.resource)}.${status}`),
        status,
      )
    : '-';
}

function canEdit(row: CommerceRow): boolean {
  if (row.resource === 'products')
    return getString(row, 'status') !== 'archived';
  if (row.resource === 'quotes') return getString(row, 'status') === 'draft';
  if (row.resource === 'contracts') {
    return !['archived', 'completed', 'terminated'].includes(
      getString(row, 'status') ?? '',
    );
  }
  return !['canceled', 'paid'].includes(getString(row, 'status') ?? '');
}

function editableValues(row: CommerceRow): Record<string, unknown> {
  return {
    ...row,
    dueAt: datePickerValue(row.dueAt),
    effectiveFrom: datePickerValue(row.effectiveFrom),
    effectiveTo: datePickerValue(row.effectiveTo),
    signedAt: datePickerValue(row.signedAt),
    validUntil: datePickerValue(row.validUntil),
  };
}

function createExportColumns(
  resource: CommerceResourceKey,
  formatMessage: FormatMessage,
): CurrentPageExportColumn<CommerceRow>[] {
  const common: CurrentPageExportColumn<CommerceRow>[] = [
    {
      title: formatMessage(commerceMessageId('fields.tenant'), 'Tenant'),
      dataIndex: 'tenantId',
    },
    {
      title: formatMessage(commerceMessageId('fields.number'), 'Number'),
      dataIndex: 'number',
    },
    {
      title: formatMessage(commerceMessageId('fields.name'), 'Name'),
      dataIndex: 'name',
    },
    {
      title: formatMessage(commerceMessageId('fields.currency'), 'Currency'),
      dataIndex: 'currency',
    },
    {
      title: formatMessage(commerceMessageId('fields.status'), 'Status'),
      dataIndex: 'status',
      renderText: (record) => statusText(record, formatMessage),
    },
  ];

  if (resource === 'products') {
    return [
      {
        title: formatMessage(commerceMessageId('fields.sku'), 'SKU'),
        dataIndex: 'sku',
      },
      ...common.filter((column) => column.dataIndex !== 'number'),
      {
        title: formatMessage(
          commerceMessageId('fields.listPrice'),
          'List Price',
        ),
        dataIndex: 'listPrice',
      },
    ];
  }

  return [
    ...common,
    {
      title: formatMessage(commerceMessageId('fields.customer'), 'Customer'),
      dataIndex: 'customerName',
    },
    {
      title: formatMessage(commerceMessageId('fields.amount'), 'Amount'),
      dataIndex: resource === 'quotes' ? 'totalAmount' : 'amount',
    },
    ...(resource === 'receivables'
      ? [
          {
            title: formatMessage(
              commerceMessageId('fields.contract'),
              'Contract',
            ),
            dataIndex: 'contractName',
          },
          {
            title: formatMessage(
              commerceMessageId('fields.paidAmount'),
              'Paid',
            ),
            dataIndex: 'paidAmount',
          },
          {
            title: formatMessage(
              commerceMessageId('fields.balance'),
              'Outstanding',
            ),
            dataIndex: 'balance',
          },
          {
            title: formatMessage(commerceMessageId('fields.dueAt'), 'Due At'),
            dataIndex: 'dueAt',
          },
          {
            title: formatMessage(
              commerceMessageId('fields.overdueDays'),
              'Days overdue',
            ),
            dataIndex: 'overdueDays',
          },
        ]
      : [
          {
            title: formatMessage(commerceMessageId('fields.owner'), 'Owner'),
            dataIndex: 'owner',
          },
        ]),
  ];
}

export default function CommerceWorkspace({
  activeResource,
}: {
  activeResource: CommerceResourceKey;
}) {
  const intl = useIntl();
  const { initialState } = useModel('@@initialState');
  const formatMessage: FormatMessage = useCallback(
    (id, defaultMessage, values) => {
      const zhMessage =
        intl.locale?.toLowerCase().startsWith('zh') &&
        id.startsWith(COMMERCE_MESSAGE_PREFIX)
          ? (zhMessages as Record<string, string>)[id]
          : undefined;
      if (zhMessage) {
        return interpolateMessage(zhMessage, values);
      }

      return values
        ? intl.formatMessage({ id, defaultMessage }, values)
        : intl.formatMessage({ id, defaultMessage });
    },
    [intl],
  );
  const access = useAccess();
  const { search, pathname } = useLocation();
  const contractId =
    activeResource === 'receivables'
      ? new URLSearchParams(search).get('contractId') || undefined
      : undefined;
  const actionRef = useRef<ActionType | undefined>(undefined);
  const [entityForm] = Form.useForm<Record<string, unknown>>();
  const [paymentForm] = Form.useForm<Record<string, unknown>>();
  const [summary, setSummary] = useState<BusinessCommerceSummary>();
  const [onlyCustomer, setOnlyCustomer] = useState<BusinessCustomerSummary>();
  const [products, setProducts] = useState<readonly BusinessProductSummary[]>(
    [],
  );
  const [quotes, setQuotes] = useState<readonly BusinessQuoteSummary[]>([]);
  const [contracts, setContracts] = useState<
    readonly BusinessContractSummary[]
  >([]);
  const [tableRows, setTableRows] = useState<CommerceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string>();
  const [selected, setSelected] = useState<CommerceRow>();
  const [editing, setEditing] = useState<CommerceRow>();
  const [entityResource, setEntityResource] = useState<CommerceResourceKey>();
  const [paymentTarget, setPaymentTarget] = useState<CommerceRow>();
  const paymentPending = useRef(false);
  const entityPending = useRef(false);
  const [term, setTerm] = useState<{
    directory: DirectoryName;
    keyword: string;
  }>();
  const lookup: Lookup = (directory, keyword) =>
    setTerm({ directory, keyword: keyword.trim() });
  useEffect(() => {
    if (!term?.keyword || !entityResource) return;
    const { directory, keyword } = term;
    const q = { page: 1, pageSize: 100, keyword };
    let active = true;
    const fetchOptions = async () => {
      if (directory === 'products') {
        const result = await pageOpenCoreBusinessProducts({
          ...q,
          status: 'active',
        });
        if (active) setProducts((old) => includeMatches(old, result.items));
      } else if (directory === 'contracts' && !contractId) {
        const result = await pageOpenCoreBusinessContracts(q);
        if (active) setContracts((old) => includeMatches(old, result.items));
      } else if (directory === 'quotes') {
        const result = await pageOpenCoreBusinessQuotes({
          ...q,
          status: 'accepted',
        });
        if (active) setQuotes((old) => includeMatches(old, result.items));
      }
    };
    const timeout = window.setTimeout(
      () =>
        void fetchOptions().catch((e) => {
          if (active) message.error(formatRequestErrorMessage(e));
        }),
      250,
    );
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [term, entityResource, contractId]);
  const [submitting, setSubmitting] = useState(false);

  const loadCommerce = async () => {
    setLoading(true);
    try {
      const canWrite = access.canCreateCommerce || access.canUpdateCommerce;
      const [
        summaryResult,
        productPage,
        customerPage,
        quotePage,
        contractPage,
      ] = await Promise.all([
        getOpenCoreBusinessCommerceSummary(),
        canWrite && activeResource === 'quotes'
          ? pageOpenCoreBusinessProducts({ page: 1, pageSize: 100 })
          : undefined,
        access.canReadBusinessCore &&
        access.canCreateCommerce &&
        ['quotes', 'contracts'].includes(activeResource)
          ? pageOpenCoreBusinessCustomers({ page: 1, pageSize: 1 })
          : undefined,
        canWrite && activeResource === 'contracts'
          ? pageOpenCoreBusinessQuotes({
              page: 1,
              pageSize: 100,
              status: 'accepted',
            })
          : undefined,
        contractId
          ? getOpenCoreBusinessContract(contractId).then((item) => ({
              items: [item],
            }))
          : canWrite && activeResource === 'receivables'
            ? pageOpenCoreBusinessContracts({ page: 1, pageSize: 100 })
            : undefined,
      ]);
      setSummary(summaryResult);
      setProducts(productPage?.items ?? []);
      // With multiple options, never silently bill the most recently created customer.
      setOnlyCustomer(
        customerPage?.total === 1 ? customerPage.items[0] : undefined,
      );
      setQuotes(quotePage?.items ?? []);
      setContracts(contractPage?.items ?? []);
      setLoadError(undefined);
    } catch (error: unknown) {
      setSummary(undefined);
      setLoadError(
        error instanceof Error
          ? error.message
          : formatMessage(
              commerceMessageId('load.failure'),
              'Unable to load commerce data.',
            ),
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCommerce();
  }, [
    activeResource,
    contractId,
    access.canCreateCommerce,
    access.canUpdateCommerce,
    access.canReadBusinessCore,
  ]);

  useEffect(() => {
    setSelected(undefined);
    setTableRows([]);
    actionRef.current?.reload();
  }, [activeResource]);

  const reloadCommerce = async () => {
    await loadCommerce();
    actionRef.current?.reload();
  };

  const closeEntityModal = () => {
    setTerm(undefined);
    setEntityResource(undefined);
    setEditing(undefined);
    entityForm.resetFields();
  };

  const openCreate = (resource: CommerceResourceKey) => {
    entityForm.resetFields();
    const product = products.find((item) => item.status === 'active');
    const linked = contracts.find((item) => item.id === contractId);
    entityForm.setFieldsValue({
      amount:
        linked && linked.receivableCount === 0
          ? linked.amount
          : resource === 'receivables'
            ? undefined
            : '0',
      contractId,
      currency: resource === 'quotes' ? (product?.currency ?? 'CNY') : 'CNY',
      customerId: onlyCustomer?.id,
      discountRate: '0',
      dueAt: dayjs().add(14, 'day'),
      lines: [
        {
          discountRate: '0',
          productId: product?.id,
          quantity: '1',
          taxRate: product?.taxRate ?? '0',
          unit: product?.unit ?? 'unit',
          unitPrice: product?.listPrice ?? '0',
        },
      ],
      listPrice: '0',
      owner: initialState?.currentUser?.username,
      status: 'active',
      taxRate: '0',
      unit: 'unit',
    });
    setEditing(undefined);
    setEntityResource(resource);
  };

  const openEdit = (row: CommerceRow) => {
    entityForm.resetFields();
    const fields = editableValues(row);
    if (row.resource === 'quotes' && Array.isArray(row.lines)) {
      fields.lines = row.lines.map((line) => ({
        ...line,
        productId: matchQuoteProduct(line, products)?.id,
      }));
    }
    entityForm.setFieldsValue(fields);
    setEditing(row);
    setEntityResource(row.resource);
  };

  const openPayment = (row: CommerceRow) => {
    if (paymentPending.current) return;
    paymentForm.resetFields();
    setPaymentTarget(row);
  };

  const closePayment = () => {
    setPaymentTarget(undefined);
    paymentForm.resetFields();
  };

  const submitEntity = async () => {
    if (!entityResource || entityPending.current) return;
    entityPending.current = true;
    setSubmitting(true);
    try {
      const values = await entityForm.validateFields();
      if (entityResource === 'products') {
        const body = {
          category: nullableText(values, 'category') ?? undefined,
          currency: optionalText(values, 'currency'),
          description: nullableText(values, 'description') ?? undefined,
          listPrice: optionalText(values, 'listPrice'),
          name: textValue(values, 'name'),
          sku: textValue(values, 'sku'),
          status: optionalText(values, 'status') as 'active' | 'inactive',
          taxRate: optionalText(values, 'taxRate'),
          unit: optionalText(values, 'unit'),
        };
        if (editing) await updateOpenCoreBusinessProduct(editing.id, body);
        else await createOpenCoreBusinessProduct(body);
      } else if (entityResource === 'quotes') {
        const body = {
          currency: optionalText(values, 'currency'),
          customerId: textValue(values, 'customerId'),
          lines: normalizeQuoteLines(values.lines, products),
          name: textValue(values, 'name'),
          opportunityId: optionalText(values, 'opportunityId'),
          owner: textValue(values, 'owner'),
          remark: nullableText(values, 'remark') ?? undefined,
          validUntil: dateText(values, 'validUntil'),
        };
        if (editing) await updateOpenCoreBusinessQuote(editing.id, body);
        else await createOpenCoreBusinessQuote(body);
      } else if (entityResource === 'contracts') {
        const body = {
          amount: optionalText(values, 'amount'),
          currency: optionalText(values, 'currency'),
          customerId: textValue(values, 'customerId'),
          effectiveFrom: dateText(values, 'effectiveFrom'),
          effectiveTo: dateText(values, 'effectiveTo'),
          name: textValue(values, 'name'),
          opportunityId: optionalText(values, 'opportunityId'),
          owner: textValue(values, 'owner'),
          quoteId: optionalText(values, 'quoteId'),
          remark: nullableText(values, 'remark') ?? undefined,
          signedAt: dateText(values, 'signedAt'),
        };
        if (editing) await updateOpenCoreBusinessContract(editing.id, body);
        else await createOpenCoreBusinessContract(body);
      } else {
        const body = {
          amount: optionalText(values, 'amount'),
          contractId: textValue(values, 'contractId'),
          dueAt: dateText(values, 'dueAt') ?? '',
          name: textValue(values, 'name'),
          remark: nullableText(values, 'remark') ?? undefined,
        };
        if (editing) await updateOpenCoreBusinessReceivable(editing.id, body);
        else await createOpenCoreBusinessReceivable(body);
      }
      message.success(
        formatMessage(
          commerceMessageId('messages.saved'),
          'Commerce record saved.',
        ),
      );
      closeEntityModal();
      await reloadCommerce();
    } catch (error: unknown) {
      if (error && typeof error === 'object' && 'errorFields' in error) return;
      message.error(formatRequestErrorMessage(error));
    } finally {
      entityPending.current = false;
      setSubmitting(false);
    }
  };

  const submitPayment = async () => {
    if (!paymentTarget || paymentPending.current) return;
    // Claim the submission before async validation, including same-tick clicks.
    paymentPending.current = true;
    setSubmitting(true);
    try {
      const values = await paymentForm.validateFields().catch(() => undefined);
      if (!values) return;
      await recordOpenCoreBusinessReceivablePayment(paymentTarget.id, {
        amount: textValue(values, 'amount'),
        expectedPaidAmount: textValue(paymentTarget, 'paidAmount'),
      });
      message.success(
        formatMessage(
          commerceMessageId('messages.paymentRecorded'),
          'Payment recorded.',
        ),
      );
      closePayment();
      await reloadCommerce();
    } catch (error: unknown) {
      message.error(formatRequestErrorMessage(error));
      // Refresh the list after an ambiguous response. Retries of the open form
      // still carry the original total, so an accepted request cannot be replayed.
      await reloadCommerce();
    } finally {
      paymentPending.current = false;
      setSubmitting(false);
    }
  };

  const archiveRow = async (row: CommerceRow) => {
    if (row.resource === 'products')
      await archiveOpenCoreBusinessProduct(row.id);
    if (row.resource === 'quotes') await archiveOpenCoreBusinessQuote(row.id);
    if (row.resource === 'contracts')
      await archiveOpenCoreBusinessContract(row.id);
    if (row.resource === 'receivables')
      await cancelOpenCoreBusinessReceivable(row.id);
    message.success(
      formatMessage(commerceMessageId('messages.archived'), 'Record archived.'),
    );
    await reloadCommerce();
  };

  const runStateAction = async (row: CommerceRow, action: string) => {
    try {
      if (row.resource === 'quotes' && action === 'submit') {
        await submitOpenCoreBusinessQuote(row.id);
      }
      if (row.resource === 'quotes' && action === 'accept') {
        await acceptOpenCoreBusinessQuote(row.id);
      }
      if (row.resource === 'contracts' && action === 'activate') {
        await activateOpenCoreBusinessContract(row.id);
      }
      if (row.resource === 'contracts' && action === 'complete') {
        await completeOpenCoreBusinessContract(row.id);
      }
      message.success(
        formatMessage(
          commerceMessageId('messages.actionCompleted'),
          'Commerce action completed.',
        ),
      );
      await reloadCommerce();
    } catch (error) {
      message.error(formatRequestErrorMessage(error));
    }
  };

  const requestTable = async (params: Record<string, unknown>) => {
    const page = pageNumber(params.current, 1);
    const pageSize = pageNumber(params.pageSize, 10);
    const keyword = optionalText(params, 'keyword');
    const owner = optionalText(params, 'owner');
    const status = optionalText(params, 'status');
    const customerId = optionalText(params, 'customerId');

    if (activeResource === 'products') {
      const result = await pageOpenCoreBusinessProducts({
        keyword,
        page,
        pageSize,
        status: status as BusinessProductSummary['status'] | undefined,
      });
      const data = rowify('products', result.items);
      setTableRows(data);
      return { data, success: true, total: result.total };
    }

    if (activeResource === 'quotes') {
      const result = await pageOpenCoreBusinessQuotes({
        customerId,
        keyword,
        owner,
        page,
        pageSize,
        status: status as BusinessQuoteSummary['status'] | undefined,
      });
      const data = rowify('quotes', result.items);
      setTableRows(data);
      return { data, success: true, total: result.total };
    }

    if (activeResource === 'contracts') {
      const result = await pageOpenCoreBusinessContracts({
        customerId,
        keyword,
        owner,
        page,
        pageSize,
        status: status as BusinessContractSummary['status'] | undefined,
      });
      const data = rowify('contracts', result.items);
      setTableRows(data);
      return { data, success: true, total: result.total };
    }

    const result = await pageOpenCoreBusinessReceivables({
      aging: optionalText(params, 'aging') as ReceivableAgingBucket | undefined,
      contractId,
      customerId,
      keyword,
      page,
      pageSize,
      status: status as BusinessReceivableSummary['status'] | undefined,
    });
    const data = rowify('receivables', result.items);
    setTableRows(data);
    return { data, success: true, total: result.total };
  };

  const columns: ProColumns<CommerceRow>[] = [
    {
      title: formatMessage(commerceMessageId('fields.keyword'), 'Keyword'),
      dataIndex: 'keyword',
      hideInTable: true,
    },
    {
      title: formatMessage(commerceMessageId('fields.owner'), 'Owner'),
      dataIndex: 'owner',
      hideInTable: true,
      search: ['products', 'receivables'].includes(activeResource)
        ? false
        : undefined,
    },
    {
      title: formatMessage(commerceMessageId('fields.customer'), 'Customer'),
      dataIndex: 'customerId',
      hideInTable: true,
      search:
        activeResource === 'products' || !access.canReadBusinessCore
          ? false
          : undefined,
      formItemRender: () => <CustomerPicker allowClear />,
    },
    {
      title: formatMessage(commerceMessageId('fields.status'), 'Status'),
      dataIndex: 'status',
      hideInTable: true,
      valueEnum: valueEnum(
        activeResource === 'products'
          ? PRODUCT_STATUSES
          : activeResource === 'quotes'
            ? QUOTE_STATUSES
            : activeResource === 'contracts'
              ? CONTRACT_STATUSES
              : RECEIVABLE_STATUSES,
        formatMessage,
        resourceStatusScope(activeResource),
      ),
      valueType: 'select',
    },
    {
      title: formatMessage(commerceMessageId('fields.aging'), 'Aging'),
      dataIndex: 'aging',
      hideInTable: true,
      search: activeResource === 'receivables' ? undefined : false,
      valueType: 'select',
      valueEnum: valueEnum(agingBuckets, formatMessage, 'aging'),
    },
    {
      title:
        activeResource === 'products'
          ? formatMessage(commerceMessageId('fields.sku'), 'SKU')
          : formatMessage(commerceMessageId('fields.number'), 'Number'),
      dataIndex: activeResource === 'products' ? 'sku' : 'number',
      search: false,
      width: 180,
    },
    {
      title: formatMessage(commerceMessageId('fields.name'), 'Name'),
      dataIndex: 'name',
      search: false,
      width: activeResource === 'quotes' ? 280 : 240,
      render: (_, record) => (
        <Typography.Link onClick={() => setSelected(record)}>
          {getString(record, 'name') ?? record.id}
        </Typography.Link>
      ),
    },
    {
      title: formatMessage(commerceMessageId('fields.customer'), 'Customer'),
      dataIndex: 'customerName',
      search: false,
      width: 220,
      hideInTable: activeResource === 'products',
    },
    {
      title: formatMessage(commerceMessageId('fields.contract'), 'Contract'),
      dataIndex: 'contractName',
      search: false,
      width: 220,
      hideInTable: activeResource !== 'receivables',
    },
    {
      title: formatMessage(commerceMessageId('fields.owner'), 'Owner'),
      dataIndex: 'owner',
      search: false,
      width: 120,
      hideInTable: ['products', 'receivables'].includes(activeResource),
    },
    {
      title: formatMessage(commerceMessageId('fields.status'), 'Status'),
      dataIndex: 'status',
      search: false,
      width: 130,
      render: (_, record) => (
        <>
          {(record.status !== 'overdue' || !record.isOverdue) && (
            <Tag color={statusColor(getString(record, 'status'))}>
              {statusText(record, formatMessage)}
            </Tag>
          )}
          {record.isOverdue === true && (
            <Tag color="red">
              {formatMessage(
                commerceMessageId('aging.late'),
                '{days} days overdue',
                { days: String(record.overdueDays) },
              )}
            </Tag>
          )}
        </>
      ),
    },
    {
      title: formatMessage(commerceMessageId('fields.currency'), 'Currency'),
      dataIndex: 'currency',
      search: false,
      width: 90,
    },
    {
      title:
        activeResource === 'products'
          ? formatMessage(commerceMessageId('fields.listPrice'), 'List Price')
          : activeResource === 'quotes'
            ? formatMessage(commerceMessageId('fields.totalAmount'), 'Total')
            : formatMessage(commerceMessageId('fields.amount'), 'Amount'),
      dataIndex:
        activeResource === 'quotes'
          ? 'totalAmount'
          : activeResource === 'products'
            ? 'listPrice'
            : 'amount',
      search: false,
      width: 140,
    },
    {
      title: formatMessage(commerceMessageId('fields.paidAmount'), 'Paid'),
      dataIndex: 'paidAmount',
      search: false,
      width: 120,
      hideInTable: activeResource !== 'receivables',
    },
    {
      title: formatMessage(commerceMessageId('fields.balance'), 'Outstanding'),
      dataIndex: 'balance',
      search: false,
      width: 130,
      hideInTable: activeResource !== 'receivables',
    },
    {
      title: formatMessage(commerceMessageId('fields.dueAt'), 'Due At'),
      dataIndex: 'dueAt',
      valueType: 'dateTime',
      search: false,
      width: 180,
      hideInTable: activeResource !== 'receivables',
    },
    {
      title: formatMessage(commerceMessageId('actions.column'), 'Action'),
      valueType: 'option',
      width: 300,
      render: (_, record) =>
        [
          <Tooltip
            key="detail"
            title={formatMessage(commerceMessageId('actions.detail'), 'Detail')}
          >
            <Button
              icon={<EyeOutlined />}
              onClick={() => setSelected(record)}
              size="small"
              type="link"
            />
          </Tooltip>,
          access.canUpdateCommerce && canEdit(record) ? (
            <Tooltip
              key="edit"
              title={formatMessage(commerceMessageId('actions.edit'), 'Edit')}
            >
              <Button
                icon={<EditOutlined />}
                onClick={() => openEdit(record)}
                size="small"
                type="link"
              />
            </Tooltip>
          ) : null,
          access.canUpdateCommerce &&
          record.resource === 'quotes' &&
          getString(record, 'status') === 'draft' ? (
            <Button
              icon={<SendOutlined />}
              key="submit"
              data-testid="supply-crm-submit"
              onClick={() => void runStateAction(record, 'submit')}
              size="small"
              type="link"
            >
              {formatMessage(commerceMessageId('actions.submit'), 'Submit')}
            </Button>
          ) : null,
          access.canUpdateCommerce &&
          record.resource === 'quotes' &&
          ['draft', 'sent'].includes(getString(record, 'status') ?? '') ? (
            <Button
              icon={<CheckCircleOutlined />}
              key="accept"
              data-testid="supply-crm-accept"
              onClick={() => void runStateAction(record, 'accept')}
              size="small"
              type="link"
            >
              {formatMessage(commerceMessageId('actions.accept'), 'Accept')}
            </Button>
          ) : null,
          access.canUpdateCommerce &&
          record.resource === 'contracts' &&
          getString(record, 'status') === 'draft' ? (
            <Button
              key="activate"
              data-testid="supply-crm-activate"
              onClick={() => void runStateAction(record, 'activate')}
              size="small"
              type="link"
            >
              {formatMessage(commerceMessageId('actions.activate'), 'Activate')}
            </Button>
          ) : null,
          access.canReadFulfillment &&
          record.resource === 'contracts' &&
          ['active', 'completed'].includes(
            getString(record, 'status') ?? '',
          ) ? (
            <Button
              key="fulfillment"
              data-testid="supply-crm-order"
              onClick={() =>
                history.push(
                  '/business/fulfillment?contractId=' +
                    encodeURIComponent(record.id),
                )
              }
              size="small"
              type="link"
            >
              {formatMessage(
                commerceMessageId('actions.fulfillment'),
                'Fulfill',
              )}
            </Button>
          ) : null,
          access.canUpdateCommerce &&
          record.resource === 'contracts' &&
          getString(record, 'status') === 'active' ? (
            <Button
              key="complete"
              data-testid="supply-crm-complete"
              onClick={() => void runStateAction(record, 'complete')}
              size="small"
              type="link"
            >
              {formatMessage(commerceMessageId('actions.complete'), 'Complete')}
            </Button>
          ) : null,
          access.canUpdateCommerce &&
          record.resource === 'receivables' &&
          !['canceled', 'paid'].includes(getString(record, 'status') ?? '') ? (
            <Button
              key="payment"
              data-testid="supply-crm-payment"
              onClick={() => openPayment(record)}
              size="small"
              type="link"
            >
              {formatMessage(commerceMessageId('actions.payment'), 'Payment')}
            </Button>
          ) : null,
          access.canDeleteCommerce &&
          !['archived', 'canceled', 'paid'].includes(
            getString(record, 'status') ?? '',
          ) ? (
            <Popconfirm
              key="archive"
              onConfirm={() => void archiveRow(record)}
              title={formatMessage(
                commerceMessageId('actions.archiveConfirm'),
                'Archive or cancel this record?',
              )}
            >
              <Button danger size="small" type="link">
                {record.resource === 'receivables'
                  ? formatMessage(commerceMessageId('actions.cancel'), 'Cancel')
                  : formatMessage(
                      commerceMessageId('actions.archive'),
                      'Archive',
                    )}
              </Button>
            </Popconfirm>
          ) : null,
        ].filter(Boolean),
    },
  ];

  const exportColumns = useMemo(
    () => createExportColumns(activeResource, formatMessage),
    [activeResource, formatMessage],
  );

  return (
    <PageContainer
      subTitle={formatMessage(
        commerceMessageId('section'),
        'Business Commerce',
      )}
      title={resourceLabel(activeResource, formatMessage)}
    >
      {loadError ? (
        <Alert
          action={
            <Button onClick={() => void reloadCommerce()} size="small">
              {formatMessage(commerceMessageId('actions.retry'), 'Retry')}
            </Button>
          }
          description={loadError}
          message={formatMessage(
            commerceMessageId('load.liveFailure'),
            'Live commerce data unavailable',
          )}
          showIcon
          style={{ marginBottom: 16 }}
          type="error"
        />
      ) : null}

      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic
              loading={loading}
              title={formatMessage(
                commerceMessageId('stats.products'),
                'Products',
              )}
              value={summary?.products}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic
              loading={loading}
              title={formatMessage(
                commerceMessageId('stats.openQuotes'),
                'Open Quotes',
              )}
              value={summary?.openQuotes}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic
              loading={loading}
              title={formatMessage(
                commerceMessageId('stats.activeContracts'),
                'Active Contracts',
              )}
              value={summary?.activeContracts}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic
              loading={loading}
              title={formatMessage(
                commerceMessageId('stats.receivableBalance'),
                'Receivable Balance',
              )}
              value={summary?.receivableBalance ?? '—'}
              formatter={() =>
                currencyAmounts(
                  summary?.receivableBalances,
                  summary?.receivableBalance,
                )
              }
            />
          </Card>
        </Col>
      </Row>

      {activeResource === 'receivables' && summary && !loadError && (
        <ReceivableAging summary={summary} formatMessage={formatMessage} />
      )}
      {contractId && (
        <Tag
          color="blue"
          closable
          onClose={() => history.replace(pathname)}
          data-testid="supply-receivable-filter"
        >
          {formatMessage(commerceMessageId('fields.contract'), 'Contract')} ·{' '}
          {contracts.find((c) => c.id === contractId)?.number ?? '…'}
        </Tag>
      )}
      <ProTable<CommerceRow>
        actionRef={actionRef}
        columns={columns}
        params={{ activeResource, contractId }}
        pagination={{ pageSize: 10, showSizeChanger: true }}
        request={requestTable}
        rowKey="id"
        scroll={{ x: activeResource === 'receivables' ? 1520 : 1360 }}
        search={{ labelWidth: 'auto' }}
        toolbar={{
          actions: [
            <Button
              icon={<ReloadOutlined />}
              key="reload"
              onClick={() => void reloadCommerce()}
            >
              {formatMessage(commerceMessageId('actions.reload'), 'Reload')}
            </Button>,
            access.canCreateCommerce &&
            (activeResource !== 'quotes' || access.canReadBusinessCore) ? (
              <Button
                icon={<PlusOutlined />}
                key="create"
                data-testid="supply-crm-new"
                disabled={loading || Boolean(loadError)}
                onClick={() => openCreate(activeResource)}
                type="primary"
              >
                {formatMessage(commerceMessageId('actions.create'), 'Create')}
              </Button>
            ) : null,
            access.canExportCommerce ? (
              <CurrentPageExportButton<CommerceRow>
                columns={exportColumns}
                filename={`opencore-business-${activeResource}.csv`}
                key="export"
                resource={`business-${activeResource}`}
                rows={tableRows}
              />
            ) : null,
          ].filter(Boolean),
        }}
      />

      <ReadOnlyDetailDrawer
        fields={[
          {
            label: formatMessage(commerceMessageId('fields.tenant'), 'Tenant'),
            value: selected?.tenantId,
          },
          {
            label: formatMessage(commerceMessageId('fields.id'), 'ID'),
            value: selected?.id,
          },
          {
            label: formatMessage(
              commerceMessageId('fields.resource'),
              'Resource',
            ),
            value: selected && resourceLabel(selected.resource, formatMessage),
          },
          {
            label: formatMessage(commerceMessageId('fields.number'), 'Number'),
            value: getString(selected, 'number'),
          },
          {
            label: formatMessage(commerceMessageId('fields.name'), 'Name'),
            value: getString(selected, 'name'),
          },
          {
            label: formatMessage(
              commerceMessageId('fields.customer'),
              'Customer',
            ),
            value: getString(selected, 'customerName'),
          },
          {
            label: formatMessage(commerceMessageId('fields.status'), 'Status'),
            value: selected && statusText(selected, formatMessage),
          },
          {
            label: formatMessage(commerceMessageId('fields.amount'), 'Amount'),
            value:
              getString(selected, 'totalAmount') ??
              getString(selected, 'amount') ??
              getString(selected, 'listPrice'),
          },
          {
            label: formatMessage(
              commerceMessageId('fields.currency'),
              'Currency',
            ),
            value: getString(selected, 'currency'),
          },
          ...(selected?.resource === 'receivables'
            ? [
                {
                  label: formatMessage(
                    commerceMessageId('fields.paidAmount'),
                    'Paid',
                  ),
                  value: getString(selected, 'paidAmount'),
                },
                {
                  label: formatMessage(
                    commerceMessageId('fields.balance'),
                    'Outstanding',
                  ),
                  value: getString(selected, 'balance'),
                },
                {
                  label: formatMessage(
                    commerceMessageId('fields.dueAt'),
                    'Due At',
                  ),
                  value: getString(selected, 'dueAt'),
                },
                {
                  label: formatMessage(
                    commerceMessageId('fields.overdueDays'),
                    'Days overdue',
                  ),
                  value: String(selected.overdueDays ?? 0),
                },
              ]
            : []),
          {
            label: formatMessage(
              commerceMessageId('fields.createdAt'),
              'Created At',
            ),
            value: getString(selected, 'createdAt'),
          },
          {
            label: formatMessage(
              commerceMessageId('fields.updatedAt'),
              'Updated At',
            ),
            value: getString(selected, 'updatedAt'),
          },
        ]}
        jsonSections={
          selected
            ? [
                {
                  title: formatMessage(
                    commerceMessageId('fields.record'),
                    'Record',
                  ),
                  value: selected,
                },
              ]
            : []
        }
        onClose={() => setSelected(undefined)}
        open={Boolean(selected)}
        title={getString(selected, 'name') ?? selected?.id ?? ''}
      />

      <Modal
        destroyOnHidden
        okButtonProps={{ loading: submitting }}
        cancelButtonProps={{ disabled: submitting }}
        onCancel={() => {
          if (!entityPending.current) closeEntityModal();
        }}
        onOk={() => void submitEntity()}
        open={Boolean(entityResource)}
        title={formatMessage(
          editing
            ? commerceMessageId('modal.editTitle')
            : commerceMessageId('modal.createTitle'),
          editing ? 'Edit {resource}' : 'Create {resource}',
          {
            resource: entityResource
              ? resourceLabel(entityResource, formatMessage)
              : '',
          },
        )}
        width={760}
      >
        <Form form={entityForm} layout="vertical">
          <CommerceFields
            lookup={lookup}
            linkedContract={Boolean(contractId)}
            contracts={contracts}
            editing={editing}
            formatMessage={formatMessage}
            products={products}
            quotes={quotes}
            resource={entityResource}
          />
        </Form>
      </Modal>

      <Modal
        destroyOnHidden
        okButtonProps={{ loading: submitting }}
        cancelButtonProps={{ disabled: submitting }}
        onCancel={() => {
          if (!paymentPending.current) closePayment();
        }}
        onOk={() => void submitPayment()}
        open={Boolean(paymentTarget)}
        title={formatMessage(
          commerceMessageId('modal.paymentTitle'),
          'Payment',
        )}
        width={520}
      >
        <Typography.Paragraph>
          <strong>{getString(paymentTarget, 'name')}</strong>
          <br />
          {formatMessage(commerceMessageId('fields.paidAmount'), 'Paid')}{' '}
          {getString(paymentTarget, 'paidAmount')} /{' '}
          {getString(paymentTarget, 'amount')}{' '}
          {getString(paymentTarget, 'currency')}
        </Typography.Paragraph>
        <Form form={paymentForm} layout="vertical" disabled={submitting}>
          <Form.Item
            label={formatMessage(commerceMessageId('fields.amount'), 'Amount')}
            name="amount"
            rules={[
              {
                required: true,
                pattern: /^(?!0+(?:\.0+)?$)\d{1,16}(?:\.\d{1,2})?$/,
                message: formatMessage(
                  'error.BUSINESS_COMMERCE_AMOUNT_INVALID',
                  'Enter a positive amount with up to two decimal places.',
                ),
              },
            ]}
          >
            <Input inputMode="decimal" autoComplete="off" />
          </Form.Item>
        </Form>
      </Modal>
    </PageContainer>
  );
}

function CommerceFields({
  lookup,
  linkedContract,
  contracts,
  editing,
  formatMessage,
  products,
  quotes,
  resource,
}: {
  lookup: Lookup;
  linkedContract: boolean;
  contracts: readonly BusinessContractSummary[];
  editing?: CommerceRow;
  formatMessage: FormatMessage;
  products: readonly BusinessProductSummary[];
  quotes: readonly BusinessQuoteSummary[];
  resource?: CommerceResourceKey;
}) {
  const form = Form.useFormInstance();
  const quoteId = Form.useWatch('quoteId', form);
  if (!resource) return null;

  if (resource === 'products') {
    return (
      <>
        <Form.Item
          label={formatMessage(commerceMessageId('fields.sku'), 'SKU')}
          name="sku"
          rules={[{ required: true }]}
        >
          <Input />
        </Form.Item>
        <Form.Item
          label={formatMessage(commerceMessageId('fields.name'), 'Name')}
          name="name"
          rules={[{ required: true }]}
        >
          <Input />
        </Form.Item>
        <Form.Item
          label={formatMessage(commerceMessageId('fields.status'), 'Status')}
          name="status"
        >
          <Select
            disabled={Boolean(
              editing && getString(editing, 'status') === 'archived',
            )}
            options={enumOptions(
              ['active', 'inactive'],
              formatMessage,
              'productStatus',
            )}
          />
        </Form.Item>
        <Form.Item
          label={formatMessage(
            commerceMessageId('fields.category'),
            'Category',
          )}
          name="category"
        >
          <Input />
        </Form.Item>
        <Row gutter={12}>
          <Col span={8}>
            <Form.Item
              label={formatMessage(commerceMessageId('fields.unit'), 'Unit')}
              name="unit"
            >
              <Input />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item
              label={formatMessage(
                commerceMessageId('fields.listPrice'),
                'List Price',
              )}
              name="listPrice"
            >
              <Input />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item
              label={formatMessage(
                commerceMessageId('fields.taxRate'),
                'Tax Rate',
              )}
              name="taxRate"
            >
              <Input />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item
          label={formatMessage(
            commerceMessageId('fields.currency'),
            'Currency',
          )}
          name="currency"
        >
          <Input />
        </Form.Item>
        <Form.Item
          label={formatMessage(
            commerceMessageId('fields.description'),
            'Description',
          )}
          name="description"
        >
          <Input.TextArea rows={3} />
        </Form.Item>
      </>
    );
  }

  if (resource === 'quotes') {
    return (
      <>
        <Form.Item
          label={formatMessage(
            commerceMessageId('fields.customer'),
            'Customer',
          )}
          name="customerId"
          rules={[{ required: true }]}
        >
          <CustomerPicker record={editing} />
        </Form.Item>
        <Form.Item
          label={formatMessage(commerceMessageId('fields.name'), 'Name')}
          name="name"
          rules={[{ required: true }]}
        >
          <Input />
        </Form.Item>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item
              label={formatMessage(commerceMessageId('fields.owner'), 'Owner')}
              name="owner"
              rules={[{ required: true }]}
            >
              <Input />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              label={formatMessage(
                commerceMessageId('fields.currency'),
                'Currency',
              )}
              name="currency"
            >
              <Input />
            </Form.Item>
          </Col>
        </Row>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item
              label={formatMessage(
                commerceMessageId('fields.opportunityId'),
                'Opportunity ID',
              )}
              name="opportunityId"
            >
              <Input />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              label={formatMessage(
                commerceMessageId('fields.validUntil'),
                'Valid Until',
              )}
              name="validUntil"
            >
              <DatePicker showTime style={{ width: '100%' }} />
            </Form.Item>
          </Col>
        </Row>
        <Form.List name="lines">
          {(fields, { add, remove }) => (
            <>
              {fields.map((field) => (
                <Row gutter={8} key={field.key}>
                  <Col xs={24} md={6}>
                    <Form.Item
                      label={formatMessage(
                        commerceMessageId('fields.productName'),
                        'Product',
                      )}
                      name={[field.name, 'productId']}
                      rules={[{ required: true }]}
                    >
                      <Select
                        showSearch={{
                          optionFilterProp: 'label',
                          onSearch: (keyword) => lookup('products', keyword),
                        }}
                        onChange={(id) => {
                          const product = products.find((p) => p.id === id);
                          if (!product) return;
                          form.setFieldValue(
                            ['lines', field.name, 'unitPrice'],
                            product.listPrice,
                          );
                          form.setFieldValue(
                            ['lines', field.name, 'taxRate'],
                            product.taxRate,
                          );
                        }}
                        options={products
                          .filter((p) => p.status === 'active')
                          .map((product) => ({
                            label: `${product.sku} · ${product.name} (${product.unit})`,
                            value: product.id,
                          }))}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={12} md={4}>
                    <Form.Item
                      label={formatMessage(
                        commerceMessageId('fields.quantity'),
                        'Quantity',
                      )}
                      name={[field.name, 'quantity']}
                    >
                      <Input />
                    </Form.Item>
                  </Col>
                  <Col xs={12} md={4}>
                    <Form.Item
                      label={formatMessage(
                        commerceMessageId('fields.unitPrice'),
                        'Unit Price',
                      )}
                      name={[field.name, 'unitPrice']}
                    >
                      <Input />
                    </Form.Item>
                  </Col>
                  <Col xs={12} md={4}>
                    <Form.Item
                      label={formatMessage(
                        commerceMessageId('fields.discountRate'),
                        'Discount',
                      )}
                      name={[field.name, 'discountRate']}
                    >
                      <Input />
                    </Form.Item>
                  </Col>
                  <Col xs={12} md={4}>
                    <Form.Item
                      label={formatMessage(
                        commerceMessageId('fields.taxRate'),
                        'Tax',
                      )}
                      name={[field.name, 'taxRate']}
                    >
                      <Input />
                    </Form.Item>
                  </Col>
                  <Col span={2}>
                    <Button
                      disabled={fields.length <= 1}
                      icon={<MinusOutlined />}
                      onClick={() => remove(field.name)}
                      style={{ marginTop: 30 }}
                    />
                  </Col>
                </Row>
              ))}
              <Button
                onClick={() => add({ quantity: '1', discountRate: '0' })}
                type="dashed"
              >
                {formatMessage(
                  commerceMessageId('actions.addLine'),
                  'Add line',
                )}
              </Button>
            </>
          )}
        </Form.List>
        <Form.Item
          label={formatMessage(commerceMessageId('fields.remark'), 'Remark')}
          name="remark"
          style={{ marginTop: 16 }}
        >
          <Input.TextArea rows={3} />
        </Form.Item>
      </>
    );
  }

  if (resource === 'contracts') {
    const source = quotes.find((quote) => quote.id === quoteId);
    return (
      <>
        <Form.Item
          label={formatMessage(
            commerceMessageId('fields.customer'),
            'Customer',
          )}
          name="customerId"
          rules={[{ required: true }]}
        >
          <CustomerPicker
            record={source ?? editing}
            disabled={Boolean(quoteId)}
          />
        </Form.Item>
        <Form.Item
          label={formatMessage(commerceMessageId('fields.quote'), 'Quote')}
          name="quoteId"
        >
          <Select
            allowClear
            showSearch={{
              optionFilterProp: 'label',
              onSearch: (keyword) => lookup('quotes', keyword),
            }}
            onChange={(id) => {
              const quote = quotes.find((q) => q.id === id);
              if (quote)
                form.setFieldsValue({
                  customerId: quote.customerId,
                  amount: quote.totalAmount,
                  currency: quote.currency,
                });
            }}
            options={quotes
              .filter(
                (q) => q.status === 'accepted' || q.id === editing?.quoteId,
              )
              .map((quote) => ({
                label: `${quote.number} ${quote.name}`,
                value: quote.id,
              }))}
          />
        </Form.Item>
        <Form.Item
          label={formatMessage(commerceMessageId('fields.name'), 'Name')}
          name="name"
          rules={[{ required: true }]}
        >
          <Input />
        </Form.Item>
        <Row gutter={12}>
          <Col span={8}>
            <Form.Item
              label={formatMessage(commerceMessageId('fields.owner'), 'Owner')}
              name="owner"
              rules={[{ required: true }]}
            >
              <Input />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item
              label={formatMessage(
                commerceMessageId('fields.amount'),
                'Amount',
              )}
              name="amount"
            >
              <Input />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item
              label={formatMessage(
                commerceMessageId('fields.currency'),
                'Currency',
              )}
              name="currency"
            >
              <Input />
            </Form.Item>
          </Col>
        </Row>
        <Row gutter={12}>
          <Col span={8}>
            <Form.Item
              label={formatMessage(
                commerceMessageId('fields.signedAt'),
                'Signed At',
              )}
              name="signedAt"
            >
              <DatePicker showTime style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item
              label={formatMessage(
                commerceMessageId('fields.effectiveFrom'),
                'Effective From',
              )}
              name="effectiveFrom"
            >
              <DatePicker showTime style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item
              label={formatMessage(
                commerceMessageId('fields.effectiveTo'),
                'Effective To',
              )}
              name="effectiveTo"
            >
              <DatePicker showTime style={{ width: '100%' }} />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item
          label={formatMessage(
            commerceMessageId('fields.opportunityId'),
            'Opportunity ID',
          )}
          name="opportunityId"
        >
          <Input />
        </Form.Item>
        <Form.Item
          label={formatMessage(commerceMessageId('fields.remark'), 'Remark')}
          name="remark"
        >
          <Input.TextArea rows={3} />
        </Form.Item>
      </>
    );
  }

  return (
    <>
      <Form.Item
        label={formatMessage(commerceMessageId('fields.contract'), 'Contract')}
        name="contractId"
        rules={[{ required: true }]}
      >
        <Select
          showSearch={{
            optionFilterProp: 'label',
            onSearch: (keyword) => lookup('contracts', keyword),
          }}
          disabled={Boolean(editing) || linkedContract}
          onChange={(id) => {
            const contract = contracts.find((c) => c.id === id);
            form.setFieldValue(
              'amount',
              contract?.receivableCount === 0 ? contract.amount : undefined,
            );
          }}
          options={contracts.map((contract) => ({
            label: `${contract.number} ${contract.name} · ${contract.currency}`,
            value: contract.id,
          }))}
        />
      </Form.Item>
      <Form.Item
        label={formatMessage(commerceMessageId('fields.name'), 'Name')}
        name="name"
        rules={[{ required: true }]}
      >
        <Input />
      </Form.Item>
      <Row gutter={12}>
        <Col span={12}>
          <Form.Item
            label={formatMessage(commerceMessageId('fields.amount'), 'Amount')}
            name="amount"
          >
            <Input />
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item
            label={formatMessage(commerceMessageId('fields.dueAt'), 'Due At')}
            name="dueAt"
            rules={[{ required: true }]}
          >
            <DatePicker showTime style={{ width: '100%' }} />
          </Form.Item>
        </Col>
      </Row>
      <Form.Item
        label={formatMessage(commerceMessageId('fields.remark'), 'Remark')}
        name="remark"
      >
        <Input.TextArea rows={3} />
      </Form.Item>
    </>
  );
}

export function matchQuoteProduct(
  line: Record<string, unknown>,
  products: readonly BusinessProductSummary[],
) {
  const matches = products.filter(
    (p) =>
      p.status === 'active' &&
      (line.productId
        ? p.id === line.productId
        : p.unit === line.unit &&
          (line.productSku
            ? p.sku === line.productSku
            : p.name === line.productName)),
  );
  return matches.length === 1 ? matches[0] : undefined;
}

export function normalizeQuoteLines(
  value: unknown,
  products: readonly BusinessProductSummary[],
) {
  const rows = Array.isArray(value) ? value : [];
  return rows
    .map((row) => (typeof row === 'object' && row !== null ? row : {}))
    .map((row) => {
      const values = row as Record<string, unknown>;
      const product = matchQuoteProduct(values, products);
      if (!product)
        throw new Error(
          'Select an active catalog product for each quote line.',
        );
      return {
        productId: product.id,
        productSku: product.sku,
        discountRate: optionalText(values, 'discountRate'),
        productName: product.name,
        quantity: optionalText(values, 'quantity'),
        taxRate: optionalText(values, 'taxRate'),
        unit: product.unit,
        unitPrice: optionalText(values, 'unitPrice'),
      };
    })
    .filter((row) => row.productName);
}
