import type { BusinessCommerceSummary } from '@opencore/sdk';
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { currencyAmounts, ReceivableAging } from './ReceivableOverview';

it('keeps large exact balances labeled by currency in the KPI and the aging view', () => {
  const summary: BusinessCommerceSummary = {
    openQuotes: 0,
    products: 0,
    acceptedQuoteAmount: '0.00',
    acceptedQuoteAmounts: [],
    activeContracts: 0,
    activeContractAmount: '0.00',
    activeContractAmounts: [],
    openReceivables: 2,
    overdueReceivables: 2,
    receivablesAsOf: '2026-01-01T12:00:00Z',
    receivableBalance: null,
    receivableBalances: [
      {
        currency: 'CNY',
        amount: '1234567890123456.78',
        count: 1,
        overdueCount: 1,
        overdueAmount: '1234567890123456.78',
        current: '0.00',
        days1To30: '1234567890123456.78',
        days31To60: '0.00',
        days61To90: '0.00',
        over90: '0.00',
      },
      {
        currency: 'USD',
        amount: '75.00',
        count: 1,
        overdueCount: 1,
        overdueAmount: '75.00',
        current: '0.00',
        days1To30: '0.00',
        days31To60: '0.00',
        days61To90: '0.00',
        over90: '75.00',
      },
    ],
  };
  render(
    <>
      {currencyAmounts(summary.receivableBalances, summary.receivableBalance)}
      <ReceivableAging
        summary={summary}
        formatMessage={(_id, fallback) => fallback}
      />
    </>,
  );
  expect(screen.getByText('CNY 1234567890123456.78')).toBeTruthy();
  expect(screen.getByText('USD 75.00')).toBeTruthy();
  expect(screen.getByText('USD · Overdue balance')).toBeTruthy();
  expect(screen.getAllByText('75.00')).toHaveLength(2);
});
