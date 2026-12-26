import {
  assertEngine,
  effectiveFeatures,
  extensionIdentity,
  parseFeatures,
  parseInstallation,
  extensionDefinition,
  pendingReviewers,
  reassignReview,
  type ArchiveQuery,
  type TrialInput,
  type ProcurementInstall,
  type ImpactInput,
  type ExtensionInstall,
  type StudioReassign,
  type StudioFeatureUpdate,
  type StudioFeatures,
  type ExtensionInstallation,
  type PivotInput,
  type PivotResult,
  type PivotDrill,
  type SignalKind,
  type StudioGrant,
  type SubscriptionRead,
  type SubscriptionPause,
  type SubscriptionConfirm,
  type SignalQuery,
  type StudioAction,
  type ReviewPlan,
} from '@opencore/contracts';
import {
  makePivot,
  pivotSource,
  drillRecords,
  pivotWorkbook,
} from './studio-pivot';
import {
  installed,
  compatible,
  inventory,
  requireInstaller,
  prepareExtension,
  validateRelease,
  checkValues,
  moduleExtras,
  recordSignals,
} from './studio-extensions';
import * as streams from './studio-subscriptions';
import * as archives from './studio-archives';
import { reviewStages, trialApprovals } from './studio-trials';
import { assessUpgrade, installProcurement } from './studio-delivery';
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
  StudioInstallTemplate,
  StudioTemplateFile,
  StudioTemplateItem,
  StudioTemplateRef,
  StudioUpgradeTemplate,
  StudioPublishTemplate,
  StudioNavigationItem,
} from '@opencore/contracts';
import {
  actor,
  assertCurrent,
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

import { studioTemplateRef, parseStudioTemplateRef } from '@opencore/contracts';
import { studioDirectory, checkReferences } from './studio-directory';
import * as templates from './studio-library';
import { recordsFor, existingCheck } from './studio-scan';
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
    ...moduleExtras(row, definition, user.manager),
    ...(user.manager && row.template
      ? { template: row.template as unknown as StudioTemplateItem }
      : {}),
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
        ...r.steps.flatMap((s) => s.ballot?.reviewers ?? [s.approverId]),
        ...r.history.flatMap((h) => [
          h.actorId,
          ...(h.from ? [h.from] : []),
          ...(h.to ? [h.to] : []),
        ]),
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
          const member = await tx.tenantMembership.findFirst({
            where: {
              tenantId: u.tenantId,
              userId: u.id,
              status: 'active',
              user: { enabled: true },
              tenant: {
                status: 'active',
                plan: {
                  enabled: true,
                  modules: { some: { moduleCode: 'tool.studio' } },
                },
              },
            },
            select: { id: true },
          });
          if (!member) forbidden();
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
      const directory = u.manager
        ? await studioDirectory(tx, u.tenantId)
        : { people: [], roles: [] };
      return {
        userId: u.id,
        ...directory,
        modules: modules
          .filter(
            (m) => canRead(u, definitionOf(m)) && (u.manager || compatible(m)),
          )
          .map((m) => moduleView(m, u)),
      };
    });
  }

  navigation(): Promise<StudioNavigationItem[]> {
    return this.run(false, async (tx, u) => {
      const rows = await tx.studioModule.findMany({
        where: {
          tenantId: u.tenantId,
          status: 'enabled',
          OR: [
            { template: { not: Prisma.DbNull } },
            { extension: { not: Prisma.DbNull } },
          ],
        },
        select: { published: true, extension: true },
        orderBy: { code: 'asc' },
      });
      return rows.flatMap((row) => {
        const def = parseDefinition(row.published);
        return canRead(u, def) && compatible(row)
          ? [{ code: def.code, name: def.name }]
          : [];
      });
    });
  }

  templates() {
    return this.run(false, async (tx, u) => {
      if (!u.manager) forbidden();
      return templates.library(tx, u.tenantId);
    });
  }

  publishTemplate(moduleId: string, body: StudioPublishTemplate) {
    return this.run(true, async (tx, u) => {
      if (!u.manager) forbidden();
      const row = await this.findModule(tx, u, moduleId, true);
      if (row.extension || moduleExtras(row, definitionOf(row), true).advanced)
        invalid(
          'A template cannot carry the installed extension or its advanced review rules.',
          '模板不能携带扩展或高级审批配置，请使用扩展包交付。',
        );
      return templates.publishTemplate(tx, u, row, body);
    });
  }

  importTemplate(body: StudioTemplateFile) {
    return this.run(true, async (tx, u) => {
      if (!u.manager) forbidden();
      return templates.importTemplate(tx, u, body);
    });
  }

  exportTemplate(ref: StudioTemplateRef) {
    return this.run(false, async (tx, u) => {
      if (!u.manager) forbidden();
      return (await templates.resolveTemplate(tx, u.tenantId, ref, true))
        .template;
    });
  }

  impact(body: ImpactInput) {
    return this.run(false, (tx, u) => assessUpgrade(tx, u, body));
  }
  installProcurement(body: ProcurementInstall) {
    return this.run(true, (tx, u) =>
      installProcurement(
        tx,
        u,
        body,
        (row, def, item) =>
          this.applyLifecycle(tx, u, row, 'publish', def, item),
        moduleView,
      ),
    );
  }

  installTemplate(body: StudioInstallTemplate) {
    return this.run(true, async (tx, u) => {
      if (!u.manager) forbidden();
      const { row, definition, item } = await templates.prepareInstall(
        tx,
        u,
        body,
      );
      return this.applyLifecycle(tx, u, row, 'publish', definition, item);
    });
  }

  upgradeTemplate(moduleId: string, body: StudioUpgradeTemplate) {
    return this.run(true, async (tx, u) => {
      if (!u.manager) forbidden();
      const module = await this.findModule(tx, u, moduleId, true);
      const { row, definition, item } = await templates.prepareUpgrade(
        tx,
        u,
        module,
        body,
      );
      return this.applyLifecycle(tx, u, row, 'publish', definition, item);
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
      if (current?.extension)
        invalid(
          'Update packaged fields in the extension source.',
          '请在扩展源文件中修改字段，重新打包后升级。',
        );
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
        ...(v.extension && {
          extension: extensionIdentity(parseInstallation(v.extension).manifest),
        }),
        ...(v.features && {
          features: parseFeatures(
            v.features,
            parseDefinition(v.definition).fields,
          ),
        }),
        ...(v.template && { template: parseStudioTemplateRef(v.template) }),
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
      if (row.extension) requireInstaller(u);
      const publishing = body.action === 'publish';
      if (publishing && !row.draft)
        invalid('Save a draft before publishing.', '请先保存草稿。');
      const def = publishing ? parseDefinition(row.draft) : definitionOf(row);
      return this.applyLifecycle(tx, u, row, body.action, def);
    });
  }

  // Template install and upgrade share the normal publication path, including
  // the tenant lock, live reference checks, compatibility scan and history.
  private async applyLifecycle(
    tx: Tx,
    u: Actor,
    row: ModuleRow,
    action: StudioLifecycle,
    def: StudioDefinition,
    item?: StudioTemplateItem,
    extra?: { extension?: ExtensionInstallation; features?: StudioFeatures },
  ) {
    const id = row.id;
    const publishing = action === 'publish';
    const status = await validateRelease(
      tx,
      u.tenantId,
      row,
      def,
      { installing: !!item, ...extra },
      action,
    );
    const snapshots = {
      ...(extra?.extension
        ? { extension: json(extra.extension) }
        : row.extension
          ? { extension: row.extension }
          : {}),
      ...(extra?.features
        ? { features: json(extra.features) }
        : row.features
          ? { features: row.features }
          : {}),
    };
    if (publishing) {
      await tx.studioVersion.create({
        data: {
          tenantId: u.tenantId,
          moduleId: id,
          version: row.version + 1,
          definition: json(def),
          publishedBy: u.id,
          ...snapshots,
          ...(item && { template: json(studioTemplateRef(item)) }),
        },
      });
    }
    const saved = await tx.studioModule.update({
      where: { tenantId_id: { tenantId: u.tenantId, id } },
      data: {
        status,
        ...(item && { template: json(item) }),
        revision: { increment: 1 },
        ...(publishing
          ? {
              draft: Prisma.DbNull,
              published: json(def),
              ...snapshots,
              version: row.version + 1,
            }
          : {}),
      },
    });
    return moduleView(saved, u);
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
    if (!includeInactive && row.extension)
      assertEngine(parseInstallation(row.extension).manifest);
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
      checkValues(installed(m))?.(values);
      await checkUnique(tx, m, def, values);
      const saved = await tx.studioRecord.create({
        data: { ...entryData(m, values), createdBy: u.id },
      });
      await recordSignals(tx, m, 'created', [saved]);
      return recordView(saved);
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
      checkValues(installed(m))?.(values);
      await checkUnique(tx, m, def, values, id);
      const saved = await tx.studioRecord.update({
        where: {
          tenantId_moduleId_id: { tenantId: u.tenantId, moduleId, id },
        },
        data: {
          values: json(values),
          searchText: Object.values(values).join('\n'),
          version: m.version,
          revision: { increment: 1 },
        },
      });
      await recordSignals(tx, m, 'updated', [saved]);
      return recordView(saved);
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

  trialApprovals(moduleId: string, body: TrialInput) {
    return this.run(false, async (tx, u) =>
      trialApprovals(tx, u, await this.findModule(tx, u, moduleId), body),
    );
  }

  reviewPlan(moduleId: string, id: string): Promise<ReviewPlan> {
    return this.run(false, async (tx, u) => {
      const m = await this.findModule(tx, u, moduleId),
        def = definitionOf(m);
      requireWrite(u, def);
      const entry = await this.findRecord(tx, u, m, id);
      if (
        entry.createdBy !== u.id ||
        !u.permissions.includes('tool:studio:update')
      )
        forbidden();
      const ext = installed(m);
      const { workflow } = effectiveFeatures(def, ext, m.features);
      checkValues(ext)?.(entry.values as StudioValues);
      await checkReferences(
        tx,
        u.tenantId,
        def,
        false,
        workflow?.stages.flatMap((s) => s.reviewers),
      );
      const { steps } = transition(
        recordView(entry),
        def,
        'submit',
        u.id,
        undefined,
        workflow,
      );
      const participants = steps.flatMap(
        (s) => s.ballot?.reviewers ?? [s.approverId],
      );
      const people = await tx.tenantMembership.findMany({
        where: {
          tenantId: u.tenantId,
          status: 'active',
          userId: { in: participants },
          user: { enabled: true },
        },
        select: { user: { select: { id: true, displayName: true } } },
      });
      const names = new Map(people.map((p) => [p.user.id, p.user.displayName]));
      return {
        version: m.version,
        revision: entry.revision,
        stages: reviewStages(steps, names),
      };
    });
  }

  transition(moduleId: string, id: string, body: StudioTransition) {
    return this.run(true, async (tx, u) => {
      validateBody(body, ['action', 'comment', 'revision', 'moduleVersion']);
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
        (entry.approverId !== u.id && !entry.coApprovers.includes(u.id))
      )
        forbidden();
      assertCurrent(entry.revision, body.revision);
      const ext = installed(m);
      const { workflow } = effectiveFeatures(def, ext, m.features);
      if (body.moduleVersion !== undefined) {
        if (body.action !== 'submit')
          invalid(
            'Use moduleVersion on submission only.',
            '只在提交时传入模块版本。',
          );
        assertCurrent(m.version, body.moduleVersion);
      }
      if (body.action === 'submit') {
        checkValues(ext)?.(entry.values as StudioValues);
        await checkReferences(
          tx,
          u.tenantId,
          def,
          false,
          workflow?.stages.flatMap((s) => s.reviewers),
        );
      }
      const next = transition(
        recordView(entry),
        def,
        body.action,
        u.id,
        body.comment,
        workflow,
      );
      const signal: Record<StudioAction, SignalKind> = {
        submit: next.status === 'approved' ? 'approved' : 'submitted',
        approve: next.status === 'approved' ? 'approved' : 'reviewed',
        withdraw: 'withdrawn',
        reject: 'rejected',
        return: 'returned',
      };
      return this.persistReview(
        tx,
        m,
        next,
        signal[body.action],
        body.action === 'submit',
      );
    });
  }

  private async persistReview(
    tx: Tx,
    m: ModuleRow,
    next: StudioRecord,
    kind: SignalKind,
    submitting = false,
  ) {
    const waiting =
      next.status === 'pending'
        ? pendingReviewers(next.steps[next.stepIndex])
        : [];
    const saved = await tx.studioRecord.update({
      where: {
        tenantId_moduleId_id: {
          tenantId: m.tenantId,
          moduleId: m.id,
          id: next.id,
        },
      },
      data: {
        status: next.status,
        steps: json(next.steps),
        stepIndex: next.stepIndex,
        history: json(next.history),
        revision: { increment: 1 },
        approverId: waiting[0] ?? null,
        coApprovers: waiting.slice(1),
        ...(submitting && { version: m.version }),
      },
    });
    await recordSignals(tx, m, kind, [saved]);
    return recordView(saved);
  }

  reassign(moduleId: string, id: string, body: StudioReassign) {
    return this.run(true, async (tx, u) => {
      if (!u.manager) forbidden();
      validateBody(body, ['revision', 'from', 'to', 'reason']);
      const m = await this.findModule(tx, u, moduleId);
      const entry = await this.findRecord(tx, u, m, id);
      assertCurrent(entry.revision, body.revision);
      const next = reassignReview(recordView(entry), body, u.id);
      await checkReferences(tx, u.tenantId, definitionOf(m), false, [
        body.to.trim(),
      ]);
      return this.persistReview(tx, m, next, 'reassigned');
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
        checkValues(installed(m)),
      );
      if (!body.commit || result.errors.length || !rows.length) return result;
      const inserted = await tx.studioRecord.createManyAndReturn({
        data: rows.map((values) => ({
          ...entryData(m, values),
          createdBy: u.id,
        })),
        select: { id: true, revision: true },
      });
      await recordSignals(tx, m, 'created', inserted);
      return { ...result, inserted: inserted.length };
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

  extensions() {
    return this.run(false, inventory);
  }
  previewExtension(body: ExtensionInstall) {
    return this.run(false, async (tx, u) => {
      const { row, def, extension, preview } = await prepareExtension(
        tx,
        u,
        body,
      );
      await validateRelease(tx, u.tenantId, row, def, { extension });
      return preview;
    });
  }
  installExtension(body: ExtensionInstall) {
    return this.run(true, async (tx, u) => {
      const { row, def, extension } = await prepareExtension(tx, u, body);
      const module =
        row ??
        (await tx.studioModule.create({
          data: { tenantId: u.tenantId, code: def.code, draft: json(def) },
        }));
      return this.applyLifecycle(tx, u, module, 'publish', def, undefined, {
        extension,
      });
    });
  }
  rebindExtension(moduleId: string, body: Omit<ExtensionInstall, 'manifest'>) {
    return this.run(true, async (tx, u) => {
      requireInstaller(u);
      validateBody(body, [
        'revision',
        'bindings',
        'readRoles',
        'writeRoles',
        'scope',
      ]);
      const row = await this.findModule(tx, u, moduleId, true);
      if (!row.extension) return missing();
      assertCurrent(row.revision, body.revision);
      const { manifest } = parseInstallation(row.extension);
      const extension = parseInstallation({
        manifest,
        bindings: body.bindings,
      });
      return this.applyLifecycle(
        tx,
        u,
        row,
        'publish',
        extensionDefinition(manifest, body),
        undefined,
        { extension },
      );
    });
  }
  setFeatures(moduleId: string, body: StudioFeatureUpdate) {
    return this.run(true, async (tx, u) => {
      if (!u.manager) forbidden();
      validateBody(body, ['revision', 'features']);
      const row = await this.findModule(tx, u, moduleId, true);
      if (row.extension) requireInstaller(u);
      assertCurrent(row.revision, body.revision);
      if (!row.published || row.draft)
        invalid(
          'Publish the draft before configuring features.',
          '请先发布当前草稿。',
        );
      const def = definitionOf(row);
      const features = parseFeatures(body.features, def.fields);
      return this.applyLifecycle(tx, u, row, 'publish', def, undefined, {
        features,
      });
    });
  }
  subscriptions() {
    return this.run(false, streams.subscriptions);
  }
  grantSubscription(moduleId: string, body: StudioGrant) {
    return this.run(true, async (tx, u) =>
      streams.grantSubscription(
        tx,
        u,
        await this.findModule(tx, u, moduleId),
        body,
      ),
    );
  }
  pauseSubscription(moduleId: string, body: SubscriptionPause) {
    return this.run(true, async (tx, u) =>
      streams.pauseSubscription(
        tx,
        u,
        await this.findModule(tx, u, moduleId, true),
        body,
      ),
    );
  }
  pullSubscription(moduleId: string, body: SubscriptionRead) {
    return this.run(true, async (tx, u) =>
      streams.pullSubscription(
        tx,
        u,
        await this.findModule(tx, u, moduleId),
        body,
      ),
    );
  }
  confirmSubscription(moduleId: string, body: SubscriptionConfirm) {
    return this.run(true, async (tx, u) =>
      streams.confirmSubscription(
        tx,
        u,
        await this.findModule(tx, u, moduleId),
        body,
      ),
    );
  }
  signals(moduleId: string, body: SignalQuery) {
    return this.run(false, async (tx, u) => {
      const m = await this.findModule(tx, u, moduleId);
      return streams.legacySignals(tx, u, m, body);
    });
  }
  archivePivot(moduleId: string, body: PivotInput) {
    return this.run(true, async (tx, u) =>
      archives.archivePivot(
        tx,
        u,
        await this.findModule(tx, u, moduleId),
        body,
      ),
    );
  }
  archives(moduleId: string, body: ArchiveQuery) {
    return this.run(false, async (tx, u) =>
      archives.listArchives(
        tx,
        u,
        await this.findModule(tx, u, moduleId),
        body,
      ),
    );
  }
  archive(moduleId: string, id: string) {
    return this.run(false, async (tx, u) =>
      archives.readArchive(tx, u, await this.findModule(tx, u, moduleId), id),
    );
  }
  exportArchive(moduleId: string, id: string) {
    return this.run(false, async (tx, u) =>
      archives.exportArchive(tx, u, await this.findModule(tx, u, moduleId), id),
    );
  }
  recalculateArchive(moduleId: string, id: string) {
    return this.run(false, async (tx, u) =>
      archives.recalculateArchive(
        tx,
        u,
        await this.findModule(tx, u, moduleId),
        id,
      ),
    );
  }
  pivot(moduleId: string, body: PivotInput): Promise<PivotResult> {
    return this.run(false, async (tx, u) => {
      const m = await this.findModule(tx, u, moduleId);
      const { report, rows } = await pivotSource(
        tx,
        u,
        m,
        definitionOf(m),
        body,
      );
      return makePivot(
        report,
        rows.map((r) => r.values),
      );
    });
  }
  pivotExport(moduleId: string, body: PivotInput): Promise<StudioFile> {
    return this.run(false, async (tx, u) => {
      if (!u.permissions.includes('tool:studio:export')) forbidden();
      const m = await this.findModule(tx, u, moduleId),
        def = definitionOf(m);
      const { report, rows } = await pivotSource(tx, u, m, def, body);
      return pivotWorkbook(
        def,
        report,
        makePivot(
          report,
          rows.map((r) => r.values),
        ),
      );
    });
  }
  pivotDrill(moduleId: string, body: PivotDrill): Promise<StudioPage> {
    return this.run(false, async (tx, u) => {
      const m = await this.findModule(tx, u, moduleId);
      const page = await drillRecords(tx, u, m, definitionOf(m), body);
      return { ...page, items: await visibleRecords(tx, u, page.items) };
    });
  }
}
