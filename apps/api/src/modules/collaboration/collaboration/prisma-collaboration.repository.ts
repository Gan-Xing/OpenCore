import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createApiErrorBody } from '@opencore/common';
import { purchaseApprovalType } from '@opencore/contracts';
import { decidePurchase } from '../../business/supply/supply-approval';
import { getRequestContext } from '@opencore/core';
import { PrismaService } from '@opencore/database';
import type {
  AssignTodoDto,
  ApprovalLiteQueryDto,
  CreateApprovalLiteDto,
  CreateMessageDto,
  CreateNoticeDto,
  CreateTodoDto,
  DecideApprovalLiteDto,
  MessageQueryDto,
  NoticeQueryDto,
  TodoQueryDto,
} from './collaboration.dto';
import type {
  ApprovalLiteRecord,
  MessageRecord,
  NoticeRecord,
  TimelineEntryRecord,
  TodoRecord,
} from './collaboration.seed';
import {
  collaborationBadRequest,
  appendTimeline,
  assertMessageNotDeleted,
  assertMessageReadable,
  assertNoticeCanPublish,
  assertNoticeNotArchived,
  assertPending,
  assertTodoOpen,
  buildCollaborationSummary,
  CollaborationRepository,
  createPage,
  createTimelineEntry,
  requireRecord,
  requireVisibleMessage,
  type PageResult,
} from './collaboration.repository';

type MessageRow = {
  id: string;
  tenantId: string;
  title: string;
  body: string;
  sender: string;
  recipient: string;
  status: string;
  businessType: string | null;
  businessId: string | null;
  readAt: Date | null;
  archivedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
};

type Viewer = {
  userId: string;
  tenantId: string;
  username: string;
  permissions: readonly string[];
};

function collaborationForbidden() {
  return new ForbiddenException(
    createApiErrorBody({
      code: 'COLLABORATION_ACTION_FORBIDDEN',
      message:
        'This account cannot perform the requested collaboration action.',
    }),
  );
}

function noticeReads({ tenantId, userId }: Viewer) {
  return {
    readReceipts: { where: { tenantId, userId }, select: { readAt: true } },
  };
}

function addressedNotice({
  tenantId,
  username,
}: Viewer): Prisma.CollaborationNoticeWhereInput {
  const now = new Date();
  return {
    tenantId,
    status: 'published',
    targetAudience: { array_contains: [username] },
    AND: [
      { OR: [{ validFrom: null }, { validFrom: { lte: now } }] },
      { OR: [{ validTo: null }, { validTo: { gt: now } }] },
    ],
  };
}

function visibleNotices(viewer: Viewer): Prisma.CollaborationNoticeWhereInput {
  return {
    tenantId: viewer.tenantId,
    OR: [{ createdBy: viewer.username }, addressedNotice(viewer)],
  };
}

function visibleTodos({
  tenantId,
  username,
}: Viewer): Prisma.CollaborationTodoWhereInput {
  return {
    tenantId,
    OR: [
      { assignee: username },
      { timeline: { path: ['0', 'actor'], equals: username } },
    ],
  };
}

function visibleApprovals({
  tenantId,
  username,
  userId,
  permissions,
}: Viewer): Prisma.CollaborationApprovalLiteWhereInput {
  const manual = {
    tenantId,
    OR: [{ approver: username }, { requester: username }],
  };
  const ordinary = { ...manual, supplyOrderId: null };
  if (!permissions.includes('business:procurement:read')) return ordinary;
  // Supply approvals use immutable user ids, even if a login name changes.
  return {
    tenantId,
    OR: [
      ordinary,
      {
        supplyOrder: {
          tenantId,
          tenant: {
            plan: {
              enabled: true,
              modules: { some: { moduleCode: 'business.supply' } },
            },
          },
        },
        OR: [{ supplyReviewerId: userId }, { supplyRequesterId: userId }],
      },
    ],
  };
}

function handleConflict(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2025'
  ) {
    throw collaborationBadRequest(
      'COLLABORATION_RESOURCE_CHANGED',
      'This item has changed. Refresh and retry.',
    );
  }
  throw error;
}

