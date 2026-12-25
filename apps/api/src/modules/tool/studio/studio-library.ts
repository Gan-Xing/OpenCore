import type { StudioModule as ModuleRow } from '@prisma/client';
import type { Prisma, PrismaTransactionClient as Tx } from '@opencore/database';
import {
  bindStudioTemplate,
  createStudioTemplate,
  parseDefinition,
  parseStudioTemplate,
  parseStudioTemplateRef,
  planStudioUpgrade,
  studioTemplateFormat,
  type StudioInstallTemplate,
  type StudioTemplateItem,
  type StudioPublishTemplate,
  type StudioTemplateFile,
  type StudioTemplateListing,
  type StudioTemplateRef,
  type StudioUpgradeTemplate,
} from '@opencore/contracts';
import { builtinTemplates } from './studio-builtins';
import {
  assertCurrent,
  invalid,
  missing,
  validateBody,
  type Actor,
} from './studio-policy';

type Edition = { version: number; definition: Prisma.JsonValue };
function edition(row: Edition): StudioTemplateItem {
  return {
    source: 'company',
    template: parseStudioTemplate({
      format: studioTemplateFormat,
      version: row.version,
      definition: row.definition,
    }),
  };
}
function latest(tx: Tx, tenantId: string, code: string) {
  return tx.studioTemplateVersion.findFirst({
    where: { tenantId, code },
    orderBy: { version: 'desc' },
    select: { version: true, definition: true },
  });
}

export async function library(
  tx: Tx,
  tenantId: string,
): Promise<StudioTemplateListing[]> {
  // Retrieve only the latest schema per code. Older editions remain downloadable.
  const history = await tx.studioTemplateVersion.findMany({
    where: { tenantId },
    select: { code: true, version: true },
    orderBy: [{ code: 'asc' }, { version: 'desc' }],
  });
  const versions = new Map<string, number[]>();
  for (const row of history) {
    const group = versions.get(row.code) ?? [];
    group.push(row.version);
    versions.set(row.code, group);
  }
  const current = versions.size
    ? await tx.studioTemplateVersion.findMany({
        where: {
          tenantId,
          OR: [...versions].map(([code, group]) => ({
            code,
            version: group[0],
          })),
        },
        orderBy: { code: 'asc' },
        select: { code: true, version: true, definition: true },
      })
    : [];
  return [
    ...builtinTemplates.map((item) => ({
      ...item,
      versions: [item.template.version],
    })),
    ...current.map((row) => ({
      ...edition(row),
      versions: versions.get(row.code) ?? [row.version],
    })),
  ];
}

export async function resolveTemplate(
  tx: Tx,
  tenantId: string,
  lookup: StudioTemplateRef,
  allowOlder = false,
): Promise<StudioTemplateItem> {
  const ref = parseStudioTemplateRef(lookup);
  if (ref.source === 'builtin') {
    const item = builtinTemplates.find(
      (t) => t.template.definition.code === ref.code,
    );
    if (!item) return missing();
    assertCurrent(item.template.version, ref.version);
    return item;
  }
  const { code, version } = ref;
  const row = allowOlder
    ? await tx.studioTemplateVersion.findUnique({
        where: { tenantId_code_version: { tenantId, code, version } },
      })
    : await latest(tx, tenantId, code);
  if (!row) return missing();
  assertCurrent(row.version, version);
  return edition(row);
}

async function store(tx: Tx, u: Actor, file: StudioTemplateFile) {
  if (Buffer.byteLength(JSON.stringify(file)) > 1024 * 1024)
    invalid('The template exceeds 1 MiB.', '模板文件不能超过 1 MiB。');
  const row = await tx.studioTemplateVersion.create({
    data: {
      tenantId: u.tenantId,
      code: file.definition.code,
      version: file.version,
      createdBy: u.id,
      definition: file.definition as Prisma.InputJsonValue,
    },
  });
  return edition(row);
}

export async function importTemplate(
  tx: Tx,
  u: Actor,
  input: StudioTemplateFile,
) {
  const file = parseStudioTemplate(input);
  const last = await latest(tx, u.tenantId, file.definition.code);
  if (last && file.version <= last.version)
    invalid(
      'Import a newer template version. Existing versions are immutable.',
      '只能导入更高版本，不能覆盖已有模板。',
    );
  return store(tx, u, file);
}

export async function publishTemplate(
  tx: Tx,
  u: Actor,
  module: ModuleRow,
  input: StudioPublishTemplate,
) {
  validateBody(input, ['revision', 'code', 'previousVersion']);
  assertCurrent(module.revision, input.revision);
  if (!module.published || module.status === 'uninstalled' || module.draft)
    invalid(
      'Publish draft edits and install the module first.',
      '请先安装模块并发布草稿，再生成模板。',
    );
  const file = createStudioTemplate(
    parseDefinition(module.published),
    input.code,
    1,
  );
  const last = await latest(tx, u.tenantId, file.definition.code);
  assertCurrent(last?.version ?? 0, input.previousVersion);
  return store(
    tx,
    u,
    parseStudioTemplate({ ...file, version: input.previousVersion + 1 }),
  );
}

export async function prepareInstall(
  tx: Tx,
  u: Actor,
  body: StudioInstallTemplate,
) {
  validateBody(body, ['ref', 'code', 'name', 'scope', 'bindings']);
  const item = await resolveTemplate(tx, u.tenantId, body.ref);
  const definition = bindStudioTemplate(
    {
      ...item.template.definition,
      code: body.code,
      name: body.name,
      scope: body.scope,
    },
    body.bindings,
  );
  const conflict = await tx.studioModule.findUnique({
    where: { tenantId_code: { tenantId: u.tenantId, code: definition.code } },
    select: { id: true },
  });
  if (conflict)
    invalid(
      'This module code is in use. Choose a different code or reinstall the existing module.',
      '模块编码已被占用，请更换编码或重新安装已有模块。',
    );
  const row = await tx.studioModule.create({
    data: {
      tenantId: u.tenantId,
      code: definition.code,
      draft: definition as Prisma.InputJsonValue,
    },
  });
  return { row, item, definition };
}

export async function prepareUpgrade(
  tx: Tx,
  u: Actor,
  row: ModuleRow,
  body: StudioUpgradeTemplate,
) {
  validateBody(body, ['revision', 'ref', 'approverIds', 'dependencies']);
  assertCurrent(row.revision, body.revision);
  if (
    !row.template ||
    !row.published ||
    row.draft ||
    row.status === 'uninstalled'
  )
    invalid(
      'Reinstall the template module and publish any draft before upgrading.',
      '只能升级已安装的模板模块，请先处理未发布的草稿。',
    );
  const item = await resolveTemplate(tx, u.tenantId, body.ref);
  const local = parseDefinition(row.published);
  const merged = planStudioUpgrade(
    row.template as unknown as StudioTemplateItem,
    local,
    item,
  );
  const definition = bindStudioTemplate(merged, {
    readRoles: local.readRoles,
    writeRoles: local.writeRoles,
    dependencies: body.dependencies,
    approverIds: body.approverIds,
  });
  return { row, item, definition };
}
