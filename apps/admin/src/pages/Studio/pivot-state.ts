import {
  parseFeatures,
  parsePivot,
  parsePivotRange,
  StudioRuleError,
  type PivotDimension,
  type PivotInput,
  type PivotReport,
  type StudioField,
  type StudioModule,
  type StudioQuery,
} from '@opencore/sdk';
import { filterQuery } from './workspace';

export function groupField(field: StudioField): PivotDimension {
  return field.kind === 'date'
    ? { field: field.key, period: 'month' }
    : { field: field.key };
}
export function defaultPivot(
  fields: StudioField[],
  name: string,
): PivotReport | undefined {
  const field =
    fields.find((f) => f.kind === 'select') ??
    fields.find((f) => f.kind === 'date') ??
    fields.find((f) => f.kind !== 'textarea');
  return field && { name, row: groupField(field), metric: 'count' };
}
export function makePivotInput(
  module: StudioModule,
  query: StudioQuery,
  draft: PivotReport,
  range?: PivotInput['date'],
): PivotInput {
  const fields = module.definition.fields;
  const date = parsePivotRange(range, fields);
  return {
    version: module.version,
    query: filterQuery(query),
    report: parsePivot(draft, fields),
    ...(date && { date }),
  };
}
export function changeCompanyView(
  module: StudioModule,
  report: PivotReport,
  remove: boolean,
) {
  const local = module.features ?? { pivots: [] };
  const view = parsePivot(report, module.definition.fields);
  if (!remove && module.pivots?.some((p) => p.name === view.name))
    throw new StudioRuleError(
      'This report name is taken. Choose another name.',
      '同名报表已存在，请换一个名称。',
    );
  if (remove && !local.pivots.some((p) => p.name === view.name))
    throw new StudioRuleError(
      'Only company reports can be removed.',
      '只能删除本企业配置的报表。',
    );
  const pivots = remove
    ? local.pivots.filter((p) => p.name !== view.name)
    : [...local.pivots, view];
  return parseFeatures({ ...local, pivots }, module.definition.fields);
}

// Keep the original decimal digits even when a total exceeds MAX_SAFE_INTEGER.
export function amountText(value: string | null) {
  if (value === null) return '—';
  const [whole, fraction] = value.split('.');
  return (
    whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') +
    (fraction ? '.' + fraction : '')
  );
}
export function chartScale(data: (string | null)[]) {
  const values = data.map(Number),
    low = Math.min(0, ...values),
    high = Math.max(0, ...values);
  const span = high - low || 1;
  return values.map((v) => ({
    left: 100 * ((Math.min(0, v) - low) / span),
    width: 100 * (Math.abs(v) / span),
    negative: v < 0,
  }));
}