type NoticeRow = {
  readReceipts?: readonly { readAt: Date }[];
  id: string;
  tenantId: string;
  title: string;
  body: string;
  status: string;
  targetAudience: unknown;
  validFrom: Date | null;
  validTo: Date | null;
  publishedAt: Date | null;
  archivedAt: Date | null;
  createdBy: string;
  createdAt: Date;
};

type TodoRow = {
  id: string;
  tenantId: string;
  title: string;
  description: string | null;
  sourceType: string;
  businessType: string | null;
  businessId: string | null;
  assignee: string;
  status: string;
  timeline: unknown;
  completedAt: Date | null;
  canceledAt: Date | null;
  createdAt: Date;
};

type ApprovalRow = {
  supplyOrderId?: string | null;
  supplyStage?: string | null;
  id: string;
  tenantId: string;
  title: string;
  requester: string;
  approver: string;
  businessType: string | null;
  businessId: string | null;
  status: string;
  comment: string | null;
  timeline: unknown;
  decidedAt: Date | null;
  createdAt: Date;
};

@Injectable()
export class PrismaCollaborationRepository extends CollaborationRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  private async viewer(): Promise<Viewer> {
    const context = getRequestContext();
    if (!context?.actorUserId || !context.tenantId)
      throw collaborationForbidden();
    const tenantId = context.tenantId;
    const user = await this.prisma.user.findFirst({
      where: {
        id: context.actorUserId,
        enabled: true,
        ...(context.accessMode === 'platform-visit'
          ? {}
          : {
              tenantMemberships: { some: { tenantId, status: 'active' } },
            }),
      },
      select: { username: true },
    });
    if (!user) throw collaborationForbidden();
    return {
      tenantId,
      userId: context.actorUserId,
      username: user.username,
      permissions: context.actorPermissionCodes ?? [],
    };
  }

  private async members(tenantId: string, values: readonly string[]) {
    const members = Array.isArray(values)
      ? [...new Set(values.map((v) => (typeof v === 'string' ? v.trim() : '')))]
      : [];
    if (
      !members.length ||
      members.includes('') ||
      (await this.prisma.user.count({
        where: {
          username: { in: members },
          enabled: true,
          tenantMemberships: { some: { tenantId, status: 'active' } },
        },
      })) !== members.length
    ) {
      throw collaborationBadRequest(
        'COLLABORATION_MEMBER_INVALID',
        'Select active members of this company.',
      );
    }
    return members;
  }

  async getSummary() {
    const viewer = await this.viewer();
    const { tenantId, username, permissions } = viewer;
    const [messages, notices, todos, approvals] = await Promise.all([
      this.prisma.collaborationMessage.findMany({
        where: { tenantId, recipient: username, deletedAt: null },
      }),
      permissions.includes('collaboration:notice:read')
        ? this.prisma.collaborationNotice.findMany({
            where: visibleNotices(viewer),
          })
        : [],
      permissions.includes('collaboration:todo:read')
        ? this.prisma.collaborationTodo.findMany({
            where: visibleTodos(viewer),
          })
        : [],
      permissions.includes('collaboration:approval-lite:read')
        ? this.prisma.collaborationApprovalLite.findMany({
            where: visibleApprovals(viewer),
          })
        : [],
    ]);

    return buildCollaborationSummary({
      messages: messages.map(toMessageRecord),
      notices: notices.map(toNoticeRecord),
      todos: todos.map(toTodoRecord),
      approvals: approvals.map(toApprovalRecord),
    });
  }

  async listMessages(
    query: MessageQueryDto = {},
  ): Promise<PageResult<MessageRecord>> {
    const viewer = await this.viewer();
    const rows = await this.prisma.collaborationMessage.findMany({
      where: {
        tenantId: viewer.tenantId,
        deletedAt: null,
        status: query.status,
        recipient: viewer.username,
        AND: query.recipient ? [{ recipient: query.recipient }] : undefined,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });

    return createPage(rows.map(toMessageRecord), query);
  }

  async createMessage(body: CreateMessageDto): Promise<MessageRecord> {
    const viewer = await this.viewer();
    const { tenantId, username } = viewer;
    const [recipient] = await this.members(tenantId, [body.recipient]);
    const message = await this.prisma.collaborationMessage.create({
      data: {
        tenantId,
        title: body.title,
        body: body.body,
        sender: username,
        recipient,
        businessType: body.businessType,
        businessId: body.businessId,
      },
    });

    return toMessageRecord(message);
  }

  async getMessage(id: string): Promise<MessageRecord> {
    const viewer = await this.viewer();
    const message = await this.prisma.collaborationMessage
      .findFirst({
        where: { id, tenantId: viewer.tenantId, recipient: viewer.username },
      })
      .then((row) => (row ? toMessageRecord(row) : undefined));

    return requireVisibleMessage(message, id);
  }

  async markMessageRead(id: string): Promise<MessageRecord> {
    const existing = await this.findMessage(id);
    assertMessageReadable(existing.status);
    if (existing.status === 'read') return existing;
    const message = await this.prisma.collaborationMessage
      .update({
        where: {
          id,
          tenantId: existing.tenantId,
          status: existing.status,
          recipient: existing.recipient,
        },
        data: {
          status: 'read',
          readAt: new Date(),
        },
      })
      .catch(handleConflict);

    return toMessageRecord(message);
  }

  async archiveMessage(id: string): Promise<MessageRecord> {
    const existing = await this.findMessage(id);
    assertMessageNotDeleted(existing.status, 'archived');
    const message = await this.prisma.collaborationMessage
      .update({
        where: {
          id,
          tenantId: existing.tenantId,
          status: existing.status,
          recipient: existing.recipient,
        },
        data: {
          status: 'archived',
          archivedAt: new Date(),
        },
      })
      .catch(handleConflict);

    return toMessageRecord(message);
  }

  async deleteMessage(id: string): Promise<{ deleted: true }> {
    const existing = await this.findMessage(id);
    assertMessageNotDeleted(existing.status, 'deleted');
    await this.prisma.collaborationMessage
      .update({
        where: {
          id,
          tenantId: existing.tenantId,
          status: existing.status,
          recipient: existing.recipient,
        },
        data: {
          status: 'deleted',
          deletedAt: new Date(),
        },
      })
      .catch(handleConflict);
    return { deleted: true };
  }

  async listNotices(
    query: NoticeQueryDto = {},
  ): Promise<PageResult<NoticeRecord>> {
    const viewer = await this.viewer();
    const rows = await this.prisma.collaborationNotice.findMany({
      where: { ...visibleNotices(viewer), status: query.status },
      include: noticeReads(viewer),
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });

    return createPage(rows.map(toNoticeRecord), query);
  }

  async createNotice(body: CreateNoticeDto): Promise<NoticeRecord> {
    const viewer = await this.viewer();
    const { tenantId, username } = viewer;
    const targetAudience = await this.members(tenantId, body.targetAudience);
    const validFrom = body.validFrom ? new Date(body.validFrom) : undefined;
    const validTo = body.validTo ? new Date(body.validTo) : undefined;
    if (
      (validFrom && Number.isNaN(validFrom.getTime())) ||
      (validTo && Number.isNaN(validTo.getTime())) ||
      (validFrom && validTo && validFrom >= validTo)
    ) {
      throw collaborationBadRequest(
        'COLLABORATION_NOTICE_WINDOW_INVALID',
        'Check notice dates and end time.',
      );
    }
    const notice = await this.prisma.collaborationNotice.create({
      data: {
        tenantId,
        title: body.title,
        body: body.body,
        targetAudience,
        validFrom,
        validTo,
        createdBy: username,
      },
    });

    return toNoticeRecord(notice);
  }

  async getNotice(id: string): Promise<NoticeRecord> {
    return this.findNotice(id);
  }

  async markNoticeRead(id: string): Promise<NoticeRecord> {
    const viewer = await this.viewer();
    const { tenantId, userId } = viewer;
    const row = await this.prisma.collaborationNotice.findFirst({
      where: { id, ...addressedNotice(viewer) },
    });
    const notice = requireRecord(row ?? undefined, 'Notice', id);
    const receipt = await this.prisma.collaborationNoticeReadReceipt.upsert({
      where: { tenantId_noticeId_userId: { tenantId, noticeId: id, userId } },
      create: { tenantId, noticeId: id, userId },
      update: { userId },
    });
    return { ...toNoticeRecord(notice), readAt: receipt.readAt.toISOString() };
  }

  async publishNotice(id: string): Promise<NoticeRecord> {
    const existing = await this.findNotice(id, true);
    assertNoticeCanPublish(existing.status);
    const notice = await this.prisma.collaborationNotice
      .update({
        where: {
          id,
          tenantId: existing.tenantId,
          status: existing.status,
          createdBy: existing.createdBy,
        },
        data: {
          status: 'published',
          publishedAt: new Date(),
        },
      })
      .catch(handleConflict);

    return toNoticeRecord(notice);
  }

  async archiveNotice(id: string): Promise<NoticeRecord> {
    const existing = await this.findNotice(id, true);
    assertNoticeNotArchived(existing.status, 'archived');
    const notice = await this.prisma.collaborationNotice
      .update({
        where: {
          id,
          tenantId: existing.tenantId,
          status: existing.status,
          createdBy: existing.createdBy,
        },
        data: {
          status: 'archived',
          archivedAt: new Date(),
        },
      })
      .catch(handleConflict);

    return toNoticeRecord(notice);
  }

  async listTodos(query: TodoQueryDto = {}): Promise<PageResult<TodoRecord>> {
    const viewer = await this.viewer();
    const rows = await this.prisma.collaborationTodo.findMany({
      where: {
        ...visibleTodos(viewer),
        status: query.status,
        assignee: query.assignee,
        sourceType: query.sourceType,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });

    return createPage(rows.map(toTodoRecord), query);
  }

  async createTodo(body: CreateTodoDto): Promise<TodoRecord> {
    const viewer = await this.viewer();
    const { tenantId, username } = viewer;
    const [assignee] = await this.members(tenantId, [body.assignee]);
    const todo = await this.prisma.collaborationTodo.create({
      data: {
        tenantId,
        title: body.title,
        description: body.description,
        sourceType: body.sourceType,
        businessType: body.businessType,
        businessId: body.businessId,
        assignee,
        timeline: toInputJson([createTimelineEntry(username, 'created')]),
      },
    });

    return toTodoRecord(todo);
  }

  async getTodo(id: string): Promise<TodoRecord> {
    return this.findTodo(id, await this.viewer());
  }

  async assignTodo(id: string, body: AssignTodoDto): Promise<TodoRecord> {
    const viewer = await this.viewer();
    const existing = await this.findTodo(id, viewer);
    assertTodoOpen(existing.status, 'assigned');
    const [assignee] = await this.members(viewer.tenantId, [body.assignee]);
    const todo = await this.prisma.collaborationTodo
      .update({
        where: {
          id,
          tenantId: existing.tenantId,
          status: existing.status,
          assignee: existing.assignee,
          timeline: { equals: toInputJson(existing.timeline) },
        },
        data: {
          assignee,
          status: 'assigned',
          timeline: toInputJson(
            appendTimeline(existing.timeline, viewer.username, 'assigned'),
          ),
        },
      })
      .catch(handleConflict);

    return toTodoRecord(todo);
  }

  async completeTodo(id: string): Promise<TodoRecord> {
    const viewer = await this.viewer();
    const existing = await this.findTodo(id, viewer);
    if (existing.assignee !== viewer.username) throw collaborationForbidden();
    assertTodoOpen(existing.status, 'completed');
    const todo = await this.prisma.collaborationTodo
      .update({
        where: {
          id,
          tenantId: existing.tenantId,
          status: existing.status,
          assignee: existing.assignee,
          timeline: { equals: toInputJson(existing.timeline) },
        },
        data: {
          status: 'completed',
          completedAt: new Date(),
          timeline: toInputJson(
            appendTimeline(existing.timeline, viewer.username, 'completed'),
          ),
        },
      })
      .catch(handleConflict);

    return toTodoRecord(todo);
  }

  async cancelTodo(id: string): Promise<TodoRecord> {
    const viewer = await this.viewer();
    const existing = await this.findTodo(id, viewer);
    assertTodoOpen(existing.status, 'canceled');
    const todo = await this.prisma.collaborationTodo
      .update({
        where: {
          id,
          tenantId: existing.tenantId,
          status: existing.status,
          assignee: existing.assignee,
          timeline: { equals: toInputJson(existing.timeline) },
        },
        data: {
          status: 'canceled',
          canceledAt: new Date(),
          timeline: toInputJson(
            appendTimeline(existing.timeline, viewer.username, 'canceled'),
          ),
        },
      })
      .catch(handleConflict);

    return toTodoRecord(todo);
  }

  async listApprovalLiteRequests(
    query: ApprovalLiteQueryDto = {},
  ): Promise<PageResult<ApprovalLiteRecord>> {
    const viewer = await this.viewer();
    const rows = await this.prisma.collaborationApprovalLite.findMany({
      where: {
        ...visibleApprovals(viewer),
        status: query.status,
        requester: query.requester,
        approver: query.approver,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });

    return createPage(rows.map(toApprovalRecord), query);
  }

  async createApprovalLiteRequest(
    body: CreateApprovalLiteDto,
  ): Promise<ApprovalLiteRecord> {
    const viewer = await this.viewer();
    const { tenantId, username } = viewer;
    if (
      body.businessType === purchaseApprovalType ||
      'supplyOrderId' in body ||
      'supplyStage' in body
    )
      throw collaborationForbidden();
    const [approver] = await this.members(tenantId, [body.approver]);
    const approval = await this.prisma.collaborationApprovalLite.create({
      data: {
        tenantId,
        title: body.title,
        requester: username,
        approver,
        businessType: body.businessType,
        businessId: body.businessId,
        timeline: toInputJson([createTimelineEntry(username, 'submitted')]),
      },
    });

    return toApprovalRecord(approval);
  }

  async getApprovalLiteRequest(id: string): Promise<ApprovalLiteRecord> {
    return this.findApproval(id, await this.viewer());
  }

  async approveApprovalLiteRequest(
    id: string,
    body: DecideApprovalLiteDto,
  ): Promise<ApprovalLiteRecord> {
    return this.decideApproval(id, body, 'approved');
  }

  async rejectApprovalLiteRequest(
    id: string,
    body: DecideApprovalLiteDto,
  ): Promise<ApprovalLiteRecord> {
    return this.decideApproval(id, body, 'rejected');
  }

  private async decideApproval(
    id: string,
    body: DecideApprovalLiteDto,
    status: 'approved' | 'rejected',
  ): Promise<ApprovalLiteRecord> {
    const viewer = await this.viewer();
    const existing = await this.findApproval(id, viewer);
    if (existing.supplyOrderId) {
      return toApprovalRecord(
        await decidePurchase(this.prisma, id, status, body.comment),
      );
    }
    if (existing.approver !== viewer.username) throw collaborationForbidden();
    assertPending(existing.status, 'Approval Lite request');
    const approval = await this.prisma.collaborationApprovalLite
      .update({
        where: {
          id,
          tenantId: existing.tenantId,
          status: existing.status,
          approver: viewer.username,
        },
        data: {
          status,
          comment: body.comment,
          decidedAt: new Date(),
          timeline: toInputJson(
            appendTimeline(existing.timeline, viewer.username, status),
          ),
        },
      })
      .catch(handleConflict);

    return toApprovalRecord(approval);
  }

  private async findMessage(id: string): Promise<MessageRecord> {
    const viewer = await this.viewer();
    return requireRecord(
      await this.prisma.collaborationMessage
        .findFirst({
          where: { id, tenantId: viewer.tenantId, recipient: viewer.username },
        })
        .then((message) => (message ? toMessageRecord(message) : undefined)),
      'Message',
      id,
    );
  }

  private async findNotice(
    id: string,
    authorOnly = false,
  ): Promise<NoticeRecord> {
    const viewer = await this.viewer();
    return requireRecord(
      await this.prisma.collaborationNotice
        .findFirst({
          include: noticeReads(viewer),
          where: {
            id,
            ...visibleNotices(viewer),
            createdBy: authorOnly ? viewer.username : undefined,
          },
        })
        .then((notice) => (notice ? toNoticeRecord(notice) : undefined)),
      'Notice',
      id,
    );
  }

  private async findTodo(id: string, viewer: Viewer): Promise<TodoRecord> {
    return requireRecord(
      await this.prisma.collaborationTodo
        .findFirst({ where: { id, ...visibleTodos(viewer) } })
        .then((todo) => (todo ? toTodoRecord(todo) : undefined)),
      'Todo',
      id,
    );
  }

  private async findApproval(
    id: string,
    viewer: Viewer,
  ): Promise<ApprovalLiteRecord> {
    return requireRecord(
      await this.prisma.collaborationApprovalLite
        .findFirst({ where: { id, ...visibleApprovals(viewer) } })
        .then((approval) =>
          approval ? toApprovalRecord(approval) : undefined,
        ),
      'Approval Lite request',
      id,
    );
  }
}

function toMessageRecord(row: MessageRow): MessageRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    title: row.title,
    body: row.body,
    sender: row.sender,
    recipient: row.recipient,
    status: normalizeMessageStatus(row.status),
    businessType: row.businessType ?? undefined,
    businessId: row.businessId ?? undefined,
    readAt: row.readAt?.toISOString(),
    archivedAt: row.archivedAt?.toISOString(),
    deletedAt: row.deletedAt?.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

function toNoticeRecord(row: NoticeRow): NoticeRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    title: row.title,
    body: row.body,
    status: normalizeNoticeStatus(row.status),
    targetAudience: normalizeStringArray(row.targetAudience),
    readAt: row.readReceipts?.[0]?.readAt.toISOString(),
    validFrom: row.validFrom?.toISOString(),
    validTo: row.validTo?.toISOString(),
    publishedAt: row.publishedAt?.toISOString(),
    archivedAt: row.archivedAt?.toISOString(),
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

function toTodoRecord(row: TodoRow): TodoRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    title: row.title,
    description: row.description ?? undefined,
    sourceType: row.sourceType,
    businessType: row.businessType ?? undefined,
    businessId: row.businessId ?? undefined,
    assignee: row.assignee,
    status: normalizeTodoStatus(row.status),
    timeline: normalizeTimeline(row.timeline),
    completedAt: row.completedAt?.toISOString(),
    canceledAt: row.canceledAt?.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

function toApprovalRecord(row: ApprovalRow): ApprovalLiteRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    title: row.title,
    requester: row.requester,
    approver: row.approver,
    businessType: row.businessType ?? undefined,
    businessId: row.businessId ?? undefined,
    supplyOrderId: row.supplyOrderId ?? undefined,
    supplyStage: row.supplyStage ?? undefined,
    status: normalizeApprovalStatus(row.status),
    comment: row.comment ?? undefined,
    timeline: normalizeTimeline(row.timeline),
    decidedAt: row.decidedAt?.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

function normalizeStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function toInputJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function normalizeTimeline(value: unknown): TimelineEntryRecord[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((item): TimelineEntryRecord[] => {
    if (
      item &&
      typeof item === 'object' &&
      'at' in item &&
      'actor' in item &&
      'action' in item &&
      typeof item.at === 'string' &&
      typeof item.actor === 'string' &&
      typeof item.action === 'string'
    ) {
      return [
        {
          at: item.at,
          actor: item.actor,
          action: item.action,
        },
      ];
    }

    return [];
  });
}

function normalizeMessageStatus(value: string): MessageRecord['status'] {
  return ['unread', 'read', 'archived', 'deleted'].includes(value)
    ? (value as MessageRecord['status'])
    : 'unread';
}

function normalizeNoticeStatus(value: string): NoticeRecord['status'] {
  return ['draft', 'published', 'archived'].includes(value)
    ? (value as NoticeRecord['status'])
    : 'draft';
}

function normalizeTodoStatus(value: string): TodoRecord['status'] {
  return ['pending', 'assigned', 'completed', 'canceled'].includes(value)
    ? (value as TodoRecord['status'])
    : 'pending';
}

function normalizeApprovalStatus(value: string): ApprovalLiteRecord['status'] {
  return ['pending', 'approved', 'rejected', 'withdrawn'].includes(value)
    ? (value as ApprovalLiteRecord['status'])
    : 'pending';
}
