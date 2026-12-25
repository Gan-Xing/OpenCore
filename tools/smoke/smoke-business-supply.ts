import { strict as assert } from 'node:assert';
import {
  type SupplyPosting,
  type SupplyPurchase,
  type SupplyOrder,
} from '@opencore/sdk';
import { smoke, expectStatus } from './studio-fixture';
import { HttpStatusError } from './runtime';
import { readSupplySheet } from './supply-workbook';
import { basics, date, key, supply, withSupplyActors } from './supply-fixture';

const { businessCommerce: crm, collaboration: oa } = smoke.clients;
async function main() {
  await smoke.apiRequest('/business/supply/stocks/search', {
    method: 'POST',
    body: {},
    expected: [401],
  });
  await withSupplyActors(async (a) => {
    const {
      buyer,
      lead,
      finance,
      purchasing,
      warehouse,
      sales,
      other,
      owner,
      observer,
    } = a;
    console.log('==> supply.contract-and-roles');
    const { store, branch, product, vendor, customer, contract } =
      await basics(a);
    const productId = product.id;
    const warehouseId = store.id;
    const createSale = {
      commandKey: key(),
      contractId: contract.id,
      warehouseId,
      dueDate: date,
      lines: [{ productId, quantity: '10' }],
    };
    const source = await supply.contract(sales.token, contract.id);
    assert.equal(source.lines[0].productId, productId);
    await expectStatus(
      supply.createSale(sales.token, {
        ...createSale,
        lines: [{ productId, quantity: '11' }],
      }),
      400,
    );
    const sale = await supply.createSale(sales.token, createSale);
    await expectStatus(
      supply.createSale(sales.token, { ...createSale, commandKey: key() }),
      409,
    );
    await expectStatus(crm.completeContract(sales.token, contract.id, {}), 409);
    await expectStatus(
      crm.updateContract(sales.token, contract.id, { amount: '100' }),
      409,
    );
    await expectStatus(
      crm.updateProduct(sales.token, productId, { unit: '箱' }),
      409,
    );
    await expectStatus(crm.archiveProduct(owner.token, productId), 409);
    await expectStatus(
      smoke.clients.businessCore.archiveCustomer(owner.token, customer.id),
      409,
    );
    assert.equal(
      (await supply.listSales(sales.token, { contractId: contract.id }))
        .items[0].lines[0].shortage,
      '10.00',
    );
    const item = (quantity: string) => [{ productId, quantity }];
    const posting = (
      revision: number,
      action: SupplyPosting['action'],
      quantity: string,
    ): SupplyPosting => ({
      revision,
      action,
      lines: item(quantity),
      commandKey: key(),
      note: '核对原单',
    });
    await expectStatus(
      supply.ship(warehouse.token, sale.id, posting(1, 'ship', '1')),
      409,
    );
    assert.equal((await supply.listMovements(warehouse.token)).total, 0);
    assert.equal((await supply.listStocks(warehouse.token)).total, 0);
    const demand = (
      await supply.purchaseOptions(buyer.token, {
        resource: 'demand',
        id: sale.id,
      })
    ).items[0];
    assert.equal(demand.suggestions?.[0].quantity, '10.00');
    assert.ok(!demand.label.includes(customer.name));
    const data: SupplyPurchase = {
      commandKey: key(),
      supplierId: vendor.id,
      warehouseId,
      reviewerId: lead.id,
      financeId: finance.id,
      demandId: sale.id,
      dueDate: date,
      note: '轴承补货',
      lines: [{ productId, quantity: '10', unitPrice: '1000' }],
    };
    await expectStatus(
      supply.createPurchase(buyer.token, { ...data, financeId: undefined }),
      400,
    );
    await expectStatus(
      supply.createPurchase(buyer.token, { ...data, financeId: lead.id }),
      400,
    );
    await expectStatus(
      supply.createPurchase(buyer.token, { ...data, reviewerId: buyer.id }),
      400,
    );
    await expectStatus(
      supply.createPurchase(buyer.token, { ...data, reviewerId: other.id }),
      404,
    );
    await expectStatus(
      supply.createPurchase(buyer.token, {
        ...data,
        financeId: lead.id,
        reviewerId: finance.id,
      }),
      404,
    );
    await expectStatus(supply.createPurchase(observer.token, data), 403);
    await expectStatus(
      supply.createPurchase(buyer.token, {
        ...data,
        lines: [{ ...data.lines[0], quantity: '11' }],
      }),
      409,
    );
    const [first, second] = await Promise.all([
      supply.createPurchase(buyer.token, data),
      supply.createPurchase(buyer.token, data),
    ]);
    assert.equal(first.id, second.id);
    assert.notEqual(first.replay, second.replay);
    const id = first.id;
    const order = async () =>
      (await supply.listPurchases(buyer.token, { id })).items[0];
    const pending = await order();
    assert.equal(pending.amount, '10000.00');
    assert.equal(pending.status, 'pending');
    assert.equal(pending.approvals.length, 1);
    assert.equal(
      (await supply.listTasks(warehouse.token, { kind: 'purchase' })).total,
      0,
    );
    assert.equal(
      (await supply.listSales(sales.token, { id: sale.id })).items[0].lines[0]
        .incoming,
      '10.00',
    );
    await expectStatus(
      supply.createPurchase(buyer.token, { ...data, note: 'reused key' }),
      409,
    );
    await expectStatus(
      supply.createPurchase(buyer.token, { ...data, commandKey: key() }),
      409,
    );
    console.log('==> supply.scope-and-approval');
    await expectStatus(supply.listPurchases(other.token, { id }), 404);
    await expectStatus(supply.listPurchases(observer.token, { id }), 404);
    await expectStatus(supply.listPurchases(warehouse.token, { id }), 403);
    await expectStatus(supply.exportPurchases(buyer.token), 403);
    assert.equal(
      (await supply.listSuppliers(buyer.token)).items[0].phone,
      undefined,
    );
    assert.equal((await supply.listSuppliers(other.token)).total, 0);
    await expectStatus(
      supply.saveSupplier(other.token, {
        ...vendor,
        name: 'cross-tenant write',
      }),
      404,
    );
    await expectStatus(
      supply.transitionPurchase(other.token, id, {
        revision: 1,
        commandKey: key(),
        action: 'cancel',
        note: 'cancel',
      }),
      404,
    );
    const approval = pending.approvals[0].id;
    const decision = { actor: owner.username, comment: '单据核对通过' };
    await expectStatus(
      oa.approveApprovalLiteRequest(other.token, approval, decision),
      404,
    );
    await expectStatus(
      oa.approveApprovalLiteRequest(finance.token, approval, decision),
      404,
    );
    await expectStatus(
      oa.approveApprovalLiteRequest(buyer.token, approval, decision),
      403,
    );
    await expectStatus(
      oa.createApprovalLiteRequest(owner.token, {
        businessType: 'business.purchase',
        businessId: id,
        title: 'not linked',
        requester: owner.username,
        approver: lead.username,
      }),
      403,
    );
    const place = (revision: number) =>
      supply.transitionPurchase(purchasing.token, id, {
        action: 'place',
        revision,
        commandKey: key(),
      });
    await expectStatus(place(1), 409);
    await expectStatus(
      supply.receive(warehouse.token, id, posting(1, 'receive', '1')),
      409,
    );
    const approved = await oa.approveApprovalLiteRequest(
      lead.token,
      approval,
      decision,
    );
    assert.equal(approved.status, 'approved');
    assert.equal(approved.timeline.at(-1)?.actor, lead.username);
    await expectStatus(
      oa.approveApprovalLiteRequest(lead.token, approval, decision),
      409,
    );
    const review = await order();
    assert.equal(review.status, 'review');
    assert.equal(review.approvals.length, 2);
    await expectStatus(place(2), 409);
    const financeId = review.approvals.find((r) => r.stage === 'review')?.id;
    assert.ok(financeId);
    await oa.approveApprovalLiteRequest(finance.token, financeId, decision);
    const ready = await order();
    assert.equal(ready.status, 'approved');
    await expectStatus(place(1), 409);
    await place(ready.revision);
    const current = await order();
    assert.equal(current.status, 'ordered');
    assert.equal(
      (await supply.listTasks(warehouse.token, { id })).items[0].amount,
      undefined,
    );
    assert.equal(
      (await supply.listTasks(warehouse.token, { id })).items[0].lines[0]
        .unitPrice,
      undefined,
    );
    console.log('==> supply.receipt-settlement');
    const receive = posting(current.revision, 'receive', '4');
    await expectStatus(supply.receive(other.token, id, receive), 404);
    await expectStatus(supply.receive(buyer.token, id, receive), 403);
    await expectStatus(
      supply.receive(
        warehouse.token,
        id,
        posting(current.revision, 'ship', '4'),
      ),
      403,
    );
    await expectStatus(
      supply.receive(
        warehouse.token,
        id,
        posting(current.revision, 'receive', '11'),
      ),
      400,
    );
    const receipts = await Promise.all([
      supply.receive(warehouse.token, id, receive),
      supply.receive(warehouse.token, id, receive),
    ]);
    assert.equal(receipts[0].number, receipts[1].number);
    assert.notEqual(receipts[0].replay, receipts[1].replay);
    await expectStatus(
      supply.receive(warehouse.token, id, { ...receive, commandKey: key() }),
      409,
    );
    const payable = async () =>
      (await supply.listPayables(finance.token, { id })).items[0];
    assert.equal((await payable()).receivedValue, '4000.00');
    assert.equal((await order()).paid, undefined);
    const pay = async (
      o: SupplyOrder,
      reference: string,
      amount: string,
      action: 'pay' | 'refund' = 'pay',
    ) =>
      supply.settle(finance.token, id, {
        commandKey: key(),
        action,
        reference,
        revision: o.revision,
        amount,
      });
    const partial = await payable();
    await expectStatus(pay(partial, 'P-00', '4000.01'), 400);
    await pay(partial, 'P-01', '4000');
    await expectStatus(pay(await payable(), 'P-02', '1'), 400);
    const returning = posting((await order()).revision, 'returnPurchase', '1');
    await supply.receive(warehouse.token, id, returning);
    const refund = await payable();
    assert.equal(refund.balance, '-1000.00');
    assert.equal(
      (await supply.listPayables(finance.token, { status: 'refund' })).totals
        .refund,
      '1000.00',
    );
    await expectStatus(pay(refund, 'R-01', '1001', 'refund'), 400);
    await pay(refund, 'R-01', '1000', 'refund');
    await supply.receive(
      warehouse.token,
      id,
      posting((await order()).revision, 'receive', '7'),
    );
    assert.equal((await order()).status, 'received');
    const unpaid = await payable();
    assert.equal(unpaid.balance, '7000.00');
    await expectStatus(pay(unpaid, 'P-01', '7000'), 409);
    assert.equal((await payable()).revision, unpaid.revision);
    await pay(unpaid, 'P-02', '7000');
    assert.equal((await payable()).balance, '0.00');
    assert.equal(
      (await payable()).history.filter((e) => e.reference).length,
      3,
    );
    console.log('==> supply.transfer-sales-and-returns');
    const stock = async (w = warehouseId) =>
      (await supply.listStocks(warehouse.token, { warehouseId: w, productId }))
        .items[0];
    const transfer = async (from: string, to: string, n: string) =>
      supply.adjust(warehouse.token, {
        commandKey: key(),
        action: 'transfer',
        warehouseId: from,
        productId,
        destinationId: to,
        quantity: n,
        note: '仓间调配',
        revision: (await stock(from)).revision,
      });
    assert.equal((await stock()).onHand, '10.00');
    await expectStatus(transfer(warehouseId, branch.id, '11'), 409);
    await transfer(warehouseId, branch.id, '2');
    assert.equal((await stock()).onHand, '8.00');
    assert.equal((await stock(branch.id)).onHand, '2.00');
    await expectStatus(
      supply.ship(warehouse.token, sale.id, posting(1, 'ship', '10')),
      409,
    );
    await supply.ship(warehouse.token, sale.id, posting(1, 'ship', '8'));
    await expectStatus(
      supply.ship(warehouse.token, sale.id, posting(2, 'returnSale', '9')),
      400,
    );
    await supply.ship(warehouse.token, sale.id, posting(2, 'returnSale', '2'));
    await transfer(branch.id, warehouseId, '2');
    await supply.ship(warehouse.token, sale.id, posting(3, 'ship', '4'));
    const shipped = (await supply.listSales(sales.token, { id: sale.id }))
      .items[0];
    assert.equal(shipped.status, 'shipped');
    const receivable = {
      contractId: contract.id,
      name: '合同尾款',
      dueAt: new Date(date).toISOString(),
      amount: contract.amount,
    };
    const concurrent = await Promise.allSettled([
      crm.createReceivable(sales.token, receivable),
      crm.createReceivable(sales.token, receivable),
    ]);
    const invoice = concurrent.find(
      (result) => result.status === 'fulfilled',
    )?.value;
    assert.ok(invoice);
    const failed = concurrent.filter((result) => result.status === 'rejected');
    assert.equal(failed.length, 1);
    assert.equal(failed[0].reason.status, 409);
    await expectStatus(
      crm.updateReceivable(sales.token, invoice.id, { amount: '13500.01' }),
      409,
    );
    await crm.recordReceivablePayment(sales.token, invoice.id, {
      amount: contract.amount,
      expectedPaidAmount: '0',
    });
    const collected = (await supply.listSales(sales.token, { id: sale.id }))
      .items[0];
    assert.equal(collected.receivable, '13500.00');
    assert.equal(collected.collected, '13500.00');
    await crm.completeContract(sales.token, contract.id, {});
    const empty = await stock();
    assert.equal(empty.onHand, '0.00');
    const cmd = {
      commandKey: key(),
      revision: empty.revision,
      action: 'minimum' as const,
      warehouseId,
      productId,
      quantity: '3',
      note: '设置补货点',
    };
    await supply.adjust(warehouse.token, cmd);
    assert.equal(
      (await supply.listStocks(warehouse.token, { status: 'low' })).totals.low,
      1,
    );
    await expectStatus(
      supply.adjust(warehouse.token, {
        ...cmd,
        commandKey: key(),
        action: 'count',
      }),
      409,
    );
    await supply.adjust(warehouse.token, {
      ...cmd,
      commandKey: key(),
      action: 'count',
      revision: (await stock()).revision,
    });
    assert.equal((await stock()).low, false);
    await expectStatus(
      supply.saveWarehouse(warehouse.token, { ...store, enabled: false }),
      409,
    );
    const book = await supply.listMovements(warehouse.token);
    assert.equal(book.total, 11);
    assert.equal(
      book.items.reduce((sum, m) => sum + Number(m.change), 0),
      3,
    );
    assert.equal((await supply.listMovements(other.token)).total, 0);
    assert.equal((await supply.listPayables(other.token)).total, 0);
    console.log('==> supply.exported-workbooks');
    // Check the values a user receives, including role-specific redaction,
    // filtering, and totals on the whole report rather than the current page.
    const payments = readSupplySheet(
      await supply.exportPayables(finance.token, { status: 'paid' }),
    );
    assert.equal(payments.length, 2);
    assert.equal(payments[1][0], pending.number);
    assert.deepEqual(payments[1].slice(-3), ['10000.00', '10000.00', '0.00']);
    assert.ok(!payments.flat().includes('P-02'));
    assert.equal(
      readSupplySheet(
        await supply.exportPayables(finance.token, { status: 'owed' }),
      ).length,
      1,
    );
    const invoices = readSupplySheet(await supply.exportSales(sales.token));
    assert.equal(invoices[1][0], sale.number);
    assert.deepEqual(invoices[1].slice(-3), [
      '13500.00',
      '13500.00',
      '13500.00',
    ]);
    const purchases = readSupplySheet(
      await supply.exportPurchases(purchasing.token),
    );
    assert.equal(purchases[1][0], pending.number);
    assert.deepEqual(purchases[1].slice(-2), ['CNY', '10000.00']);
    const tasks = readSupplySheet(await supply.exportTasks(warehouse.token));
    assert.deepEqual(tasks[0], [
      '单号',
      '往来单位',
      '仓库',
      '状态',
      '交付日',
      '明细行数',
    ]);
    assert.deepEqual(
      tasks
        .slice(1)
        .map((r) => r[0])
        .sort(),
      [pending.number, sale.number].sort(),
    );
    const suppliers = readSupplySheet(
      await supply.exportSuppliers(purchasing.token),
    );
    assert.deepEqual(suppliers[1], [vendor.code, vendor.name, '启用']);
    assert.equal(
      readSupplySheet(await supply.exportSuppliers(other.token)).length,
      1,
    );
    const locations = readSupplySheet(
      await supply.exportWarehouses(warehouse.token, { search: branch.code }),
    );
    assert.deepEqual(locations.slice(1), [[branch.code, branch.name, '启用']]);
    const balances = readSupplySheet(
      await supply.exportStocks(warehouse.token, { warehouseId }),
    );
    assert.deepEqual(balances.slice(1), [
      [
        store.name,
        product.sku,
        product.name,
        product.unit,
        '3.00',
        '3.00',
        '正常',
      ],
    ]);
    const movements = readSupplySheet(
      await supply.exportMovements(warehouse.token, {
        warehouseId,
        page: 2,
        pageSize: 1,
      }),
    );
    const ledger = book.items.filter((r) => r.warehouse === store.name);
    assert.equal(movements.length, ledger.length + 1);
    assert.deepEqual(
      movements.slice(1).map((r) => [r[1], r[8], r[9], r[10]]),
      ledger.map((r) => [r.number, r.before, r.change, r.after]),
    );
    await expectStatus(supply.exportPayables(warehouse.token), 403);
    await expectStatus(supply.exportSuppliers(buyer.token), 403);
    // The customer may return goods after the contract is completed.
    // Count the receipt without suggesting a new dispatch on a closed contract.
    await supply.ship(
      warehouse.token,
      sale.id,
      posting(shipped.revision, 'returnSale', '1'),
    );
    const returned = (await supply.listSales(sales.token, { id: sale.id }))
      .items[0];
    assert.equal(returned.status, 'closed');
    assert.equal((await stock()).onHand, '4.00');
    await expectStatus(
      supply.ship(
        warehouse.token,
        sale.id,
        posting(returned.revision, 'ship', '1'),
      ),
      409,
    );
    console.log(
      'PASS nine accounts, two companies, CRM contract, OA approvals, procurement receipts, reversals, payments, sales shipping and inventory reconciliation.',
    );
  });
}
main().catch((e: unknown) => {
  if (e instanceof HttpStatusError)
    console.error(
      e.message.split(': ')[0],
      e.stack
        ?.split('\n')
        .filter((l) => l.includes('tools/smoke/'))
        .join('\n'),
    );
  else console.error(e instanceof Error ? e.stack : 'Supply smoke failed');
  process.exitCode = 1;
});
