import { strict as assert } from 'node:assert';
import { delay } from './runtime';
import { smoke, withTestCompanies } from './studio-fixture';

const {
  businessCore,
  businessCommerce: sales,
  businessLifecycle,
} = smoke.clients;
const day = 86400000;

withTestCompanies(async ({ owner: { token, username: owner }, other }) => {
  const customer = await businessCore.createCustomer(token, {
    name: '华东客户',
    source: 'referral',
    owner,
  });
  const customerId = customer.id;
  async function contract(currency: string) {
    const quote = await sales.createQuote(token, {
      customerId,
      owner,
      currency,
      name: currency + ' 报价',
      lines: [
        { productName: '咨询', unit: '次', quantity: '1', unitPrice: '100.00' },
      ],
    });
    await sales.submitQuote(token, quote.id);
    await sales.acceptQuote(token, quote.id);
    const saved = await sales.createContract(token, {
      customerId,
      owner,
      quoteId: quote.id,
      name: currency + ' 合同',
    });
    return sales.activateContract(token, saved.id);
  }
  const cny = await contract('CNY');
  const usd = await contract('USD');
  const bill = (contractId: string, due: number, amount = '100.00') =>
    sales.createReceivable(token, {
      contractId,
      amount,
      dueAt: new Date(due).toISOString(),
      name: '货款',
    });
  const deadline = Date.now() + 2500;
  const a = await bill(cny.id, deadline);
  assert.equal(a.status, 'pending');
  const b = await bill(usd.id, Date.now() - 45 * day);
  const partial = await sales.recordReceivablePayment(token, b.id, {
    amount: '25',
    expectedPaidAmount: '0',
  });
  assert.equal(partial.status, 'partial');
  assert.equal(partial.isOverdue, true);
  assert.equal(partial.balance, '75.00');
  await delay(Math.max(0, deadline - Date.now() + 10));
  const crossed = await sales.getReceivable(token, a.id);
  assert.equal(crossed.updatedAt, a.updatedAt);
  assert.equal(crossed.status, 'overdue');
  const late = await sales.listReceivables(token, {
    status: 'overdue',
    pageSize: 1,
  });
  assert.equal(late.total, 2);
  assert.equal(late.items[0].id, b.id);
  assert.equal(
    (await sales.listReceivables(token, { status: 'pending' })).total,
    0,
  );
  assert.equal(
    (
      await sales.listReceivables(token, {
        status: 'partial',
        aging: 'days31To60',
      })
    ).total,
    1,
  );
  const summary = await sales.getSummary(token);
  const both = [
    { currency: 'CNY', amount: '100.00' },
    { currency: 'USD', amount: '100.00' },
  ];
  assert.deepEqual(summary.acceptedQuoteAmounts, both);
  assert.deepEqual(summary.activeContractAmounts, both);
  assert.equal(summary.acceptedQuoteAmount, null);
  assert.equal(summary.activeContractAmount, null);
  assert.equal(summary.receivableBalance, null);
  assert.equal(summary.overdueReceivables, 2);
  const balances = [both[0], { currency: 'USD', amount: '75.00' }];
  assert.deepEqual(
    summary.receivableBalances.map(({ currency, amount }) => ({
      currency,
      amount,
    })),
    balances,
  );
  assert.equal(summary.receivableBalances[0].days1To30, '100.00');
  assert.equal(summary.receivableBalances[1].days31To60, '75.00');
  const lifecycle = await businessLifecycle.getSummary(token);
  assert.equal(lifecycle.receivableBalance, null);
  assert.deepEqual(lifecycle.receivableBalances, balances);
  assert.deepEqual(
    (await sales.getSummary(other.token)).receivableBalances,
    [],
  );
  for (const resource of ['quotes', 'contracts', 'receivables'] as const) {
    const csv = await sales.exportBusinessCommerce(token, { resource });
    assert.ok(csv.columns.includes('currency'));
    const text = Buffer.from(csv.contentBase64, 'base64').toString('utf8');
    for (const expected of ['CNY', 'USD']) assert.ok(text.includes(expected));
    if (resource === 'receivables') {
      assert.ok(csv.columns.includes('isOverdue'));
      assert.ok(text.includes('75.00'));
    }
  }
  const overdueCsv = await sales.exportBusinessCommerce(token, {
    resource: 'receivables',
    status: 'overdue',
    aging: 'days31To60',
    pageSize: 1,
  });
  const selected = Buffer.from(overdueCsv.contentBase64, 'base64').toString(
    'utf8',
  );
  assert.equal(overdueCsv.rowCount, 1);
  assert.ok(
    selected.includes('USD') &&
      selected.includes('75.00') &&
      !selected.includes('CNY'),
  );
  await sales.cancelReceivable(token, a.id);
  const afterCancel = await sales.getSummary(token);
  assert.equal(afterCancel.receivableBalance, '75.00');
  await sales.recordReceivablePayment(token, b.id, {
    amount: '75',
    expectedPaidAmount: '25',
  });
  assert.equal(
    (await sales.listReceivables(token, { status: 'overdue' })).total,
    0,
  );
  assert.equal((await sales.getSummary(token)).receivableBalance, '0.00');
  for (const [days, amount] of [
    [-5, '0.10'],
    [68, '0.20'],
    [95, '0.30'],
  ] as const)
    await bill(cny.id, Date.now() - days * day, amount);
  const last = await sales.getSummary(token);
  assert.equal(last.receivableBalance, '0.60');
  assert.equal(last.receivableBalances[0].current, '0.10');
  assert.equal(last.receivableBalances[0].days61To90, '0.20');
  assert.equal(last.receivableBalances[0].over90, '0.30');
  assert.equal(last.receivableBalances[0].overdueAmount, '0.50');
  console.log(
    'PASS currency isolation, CSV, deadline crossing, partial payments, cancellation, settlement, all five aging buckets and tenant scope',
  );
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
