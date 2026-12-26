import type { PrismaService } from '@opencore/database';
import type { Prisma } from '@prisma/client';
import {
  RECEIVABLE_AGING_BUCKETS,
  type BusinessCurrencyAmountDto,
  type BusinessReceivableBalanceDto,
  type BusinessReceivableStatus,
  type ReceivableAgingBucket,
} from './commerce.dto';
import { commerceBadRequest } from './commerce.repository';

const DAY = 86_400_000;

// Deadlines are instants. A balance becomes one day overdue immediately
// after its deadline, two days after 24 hours, etc. No midnight rewrite.
function cutoffs(asOf: Date) {
  const before = (days: number) => new Date(asOf.getTime() - days * DAY);
  return { asOf, d30: before(30), d60: before(60), d90: before(90) };
}

export function receivableTiming(
  row: {
    dueAt: Date;
    status: string;
    canceledAt?: Date | null;
    amount: Prisma.Decimal;
    paidAmount: Prisma.Decimal;
  },
  asOf: Date,
) {
  const canceled = row.status === 'canceled' || !!row.canceledAt;
  const paid = row.status === 'paid' || row.paidAmount.gte(row.amount);
  const open = !paid && !canceled;
  const overdueDays =
    open && row.dueAt < asOf
      ? Math.ceil((asOf.getTime() - row.dueAt.getTime()) / DAY)
      : 0;
  const isOverdue = overdueDays > 0;
  const status: BusinessReceivableStatus = canceled
    ? 'canceled'
    : paid
      ? 'paid'
      : row.paidAmount.gt(0)
        ? 'partial'
        : isOverdue
          ? 'overdue'
          : 'pending';
  return {
    status,
    isOverdue,
    overdueDays,
    balance: open ? row.amount.minus(row.paidAmount).toFixed(2) : '0.00',
  };
}

export function receivableFilter(
  prisma: PrismaService,
  asOf: Date,
  status?: BusinessReceivableStatus,
  aging?: ReceivableAgingBucket,
): Prisma.BusinessReceivableWhereInput {
  if (aging !== undefined && !RECEIVABLE_AGING_BUCKETS.includes(aging)) {
    throw commerceBadRequest(
      'BUSINESS_COMMERCE_RECEIVABLE_STATUS_INVALID',
      'Invalid receivable aging bucket.',
      { aging },
    );
  }
  if (
    aging === undefined &&
    (!status || status === 'canceled' || status === 'paid')
  ) {
    return status ? { status } : {};
  }
  const { d30, d60, d90 } = cutoffs(asOf);
  const periods = {
    current: { gte: asOf },
    days1To30: { gte: d30, lt: asOf },
    days31To60: { gte: d60, lt: d30 },
    days61To90: { gte: d90, lt: d60 },
    over90: { lt: d90 },
  };
  // Partial payments remain partial *and* match the overdue filter.
  // Apply all conditions in the DB, before counting and paginating.
  const conditions: Prisma.BusinessReceivableWhereInput[] = [
    {
      status: { in: ['pending', 'partial', 'overdue'] },
      canceledAt: null,
      paidAmount: { lt: prisma.businessReceivable.fields.amount },
    },
  ];
  if (aging) conditions.push({ dueAt: periods[aging] });
  if (status === 'pending')
    conditions.push({ paidAmount: 0, dueAt: { gte: asOf } });
  else if (status === 'overdue') conditions.push({ dueAt: { lt: asOf } });
  else if (status === 'partial') conditions.push({ paidAmount: { gt: 0 } });
  else if (status) conditions.push({ status });
  return { AND: conditions };
}

// Preserve scalar totals for single-currency clients without inventing an
// exchange rate (or a misleading zero) when more than one currency is open.
export function singleAmount(groups: readonly BusinessCurrencyAmountDto[]) {
  return groups.length > 1 ? null : (groups[0]?.amount ?? '0.00');
}

export async function receivableBalances(
  prisma: PrismaService,
  tenantId: string,
  asOf: Date,
) {
  const { d30, d60, d90 } = cutoffs(asOf);
  // One statement, one snapshot; PostgreSQL numeric sums remain exact even
  // when an aggregate exceeds the precision of an individual money column.
  return prisma.$queryRaw<BusinessReceivableBalanceDto[]>`
    WITH open_items AS (
      SELECT currency, amount - "paidAmount" AS balance,
        CASE WHEN "dueAt" >= ${asOf} THEN 0
             WHEN "dueAt" >= ${d30} THEN 1
             WHEN "dueAt" >= ${d60} THEN 2
             WHEN "dueAt" >= ${d90} THEN 3
             ELSE 4 END AS bucket
      FROM "BusinessReceivable"
      WHERE "tenantId" = ${tenantId} AND status IN ('pending','partial','overdue')
        AND "canceledAt" IS NULL AND "paidAmount" < amount
    )
    SELECT currency, SUM(balance)::text AS amount, COUNT(*)::int AS count,
      (COUNT(*) FILTER (WHERE bucket > 0))::int AS "overdueCount",
      COALESCE(SUM(balance) FILTER (WHERE bucket > 0), 0.00)::text AS "overdueAmount",
      COALESCE(SUM(balance) FILTER (WHERE bucket = 0), 0.00)::text AS current,
      COALESCE(SUM(balance) FILTER (WHERE bucket = 1), 0.00)::text AS "days1To30",
      COALESCE(SUM(balance) FILTER (WHERE bucket = 2), 0.00)::text AS "days31To60",
      COALESCE(SUM(balance) FILTER (WHERE bucket = 3), 0.00)::text AS "days61To90",
      COALESCE(SUM(balance) FILTER (WHERE bucket = 4), 0.00)::text AS "over90"
    FROM open_items GROUP BY currency ORDER BY currency
  `;
}
