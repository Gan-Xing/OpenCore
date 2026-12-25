import {
  planStudioUpgrade,
  type StudioCatalog,
  type StudioModule,
  type StudioTemplateItem,
  type StudioTemplateDefinition,
  type StudioField,
} from '@opencore/sdk';

export function installedModules(
  catalog: StudioCatalog,
  item: StudioTemplateItem,
) {
  return catalog.modules.filter(
    (m) =>
      m.template?.source === item.source &&
      m.template.template.definition.code === item.template.definition.code,
  );
}
export function unclaimedCode(catalog: StudioCatalog, code: string) {
  const taken = new Set(catalog.modules.map((m) => m.code));
  if (!taken.has(code)) return code;
  for (let n = 2; ; n++) {
    const suffix = '_' + n;
    const candidate = code.slice(0, 48 - suffix.length) + suffix;
    if (!taken.has(candidate)) return candidate;
  }
}

export function prepareTemplate(
  catalog: StudioCatalog,
  item: StudioTemplateItem,
  local?: StudioModule,
) {
  const def = local?.template
    ? planStudioUpgrade(local.template, local.definition, item)
    : item.template.definition;
  const code = local?.code ?? unclaimedCode(catalog, def.code);
  const enabled = catalog.modules.filter(
    (m) => m.status === 'enabled' && m.id !== local?.id,
  );
  return {
    def,
    code,
    enabled,
    approvers: def.steps.map(
      (step) =>
        local?.definition.steps.find((s) => s.name === step.name)?.approverId ??
        '',
    ),
    dependencies: def.dependencies.map(
      (dep) => enabled.find((m) => m.code === dep)?.code ?? '',
    ),
  };
}

export function localApprovers(catalog: StudioCatalog, readers: string[]) {
  return (catalog.approvers ?? []).filter(
    (p) => p.manager || p.roles.some((r) => readers.includes(r)),
  );
}

export function templateChanges(
  current: StudioModule,
  next: StudioTemplateDefinition,
) {
  const before = current.definition;
  const same = (a: unknown, b: unknown) =>
    JSON.stringify(a) === JSON.stringify(b);
  const byKey = (fields: StudioField[], key: string) =>
    fields.find((f) => f.key === key);
  const commonKeys = (fields: StudioField[], other: StudioField[]) =>
    fields.filter((f) => byKey(other, f.key)).map((f) => f.key);
  return {
    reordered: !same(
      commonKeys(before.fields, next.fields),
      commonKeys(next.fields, before.fields),
    ),
    descriptionChanged: before.description !== next.description,
    dependenciesChanged: !same(before.dependencies, next.dependencies),
    added: next.fields.filter((f) => !byKey(before.fields, f.key)),
    removed: before.fields.filter((f) => !byKey(next.fields, f.key)),
    changed: next.fields.filter((f) => {
      const old = byKey(before.fields, f.key);
      return old && !same(f, old);
    }),
    workflow: !same(
      before.steps.map(({ name, condition }) => ({ name, condition })),
      next.steps,
    ),
    reports: !same(before.reports, next.reports),
  };
}
