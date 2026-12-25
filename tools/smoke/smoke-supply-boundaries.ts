import { strict as assert } from 'node:assert';
import type {
  SupplyPurchase,
  SupplyTransition,
  StudioValues,
} from '@opencore/sdk';
import {
  expectStatus,
  smoke,
  studio,
  type StudioActor,
} from './studio-fixture';
import { supplierValues, purchaseValues } from './template-fixture';
import { basics, date, key, supply, withSupplyActors } from './supply-fixture';
import { HttpStatusError } from './runtime';

const oa = smoke.clients.collaboration;
async function install(
  { owner, lead, finance }: Record<'owner' | 'lead' | 'finance', StudioActor>,
  code: 'supplier' | 'purchase_request',
  values: StudioValues,
) {
  const mod = await studio.installTemplate(owner.token, {
    code,
    name: code,
    scope: code === 'supplier' ? 'all' : 'own',
    ref: { source: 'builtin', code, version: 1 },
    bindings: {
      readRoles: ['tenant-owner', 'buyer', 'lead', 'finance'],
      writeRoles: ['tenant-owner'],
      approverIds: code === 'supplier' ? [lead.id] : [lead.id, finance.id],
      dependencies: [],
    },
  });
  const row = await studio.create(owner.token, mod.id, {
    version: mod.version,
    values,
  });
  const pending = await studio.transition(owner.token, mod.id, row.id, {
    action: 'submit',
    revision: row.revision,
  });
  return {
    mod,
    row,
    approve: async () => {
      let current = pending;
      for (let i = 0; i < 2 && current.status === 'pending'; i++)
        current = await studio.transition(
          i === 0 ? lead.token : finance.token,
          mod.id,
          row.id,
          {
            action: 'approve',
            comment: '已核验来源',
            revision: current.revision,
          },
        );
      assert.equal(current.status, 'approved');
    },
  };
}
async function main() {
  await withSupplyActors(async (a) => {
    const { owner, buyer, purchasing, other, lead, sales, finance, warehouse } =
      a;
    const { product, contract, store, branch, vendor } = await basics(a);
    const warehouseId = store.id;
    const productId = product.id;
    const current = async (id: string) =>
      (await supply.listPurchases(owner.token, { id })).items[0];
    const command = (
      action: SupplyTransition['action'],
      revision: number,
    ): SupplyTransition => ({
      commandKey: key(),
      action,
      revision,
      note: '审批信息变更',
    });
    const dir = await install(a, 'supplier', supplierValues);
    const supplierData = {
      code: supplierValues.code,
      name: supplierValues.name,
      enabled: true,
      expires: supplierValues.expires,
      sourceRecordId: dir.row.id,
    };
    console.log('==> supply.studio-approved-sources');
    await expectStatus(supply.saveSupplier(owner.token, supplierData), 404);
    await dir.approve();
    await expectStatus(supply.saveSupplier(other.token, supplierData), 404);
    await expectStatus(
      supply.saveSupplier(owner.token, { ...supplierData, name: 'mismatch' }),
      400,
    );
    const ref = (
      await supply.purchaseOptions(owner.token, { resource: 'sourceSupplier' })
    ).items[0];
    assert.equal(ref.id, dir.row.id);
    assert.ok(!JSON.stringify(ref).includes(supplierValues.phone));
    const supplier = await supply.saveSupplier(owner.token, supplierData);
    await expectStatus(supply.saveSupplier(owner.token, supplierData), 409);
    await expectStatus(
      supply.saveSupplier(owner.token, { ...supplier, name: 'mismatch' }),
      400,
    );
    const req = await install(a, 'purchase_request', purchaseValues);
    const data: SupplyPurchase = {
      warehouseId,
      supplierId: supplier.id,
      commandKey: key(),
      lines: [{ productId, quantity: '3', unitPrice: '3333.33' }],
      sourceRecordId: req.row.id,
      dueDate: date,
      reviewerId: lead.id,
      note: '精密零件',
    };
    await expectStatus(supply.createPurchase(owner.token, data), 404);
    await req.approve();
    assert.equal(
      (await supply.purchaseOptions(owner.token, { resource: 'request' }))
        .items[0].id,
      req.row.id,
    );
    assert.equal(
      (await supply.purchaseOptions(buyer.token, { resource: 'request' })).items
        .length,
      0,
    );
    await expectStatus(supply.createPurchase(buyer.token, data), 404);
    await expectStatus(
      supply.createPurchase(owner.token, {
        ...data,
        financeId: finance.id,
        lines: [{ productId, quantity: '3', unitPrice: '3333.34' }],
      }),
      400,
    );
    await expectStatus(
      supply.createPurchase(owner.token, {
        ...data,
        lines: [{ productId, quantity: '4', unitPrice: '50' }],
      }),
      400,
    );
    const po = await supply.createPurchase(owner.token, data);
    const first = await current(po.id);
    assert.equal(first.amount, '9999.99');
    assert.equal(first.sourceNumber, purchaseValues.number);
    assert.equal(first.approvals.length, 1);
    await expectStatus(
      supply.createPurchase(owner.token, { ...data, commandKey: key() }),
      409,
    );
    await expectStatus(
      supply.withdrawPurchase(buyer.token, po.id, command('cancel', 1)),
      403,
    );
    await supply.withdrawPurchase(owner.token, po.id, command('cancel', 1));
    assert.equal(
      (await oa.getApprovalLiteRequest(lead.token, first.approvals[0].id))
        .status,
      'withdrawn',
    );
    await expectStatus(
      oa.approveApprovalLiteRequest(lead.token, first.approvals[0].id, {
        actor: 'lead',
      }),
      409,
    );
    const next = await supply.createPurchase(owner.token, {
      ...data,
      commandKey: key(),
    });
    const ticket = (await current(next.id)).approvals[0];
    await expectStatus(
      oa.rejectApprovalLiteRequest(lead.token, ticket.id, { actor: 'lead' }),
      400,
    );
    await oa.rejectApprovalLiteRequest(lead.token, ticket.id, {
      actor: 'other',
      comment: '请核对授权',
    });
    assert.equal((await current(next.id)).status, 'rejected');
    await expectStatus(
      supply.transitionPurchase(purchasing.token, next.id, command('place', 2)),
      409,
    );
    const replacement = await supply.createPurchase(owner.token, {
      ...data,
      commandKey: key(),
    });
    const one = (await current(replacement.id)).approvals[0];
    await oa.approveApprovalLiteRequest(lead.token, one.id, { actor: 'lead' });
    const reviewed = await current(replacement.id);
    assert.equal(reviewed.status, 'approved');
    assert.equal(reviewed.approvals.length, 1);
    await supply.transitionPurchase(
      purchasing.token,
      replacement.id,
      command('place', reviewed.revision),
    );
    console.log('==> supply.simultaneous-receipts');
    const receive = () =>
      supply.receive(warehouse.token, replacement.id, {
        commandKey: key(),
        action: 'receive',
        revision: 3,
        lines: [{ productId, quantity: '1.25' }],
      });
    const race = await Promise.allSettled([receive(), receive()]);
    const lost = race.filter((r) => r.status === 'rejected');
    assert.equal(lost.length, 1);
    assert.equal(lost[0].reason.status, 409);
    assert.equal(
      (await supply.listPayables(finance.token, { id: replacement.id }))
        .items[0].receivedValue,
      '4166.66',
    );
    await supply.transitionPurchase(
      purchasing.token,
      replacement.id,
      command('close', 4),
    );
    await expectStatus(
      supply.receive(warehouse.token, replacement.id, {
        commandKey: key(),
        revision: 5,
        action: 'receive',
        lines: [{ productId, quantity: '1' }],
      }),
      409,
    );
    assert.equal((await supply.listMovements(warehouse.token)).total, 1);
    console.log('==> supply.tenant-and-stock-invariants');
    const foreign = await supply.saveWarehouse(other.token, {
      name: '外部仓库',
      code: store.code,
      enabled: true,
    });
    await expectStatus(
      supply.saveWarehouse(owner.token, { ...foreign, enabled: false }),
      404,
    );
    const foreignSku = await smoke.clients.businessCommerce.createProduct(
      other.token,
      { sku: product.sku, name: '其他企业商品' },
    );
    const local = {
      ...data,
      sourceRecordId: undefined,
      supplierId: vendor.id,
      commandKey: key(),
    };
    await expectStatus(
      supply.createPurchase(owner.token, { ...local, warehouseId: foreign.id }),
      404,
    );
    await expectStatus(
      supply.createPurchase(owner.token, {
        ...local,
        lines: [{ productId: foreignSku.id, quantity: '1', unitPrice: '1' }],
      }),
      404,
    );
    await expectStatus(
      supply.createPurchase(owner.token, {
        ...local,
        lines: [...data.lines, ...data.lines],
        financeId: finance.id,
      }),
      400,
    );
    await expectStatus(
      supply.createPurchase(owner.token, { ...local, dueDate: '2027-02-29' }),
      400,
    );
    await expectStatus(
      supply.listPurchases(owner.token, { status: 'unknown' }),
      400,
    );
    await expectStatus(
      supply.saveWarehouse(owner.token, { ...store, revision: 113 }),
      409,
    );
    const expired = await supply.saveSupplier(owner.token, {
      code: 'OLD',
      name: '资质过期',
      expires: '2001-01-01',
      enabled: true,
    });
    await expectStatus(
      supply.createPurchase(owner.token, { ...local, supplierId: expired.id }),
      400,
    );
    const changed = await supply.saveWarehouse(owner.token, {
      ...branch,
      enabled: false,
    });
    assert.equal(changed.enabled, false);
    await expectStatus(
      supply.createPurchase(owner.token, { ...local, warehouseId: changed.id }),
      404,
    );
    await expectStatus(supply.contract(other.token, contract.id), 404);
    await expectStatus(
      supply.purchaseOptions(warehouse.token, { resource: 'reviewer' }),
      403,
    );
    await expectStatus(
      supply.inventoryOptions(warehouse.token, { resource: 'contract' }),
      403,
    );
    await expectStatus(supply.listSales(warehouse.token), 403);
    await expectStatus(supply.listTasks(sales.token), 403);
    const source = await smoke.clients.businessCommerce.createProduct(
      owner.token,
      { sku: 'AS-2', unit: '件', name: '测试辅件' },
    );
    const multi = await supply.createPurchase(buyer.token, {
      ...local,
      lines: [
        { productId, quantity: '1', unitPrice: '5' },
        { productId: source.id, quantity: '2', unitPrice: '15' },
      ],
    });
    const flow = await current(multi.id);
    await oa.approveApprovalLiteRequest(lead.token, flow.approvals[0].id, {
      actor: 'lead',
    });
    await supply.transitionPurchase(
      purchasing.token,
      multi.id,
      command('place', 2),
    );
    await expectStatus(
      supply.receive(warehouse.token, multi.id, {
        revision: 3,
        commandKey: key(),
        action: 'receive',
        lines: [
          { productId, quantity: '1' },
          { productId: source.id, quantity: '2.01' },
        ],
      }),
      400,
    );
    const unchanged = await current(multi.id);
    assert.equal(unchanged.status, 'ordered');
    assert.equal(unchanged.revision, 3);
    assert.equal(
      (await supply.listStocks(warehouse.token, { warehouseId, productId }))
        .items[0].onHand,
      '1.25',
    );
    assert.equal((await supply.listMovements(warehouse.token)).total, 1);
    await supply.receive(warehouse.token, multi.id, {
      revision: 3,
      commandKey: key(),
      action: 'receive',
      lines: [
        { productId, quantity: '1' },
        { productId: source.id, quantity: '2' },
      ],
    });
    assert.equal(
      (await supply.listPayables(finance.token, { id: multi.id })).items[0]
        .receivedValue,
      '35.00',
    );
    console.log(
      'PASS Studio source visibility, rejections, withdrawals, reviewer threshold, concurrent writes, multi-line rollback, tenant boundaries.',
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
  else
    console.error(
      e instanceof Error ? e.stack : 'Supply boundary smoke failed',
    );
  process.exitCode = 1;
});
