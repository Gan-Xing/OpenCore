import { purchaseApprovalType, type SupplyStage } from '@opencore/contracts';
import type { PrismaService } from '@opencore/database';
import type { BusinessOrder } from '@prisma/client';
import { createTimelineEntry } from '../../collaboration/collaboration/collaboration.repository';
import {
  conflict,
  denied,
  invalid,
  missing,
  optional,
  requireModule,
  type Session,
} from './supply-policy';
import { requiredReviewerRights, reviewer } from './supply-sources';
import { withSupply } from './supply.service';
import { event } from './supply-events';

export async function routeApproval(
  s: Session,
  order: BusinessOrder,
  stage: SupplyStage,
) {
  const finance = stage === 'review';
  const person = finance ? order.financeId : order.reviewerId;
  if (
    !person ||
    person === order.creatorId ||
    order.financeId === order.reviewerId
  )
    invalid(
      'Choose independent reviewers.',
      '申请人、主管与财务须为不同人员。',
    );
  const approver = await reviewer(s, finance, person);
  const title =
    (finance ? '采购复核' : '采购审批') +
    ' · ' +
    order.number +
    ' · ' +
    order.partner +
    ' · ¥' +
    order.amount.toFixed(2);
  await s.tx.collaborationApprovalLite.create({
    data: {
      tenantId: s.tenantId,
      title,
      requester: order.creator,
      approver,
      businessType: purchaseApprovalType,
      businessId: order.id,
      supplyOrderId: order.id,
      supplyReviewerId: person,
      supplyRequesterId: order.creatorId,
      supplyStage: stage,
      timeline: [{ ...createTimelineEntry(s.username, 'submitted') }],
    },
  });
}

export async function withdrawApproval(
  s: Session,
  order: BusinessOrder,
  note: string,
) {
  const where = {
    tenantId: s.tenantId,
    supplyOrderId: order.id,
    supplyStage: order.status,
    status: 'pending',
  };
  const row = await s.tx.collaborationApprovalLite.findFirst({ where });
  if (!row) conflict();
  const changed = await s.tx.collaborationApprovalLite.updateMany({
    where: { id: row.id, ...where },
    data: {
      status: 'withdrawn',
      decidedAt: new Date(),
      comment: note,
      timeline: [
        ...(Array.isArray(row.timeline) ? row.timeline : []),
        { ...createTimelineEntry(s.username, 'withdrawn') },
      ],
    },
  });
  if (changed.count !== 1) conflict();
}

// The approval row and order advance together. A generic approval containing a
// business id never reaches this path without the server-owned composite FK.
export function decidePurchase(
  prisma: PrismaService,
  approvalId: string,
  decision: 'approved' | 'rejected',
  comment?: string,
) {
  return withSupply(prisma, 'procurement', true, async (s) => {
    requireModule(s, 'collaboration.approval-lite');
    const approval = await s.tx.collaborationApprovalLite.findFirst({
      where: {
        tenantId: s.tenantId,
        id: approvalId,
        supplyReviewerId: s.userId,
      },
      include: { supplyOrder: true },
    });
    if (!approval?.supplyOrder) missing();
    const order = approval.supplyOrder;
    const stage = approval.supplyStage;
    if (
      approval.status !== 'pending' ||
      !['pending', 'review'].includes(order.status) ||
      order.status !== stage
    )
      conflict();
    const expected = stage === 'review' ? order.financeId : order.reviewerId;
    if (
      order.kind !== 'purchase' ||
      order.creatorId === s.userId ||
      expected !== s.userId ||
      !requiredReviewerRights(stage === 'review').every((p) =>
        s.permissions.includes(p),
      )
    )
      denied();
    const note = optional(comment, 500);
    if (!note && decision === 'rejected')
      invalid('Provide a reason for the rejection.', '请填写拒绝原因。');
    const updated = await s.tx.collaborationApprovalLite.update({
      where: {
        id: approval.id,
        tenantId: s.tenantId,
        status: 'pending',
        supplyReviewerId: s.userId,
      },
      data: {
        status: decision,
        comment: note,
        decidedAt: new Date(),
        timeline: [
          ...(Array.isArray(approval.timeline) ? approval.timeline : []),
          { ...createTimelineEntry(s.username, decision) },
        ],
      },
    });
    const next =
      decision === 'approved' && stage === 'pending' && order.financeId
        ? 'review'
        : decision;
    await s.tx.businessOrder.update({
      where: { id: order.id, tenantId: s.tenantId, revision: order.revision },
      data: { status: next, revision: { increment: 1 } },
    });
    await event(s, {
      action:
        decision === 'rejected'
          ? 'reject'
          : stage === 'review'
            ? 'review'
            : 'approve',
      orderId: order.id,
      note,
    });
    if (next === 'review') await routeApproval(s, order, 'review');
    return updated;
  });
}
