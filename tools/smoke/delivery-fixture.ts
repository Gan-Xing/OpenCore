import { strict as assert } from 'node:assert';
import {
  type ExtensionInstall,
  type ProcurementInstall,
  type StudioFeatures,
} from '@opencore/sdk';
import { install, type ExtensionActors } from './extension-fixture';
import { withTestCompanies, type StudioActor, smoke } from './studio-fixture';
import { getSmokePrisma } from './prisma';

export type DeliveryActors = ExtensionActors & {
  second: StudioActor;
  tenantId: string;
  signIn: (name: string) => Promise<StudioActor>;
};
export function withDeliveryActors(
  run: (a: DeliveryActors, password: string) => Promise<void>,
) {
  assert.equal(
    process.env.OPENCORE_DELIVERY_DISPOSABLE,
    'true',
    'Use an isolated local delivery fixture.',
  );
  return withTestCompanies(
    async ({ owner, other, employee, password, signIn }) => {
      const hire = (role: string, ...actions: string[]) =>
        employee(
          owner,
          role,
          ['read', ...actions].map((s) => 'tool:studio:' + s),
        );
      const maker = await hire(
        'maker',
        'create',
        'update',
        'export',
        'archive',
      );
      const reviewer = await hire('reviewer', 'assign');
      const finance = await hire('finance', 'assign');
      const audit = await hire('auditor', 'assign');
      const observer = await hire('observer', 'export', 'archive');
      const worker = await hire('worker', 'export', 'subscribe');
      const second = await hire('second', 'export', 'subscribe');
      const tenantId = (await smoke.clients.rbac.me(owner.token)).user
        .activeTenant?.id;
      assert.ok(tenantId);
      await run(
        {
          owner,
          other,
          maker,
          reviewer,
          finance,
          audit,
          delegate: owner,
          observer,
          worker,
          second,
          tenantId,
          signIn,
        },
        password,
      );
    },
  );
}
export function acquisition(a: DeliveryActors): ProcurementInstall {
  return {
    readRoles: ['maker', 'reviewer', 'finance'],
    writeRoles: ['maker'],
    supplierReviewer: a.reviewer.id,
    purchaseReviewer: a.reviewer.id,
    financeReviewer: a.finance.id,
  };
}
export function release(a: DeliveryActors): ExtensionInstall {
  const input = install(a);
  input.readRoles.push('second');
  return { ...input, scope: 'all' };
}
export function proposal(
  a: DeliveryActors,
): StudioFeatures & Required<Pick<StudioFeatures, 'workflow'>> {
  return {
    pivots: [],
    workflow: {
      stages: [
        { name: '部门主管', mode: 'sequential', reviewers: [a.reviewer.id] },
        {
          name: '联合复核',
          mode: 'quorum',
          required: 2,
          reviewers: [a.finance.id, a.audit.id, a.owner.id],
          when: {
            match: 'any',
            conditions: [
              { field: 'amount', op: 'gte', value: 5000 },
              { field: 'category', op: 'eq', value: '培训' },
            ],
          },
        },
      ],
    },
  };
}
export async function state(tenantId: string) {
  const db = getSmokePrisma();
  const where = { tenantId };
  return db.$transaction([
    db.studioModule.findMany({ where, orderBy: { id: 'asc' } }),
    db.studioVersion.count({ where }),
    db.studioRecord.findMany({ where, orderBy: { id: 'asc' } }),
    db.studioSignal.count({ where }),
    db.studioArchive.count({ where }),
    db.studioSubscription.count({ where }),
  ]);
}
