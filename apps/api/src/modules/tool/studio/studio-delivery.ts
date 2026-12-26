import {
  bindStudioTemplate,
  inspectInstallation,
  parseDefinition,
  planImpact,
  studioTemplateRef,
  type ImpactInput,
  type ImpactStep,
  type ProcurementInstall,
  type ProcurementResult,
  type StudioDefinition,
  type StudioModule,
  type StudioTemplateItem,
} from '@opencore/contracts';
import { Prisma, type PrismaTransactionClient as Tx } from '@opencore/database';
import type { StudioModule as ModuleRow } from '@prisma/client';
import { builtinTemplates } from './studio-builtins';
import { checkReferences, referenceDirectory } from './studio-directory';
import { requireInstaller } from './studio-extensions';
import { invalid, validateBody, type Actor } from './studio-policy';

export async function assessUpgrade(tx: Tx, u: Actor, input: ImpactInput) {
  requireInstaller(u);
  validateBody(input, ['engine']);
  if (typeof input.engine !== 'string')
    invalid('Provide the target engine version.', '请填写目标引擎版本。');
  planImpact([], input.engine);
  const directory = await referenceDirectory(tx, u.tenantId);
  const steps: ImpactStep[] = [];
  let after: string | undefined;
  for (;;) {
    const rows: Pick<
      ModuleRow,
      'id' | 'code' | 'status' | 'extension' | 'published' | 'features'
    >[] = await tx.studioModule.findMany({
      where: {
        tenantId: u.tenantId,
        ...(after && { id: { gt: after } }),
        OR: [
          { extension: { not: Prisma.DbNull } },
          { features: { not: Prisma.DbNull } },
        ],
      },
      select: {
        id: true,
        code: true,
        status: true,
        published: true,
        features: true,
        extension: true,
      },
      orderBy: { id: 'asc' },
      take: 40,
    });
    if (!rows.length) break;
    const counts = await tx.studioRecord.groupBy({
      by: ['moduleId'],
      where: {
        tenantId: u.tenantId,
        moduleId: { in: rows.map((r) => r.id) },
        status: 'pending',
      },
      _count: { _all: true },
    });
    const pending = new Map(counts.map((c) => [c.moduleId, c._count._all]));
    for (const row of rows)
      steps.push(
        inspectInstallation(
          { ...row, pending: pending.get(row.id) ?? 0 },
          directory,
        ),
      );
    if (rows.length < 40) break;
    after = rows[rows.length - 1].id;
  }
  return planImpact(steps, input.engine);
}

// Install only the two known built-in editions. The normal standalone purchase
// template stays usable without a supplier module. The suite binds it locally.
export function procurementPlan(body: ProcurementInstall) {
  validateBody(body, [
    'readRoles',
    'writeRoles',
    'supplierReviewer',
    'purchaseReviewer',
    'financeReviewer',
  ]);
  return ['supplier', 'purchase_request'].map((code) => {
    const item = builtinTemplates.find(
      (t) => t.template.definition.code === code,
    );
    if (!item) throw Error('Missing built-in procurement template');
    const dependencies = code === 'supplier' ? [] : ['supplier'];
    const definition = bindStudioTemplate(
      { ...item.template.definition, dependencies },
      {
        dependencies,
        readRoles: body.readRoles,
        writeRoles: body.writeRoles,
        approverIds:
          code === 'supplier'
            ? [body.supplierReviewer]
            : [body.purchaseReviewer, body.financeReviewer],
      },
    );
    return { item, definition };
  });
}

// Role lists are sets. A retry from another browser may order selections
// differently. Preserve the actual order of approval steps and form fields.
function comparable(definition: StudioDefinition) {
  return JSON.stringify({
    ...definition,
    readRoles: [...definition.readRoles].sort(),
    writeRoles: [...definition.writeRoles].sort(),
  });
}

export async function installProcurement(
  tx: Tx,
  u: Actor,
  body: ProcurementInstall,
  publish: (
    row: ModuleRow,
    definition: StudioDefinition,
    item: StudioTemplateItem,
  ) => Promise<StudioModule>,
  view: (row: ModuleRow, u: Actor) => StudioModule,
): Promise<ProcurementResult> {
  requireInstaller(u);
  const plans = procurementPlan(body);
  const tenantId = u.tenantId;
  for (const { definition } of plans)
    await checkReferences(tx, tenantId, definition, true);
  const found = await tx.studioModule.findMany({
    where: { tenantId, code: { in: plans.map((p) => p.definition.code) } },
  });
  if (found.length) {
    const modules = plans.map(({ item, definition }) => {
      const row = found.find((r) => r.code === definition.code);
      if (
        !row ||
        row.status !== 'enabled' ||
        !row.template ||
        !row.published ||
        row.draft ||
        JSON.stringify(
          studioTemplateRef(row.template as unknown as StudioTemplateItem),
        ) !== JSON.stringify(studioTemplateRef(item)) ||
        comparable(parseDefinition(row.published)) !== comparable(definition)
      )
        return invalid(
          'The suite conflicts with an existing module or binding. No changes were made.',
          '同码模块已存在或绑定不同，未覆盖任何模块。请核对已有模块和审批人。',
        );
      return view(row, u);
    });
    return { installed: false, modules };
  }
  const modules: StudioModule[] = [];
  for (const { item, definition } of plans) {
    const row = await tx.studioModule.create({
      data: {
        tenantId,
        code: definition.code,
        draft: definition as Prisma.InputJsonValue,
      },
    });
    modules.push(await publish(row, definition, item));
  }
  return { installed: true, modules };
}
