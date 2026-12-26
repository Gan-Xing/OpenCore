import type {
  StudioModule as ModuleRow,
  StudioRecord as RecordRow,
} from '@prisma/client';
import { Prisma, type PrismaTransactionClient as Tx } from '@opencore/database';
import {
  expenseStarter as starter,
  assertDependencies,
  effectiveFeatures,
  assertEngine,
  boundWorkflow,
  compareExtensions,
  extensionDefinition,
  extensionEngine,
  extensionIdentity,
  enforceExtensionRules,
  parseFeatures,
  parseInstallation,
  parseExtension,
  parseDefinition,
  StudioRuleError,
  type StudioFeatures,
  type StudioDefinition,
  type StudioModule,
  type StudioValues,
  type ExtensionInstall,
  type ExtensionManifest,
  type ExtensionDependency,
  supportsRelease,
  type ExtensionInventory,
  type ExtensionInstallation,
  type ExtensionPreview,
  type SignalKind,
  type SignalQuery,
  type SignalPage,
} from '@opencore/contracts';
import {
  assertCurrent,
  assertLifecycle,
  forbidden,
  invalid,
  missing,
  recordScope,
  validateBody,
  type Actor,
} from './studio-policy';
import { checkReferences, referenceDirectory } from './studio-directory';
import { assertUpgrade } from './studio-scan';

export function requireInstaller(u: Actor) {
  if (!u.manager || !u.permissions.includes('tool:studio:install')) forbidden();
}

export function installed(row: { extension: Prisma.JsonValue }) {
  return row.extension ? parseInstallation(row.extension) : undefined;
}

export function moduleExtras(
  row: Pick<ModuleRow, 'features' | 'extension'>,
  def: StudioDefinition,
  manager: boolean,
) {
  if (!row.extension && !row.features) return {};
  const ext = installed(row);
  const { local, workflow, pivots } = effectiveFeatures(def, ext, row.features);
  return {
    ...(ext && { extension: extensionIdentity(ext.manifest) }),
    ...(manager && { features: local }),
    ...(workflow && { advanced: true }),
    ...(local.workflow && { customWorkflow: true }),
    ...(ext?.manifest.rules.length && { rules: ext.manifest.rules }),
    ...(pivots.length && { pivots }),
  };
}

export function checkValues(ext: ExtensionInstallation | undefined) {
  return ext?.manifest.rules.length
    ? (values: StudioValues) => enforceExtensionRules(ext.manifest, values)
    : undefined;
}

export function compatible(row: Pick<ModuleRow, 'extension'>) {
  if (!row.extension) return true;
  try {
    return supportsRelease(
      parseInstallation(row.extension).manifest.engine,
      extensionEngine,
    );
  } catch (e) {
    if (e instanceof StudioRuleError) return false;
    throw e;
  }
}

