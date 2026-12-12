import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { getRequestContext } from '@opencore/core';
import { FileStorageService } from '@opencore/file';
import {
  PrismaService,
  type PrismaTransactionClient,
} from '@opencore/database';
import type {
  AssignTicketDto,
  BatchAssignTicketsDto,
  BatchTicketActionDto,
  ChangeTicketStatusDto,
  CreateTicketAttachmentDto,
  CreateTicketCategoryDto,
  CreateTicketCommentDto,
  CreateTicketDto,
  TicketActionDto,
  TicketAttachmentDto,
  TicketBatchMutationDto,
  TicketCategoryDto,
  TicketCategoryQueryDto,
  TicketCommentDto,
  TicketDashboardSummaryDto,
  TicketDto,
  TicketExportPreviewDto,
  TicketQueryDto,
  TicketSlaReminderDto,
  TicketTransitionDto,
  TicketTransitionExportQueryDto,
  UpdateTicketCategoryDto,
  UpdateTicketDto,
} from './ticket.dto';
import {
  assertTicketTransitionAllowed,
  createPage,
  parseTicketPriority,
  parseTicketStatus,
  ticketBadRequest,
  ticketNotFound,
  TicketRepository,
  type PageResult,
} from './ticket.repository';

const ROOT_TENANT_ID = 'tenant_root';
const CSV_CONTENT_TYPE = 'text/csv;charset=utf-8';
const ACTIVE_TICKET_STATUSES = ['new', 'processing', 'pending_confirmation'];

type TicketCategoryRow = {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  description: string | null;
  enabled: boolean;
  order: number;
  createdAt: Date;
  updatedAt: Date;
};

type TicketCommentRow = {
  id: string;
  tenantId: string;
  ticketId: string;
  author: string;
  body: string;
  createdAt: Date;
  updatedAt: Date;
};

type TicketTransitionRow = {
  id: string;
  tenantId: string;
  ticketId: string;
  fromStatus: string | null;
  toStatus: string;
  actor: string;
  comment: string | null;
  createdAt: Date;
};

type TicketAttachmentRow = {
  id: string;
  tenantId: string;
  ticketId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  uploadedBy: string;
  createdAt: Date;
  updatedAt: Date;
};

type TicketRow = {
  id: string;
  tenantId: string;
  number: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  categoryId: string | null;
  category: TicketCategoryRow | null;
  createdBy: string;
  assignee: string | null;
  dueAt: Date | null;
  firstRespondedAt: Date | null;
  responseDueAt: Date | null;
  resolutionDueAt: Date | null;
  slaBreached: boolean;
  slaNotifiedAt: Date | null;
  resolvedAt: Date | null;
  closedAt: Date | null;
  archivedAt: Date | null;
  comments: TicketCommentRow[];
  transitions: TicketTransitionRow[];
  attachments: TicketAttachmentRow[];
  createdAt: Date;
  updatedAt: Date;
};

type MutableTicket = Pick<
  TicketRow,
  | 'id'
  | 'tenantId'
  | 'number'
  | 'title'
  | 'status'
  | 'createdBy'
  | 'assignee'
  | 'firstRespondedAt'
  | 'archivedAt'
>;

const TICKET_INCLUDE = {
  category: true as const,
  comments: {
    orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }],
  },
  transitions: {
    orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }],
  },
  attachments: {
    orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }],
  },
};

