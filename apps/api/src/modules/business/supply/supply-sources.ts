import {
  parseDefinition,
  type StudioTemplateItem,
  type SupplyChoice,
  type SupplyOptionPage,
} from '@opencore/contracts';
import { Prisma } from '@opencore/database';
import { actor, canRead, recordScope } from '../../tool/studio/studio-policy';
import {
  asDay,
  denied,
  has,
  missing,
  requireModule,
  type Session,
} from './supply-policy';

export type Options = {
  id?: string;
  match?: { contains: string; mode: 'insensitive' };
  skip: number;
  take: number;
};
export function choices(items: SupplyChoice[]): SupplyOptionPage {
  return { items: items.slice(0, 30), more: items.length > 30 };
}

// An approved third-stage template is a reference, never a substitute for
// authorization on an order. Do not project notes, phone numbers or history.
export async function approved(
  s: Session,
  kind: 'supplier' | 'purchase_request',
  o: Options,
) {
  requireModule(s, 'tool.studio');
  if (!s.permissions.includes('tool:studio:read')) denied();
  const user = actor();
  const modules = await s.tx.studioModule.findMany({
    where: {
      tenantId: s.tenantId,
      status: 'enabled',
      template: { path: ['template', 'definition', 'code'], equals: kind },
    },
    select: { id: true, published: true, template: true },
  });
  const scopes: Prisma.StudioRecordWhereInput[] = [];
  for (const mod of modules) {
    const source = mod.template as unknown as StudioTemplateItem;
    if (source.source !== 'builtin' || !mod.published) continue;
    const def = parseDefinition(mod.published);
    if (canRead(user, def)) scopes.push(recordScope(user, mod.id, def));
  }
  if (!scopes.length) return choices([]);
  const rows = await s.tx.studioRecord.findMany({
    where: {
      tenantId: s.tenantId,
      id: o.id,
      status: 'approved',
      OR: scopes,
      searchText: o.match,
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    skip: o.skip,
    take: o.take,
    select: { id: true, values: true },
  });
  return choices(
    rows.flatMap(({ id, values }): SupplyChoice[] => {
      const v = values as Record<string, unknown>;
      const code = kind === 'supplier' ? v.code : v.number;
      const name = kind === 'supplier' ? v.name : v.item;
      if (
        typeof code !== 'string' ||
        !code.trim() ||
        typeof name !== 'string' ||
        !name.trim()
      )
        return [];
      const choice = { id, label: code + ' · ' + name, code, name };
      if (kind === 'supplier')
        return [
          {
            ...choice,
            date: typeof v.expires === 'string' ? v.expires : undefined,
          },
        ];
      if (
        typeof v.amount !== 'number' ||
        typeof v.quantity !== 'number' ||
        v.amount <= 0 ||
        v.quantity <= 0
      )
        return [];
      return [
        {
          ...choice,
          amount: String(v.amount),
          quantity: String(v.quantity),
          date: typeof v.needed === 'string' ? v.needed : undefined,
        },
      ];
    }),
  );
}

export async function sourceRecord(
  s: Session,
  kind: 'supplier' | 'purchase_request',
  id: string,
) {
  const result = await approved(s, kind, { id, skip: 0, take: 1 });
  return result.items[0] ?? missing();
}

export function requiredReviewerRights(finance: boolean) {
  return [
    'business:procurement:read',
    finance ? 'business:payables:assign' : 'business:procurement:assign',
    'collaboration:approval-lite:read',
    'collaboration:approval-lite:update',
  ];
}
export async function reviewers(s: Session, finance: boolean, o: Options) {
  requireModule(s, 'collaboration.approval-lite');
  const { tenantId } = s;
  const members = await s.tx.tenantMembership.findMany({
    where: {
      tenantId,
      status: 'active',
      userId: { not: s.userId, equals: o.id },
      user: {
        enabled: true,
        ...(o.match && {
          OR: [{ username: o.match }, { displayName: o.match }],
        }),
      },
      AND: requiredReviewerRights(finance).map((code) => ({
        roles: {
          some: {
            tenantId,
            role: {
              tenantId,
              enabled: true,
              permissions: { some: { permission: { code } } },
            },
          },
        },
      })),
    },
    select: {
      user: { select: { id: true, username: true, displayName: true } },
    },
    orderBy: { userId: 'asc' },
    skip: o.skip,
    take: o.take,
  });
  return choices(
    members.map(({ user: u }) => ({
      id: u.id,
      code: u.username,
      label: u.displayName + ' (' + u.username + ')',
    })),
  );
}

export async function reviewer(s: Session, finance: boolean, userId: string) {
  const member = (await reviewers(s, finance, { id: userId, skip: 0, take: 1 }))
    .items[0];
  if (!member?.code) missing();
  return member.code;
}

export async function shortages(s: Session, o: Options) {
  if (!has(s, 'inventory', 'read') && !has(s, 'fulfillment', 'read')) denied();
  // Only the document reference and unfilled items are exposed to procurement.
  const sales = await s.tx.businessOrder.findMany({
    where: {
      tenantId: s.tenantId,
      kind: 'sale',
      status: { in: ['ordered', 'partial'] },
      id: o.id,
      number: o.match,
    },
    include: {
      lines: true,
      warehouse: { select: { name: true } },
      purchases: {
        where: {
          status: {
            in: ['pending', 'review', 'approved', 'ordered', 'partial'],
          },
        },
        select: { lines: true },
      },
    },
    orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
    skip: o.skip,
    take: o.take,
  });
  const stock = await s.tx.businessStock.findMany({
    where: {
      tenantId: s.tenantId,
      OR: sales.map((a) => ({
        warehouseId: a.warehouseId,
        productId: { in: a.lines.map((l) => l.productId) },
      })),
    },
    select: { warehouseId: true, productId: true, onHand: true },
  });
  const available = new Map(
    stock.map((b) => [b.warehouseId + ':' + b.productId, b.onHand]),
  );
  return choices(
    sales.map((row) => {
      const suggestions = row.lines.flatMap((l) => {
        let gap = l.quantity
          .minus(l.fulfilled)
          .minus(available.get(row.warehouseId + ':' + l.productId) ?? 0);
        for (const purchase of row.purchases)
          for (const pending of purchase.lines) {
            if (pending.productId === l.productId)
              gap = gap.minus(pending.quantity.minus(pending.fulfilled));
          }
        return gap.gt(0)
          ? [
              {
                productId: l.productId,
                quantity: gap.toFixed(2),
                label: l.sku + ' · ' + l.name + ' (' + l.unit + ')',
              },
            ]
          : [];
      });
      return {
        id: row.id,
        label: row.number + ' · ' + row.warehouse.name,
        date: asDay(row.dueDate),
        warehouseId: row.warehouseId,
        suggestions,
      };
    }),
  );
}
