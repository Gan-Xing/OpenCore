import { Injectable } from '@nestjs/common';
import type {
  StudioModule as ModuleRow,
  StudioRecord as RecordRow,
} from '@prisma/client';
import {
  Prisma,
  PrismaService,
  type PrismaTransactionClient as Tx,
} from '@opencore/database';
import type {
  StudioCatalog,
  StudioCreateRow,
  StudioDefinition,
  StudioExportInput,
  StudioFile,
  StudioImport,
  StudioImportInput,
  StudioLifecycle,
  StudioModule,
  StudioPage,
  StudioQuery,
  StudioRecord,
  StudioReportInput,
  StudioResult,
  StudioSave,
  StudioTransition,
  StudioUpdateRow,
  StudioValues,
  StudioVersion,
} from '@opencore/contracts';
import {
  actor,
  assertCurrent,
  assertLifecycle,
  canEdit,
  canRead,
  filterFor,
  forbidden,
  handleFailure,
  invalid,
  missing,
  recordScope,
  requireWrite,
  validateBody,
  type Actor,
} from './studio-policy';
import {
  parseDefinition,
  parseValues,
  parseReport,
  transition,
} from './studio-rules';
import { importSheet, exportSheet, summarize } from './studio-sheets';

import { recordsFor, assertUpgrade, existingCheck } from './studio-scan';
function json(value: object): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

function definitionOf(row: ModuleRow) {
  return parseDefinition(row.published ?? row.draft);
}

function moduleView(row: ModuleRow, user: Actor): StudioModule {
  const definition = definitionOf(row);
  return {
    id: row.id,
    code: row.code,
    status: row.status as StudioModule['status'],
    revision: row.revision,
    version: row.version,
    updatedAt: row.updatedAt.toISOString(),
    definition,
    canWrite: row.status === 'enabled' && canEdit(user, definition),
    ...(user.manager && row.draft ? { draft: parseDefinition(row.draft) } : {}),
  };
}

function recordView(r: RecordRow): StudioRecord {
  return {
    id: r.id,
    moduleId: r.moduleId,
    revision: r.revision,
    version: r.version,
    values: r.values as StudioValues,
    createdBy: r.createdBy,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    status: r.status as StudioRecord['status'],
    steps: r.steps as unknown as StudioRecord['steps'],
    stepIndex: r.stepIndex,
    history: r.history as unknown as StudioRecord['history'],
  };
}
// Resolve display names only after tenant and row visibility are known.
// Do not include unrelated team members, usernames or directory details.
async function visibleRecords(
  tx: Tx,
  user: Actor,
  records: RecordRow[],
): Promise<StudioRecord[]> {
  const views = records.map(recordView);
  if (user.manager || !views.length) return views;
  const ids = views.map(
    (r) =>
      new Set([
        r.createdBy,
        ...r.steps.map((s) => s.approverId),
        ...r.history.map((h) => h.actorId),
      ]),
  );
  const members = await tx.tenantMembership.findMany({
    where: {
      tenantId: user.tenantId,
      userId: { in: [...new Set(ids.flatMap((group) => [...group]))] },
    },
    select: { user: { select: { id: true, displayName: true } } },
  });
  const names = new Map(members.map(({ user }) => [user.id, user.displayName]));
  return views.map((v, i) => ({
    ...v,
    people: [...ids[i]].flatMap((id) => {
      const name = names.get(id);
      return name ? [{ id, name }] : [];
    }),
  }));
}
function entryData(module: ModuleRow, values: StudioValues) {
  return {
    tenantId: module.tenantId,
    moduleId: module.id,
    version: module.version,
    values: json(values),
    searchText: Object.values(values).join('\n'),
  };
}
function checkEditable(record: RecordRow) {
  if (!['draft', 'returned', 'rejected'].includes(record.status))
    invalid(
      'Withdraw the approval before editing. Approved records are locked.',
      '审批中的记录需先撤回，已通过的记录不能修改。',
    );
}

async function checkUnique(
  tx: Tx,
  mod: ModuleRow,
  definition: StudioDefinition,
  values: StudioValues,
  excludeId?: string,
) {
  // Check all rows of the module, even when only one's own rows are visible.
  const clauses = definition.fields
    .filter(
      (f) => f.unique && values[f.key] !== undefined && values[f.key] !== '',
    )
    .map((f) => ({ values: { path: [f.key], equals: values[f.key] } }));
  if (!clauses.length) return;
  const duplicate = await tx.studioRecord.findFirst({
    where: {
      tenantId: mod.tenantId,
      moduleId: mod.id,
      ...(excludeId ? { id: { not: excludeId } } : {}),
      OR: clauses,
    },
    select: { id: true },
  });
  if (duplicate)
    invalid('A unique field has a duplicate value.', '唯一字段存在重复值。');
}