@Injectable()
export class PrismaTicketRepository extends TicketRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FileStorageService,
  ) {
    super();
  }

  async listCategories(
    query: TicketCategoryQueryDto = {},
  ): Promise<PageResult<TicketCategoryDto>> {
    const tenantId = resolveCurrentTenantId();
    const enabled = parseOptionalBoolean(query.enabled);
    const rows = await this.prisma.ticketCategory.findMany({
      where: { tenantId, ...(enabled === undefined ? {} : { enabled }) },
      orderBy: [{ order: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }],
    });

    return createPage(rows.map(toCategoryRecord), query);
  }

  async createCategory(
    body: CreateTicketCategoryDto,
  ): Promise<TicketCategoryDto> {
    const tenantId = resolveCurrentTenantId();
    const category = await this.prisma.ticketCategory.create({
      data: {
        tenantId,
        code: requireText(body.code, 'code'),
        name: requireText(body.name, 'name'),
        description: normalizeOptionalText(body.description),
        enabled: body.enabled ?? true,
        order: normalizeInteger(body.order, 0),
      },
    });

    return toCategoryRecord(category);
  }

  async updateCategory(
    id: string,
    body: UpdateTicketCategoryDto,
  ): Promise<TicketCategoryDto> {
    const tenantId = resolveCurrentTenantId();
    await this.findCategory(id);
    const category = await this.prisma.ticketCategory.update({
      where: { tenantId_id: { tenantId, id } },
      data: {
        ...(body.code === undefined
          ? {}
          : { code: requireText(body.code, 'code') }),
        ...(body.name === undefined
          ? {}
          : { name: requireText(body.name, 'name') }),
        ...(body.description === undefined
          ? {}
          : { description: normalizeOptionalText(body.description) }),
        ...(body.enabled === undefined ? {} : { enabled: body.enabled }),
        ...(body.order === undefined
          ? {}
          : { order: normalizeInteger(body.order, 0) }),
      },
    });

    return toCategoryRecord(category);
  }

  async listTickets(
    query: TicketQueryDto = {},
  ): Promise<PageResult<TicketDto>> {
    const tenantId = resolveCurrentTenantId();
    await this.markOverdueTickets(tenantId);
    const rows = await this.prisma.ticket.findMany({
      where: buildTicketWhere(tenantId, query),
      include: TICKET_INCLUDE,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });

    const page = createPage(rows.map(toTicketRecord), query);
    await this.resolveAttachmentFiles(tenantId, page.items);
    return page;
  }

  async getDashboardSummary(): Promise<TicketDashboardSummaryDto> {
    const tenantId = resolveCurrentTenantId();
    await this.markOverdueTickets(tenantId);
    const rows = await this.prisma.ticket.findMany({
      where: { tenantId, archivedAt: null },
      include: { category: true },
    });
    const activeRows = rows.filter((row) =>
      ACTIVE_TICKET_STATUSES.includes(row.status),
    );

    return {
      total: rows.length,
      pending: activeRows.length,
      overdue: rows.filter((row) => isTicketSlaBreached(row)).length,
      byAssignee: countBuckets(rows.map((row) => row.assignee ?? 'unassigned')),
      byCategory: countBuckets(
        rows.map(
          (row) => row.category?.name ?? row.categoryId ?? 'uncategorized',
        ),
      ),
      byPriority: countBuckets(rows.map((row) => row.priority)),
      byStatus: countBuckets(rows.map((row) => row.status)),
    };
  }

  async exportTickets(
    query: TicketQueryDto = {},
  ): Promise<TicketExportPreviewDto> {
    const page = await this.listTickets(query);
    const columns = [
      'number',
      'title',
      'status',
      'priority',
      'category',
      'createdBy',
      'assignee',
      'firstRespondedAt',
      'responseDueAt',
      'resolutionDueAt',
      'slaBreached',
      'createdAt',
    ];
    return createCsvExportPreview(
      'opencore-collaboration-tickets.csv',
      columns,
      page.items.map((ticket) => [
        ticket.number,
        ticket.title,
        ticket.status,
        ticket.priority,
        ticket.category?.name ?? ticket.categoryId ?? '',
        ticket.createdBy,
        ticket.assignee ?? '',
        ticket.firstRespondedAt ?? '',
        ticket.responseDueAt ?? '',
        ticket.resolutionDueAt ?? '',
        String(ticket.slaBreached),
        ticket.createdAt,
      ]),
    );
  }

  async exportTicketTransitions(
    query: TicketTransitionExportQueryDto = {},
  ): Promise<TicketExportPreviewDto> {
    const tenantId = resolveCurrentTenantId();
    const rows = await this.prisma.ticketTransition.findMany({
      where: {
        tenantId,
        ...(query.ticketId === undefined ? {} : { ticketId: query.ticketId }),
        ...(query.actor === undefined ? {} : { actor: query.actor }),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
    const page = createPage(rows.map(toTransitionRecord), query);
    const columns = [
      'ticketId',
      'fromStatus',
      'toStatus',
      'actor',
      'comment',
      'createdAt',
    ];

    return createCsvExportPreview(
      'opencore-collaboration-ticket-transitions.csv',
      columns,
      page.items.map((transition) => [
        transition.ticketId,
        transition.fromStatus ?? '',
        transition.toStatus,
        transition.actor,
        transition.comment ?? '',
        transition.createdAt,
      ]),
    );
  }

  async getTicket(id: string): Promise<TicketDto> {
    return this.findTicket(id);
  }

  async createTicket(body: CreateTicketDto): Promise<TicketDto> {
    const tenantId = resolveCurrentTenantId();
    const priority = parseTicketPriority(body.priority ?? 'medium');
    const categoryId = normalizeOptionalText(body.categoryId);
    const createdAt = new Date();
    const dueAt = parseOptionalDate(body.dueAt, 'dueAt');
    const responseDueAt =
      parseOptionalDate(body.responseDueAt, 'responseDueAt') ??
      addHours(createdAt, getDefaultResponseHours(priority));
    const resolutionDueAt =
      parseOptionalDate(body.resolutionDueAt, 'resolutionDueAt') ??
      dueAt ??
      addHours(createdAt, getDefaultResolutionHours(priority));

    if (categoryId) {
      await this.findCategory(categoryId);
    }

    const assignee = normalizeOptionalText(body.assignee);
    const ticketId = await this.prisma.$transaction(async (tx) => {
      const recipient = assignee
        ? await requireActiveAssignee(tx, tenantId, assignee)
        : undefined;
      const ticket = await tx.ticket.create({
        data: {
          tenantId,
          number: createTicketNumber(),
          title: requireText(body.title, 'title'),
          description: requireText(body.description, 'description'),
          status: 'new',
          priority,
          categoryId,
          createdBy: requireText(body.createdBy, 'createdBy'),
          assignee,
          dueAt,
          responseDueAt,
          resolutionDueAt,
        },
      });
      await tx.ticketTransition.create({
        data: {
          tenantId,
          ticketId: ticket.id,
          toStatus: 'new',
          actor: ticket.createdBy,
          comment: 'created',
        },
      });
      if (recipient) {
        await this.notifyTicketUser(tx, ticket, recipient, {
          actor: ticket.createdBy,
          action: 'created',
          content: `${ticket.number} ${ticket.title} was created.`,
        });
      }
      return ticket.id;
    });

    return this.findTicket(ticketId);
  }

  async updateTicket(
    id: string,
    body: UpdateTicketDto,
    actor: string,
  ): Promise<TicketDto> {
    const tenantId = resolveCurrentTenantId();

    if (body.categoryId !== undefined && body.categoryId !== null) {
      await this.findCategory(body.categoryId);
    }

    await this.prisma.$transaction(async (tx) => {
      const existing = await lockTicket(tx, tenantId, id);
      if (
        body.assignee !== undefined &&
        normalizeNullableText(body.assignee) !== existing.assignee
      ) {
        await this.assignLockedTicket(
          tx,
          existing,
          normalizeNullableText(body.assignee),
          actor,
        );
      }
      await tx.ticket.update({
        where: { tenantId_id: { tenantId, id } },
        data: {
          ...(body.title === undefined
            ? {}
            : { title: requireText(body.title, 'title') }),
          ...(body.description === undefined
            ? {}
            : { description: requireText(body.description, 'description') }),
          ...(body.priority === undefined
            ? {}
            : { priority: parseTicketPriority(body.priority) }),
          ...(body.categoryId === undefined
            ? {}
            : { categoryId: normalizeNullableText(body.categoryId) }),
          ...(body.dueAt === undefined
            ? {}
            : { dueAt: parseNullableDate(body.dueAt, 'dueAt') }),
          ...(body.responseDueAt === undefined
            ? {}
            : {
                responseDueAt: parseNullableDate(
                  body.responseDueAt,
                  'responseDueAt',
                ),
              }),
          ...(body.resolutionDueAt === undefined
            ? {}
            : {
                resolutionDueAt: parseNullableDate(
                  body.resolutionDueAt,
                  'resolutionDueAt',
                ),
              }),
        },
      });
    });
    return this.findTicket(id);
  }

  async assignTicket(id: string, body: AssignTicketDto): Promise<TicketDto> {
    const tenantId = resolveCurrentTenantId();
    const assignee = requireText(body.assignee, 'assignee');
    const actor = requireText(body.actor, 'actor');
    await this.prisma.$transaction(async (tx) => {
      const existing = await lockTicket(tx, tenantId, id);
      await this.assignLockedTicket(
        tx,
        existing,
        assignee,
        actor,
        body.comment,
      );
    });
    return this.findTicket(id);
  }

  private async assignLockedTicket(
    tx: PrismaTransactionClient,
    existing: MutableTicket,
    assignee: string | null,
    actor: string,
    comment?: string,
  ): Promise<void> {
    const { id, tenantId } = existing;
    const recipient = assignee
      ? await requireActiveAssignee(tx, tenantId, assignee)
      : undefined;
    if (existing.assignee === assignee && existing.firstRespondedAt) {
      return;
    }
    await tx.ticket.update({
      where: { tenantId_id: { tenantId, id } },
      data: {
        assignee,
        firstRespondedAt:
          assignee && !existing.firstRespondedAt ? new Date() : undefined,
      },
    });
    await tx.ticketTransition.create({
      data: {
        tenantId,
        ticketId: id,
        fromStatus: existing.status,
        toStatus: existing.status,
        actor,
        comment:
          normalizeOptionalText(comment) ??
          (assignee ? `assigned to ${assignee}` : 'unassigned'),
      },
    });
    if (recipient) {
      await this.notifyTicketUser(tx, existing, recipient, {
        actor,
        action: 'assigned',
        content: `${existing.number} ${existing.title} was assigned to ${assignee}.`,
      });
    }
  }

  async changeTicketStatus(
    id: string,
    body: ChangeTicketStatusDto,
  ): Promise<TicketDto> {
    return this.transitionTicket(
      id,
      body.status,
      requireText(body.actor, 'actor'),
      body.comment,
    );
  }

  async closeTicket(id: string, body: TicketActionDto): Promise<TicketDto> {
    return this.transitionTicket(
      id,
      'closed',
      requireText(body.actor, 'actor'),
      body.comment,
    );
  }

  async reopenTicket(id: string, body: TicketActionDto): Promise<TicketDto> {
    return this.transitionTicket(
      id,
      'processing',
      requireText(body.actor, 'actor'),
      body.comment,
    );
  }

  async addComment(
    id: string,
    body: CreateTicketCommentDto,
  ): Promise<TicketDto> {
    const tenantId = resolveCurrentTenantId();
    const author = requireText(body.author, 'author');
    await this.prisma.$transaction(async (tx) => {
      const ticket = await lockTicket(tx, tenantId, id);
      await tx.ticketComment.create({
        data: {
          tenantId,
          ticketId: id,
          author,
          body: requireText(body.body, 'body'),
        },
      });
      if (!ticket.firstRespondedAt) {
        await tx.ticket.update({
          where: { tenantId_id: { tenantId, id } },
          data: { firstRespondedAt: new Date() },
        });
      }
      await this.notifyTicketUser(
        tx,
        ticket,
        ticket.assignee ?? ticket.createdBy,
        {
          actor: author,
          action: 'commented',
          content: `${ticket.number} ${ticket.title} has a new comment.`,
        },
      );
    });

    return this.findTicket(id);
  }

  async addAttachment(
    id: string,
    body: CreateTicketAttachmentDto,
  ): Promise<TicketDto> {
    const tenantId = resolveCurrentTenantId();
    await this.findTicket(id);
    const storageKey = requireText(body.storageKey, 'storageKey');
    const where = { tenantId_storageKey: { tenantId, storageKey } };
    const file = await this.prisma.fileAsset.findUnique({ where });
    const invalidFile = () =>
      ticketBadRequest(
        'COLLABORATION_TICKET_ATTACHMENT_INVALID',
        'Select a stored file from this company that is not attached elsewhere.',
        { field: 'storageKey' },
      );
    if (
      !file ||
      file.originalName !== body.originalName ||
      file.mimeType !== body.mimeType ||
      file.sizeBytes !== body.sizeBytes
    ) {
      throw invalidFile();
    }
    // Metadata-only records are not downloadable. Check storage before taking a row lock.
    const object = await this.files.getObject(file.storageKey);
    if (!object || object.byteLength !== file.sizeBytes) throw invalidFile();
    await this.prisma.$transaction(async (tx) => {
      const [current] = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "FileAsset"
        WHERE "tenantId" = ${tenantId} AND "id" = ${file.id} AND "storageKey" = ${storageKey}
          AND "originalName" = ${file.originalName} AND "mimeType" = ${file.mimeType}
        FOR UPDATE
      `;
      if (!current) throw invalidFile();
      const existing = await tx.ticketAttachment.findUnique({ where });
      if (existing?.ticketId === id && existing.createdAt >= file.createdAt)
        return;
      if (existing) throw invalidFile();
      await tx.ticketAttachment.create({
        data: {
          tenantId,
          ticketId: id,
          originalName: file.originalName,
          mimeType: file.mimeType,
          sizeBytes: normalizePositiveInteger(file.sizeBytes, 'sizeBytes'),
          storageKey,
          uploadedBy: requireText(body.uploadedBy, 'uploadedBy'),
        },
      });
    });

    return this.findTicket(id);
  }

  async sendSlaReminders(): Promise<TicketSlaReminderDto> {
    const tenantId = resolveCurrentTenantId();
    const now = new Date();
    const overdue = await this.prisma.ticket.findMany({
      where: {
        tenantId,
        archivedAt: null,
        status: { in: ACTIVE_TICKET_STATUSES },
        slaNotifiedAt: null,
        OR: buildOverdueConditions(now),
      },
    });
    let notified = 0;

    let markedOverdue = 0;
    for (const ticket of overdue) {
      const result = await this.prisma.$transaction(async (tx) => {
        const current = await lockTicket(tx, tenantId, ticket.id);
        const marked = await tx.ticket.updateMany({
          where: {
            tenantId,
            id: ticket.id,
            archivedAt: null,
            slaNotifiedAt: null,
            status: { in: ACTIVE_TICKET_STATUSES },
            OR: buildOverdueConditions(now),
          },
          data: { slaBreached: true, slaNotifiedAt: now },
        });
        if (!marked.count) return undefined;
        return this.notifyTicketUser(
          tx,
          current,
          current.assignee ?? current.createdBy,
          {
            actor: 'system',
            action: 'sla-overdue',
            content: `${current.number} ${current.title} is overdue.`,
          },
        );
      });
      if (result !== undefined) markedOverdue += 1;
      if (result) notified += 1;
    }

    return { scanned: overdue.length, markedOverdue, notified };
  }

  async batchAssignTickets(
    body: BatchAssignTicketsDto,
  ): Promise<TicketBatchMutationDto> {
    return this.batchUpdate(body.ids, (id) => this.assignTicket(id, body));
  }

  async batchCloseTickets(
    body: BatchTicketActionDto,
  ): Promise<TicketBatchMutationDto> {
    return this.batchUpdate(body.ids, (id) => this.closeTicket(id, body));
  }

  async batchArchiveTickets(
    body: BatchTicketActionDto,
  ): Promise<TicketBatchMutationDto> {
    const actor = requireText(body.actor, 'actor');
    return this.batchUpdate(body.ids, (id) => this.archiveTicket(id, actor));
  }

  private async batchUpdate(
    ticketIds: string[],
    operation: (id: string) => Promise<unknown>,
  ): Promise<TicketBatchMutationDto> {
    const ids = normalizeIds(ticketIds);
    const updated: string[] = [];
    for (const id of ids) {
      try {
        await operation(id);
        updated.push(id);
      } catch (error) {
        // Missing tickets and invalid transitions are per-row failures.
        if (
          !(
            error instanceof NotFoundException ||
            error instanceof BadRequestException
          )
        ) {
          throw error;
        }
      }
    }
    return {
      updated: updated.length,
      skipped: ids.length - updated.length,
      ids: updated,
    };
  }

  async archiveTicket(id: string, actor: string): Promise<{ deleted: true }> {
    const tenantId = resolveCurrentTenantId();
    await this.prisma.$transaction(async (tx) => {
      const existing = await lockTicket(tx, tenantId, id);
      if (existing.archivedAt) return;
      await tx.ticket.update({
        where: { tenantId_id: { tenantId, id } },
        data: { archivedAt: new Date() },
      });
      await tx.ticketTransition.create({
        data: {
          tenantId,
          ticketId: id,
          fromStatus: existing.status,
          toStatus: existing.status,
          actor,
          comment: 'archived',
        },
      });
    });
    return { deleted: true };
  }

  private async transitionTicket(
    id: string,
    nextStatus: string,
    actor: string,
    comment?: string,
  ): Promise<TicketDto> {
    const tenantId = resolveCurrentTenantId();
    const status = parseTicketStatus(nextStatus);
    await this.prisma.$transaction(async (tx) => {
      const existing = await lockTicket(tx, tenantId, id);
      if (existing.status === status) return;
      assertTicketTransitionAllowed(existing.status, status);
      const now = new Date();
      await tx.ticket.update({
        where: { tenantId_id: { tenantId, id } },
        data: {
          status,
          firstRespondedAt:
            status === 'processing' && !existing.firstRespondedAt
              ? now
              : undefined,
          resolvedAt:
            status === 'resolved'
              ? now
              : status === 'processing'
                ? null
                : undefined,
          closedAt:
            status === 'closed'
              ? now
              : status === 'processing'
                ? null
                : undefined,
          archivedAt: status === 'processing' ? null : undefined,
        },
      });
      await tx.ticketTransition.create({
        data: {
          tenantId,
          ticketId: id,
          fromStatus: existing.status,
          toStatus: status,
          actor,
          comment: normalizeOptionalText(comment),
        },
      });
      await this.notifyTicketUser(
        tx,
        existing,
        existing.assignee ?? existing.createdBy,
        {
          actor,
          action: `status-${status}`,
          content: `${existing.number} ${existing.title} moved from ${existing.status} to ${status}.`,
        },
      );
    });
    return this.findTicket(id);
  }

  private async markOverdueTickets(tenantId: string): Promise<number> {
    const result = await this.prisma.ticket.updateMany({
      where: {
        tenantId,
        archivedAt: null,
        slaBreached: false,
        status: { in: ACTIVE_TICKET_STATUSES },
        OR: buildOverdueConditions(new Date()),
      },
      data: { slaBreached: true },
    });

    return result.count;
  }

  private async notifyTicketUser(
    tx: PrismaTransactionClient,
    ticket: MutableTicket,
    recipient: string | TicketMember,
    event: { action: string; actor: string; content: string },
  ): Promise<boolean> {
    const user =
      typeof recipient === 'string'
        ? await findActiveMember(tx, ticket.tenantId, recipient)
        : recipient;
    if (!user) return false;

    const now = new Date();
    const notice = await tx.systemNotice.create({
      data: {
        tenantId: ticket.tenantId,
        title: `Ticket ${event.action}: ${ticket.number}`,
        content: event.content,
        type: 'announcement',
        status: 'published',
        audience: 'admin',
        publishedAt: now,
        createdBy: event.actor,
      },
    });

    await tx.systemNoticeDelivery.create({
      data: {
        tenantId: ticket.tenantId,
        noticeId: notice.id,
        userId: user.id,
        username: user.username,
        displayName: user.displayName,
        title: notice.title,
        content: notice.content,
        type: notice.type,
        audience: notice.audience,
        providerStatus: 'sent',
        deliveredAt: now,
        sentAt: now,
      },
    });

    return true;
  }

  private async findCategory(id: string): Promise<TicketCategoryDto> {
    const tenantId = resolveCurrentTenantId();
    const category = await this.prisma.ticketCategory.findUnique({
      where: { tenantId_id: { tenantId, id } },
    });

    if (!category) {
      throw ticketNotFound(
        'COLLABORATION_TICKET_CATEGORY_NOT_FOUND',
        'Ticket category not found.',
        { id },
      );
    }

    return toCategoryRecord(category);
  }

  private async findTicket(id: string): Promise<TicketDto> {
    const tenantId = resolveCurrentTenantId();
    await this.markOverdueTickets(tenantId);
    const ticket = await this.prisma.ticket.findUnique({
      where: { tenantId_id: { tenantId, id } },
      include: TICKET_INCLUDE,
    });

    if (!ticket) {
      throw ticketNotFound(
        'COLLABORATION_TICKET_NOT_FOUND',
        'Ticket not found.',
        { id },
      );
    }

    const record = toTicketRecord(ticket);
    await this.resolveAttachmentFiles(tenantId, [record]);
    return record;
  }

  private async resolveAttachmentFiles(
    tenantId: string,
    tickets: readonly TicketDto[],
  ): Promise<void> {
    const attachments = tickets.flatMap((ticket) => ticket.attachments);
    if (!attachments.length) return;
    const files = await this.prisma.fileAsset.findMany({
      where: {
        tenantId,
        storageKey: { in: attachments.map((item) => item.storageKey) },
      },
      select: { id: true, storageKey: true, createdAt: true, sizeBytes: true },
    });
    const fileByKey = new Map(files.map((file) => [file.storageKey, file]));
    for (const item of attachments) {
      // A deleted file's deterministic storage key can be reused by a later upload.
      const file = fileByKey.get(item.storageKey);
      if (
        file &&
        file.createdAt.getTime() <= Date.parse(item.createdAt) &&
        file.sizeBytes === item.sizeBytes
      ) {
        item.fileId = file.id;
      }
    }
  }
}

// Serialize decisions on the same ticket so retries cannot duplicate events or notices.
async function lockTicket(
  tx: PrismaTransactionClient,
  tenantId: string,
  id: string,
): Promise<MutableTicket> {
  const [ticket] = await tx.$queryRaw<MutableTicket[]>`
    SELECT "id", "tenantId", "number", "title", "status", "createdBy", "assignee",
           "firstRespondedAt", "archivedAt"
    FROM "Ticket"
    WHERE "tenantId" = ${tenantId} AND "id" = ${id}
    FOR UPDATE
  `;
  if (!ticket) {
    throw ticketNotFound(
      'COLLABORATION_TICKET_NOT_FOUND',
      'Ticket not found.',
      { id },
    );
  }
  return ticket;
}

type TicketMember = { id: string; username: string; displayName: string };

async function findActiveMember(
  tx: PrismaTransactionClient,
  tenantId: string,
  username: string,
): Promise<TicketMember | undefined> {
  const [member] = await tx.$queryRaw<TicketMember[]>`
    SELECT u."id", u."username", u."displayName"
    FROM "User" u
    JOIN "TenantMembership" m ON m."userId" = u."id"
    WHERE u."username" = ${username} AND u."enabled" = TRUE
      AND m."tenantId" = ${tenantId} AND m."status" = 'active'
    FOR SHARE OF u, m
  `;
  return member;
}

async function requireActiveAssignee(
  tx: PrismaTransactionClient,
  tenantId: string,
  username: string,
): Promise<TicketMember> {
  const member = await findActiveMember(tx, tenantId, username);
  if (!member) {
    throw ticketBadRequest(
      'COLLABORATION_TICKET_ASSIGNEE_INVALID',
      'Select an active member of the current tenant.',
      { field: 'assignee' },
    );
  }
  return member;
}

function resolveCurrentTenantId(): string {
  return getRequestContext()?.tenantId ?? ROOT_TENANT_ID;
}

function createTicketNumber(): string {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const suffix = randomUUID().slice(0, 8).toUpperCase();

  return `TCK-${date}-${suffix}`;
}

function requireText(value: string | undefined, field: string): string {
  const normalized = normalizeOptionalText(value);

  if (!normalized) {
    throw ticketBadRequest(
      'COLLABORATION_TICKET_FIELD_REQUIRED',
      'Ticket field is required.',
      { field },
    );
  }

  return normalized;
}

function normalizeOptionalText(
  value: string | undefined | null,
): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  const normalized = String(value).trim();

  return normalized.length > 0 ? normalized : undefined;
}

function normalizeNullableText(
  value: string | undefined | null,
): string | null {
  return normalizeOptionalText(value) ?? null;
}

function normalizeInteger(value: number | undefined, fallback: number): number {
  return Number.isInteger(value) ? Number(value) : fallback;
}

function normalizePositiveInteger(value: number, field: string): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw ticketBadRequest(
      'COLLABORATION_TICKET_FIELD_INVALID',
      'Ticket field is invalid.',
      { field },
    );
  }

  return value;
}

function parseOptionalBoolean(value: string | undefined): boolean | undefined {
  if (value === undefined || value === '') {
    return undefined;
  }

  if (value === 'true') {
    return true;
  }

  if (value === 'false') {
    return false;
  }

  throw ticketBadRequest(
    'COLLABORATION_TICKET_BOOLEAN_INVALID',
    'Ticket boolean query value is invalid.',
    { value },
  );
}

function parseOptionalDate(
  value: string | undefined,
  field: string,
): Date | undefined {
  if (value === undefined || value === '') {
    return undefined;
  }

  return parseDate(value, field);
}

function parseNullableDate(value: string | null, field: string): Date | null {
  if (value === null || value === '') {
    return null;
  }

  return parseDate(value, field);
}

function parseDate(value: string, field: string): Date {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw ticketBadRequest(
      'COLLABORATION_TICKET_DATE_INVALID',
      'Ticket date field is invalid.',
      { field, value },
    );
  }

  return date;
}

function buildTicketWhere(tenantId: string, query: TicketQueryDto) {
  const keyword = normalizeOptionalText(query.keyword);
  const includeArchived = parseOptionalBoolean(query.includeArchived) === true;
  const overdue = parseOptionalBoolean(query.overdue);
  const slaBreached = parseOptionalBoolean(query.slaBreached);
  const and: object[] = [];

  if (keyword !== undefined) {
    and.push({
      OR: [
        { number: { contains: keyword, mode: 'insensitive' as const } },
        { title: { contains: keyword, mode: 'insensitive' as const } },
        { description: { contains: keyword, mode: 'insensitive' as const } },
      ],
    });
  }

  if (overdue === true) {
    and.push({
      status: { in: ACTIVE_TICKET_STATUSES },
      OR: buildOverdueConditions(new Date()),
    });
  } else if (overdue === false) {
    and.push({
      NOT: {
        status: { in: ACTIVE_TICKET_STATUSES },
        OR: buildOverdueConditions(new Date()),
      },
    });
  }

  return {
    tenantId,
    ...(includeArchived ? {} : { archivedAt: null }),
    ...(query.status === undefined
      ? {}
      : { status: parseTicketStatus(query.status) }),
    ...(query.priority === undefined
      ? {}
      : { priority: parseTicketPriority(query.priority) }),
    ...(query.categoryId === undefined ? {} : { categoryId: query.categoryId }),
    ...(query.assignee === undefined ? {} : { assignee: query.assignee }),
    ...(slaBreached === undefined ? {} : { slaBreached }),
    ...(and.length === 0 ? {} : { AND: and }),
  };
}

function buildOverdueConditions(now: Date) {
  return [
    {
      firstRespondedAt: null,
      responseDueAt: { lt: now },
    },
    {
      resolutionDueAt: { lt: now },
    },
    {
      dueAt: { lt: now },
    },
  ];
}

function getDefaultResponseHours(priority: string): number {
  if (priority === 'urgent') return 1;
  if (priority === 'high') return 4;
  if (priority === 'medium') return 8;
  return 24;
}

function getDefaultResolutionHours(priority: string): number {
  if (priority === 'urgent') return 24;
  if (priority === 'high') return 48;
  if (priority === 'medium') return 72;
  return 168;
}

function addHours(date: Date, hours: number): Date {
  return new Date(date.getTime() + hours * 60 * 60 * 1000);
}

function normalizeIds(ids: readonly string[] | undefined): string[] {
  const normalized = Array.from(
    new Set((ids ?? []).map((id) => normalizeOptionalText(id)).filter(Boolean)),
  ) as string[];

  if (normalized.length === 0) {
    throw ticketBadRequest(
      'COLLABORATION_TICKET_BATCH_EMPTY',
      'Ticket batch ids are required.',
    );
  }

  return normalized;
}

function countBuckets(
  values: readonly string[],
): TicketDashboardSummaryDto['byStatus'] {
  const counts = new Map<string, number>();

  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .map(([key, count]) => ({ key, count }))
    .sort(
      (left, right) =>
        right.count - left.count || left.key.localeCompare(right.key),
    );
}

function createCsvExportPreview(
  filename: string,
  columns: readonly string[],
  rows: readonly (readonly string[])[],
): TicketExportPreviewDto {
  const generatedAt = new Date().toISOString();
  const csv = [columns, ...rows]
    .map((row) => row.map(toCsvCell).join(','))
    .join('\n');

  return {
    filename,
    contentType: CSV_CONTENT_TYPE,
    contentBase64: Buffer.from(csv, 'utf8').toString('base64'),
    scope: 'current-page',
    columns,
    rowCount: rows.length,
    generatedAt,
  };
}

function toCsvCell(value: string): string {
  const safe = /^\s*[=+\-@]/.test(value) ? `'${value}` : value;

  return `"${safe.replace(/"/g, '""')}"`;
}

function isTicketSlaBreached(row: {
  status: string;
  dueAt: Date | null;
  firstRespondedAt: Date | null;
  responseDueAt: Date | null;
  resolutionDueAt: Date | null;
  slaBreached: boolean;
}): boolean {
  if (row.slaBreached) {
    return true;
  }

  if (!ACTIVE_TICKET_STATUSES.includes(row.status)) {
    return false;
  }

  const now = Date.now();

  return (
    (!row.firstRespondedAt &&
      row.responseDueAt !== null &&
      row.responseDueAt.getTime() < now) ||
    (row.resolutionDueAt !== null && row.resolutionDueAt.getTime() < now) ||
    (row.dueAt !== null && row.dueAt.getTime() < now)
  );
}

function toCategoryRecord(row: TicketCategoryRow): TicketCategoryDto {
  return {
    id: row.id,
    tenantId: row.tenantId,
    code: row.code,
    name: row.name,
    description: row.description ?? undefined,
    enabled: row.enabled,
    order: row.order,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toCommentRecord(row: TicketCommentRow): TicketCommentDto {
  return {
    id: row.id,
    tenantId: row.tenantId,
    ticketId: row.ticketId,
    author: row.author,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toTransitionRecord(row: TicketTransitionRow): TicketTransitionDto {
  return {
    id: row.id,
    tenantId: row.tenantId,
    ticketId: row.ticketId,
    fromStatus: row.fromStatus ? parseTicketStatus(row.fromStatus) : undefined,
    toStatus: parseTicketStatus(row.toStatus),
    actor: row.actor,
    comment: row.comment ?? undefined,
    createdAt: row.createdAt.toISOString(),
  };
}

function toAttachmentRecord(row: TicketAttachmentRow): TicketAttachmentDto {
  return {
    id: row.id,
    tenantId: row.tenantId,
    ticketId: row.ticketId,
    originalName: row.originalName,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    storageKey: row.storageKey,
    uploadedBy: row.uploadedBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toTicketRecord(row: TicketRow): TicketDto {
  const responseOverdue =
    ACTIVE_TICKET_STATUSES.includes(row.status) &&
    !row.firstRespondedAt &&
    row.responseDueAt !== null &&
    row.responseDueAt.getTime() < Date.now();
  const resolutionOverdue =
    ACTIVE_TICKET_STATUSES.includes(row.status) &&
    ((row.resolutionDueAt !== null &&
      row.resolutionDueAt.getTime() < Date.now()) ||
      (row.dueAt !== null && row.dueAt.getTime() < Date.now()));

  return {
    id: row.id,
    tenantId: row.tenantId,
    number: row.number,
    title: row.title,
    description: row.description,
    status: parseTicketStatus(row.status),
    priority: parseTicketPriority(row.priority),
    categoryId: row.categoryId ?? undefined,
    category: row.category ? toCategoryRecord(row.category) : undefined,
    createdBy: row.createdBy,
    assignee: row.assignee ?? undefined,
    dueAt: row.dueAt?.toISOString(),
    firstRespondedAt: row.firstRespondedAt?.toISOString(),
    responseDueAt: row.responseDueAt?.toISOString(),
    resolutionDueAt: row.resolutionDueAt?.toISOString(),
    responseOverdue,
    resolutionOverdue,
    slaBreached: row.slaBreached || responseOverdue || resolutionOverdue,
    slaNotifiedAt: row.slaNotifiedAt?.toISOString(),
    resolvedAt: row.resolvedAt?.toISOString(),
    closedAt: row.closedAt?.toISOString(),
    archivedAt: row.archivedAt?.toISOString(),
    comments: row.comments.map(toCommentRecord),
    transitions: row.transitions.map(toTransitionRecord),
    attachments: row.attachments.map(toAttachmentRecord),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