// Index each manifest once, including reverse edges. Do not strand a
// disabled dependent which would otherwise be impossible to re-enable.
function dependencyCheck(
  packages: { status: string; manifest: ExtensionManifest }[],
) {
  const active = new Map<string, ExtensionManifest>();
  const consumers = new Map<string, ExtensionDependency[]>();
  for (const { manifest, status } of packages) {
    if (
      status === 'enabled' &&
      supportsRelease(manifest.engine, extensionEngine)
    )
      active.set(manifest.code, manifest);
    if (status === 'uninstalled') continue;
    for (const dep of manifest.requires) {
      const refs = consumers.get(dep.code) ?? [];
      refs.push(dep);
      consumers.set(dep.code, refs);
    }
  }
  return (manifest: ExtensionManifest) => {
    assertEngine(manifest);
    assertDependencies(
      manifest,
      manifest.requires.flatMap((dep) => active.get(dep.code) ?? []),
    );
    const refs = consumers.get(manifest.code);
    if (refs?.length)
      assertDependencies({ ...manifest, requires: refs }, [manifest]);
  };
}
export async function validateRelease(
  tx: Tx,
  tenantId: string,
  row: ModuleRow | undefined,
  def: StudioDefinition,
  extras: {
    extension?: ExtensionInstallation;
    features?: StudioFeatures;
    installing?: boolean;
  } = {},
  action:
    | 'publish'
    | 'enable'
    | 'install'
    | 'disable'
    | 'uninstall' = 'publish',
) {
  // Restore only to the disabled state. A departed reviewer, missing dependency
  // or retired engine may have invalidated a package while it was uninstalled.
  // The installer must be able to repair it here. Activation remains gated.
  if (action === 'install' && row?.status === 'uninstalled' && row.extension)
    return 'disabled';
  const others = await tx.studioModule.findMany({
    where: {
      tenantId,
      ...(row && { id: { not: row.id } }),
      version: { gt: 0 },
    },
  });
  const status = assertLifecycle(
    (row?.status ?? 'draft') as StudioModule['status'],
    action,
    def,
    others.map((m) => ({
      status: m.status as StudioModule['status'],
      definition: parseDefinition(m.published),
    })),
  );
  if (action === 'disable' || action === 'uninstall') return status;
  const ext = extras.extension ?? (row && installed(row));
  if (ext) {
    const requireCompatible = dependencyCheck(
      others.flatMap((m) =>
        m.extension
          ? [
              {
                status: m.status,
                manifest: parseInstallation(m.extension).manifest,
              },
            ]
          : [],
      ),
    );
    requireCompatible(ext.manifest);
  }
  const { workflow } = effectiveFeatures(
    def,
    ext,
    extras.features ?? row?.features,
  );
  if (status === 'enabled' || action === 'publish' || ext) {
    await checkReferences(
      tx,
      tenantId,
      def,
      !!ext || !!extras.installing,
      workflow?.stages.flatMap((s) => s.reviewers),
    );
    if (extras.extension && row?.features) {
      const bound = boundWorkflow(extras.extension);
      if (bound)
        await checkReferences(
          tx,
          tenantId,
          def,
          true,
          bound.stages.flatMap((s) => s.reviewers),
        );
    }
  }
  if (action === 'publish' && row?.published)
    await assertUpgrade(
      tx,
      row,
      parseDefinition(row.published),
      def,
      checkValues(ext),
    );
  return status;
}

export async function prepareExtension(
  tx: Tx,
  u: Actor,
  body: ExtensionInstall,
) {
  requireInstaller(u);
  validateBody(body, [
    'manifest',
    'bindings',
    'scope',
    'readRoles',
    'writeRoles',
    'revision',
  ]);
  const tenantId = u.tenantId;
  const extension = parseInstallation({
    manifest: body.manifest,
    bindings: body.bindings,
  });
  const m = extension.manifest;
  assertEngine(m);
  const def = extensionDefinition(m, body);
  const row =
    (await tx.studioModule.findUnique({
      where: { tenantId_code: { tenantId, code: def.code } },
    })) ?? undefined;
  assertCurrent(row?.revision ?? 0, body.revision);
  const old = row && installed(row);
  if (row && !old)
    invalid(
      'This code belongs to a different module.',
      '该编码已被其他模块占用。',
    );
  if (row?.status === 'uninstalled')
    invalid('Restore the extension before upgrading.', '请先恢复安装再升级。');
  const diff = old
    ? compareExtensions(old.manifest, m)
    : { added: m.fields.map((f) => f.key), changed: [], removed: [] };
  const where = row && { tenantId, moduleId: row.id };
  const preview: ExtensionPreview = {
    code: m.code,
    version: m.version,
    ...(old && { previous: old.manifest.version }),
    ...diff,
    records: where ? await tx.studioRecord.count({ where }) : 0,
    pending: where
      ? await tx.studioRecord.count({ where: { ...where, status: 'pending' } })
      : 0,
    localWorkflow: !!(
      row?.features && parseFeatures(row.features, def.fields).workflow
    ),
  };
  return { row, def, extension, preview };
}