async function checkReferences(
  tx: Tx,
  tenantId: string,
  definition: StudioDefinition,
) {
  const roles = [
    ...new Set([...definition.readRoles, ...definition.writeRoles]),
  ];
  if (
    roles.length &&
    (await tx.role.count({
      where: { tenantId, enabled: true, code: { in: roles } },
    })) !== roles.length
  )
    invalid(
      'Choose active roles from this company.',
      '请选择当前企业的有效角色。',
    );
  const ids = [...new Set(definition.steps.map((step) => step.approverId))];
  if (ids.length) {
    const members = await tx.tenantMembership.findMany({
      where: {
        tenantId,
        status: 'active',
        user: { enabled: true },
        userId: { in: ids },
      },
      select: {
        roles: {
          where: { tenantId, role: { tenantId, enabled: true } },
          select: {
            role: {
              select: {
                code: true,
                permissions: {
                  select: { permission: { select: { code: true } } },
                },
              },
            },
          },
        },
      },
    });
    if (
      members.length !== ids.length ||
      members.some((m) => {
        const perms = new Set(
          m.roles.flatMap((r) =>
            r.role.permissions.map((p) => p.permission.code),
          ),
        );
        return (
          !perms.has('tool:studio:read') ||
          !perms.has('tool:studio:assign') ||
          (!perms.has('tool:studio:manage') &&
            definition.readRoles.length > 0 &&
            !m.roles.some((r) => definition.readRoles.includes(r.role.code)))
        );
      })
    )
      invalid(
        'Choose active company approvers with read and approval access.',
        '审批人须为本企业在职成员，并拥有当前模块读取和审批权限。',
      );
  }
}

@Injectable()
export class StudioService {
  constructor(private readonly prisma: PrismaService) {}

