import type { PrismaTransactionClient } from '@opencore/database';

// Every path adding a membership takes this lock until the insert commits.
export async function tenantCapacityReached(
  tx: PrismaTransactionClient,
  tenantId: string,
  ignoredMembershipId?: string,
): Promise<number | null> {
  await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${tenantId} FOR UPDATE`;
  const tenant = await tx.tenant.findUniqueOrThrow({
    where: { id: tenantId },
    select: { accountLimit: true, plan: { select: { limits: true } } },
  });
  const limits = tenant.plan?.limits;
  const planLimit =
    limits && typeof limits === 'object' && !Array.isArray(limits)
      ? limits.accountLimit
      : null;
  const capacity =
    typeof planLimit === 'number' &&
    Number.isInteger(planLimit) &&
    planLimit >= 0
      ? Math.min(planLimit, tenant.accountLimit ?? planLimit)
      : tenant.accountLimit;
  if (capacity === null) return null;
  const count = await tx.tenantMembership.count({
    where: {
      tenantId,
      status: { not: 'left' },
      ...(ignoredMembershipId ? { id: { not: ignoredMembershipId } } : {}),
    },
  });
  return count >= capacity ? capacity : null;
}
