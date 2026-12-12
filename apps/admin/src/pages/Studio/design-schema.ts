import {
  parseDefinition,
  StudioRuleError,
  type StudioDefinition,
  type StudioField,
  type StudioReport,
  type StudioStep,
} from '@opencore/sdk';

export type DesignArea = 'fields' | 'steps' | 'reports' | 'access' | 'preview';
export type Row<T> = T & { uid: string };
export type DesignState = Omit<
  StudioDefinition,
  'fields' | 'steps' | 'reports'
> & {
  fields: Row<StudioField>[];
  steps: Row<StudioStep>[];
  reports: Row<StudioReport>[];
};

export function reorder<T>(rows: T[], from: number, to: number) {
  if (
    from < 0 ||
    to < 0 ||
    from >= rows.length ||
    to >= rows.length ||
    from === to
  )
    return rows;
  const result = [...rows];
  const [moved] = result.splice(from, 1);
  result.splice(to, 0, moved);
  return result;
}

export function replace<T>(rows: T[], index: number, next: T) {
  return rows.map((value, i) => (i === index ? next : value));
}

// Keep a stable link to a field even while its key is blank or temporarily duplicated.
export function beginDesign(definition: StudioDefinition): DesignState {
  const fields = definition.fields.map((field, i) => ({
    ...field,
    uid: `field/${i}`,
  }));
  const id = (key: string) => fields.find((f) => f.key === key)?.uid ?? '';
  return {
    ...definition,
    fields,
    steps: definition.steps.map((step, i) => ({
      ...step,
      uid: `step/${i}`,
      ...(step.condition
        ? { condition: { ...step.condition, field: id(step.condition.field) } }
        : {}),
    })),
    reports: definition.reports.map((report, i) => ({
      ...report,
      uid: `report/${i}`,
      groupBy: id(report.groupBy),
      ...(report.sumField ? { sumField: id(report.sumField) } : {}),
    })),
  };
}

export function inUse(draft: DesignState, uid: string) {
  return (
    draft.steps.some((s) => s.condition?.field === uid) ||
    draft.reports.some((r) => r.groupBy === uid || r.sumField === uid)
  );
}

export function normalizeDefinition(draft: DesignState): StudioDefinition {
  const key = (id: string) =>
    draft.fields.find((f) => f.uid === id)?.key.trim() ?? '';
  return {
    ...draft,
    code: draft.code.trim(),
    name: draft.name.trim(),
    description: draft.description?.trim() || undefined,
    fields: draft.fields.map(({ uid: _, ...field }) => ({
      ...field,
      key: field.key.trim(),
      label: field.label.trim(),
      ...(field.kind === 'select'
        ? { options: field.options?.map((v) => v.trim()).filter(Boolean) ?? [] }
        : {}),
    })),
    steps: draft.steps.map(({ name, approverId, condition }) => ({
      name: name.trim(),
      approverId,
      ...(condition
        ? { condition: { ...condition, field: key(condition.field) } }
        : {}),
    })),
    reports: draft.reports.map(({ name, groupBy, sumField }) => ({
      name: name.trim(),
      groupBy: key(groupBy),
      ...(sumField ? { sumField: key(sumField) } : {}),
    })),
  };
}

export function checkDefinition(value: StudioDefinition, english = false) {
  try {
    parseDefinition(value);
    return undefined;
  } catch (e) {
    if (!(e instanceof StudioRuleError)) throw e;
    const [section, index] = e.path.split('.');
    const area: DesignArea = [
      'scope',
      'dependencies',
      'readRoles',
      'writeRoles',
    ].includes(section)
      ? 'access'
      : section === 'steps' || section === 'reports'
        ? section
        : 'fields';
    return {
      area,
      field:
        section === 'code' || section === 'name' || section === 'description'
          ? (section as 'code' | 'name' | 'description')
          : undefined,
      index: /^\d+$/.test(index) ? Number(index) : undefined,
      message: english ? e.message : e.zh,
    };
  }
}

export function newField(
  draft: DesignState,
  kind: StudioField['kind'],
  uid: string,
): Row<StudioField> {
  let suffix = 1;
  while (draft.fields.some((field) => field.key === `field_${suffix}`))
    suffix++;
  return {
    uid,
    kind,
    label: '',
    key: `field_${suffix}`,
    ...(kind === 'select' ? { options: [] } : {}),
  };
}