export async function inventory(tx: Tx, u: Actor): Promise<ExtensionInventory> {
  requireInstaller(u);
  const rows = await tx.studioModule.findMany({
    where: { tenantId: u.tenantId, extension: { not: Prisma.DbNull } },
    orderBy: { code: 'asc' },
  });
  const items: ExtensionInventory['items'] = [];
  const entries = rows.map((row) => ({
    row,
    ext: parseInstallation(row.extension),
  }));
  const requireCompatible = dependencyCheck(
    entries.map(({ row, ext }) => ({
      status: row.status,
      manifest: ext.manifest,
    })),
  );
  const directory =
    entries.length > 1 ? await referenceDirectory(tx, u.tenantId) : undefined;
  for (const { row, ext } of entries) {
    const issues: string[] = [];
    try {
      requireCompatible(ext.manifest);
      const def = parseDefinition(row.published);
      const { workflow } = effectiveFeatures(def, ext, row.features);
      await checkReferences(
        tx,
        u.tenantId,
        def,
        true,
        workflow?.stages.flatMap((s) => s.reviewers),
        directory,
      );
    } catch (error) {
      if (!(error instanceof StudioRuleError)) throw error;
      issues.push(error.zh + ' / ' + error.message);
    }
    items.push({
      ...ext,
      moduleId: row.id,
      status: row.status as StudioModule['status'],
      revision: row.revision,
      issues,
    });
  }
  return { engine: extensionEngine, items, starter: parseExtension(starter) };
}

// The sequence and event are committed together with the record. Never send
// row data or user input to URLs from a package, or share cursors across tenants.
export async function recordSignals(
  tx: Tx,
  m: ModuleRow,
  kind: SignalKind,
  records: Pick<RecordRow, 'revision' | 'id'>[],
) {
  if (!records.length || !m.extension) return;
  const manifest = parseInstallation(m.extension).manifest;
  if (!manifest.events.includes(kind)) return;
  const { eventSequence } = await tx.studioModule.update({
    where: { tenantId_id: { tenantId: m.tenantId, id: m.id } },
    data: {
      eventSequence: { increment: records.length },
      updatedAt: m.updatedAt,
    },
    select: { eventSequence: true },
  });
  const first = eventSequence - BigInt(records.length) + 1n;
  await tx.studioSignal.createMany({
    data: records.map((r, i) => ({
      tenantId: m.tenantId,
      moduleId: m.id,
      recordId: r.id,
      sequence: first + BigInt(i),
      kind,
      revision: r.revision,
      release: manifest.version,
    })),
  });
}

export async function readSignals(
  tx: Tx,
  u: Actor,
  m: ModuleRow,
  def: StudioDefinition,
  q: SignalQuery,
  allowedEvents?: readonly string[],
): Promise<SignalPage> {
  if (
    !u.permissions.includes('tool:studio:subscribe') ||
    !u.permissions.includes('tool:studio:export')
  )
    forbidden();
  validateBody(q, ['after', 'limit']);
  if (
    typeof q.after !== 'string' ||
    !/^(0|[1-9][0-9]{0,18})$/.test(q.after) ||
    BigInt(q.after) > 9223372036854775807n ||
    !Number.isInteger(q.limit) ||
    q.limit < 1 ||
    q.limit > 100
  )
    invalid(
      'Use a non-negative cursor and 1–100 items.',
      '需要有效游标，每次可读 1 至 100 条事件。',
    );
  const ext = installed(m);
  if (!ext) return missing();
  const signals = await tx.studioSignal.findMany({
    where: {
      tenantId: u.tenantId,
      moduleId: m.id,
      sequence: { gt: BigInt(q.after) },
      kind: {
        in: ext.manifest.events.filter(
          (e) => !allowedEvents || allowedEvents.includes(e),
        ),
      },
      record: { is: recordScope(u, m.id, def) },
    },
    orderBy: { sequence: 'asc' },
    take: q.limit + 1,
  });
  const items = signals.slice(0, q.limit).map((s) => ({
    sequence: s.sequence.toString(),
    kind: s.kind as SignalKind,
    recordId: s.recordId,
    revision: s.revision,
    release: s.release,
    at: s.createdAt.toISOString(),
  }));
  return {
    items,
    cursor: items.at(-1)?.sequence ?? q.after,
    more: signals.length > q.limit,
  };
}
