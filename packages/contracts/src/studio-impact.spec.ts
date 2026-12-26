import {
  impactActions,
  inspectInstallation,
  planImpact,
  type ImpactStep,
} from './studio-impact';
import {
  parseExtension,
  extensionDefinition,
  extensionSlots,
} from './studio-extension-rules';
import expense from './extension-examples/expenses-1.1.0.json';

const engine = { min: '1.0.0', maxExclusive: '2.0.0' };
function step(
  code: string,
  parent?: string,
  extra: Partial<ImpactStep> = {},
): ImpactStep {
  return {
    code,
    enabled: true,
    version: '1.0.1',
    publisher: 'vendor',
    pending: 1,
    engine,
    requires: parent
      ? [{ code: parent, publisher: 'vendor', range: engine }]
      : [],
    issues: [],
    blocking: false,
    ...extra,
  };
}
describe('company upgrade impact', () => {
  it('orders prerequisites before dependants without mutating the installation list', () => {
    const input = [
      step('pay', 'purchase'),
      step('purchase', 'supplier'),
      step('supplier', undefined, {
        engine: { ...engine, maxExclusive: '1.1.0' },
      }),
    ];
    const report = planImpact(input, '1.1.0');
    expect(report).toMatchObject({
      blocked: 3,
      pending: 3,
      steps: [
        { code: 'supplier', issues: ['engine'] },
        { code: 'purchase', issues: ['upstream'] },
        { code: 'pay', issues: ['upstream'] },
      ],
    });
    expect(planImpact(input, '1.0.9').blocked).toBe(0);
    expect(input.every((item) => item.issues.length === 0)).toBe(true);
    expect(() => planImpact([], 'latest')).toThrow('version');
    for (const action of Object.values(impactActions)) {
      expect(action.zh).toBeTruthy();
      expect(action.en).toBeTruthy();
    }
  });
  it('accounts for inactive packages, version and publisher mismatches, missing parents and cycles', () => {
    for (const base of [
      undefined,
      step('x', undefined, { enabled: false }),
      step('x', undefined, { version: '2.0.0' }),
      step('x', undefined, { publisher: 'foreign' }),
    ]) {
      const report = planImpact([...(base ? [base] : []), step('abc', 'x')]);
      expect(report.steps.at(-1)?.issues).toContain('dependency');
    }
    expect(
      planImpact([step('a', 'b'), step('b', 'a'), step('c', 'b')]).steps.map(
        (s) => s.issues,
      ),
    ).toEqual([['cycle'], ['cycle'], ['cycle']]);
    expect(
      planImpact([step('a', undefined, { enabled: false })], '2.0.0').blocked,
    ).toBe(0);
    expect(
      planImpact([
        step('a', undefined, { enabled: false, issues: ['configuration'] }),
      ]).blocked,
    ).toBe(1);
  });
  it('redacts sensitive fields while warning on inactive local roles or approvers', () => {
    const manifest = parseExtension(expense);
    const bindings = extensionSlots(manifest).map((slot) => ({
      slot,
      userId: 'private_member_' + slot,
    }));
    const input = {
      code: manifest.code,
      status: 'enabled',
      pending: 2,
      features: null,
      extension: { manifest, bindings },
      published: extensionDefinition(manifest, {
        readRoles: ['private_role'],
        writeRoles: ['private_role'],
        scope: 'own',
      }),
    };
    const directory = {
      roles: new Map([['private_role', { canRead: true, canWrite: true }]]),
      approvers: new Map(
        bindings.map(({ userId }) => [
          userId,
          { manager: false, roles: ['private_role'] },
        ]),
      ),
    };
    expect(inspectInstallation(input, directory).issues).toEqual([]);
    directory.approvers.clear();
    const report = planImpact([inspectInstallation(input, directory)]);
    expect(report.steps[0].issues).toEqual(['bindings']);
    expect(JSON.stringify(report)).not.toMatch(/private_|claim_no|票据编号/);
    expect(
      inspectInstallation({
        ...input,
        code: 'bad code',
        extension: { invalid: true },
      }),
    ).toMatchObject({ code: '(unknown)', issues: ['configuration'] });
  });
  it('handles long chains without recursive traversal', () => {
    const items = Array.from({ length: 12000 }, (_, i) =>
      step('e' + i, i ? 'e' + (i - 1) : undefined),
    );
    const report = planImpact(items.reverse());
    expect(report.steps.at(-1)?.code).toBe('e11999');
    expect(report.blocked).toBe(0);
  });
});
