import { ForbiddenException } from '@nestjs/common';
import type { StudioModule } from '@prisma/client';
import type { PrismaTransactionClient as Tx } from '@opencore/database';
import { parseDefinition, type PivotInput } from '@opencore/contracts';
import { closeMonth, readArchive } from './studio-archives';
import { procurementPlan } from './studio-delivery';
import { trialApprovals } from './studio-trials';
import type { Actor } from './studio-policy';

const body = {
  readRoles: ['worker'],
  writeRoles: ['worker'],
  supplierReviewer: 'onboarding',
  purchaseReviewer: 'lead',
  financeReviewer: 'finance',
};
const plans = procurementPlan(body);
const def = plans[1].definition;
const u: Actor = {
  manager: true,
  tenantId: 'one',
  roles: ['worker'],
  permissions: ['tool:studio:archive', 'tool:studio:export'],
  id: 'issuer',
};
const m = {
  published: def,
  status: 'enabled',
  tenantId: 'one',
  id: 'purchase',
  version: 1,
  revision: 2,
} as unknown as StudioModule;
describe('procurement suite', () => {
  it('keeps the single templates portable and binds in dependency order', () => {
    expect(
      plans.map((p) => [p.definition.code, p.definition.dependencies]),
    ).toEqual([
      ['supplier', []],
      ['purchase_request', ['supplier']],
    ]);
    expect(def.steps.map((s) => s.approverId)).toEqual(['lead', 'finance']);
    expect(plans[1].item.template.definition.dependencies).toEqual([]);
    expect(() => procurementPlan({ ...body, financeReviewer: '' })).toThrow();
    expect(() => procurementPlan({ ...body, writeRoles: ['other'] })).toThrow();
    expect(() => procurementPlan({ ...body, ...{ records: [] } })).toThrow();
  });
});
describe('report retention', () => {
  const range = (from: string, to: string, assigned = false): PivotInput => ({
    date: { field: 'needed', from, to },
    version: 1,
    report: { name: 'Budget', row: { field: 'item' }, metric: 'count' },
    query: { assigned },
  });
  it('uses the first and last days of one month, even in leap years and December', () => {
    expect(closeMonth(range('2028-02-01', '2028-02-29'), def)).toBe('2028-02');
    expect(closeMonth(range('2026-12-01', '2026-12-31'), def)).toBe('2026-12');
    for (const input of [
      range('2028-02-01', '2028-02-28'),
      range('2026-04-02', '2026-04-30'),
      range('2026-05-01', '2026-06-30'),
      range('2026-03-01', '2026-03-31', true),
    ])
      expect(() => closeMonth(input, def)).toThrow();
  });
  it('requires current whole-module, archive and export rights before touching an archive', async () => {
    const findUnique = jest.fn();
    const tx = { studioArchive: { findUnique } } as unknown as Tx;
    for (const actor of [
      { ...u, manager: false },
      { ...u, tenantId: 'other' },
      ...u.permissions.map((p) => ({ ...u, permissions: [p] })),
    ])
      await expect(readArchive(tx, actor, m, 'old')).rejects.toThrow(
        ForbiddenException,
      );
    expect(findUnique).not.toHaveBeenCalled();
  });
});
describe('approval trials', () => {
  it('shows each route separately and reports issues without writing or mutating input', async () => {
    const definition = parseDefinition({ ...def, steps: [def.steps[0]] });
    const row = { ...m, published: definition } as unknown as StudioModule;
    const role = {
      code: 'worker',
      permissions: ['read', 'assign', 'create', 'update'].map((c) => ({
        permission: { code: 'tool:studio:' + c },
      })),
    };
    const people = ['requester', 'lead', 'finance', 'a', 'b'].map((id) => ({
      user: { id, username: id, displayName: id },
      roles: [{ role }],
    }));
    const tx = {
      role: { findMany: jest.fn().mockResolvedValue([role]) },
      tenantMembership: { findMany: jest.fn().mockResolvedValue(people) },
    } as unknown as Tx;
    const samples = [4999.99, 5000].map((amount) => ({
      label: String(amount),
      values: {
        number: 'a',
        item: 'paper',
        department: 'it',
        quantity: 1,
        reason: 'work',
        needed: '2026-06-01',
        amount,
      },
    }));
    const features = {
      pivots: [],
      workflow: {
        stages: [
          { name: 'Lead', mode: 'sequential' as const, reviewers: ['lead'] },
          {
            name: 'Review',
            mode: 'quorum' as const,
            reviewers: ['finance', 'a', 'b'],
            required: 2,
            when: {
              match: 'any' as const,
              conditions: [
                { field: 'amount', op: 'gte' as const, value: 5000 },
              ],
            },
          },
        ],
      },
    };
    const input = { revision: 2, features, applicantId: 'requester', samples };
    const before = JSON.stringify(input);
    const trial = await trialApprovals(tx, u, row, input);
    expect(trial.cases.map((c) => c.outcome)).toEqual(['changed', 'added']);
    expect(trial.cases[1].proposed.stages[1]).toMatchObject({
      mode: 'quorum',
      required: 2,
    });
    expect(JSON.stringify(input)).toBe(before);
    features.workflow.stages[1].reviewers[0] = 'missing';
    const blocked = await trialApprovals(tx, u, row, input);
    expect(
      blocked.cases.every((c) => !!c.proposed.error && !c.current.error),
    ).toBe(true);
    await expect(
      trialApprovals(tx, u, row, { ...input, revision: 1 }),
    ).rejects.toThrow();
    await expect(
      trialApprovals(tx, u, row, {
        ...input,
        samples: Array(31).fill(samples[0]),
      }),
    ).rejects.toThrow();
    await expect(
      trialApprovals(tx, { ...u, manager: false }, row, input),
    ).rejects.toThrow(ForbiddenException);
  });
});
