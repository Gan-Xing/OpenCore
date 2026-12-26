import type {
  StudioCatalog,
  StudioModule,
  TrialInput,
  PivotInput,
  StudioQuery,
  PivotReport,
} from '@opencore/sdk';
import { makePivotInput } from './pivot-state';

export function trialApplicants(catalog: StudioCatalog, m: StudioModule) {
  const { readRoles, writeRoles } = m.definition;
  return (catalog.applicants ?? []).filter(
    (p) =>
      p.manager ||
      [readRoles, writeRoles].every(
        (roles) => roles.length === 0 || roles.some((r) => p.roles.includes(r)),
      ),
  );
}

// Opt-in examples stay in the editor, never become records or template data.
export function expenseCases(m: StudioModule): TrialInput['samples'] {
  const { fields } = m.definition;
  const category = fields.find(
    (f) => f.key === 'category' && f.kind === 'select',
  );
  const keys = [
    'claim_no',
    'spent_on',
    'category',
    'amount',
    'memo',
    'receipt',
  ];
  if (
    !category?.options?.includes('培训') ||
    !category.options.includes('差旅') ||
    keys.some((key) => !fields.some((f) => f.key === key)) ||
    fields.some((f) => f.required && !keys.includes(f.key))
  )
    return [];
  return [4999.99, 5000, 80].map((amount, i) => {
    const kind = i === 2 ? '培训' : '差旅';
    const code = 'TRIAL-0' + (i + 1);
    return {
      label:
        kind +
        ' · ¥' +
        amount.toLocaleString('en-US', { minimumFractionDigits: 2 }),
      values: {
        amount,
        category: kind,
        claim_no: code,
        spent_on: '2026-06-01',
        memo: code,
        receipt: 'FP-' + code,
      },
    };
  });
}
export function monthInput(
  m: StudioModule,
  query: StudioQuery,
  report: PivotReport,
  month: string,
  field: string,
): PivotInput | undefined {
  if (
    !/^\d{4}-(0[1-9]|1[012])$/.test(month) ||
    query.assigned ||
    !report.name.trim()
  )
    return;
  const first = month + '-01';
  const last = new Date(first + 'T00:00:00Z');
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  return makePivotInput(m, query, report, {
    field,
    from: first,
    to: last.toISOString().slice(0, 10),
  });
}
