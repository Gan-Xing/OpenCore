import type { BusinessCustomerSummary } from '@opencore/sdk';
import { useAccess, useIntl } from '@umijs/max';
import { Select, Spin, type SelectProps } from 'antd';
import { useEffect, useState } from 'react';
import { formatRequestErrorMessage } from '@/requestErrorConfig';
import {
  getOpenCoreBusinessCustomer,
  pageOpenCoreBusinessCustomers,
} from '@/services/opencore/platform';

type Customer = Pick<BusinessCustomerSummary, 'id' | 'name' | 'number'>;
const label = (customer: Customer) => `${customer.name} · ${customer.number}`;
const PAGE_SIZE = 30;

type Props = SelectProps<string> & {
  record?: Record<string, unknown>;
};

export function CustomerPicker({
  value,
  record,
  disabled,
  onChange,
  ...props
}: Props) {
  const intl = useIntl();
  const { canReadBusinessCore } = useAccess();
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [options, setOptions] = useState<Customer[]>([]);
  const [selected, setSelected] = useState<Customer>();
  const [error, setError] = useState<string>();
  const locked = disabled || !canReadBusinessCore;
  const selectedLabel =
    value && selected?.id === value
      ? label(selected)
      : value &&
          record?.customerId === value &&
          typeof record.customerName === 'string'
        ? record.customerName
        : undefined;

  // An edited record or a selected quote can point outside the visible page.
  // Do not load the customer directory for someone with only sales access.
  useEffect(() => {
    if (!value || selectedLabel || !canReadBusinessCore) return;
    let active = true;
    void getOpenCoreBusinessCustomer(value)
      .then((customer) => {
        if (active) setSelected(customer);
      })
      .catch((e) => {
        if (active) setError(formatRequestErrorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [value, selectedLabel, canReadBusinessCore]);

  useEffect(() => {
    if (!open || locked) return;
    let active = true;
    setLoading(true);
    setError(undefined);
    const timer = window.setTimeout(
      () => {
        void pageOpenCoreBusinessCustomers({
          page,
          pageSize: PAGE_SIZE,
          keyword: keyword || undefined,
        })
          .then((result) => {
            if (!active) return;
            setOptions((previous) => {
              const rows =
                page === 1 ? result.items : [...previous, ...result.items];
              return [...new Map(rows.map((item) => [item.id, item])).values()];
            });
            setMore(result.page < result.totalPages);
          })
          .catch((e) => {
            if (active) setError(formatRequestErrorMessage(e));
          })
          .finally(() => {
            if (active) setLoading(false);
          });
      },
      keyword && page === 1 ? 220 : 0,
    );
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, locked, page, keyword]);

  function reset(term: string) {
    setOptions([]);
    setMore(false);
    setPage(1);
    setKeyword(term);
  }
  return (
    <Select<string>
      {...props}
      value={value}
      disabled={locked}
      loading={open && loading}
      placeholder={intl.formatMessage({
        id: 'pages.business.core.placeholders.searchCustomer',
        defaultMessage: 'Search by customer name or number',
      })}
      showSearch={{
        filterOption: false,
        onSearch: (term) => {
          const next = term.trim();
          if (next !== keyword) reset(next);
        },
      }}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset('');
      }}
      onPopupScroll={(event) => {
        const list = event.currentTarget;
        if (
          !loading &&
          more &&
          list.scrollHeight - list.clientHeight - list.scrollTop < 64
        ) {
          setLoading(true);
          setPage((p) => p + 1);
        }
      }}
      onChange={(id, option) => {
        setSelected(options.find((row) => row.id === id));
        onChange?.(id, option);
      }}
      labelRender={(item) => selectedLabel ?? item.label ?? item.value}
      options={options.map((row) => ({ value: row.id, label: label(row) }))}
      notFoundContent={loading ? <Spin size="small" /> : error}
    />
  );
}
