import { lockBusinessWrites } from '../trading-constraints';
import { Injectable } from '@nestjs/common';
import type { SupplyArea } from '@opencore/contracts';
import { getRequestContext } from '@opencore/core';
import { Prisma, PrismaService } from '@opencore/database';
import {
  conflict,
  denied,
  has,
  requireModule,
  type Session,
} from './supply-policy';

export async function withSupply<T>(
  prisma: PrismaService,
  area: SupplyArea,
  write: boolean,
  fn: (s: Session) => Promise<T>,
): Promise<T> {
  const ctx = getRequestContext();
  if (!ctx?.tenantId || !ctx.actorUserId || ctx.accessMode === 'platform-visit')
    denied();
  const tenantId = ctx.tenantId;
  const userId = ctx.actorUserId;
  try {
    return await prisma.$transaction(
      async (tx) => {
        // Shared with Studio installation / record changes and commerce edits.
        // Commands of different companies can still run concurrently.
        if (write) await lockBusinessWrites(tx, tenantId);
        const member = await tx.tenantMembership.findFirst({
          where: {
            tenantId,
            userId,
            status: 'active',
            user: { enabled: true },
            tenant: { status: 'active', plan: { enabled: true } },
          },
          select: {
            user: { select: { username: true } },
            tenant: {
              select: {
                plan: { select: { modules: { select: { moduleCode: true } } } },
              },
            },
          },
        });
        if (!member) denied();
        const s: Session = {
          tx,
          tenantId,
          userId,
          username: member.user.username,
          roles: ctx.actorRoleCodes ?? [],
          permissions: ctx.actorPermissionCodes ?? [],
          area,
          modules: new Set(
            member.tenant.plan?.modules.map((m) => m.moduleCode),
          ),
        };
        requireModule(s, 'business.supply');
        if (!has(s, area, 'read')) denied();
        return fn(s);
      },
      {
        isolationLevel: write ? 'ReadCommitted' : 'RepeatableRead',
        timeout: 30000,
      },
    );
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === 'P2002')
        conflict(
          'Duplicate code, order, source or payment reference.',
          '编码、单据、来源或付款凭证号重复。',
        );
      if (['P2025', 'P2034', 'P2003'].includes(e.code)) conflict();
    }
    throw e;
  }
}
@Injectable()
export class SupplyService {
  constructor(private readonly prisma: PrismaService) {}
  run<T>(area: SupplyArea, write: boolean, fn: (s: Session) => Promise<T>) {
    return withSupply(this.prisma, area, write, fn);
  }
}