  private async run<T>(
    write: boolean,
    job: (tx: Tx, u: Actor) => Promise<T>,
  ): Promise<T> {
    const u = actor();
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          // Serialize schema changes, dependency checks and writes for the same tenant.
          // Different tenants proceed independently. Readers use a consistent snapshot.
          if (write)
            await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id=${u.tenantId} FOR NO KEY UPDATE`;
          const plan = await tx.tenant.findFirst({
            where: {
              id: u.tenantId,
              status: 'active',
              plan: {
                enabled: true,
                modules: { some: { moduleCode: 'tool.studio' } },
              },
            },
            select: { id: true },
          });
          if (!plan) forbidden();
          return job(tx, u);
        },
        {
          timeout: 30000,
          isolationLevel: write ? 'ReadCommitted' : 'RepeatableRead',
        },
      );
    } catch (e) {
      return handleFailure(e);
    }
  }

  catalog(): Promise<StudioCatalog> {
    return this.run(false, async (tx, u) => {
      const modules = await tx.studioModule.findMany({
        where: {
          tenantId: u.tenantId,
          ...(!u.manager ? { status: 'enabled' } : {}),
        },
        orderBy: { code: 'asc' },
      });
      const people = u.manager
        ? await tx.tenantMembership.findMany({
            where: {
              tenantId: u.tenantId,
              status: 'active',
              user: { enabled: true },
            },
            select: {
              user: { select: { id: true, displayName: true, username: true } },
            },
            orderBy: { user: { displayName: 'asc' } },
          })
        : [];
      const roles = u.manager
        ? await tx.role.findMany({
            where: { tenantId: u.tenantId, enabled: true },
            select: { code: true, name: true },
            orderBy: { code: 'asc' },
          })
        : [];
      return {
        userId: u.id,
        roles,
        people: people.map(({ user }) => ({
          id: user.id,
          name: user.displayName + ' (' + user.username + ')',
        })),
        modules: modules
          .filter((m) => canRead(u, definitionOf(m)))
          .map((m) => moduleView(m, u)),
      };
    });
  }

  save(body: StudioSave) {
    return this.run(true, async (tx, u) => {
      if (!u.manager) forbidden();
      validateBody(body, ['definition', 'revision']);
      const draft = parseDefinition(body.definition);
      const tenantId = u.tenantId;
      const current = await tx.studioModule.findUnique({
        where: { tenantId_code: { tenantId, code: draft.code } },
      });
      assertCurrent(current?.revision ?? 0, body.revision);
      if (current?.status === 'uninstalled')
        invalid('Install this module before editing.', '请先重新安装模块。');
      const row = current
        ? await tx.studioModule.update({
            where: { tenantId_id: { tenantId, id: current.id } },
            data: { draft: json(draft), revision: { increment: 1 } },
          })
        : await tx.studioModule.create({
            data: { tenantId, code: draft.code, draft: json(draft) },
          });
      return moduleView(row, u);
    });
  }

  versions(moduleId: string): Promise<StudioVersion[]> {
    return this.run(false, async (tx, u) => {
      if (!u.manager) forbidden();
      const mod = await this.findModule(tx, u, moduleId, true);
      return (
        await tx.studioVersion.findMany({
          where: { tenantId: u.tenantId, moduleId: mod.id },
          orderBy: { version: 'desc' },
        })
      ).map((v) => ({
        version: v.version,
        publishedAt: v.publishedAt.toISOString(),
        publishedBy: v.publishedBy,
        definition: parseDefinition(v.definition),
      }));
    });
  }

  lifecycle(id: string, body: { action: StudioLifecycle; revision: number }) {
    return this.run(true, async (tx, u) => {
      if (!u.manager) forbidden();
      validateBody(body, ['action', 'revision']);
      const row = await this.findModule(tx, u, id, true);
      assertCurrent(row.revision, body.revision);
      const publishing = body.action === 'publish';
      if (publishing && !row.draft)
        invalid('Save a draft before publishing.', '请先保存草稿。');
      const def = publishing ? parseDefinition(row.draft) : definitionOf(row);
      const others = await tx.studioModule.findMany({
        where: { tenantId: u.tenantId, id: { not: id }, version: { gt: 0 } },
      });
      const status = assertLifecycle(
        row.status as StudioModule['status'],
        body.action,
        def,
        others.map((m) => ({
          status: m.status as StudioModule['status'],
          definition: definitionOf(m),
        })),
      );
      if (status === 'enabled' || publishing)
        await checkReferences(tx, u.tenantId, def);
      if (publishing) {
        if (row.published) {
          await assertUpgrade(tx, row, definitionOf(row), def);
        }
        await tx.studioVersion.create({
          data: {
            tenantId: u.tenantId,
            moduleId: id,
            version: row.version + 1,
            definition: json(def),
            publishedBy: u.id,
          },
        });
      }
      const saved = await tx.studioModule.update({
        where: { tenantId_id: { tenantId: u.tenantId, id } },
        data: {
          status,
          revision: { increment: 1 },
          ...(publishing
            ? {
                draft: Prisma.DbNull,
                published: json(def),
                version: row.version + 1,
              }
            : {}),
        },
      });
      return moduleView(saved, u);
    });
  }

  private async findModule(
    tx: Tx,
    u: Actor,
    id: string,
    includeInactive = false,
  ) {
    const row = await tx.studioModule.findUnique({
      where: { tenantId_id: { tenantId: u.tenantId, id } },
    });
    if (
      !row ||
      (!includeInactive && row.status !== 'enabled') ||
      !canRead(u, definitionOf(row))
    )
      return missing();
    return row;
  }

  private async findRecord(tx: Tx, u: Actor, m: ModuleRow, id: string) {
    const row = await tx.studioRecord.findFirst({
      where: { ...recordScope(u, m.id, definitionOf(m)), id },
    });
    return row ?? missing();
  }

  list(moduleId: string, query: StudioQuery): Promise<StudioPage> {
    return this.run(false, async (tx, u) => {
      const row = await this.findModule(tx, u, moduleId);
      const where = filterFor(u, moduleId, definitionOf(row), query);
      const page = query.page ?? 1,
        pageSize = query.pageSize ?? 20;
      const items = await tx.studioRecord.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      });
      return {
        items: await visibleRecords(tx, u, items),
        total: await tx.studioRecord.count({ where }),
        page,
        pageSize,
      };
    });
  }

  get(moduleId: string, id: string) {
    return this.run(
      false,
      async (tx, u) =>
        (
          await visibleRecords(tx, u, [
            await this.findRecord(
              tx,
              u,
              await this.findModule(tx, u, moduleId),
              id,
            ),
          ])
        )[0],
    );
  }

  create(moduleId: string, body: StudioCreateRow) {
    return this.run(true, async (tx, u) => {
      validateBody(body, ['values', 'version']);
      const m = await this.findModule(tx, u, moduleId);
      const def = definitionOf(m);
      requireWrite(u, def);
      assertCurrent(m.version, body.version);
      const values = parseValues(def, body.values);
      await checkUnique(tx, m, def, values);
      return recordView(
        await tx.studioRecord.create({
          data: { ...entryData(m, values), createdBy: u.id },
        }),
      );
    });
  }

  update(moduleId: string, id: string, body: StudioUpdateRow) {
    return this.run(true, async (tx, u) => {
      validateBody(body, ['values', 'version', 'revision']);
      const m = await this.findModule(tx, u, moduleId),
        def = definitionOf(m);
      requireWrite(u, def);
      const entry = await this.findRecord(tx, u, m, id);
      assertCurrent(m.version, body.version);
      assertCurrent(entry.revision, body.revision);
      checkEditable(entry);
      const values = parseValues(def, body.values);
      await checkUnique(tx, m, def, values, id);
      return recordView(
        await tx.studioRecord.update({
          where: {
            tenantId_moduleId_id: { tenantId: u.tenantId, moduleId, id },
          },
          data: {
            values: json(values),
            searchText: Object.values(values).join('\n'),
            version: m.version,
            revision: { increment: 1 },
          },
        }),
      );
    });
  }

  remove(moduleId: string, id: string, revision: number) {
    return this.run(true, async (tx, u) => {
      const m = await this.findModule(tx, u, moduleId);
      requireWrite(u, definitionOf(m));
      const entry = await this.findRecord(tx, u, m, id);
      assertCurrent(entry.revision, revision);
      checkEditable(entry);
      await tx.studioRecord.delete({
        where: { tenantId_moduleId_id: { tenantId: u.tenantId, moduleId, id } },
      });
      return { deleted: true as const };
    });
  }

  transition(moduleId: string, id: string, body: StudioTransition) {
    return this.run(true, async (tx, u) => {
      validateBody(body, ['action', 'comment', 'revision']);
      const m = await this.findModule(tx, u, moduleId),
        def = definitionOf(m);
      const entry = await this.findRecord(tx, u, m, id);
      const personal = body.action === 'submit' || body.action === 'withdraw';
      if (personal) {
        requireWrite(u, def);
        if (
          entry.createdBy !== u.id ||
          !u.permissions.includes('tool:studio:update')
        )
          forbidden();
      } else if (
        !u.permissions.includes('tool:studio:assign') ||
        entry.approverId !== u.id
      )
        forbidden();
      assertCurrent(entry.revision, body.revision);
      if (body.action === 'submit') await checkReferences(tx, u.tenantId, def);
      const next = transition(
        recordView(entry),
        def,
        body.action,
        u.id,
        body.comment,
      );
      return recordView(
        await tx.studioRecord.update({
          where: {
            tenantId_moduleId_id: { tenantId: u.tenantId, moduleId, id },
          },
          data: {
            status: next.status,
            steps: json(next.steps),
            stepIndex: next.stepIndex,
            history: json(next.history),
            revision: { increment: 1 },
            approverId:
              next.status === 'pending'
                ? next.steps[next.stepIndex].approverId
                : null,
            ...(body.action === 'submit' ? { version: m.version } : {}),
          },
        }),
      );
    });
  }

  import(moduleId: string, body: StudioImportInput): Promise<StudioImport> {
    return this.run(body?.commit === true, async (tx, u) => {
      validateBody(body, ['version', 'commit', 'contentBase64']);
      if (
        typeof body.commit !== 'boolean' ||
        typeof body.contentBase64 !== 'string'
      )
        invalid('Invalid import.', '导入参数不正确。');
      const m = await this.findModule(tx, u, moduleId),
        def = definitionOf(m);
      requireWrite(u, def);
      assertCurrent(m.version, body.version);
      const { rows, result } = importSheet(
        def,
        body.contentBase64,
        await existingCheck(tx, m, def),
      );
      if (!body.commit || result.errors.length || !rows.length) return result;
      const { count } = await tx.studioRecord.createMany({
        data: rows.map((values) => ({
          ...entryData(m, values),
          createdBy: u.id,
        })),
      });
      return { ...result, inserted: count };
    });
  }

  export(moduleId: string, body: StudioExportInput): Promise<StudioFile> {
    return this.run(false, async (tx, u) => {
      validateBody(body, ['format', 'query', 'template']);
      if (
        !['xlsx', 'csv'].includes(body.format) ||
        (body.template !== undefined && typeof body.template !== 'boolean')
      )
        invalid('Invalid export settings.', '导出设置不正确。');
      const def = definitionOf(await this.findModule(tx, u, moduleId));
      const where = filterFor(u, moduleId, def, body.query);
      return exportSheet(
        def,
        body.template ? [] : await recordsFor(tx, where),
        body.format,
      );
    });
  }

  report(moduleId: string, body: StudioReportInput): Promise<StudioResult> {
    return this.run(false, async (tx, u) => {
      validateBody(body, ['report', 'query']);
      const def = definitionOf(await this.findModule(tx, u, moduleId));
      const report = parseReport(def, body.report);
      return summarize(
        def,
        await recordsFor(tx, filterFor(u, moduleId, def, body.query)),
        report,
      );
    });
  }
}
