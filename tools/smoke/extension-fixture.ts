import { strict as assert } from 'node:assert';
import {
  parseExtension,
  type ExtensionInstall,
  type StudioValues,
  type StudioRecord,
  type StudioModule,
} from '@opencore/sdk';
import expenses from '../../packages/contracts/src/extension-examples/expenses-1.0.0.json';
import nextRelease from '../../packages/contracts/src/extension-examples/expenses-1.1.0.json';
import {
  studio,
  withStudioActors,
  type StudioActors,
  type StudioActor,
} from './studio-fixture';

export const v1 = parseExtension(expenses),
  v2 = parseExtension(nextRelease);
export type ExtensionActors = StudioActors & {
  finance: StudioActor;
  audit: StudioActor;
  delegate: StudioActor;
  worker: StudioActor;
};

export function withExtensionActors(
  verify: (actors: ExtensionActors, password: string) => Promise<void>,
) {
  assert.equal(
    process.env.OPENCORE_EXTENSIONS_DISPOSABLE,
    'true',
    'Use an isolated extension fixture only.',
  );
  return withStudioActors(async (actors, password, employee) => {
    const { owner } = actors;
    const finance = await employee(owner, 'finance', ['read', 'assign']);
    const audit = await employee(owner, 'auditor', ['read', 'assign']);
    const delegate = await employee(owner, 'delegate', [
      'read',
      'assign',
      'manage',
    ]);
    const worker = await employee(owner, 'worker', [
      'read',
      'export',
      'subscribe',
    ]);
    await verify({ ...actors, finance, audit, delegate, worker }, password);
  });
}
export function install(a: ExtensionActors): ExtensionInstall {
  return {
    revision: 0,
    manifest: v1,
    scope: 'own',
    readRoles: [
      'reviewer',
      'maker',
      'finance',
      'auditor',
      'worker',
      'observer',
    ],
    writeRoles: ['maker'],
    bindings: [
      { slot: 'lead', userId: a.reviewer.id },
      { slot: 'finance', userId: a.finance.id },
      { slot: 'audit', userId: a.audit.id },
    ],
  };
}
export const expense = (
  no: string,
  amount: number,
  category = '差旅',
  spent = '2026-01-02',
): StudioValues => ({
  claim_no: no,
  amount,
  category,
  spent_on: spent,
  memo: '供应商现场验收',
  ...(amount >= 1000 && { receipt: 'FP-' + no }),
});
export function draft(
  actor: StudioActor,
  m: StudioModule,
  values: StudioValues,
) {
  return studio.create(actor.token, m.id, { version: m.version, values });
}
export function decide(
  actor: StudioActor,
  row: StudioRecord,
  action: 'submit' | 'approve' | 'reject' | 'return' | 'withdraw' = 'approve',
  comment = 'Reviewed',
) {
  return studio.transition(actor.token, row.moduleId, row.id, {
    revision: row.revision,
    action,
    comment,
  });
}
