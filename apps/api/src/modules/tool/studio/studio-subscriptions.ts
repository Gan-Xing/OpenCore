import {
  parseDefinition,
  signalKinds,
  type StudioDefinition,
  type SignalKind,
  type SignalQuery,
  type StudioGrant,
  type SubscriptionPause,
  type SubscriptionView,
  type SubscriptionList,
  type SubscriptionRead,
  type SubscriptionPage,
  type SubscriptionConfirm,
} from '@opencore/contracts';
import { Prisma, type PrismaTransactionClient as Tx } from '@opencore/database';
import type { StudioModule, StudioSubscription } from '@prisma/client';
import { activePeople } from './studio-directory';
import { installed, readSignals, requireInstaller } from './studio-extensions';
import {
  assertCurrent,
  forbidden,
  invalid,
  missing,
  validateBody,
  type Actor,
} from './studio-policy';

type Member = Awaited<ReturnType<typeof activePeople>>['eligible'][number];
function allowed(person: Member, def: StudioDefinition) {
  return (
    person.subscriber &&
    (person.manager ||
      !def.readRoles.length ||
      person.roles.some((r) => def.readRoles.includes(r)))
  );
}
function key(tenantId: string, moduleId: string, userId: string) {
  return { tenantId_moduleId_userId: { tenantId, moduleId, userId } };
}
function view(row: StudioSubscription, available: boolean): SubscriptionView {
  return {
    moduleId: row.moduleId,
    userId: row.userId,
    name: row.name,
    revision: row.revision,
    events: row.events as SignalKind[],
    expiresAt: row.expiresAt.toISOString(),
    cursor: row.cursor.toString(),
    status: row.paused
      ? 'paused'
      : row.expiresAt.getTime() <= Date.now()
        ? 'expired'
        : !available
          ? 'unavailable'
          : 'active',
  };
}
export async function subscriptions(
  tx: Tx,
  u: Actor,
): Promise<SubscriptionList> {
  requireInstaller(u);
  const tenantId = u.tenantId;
  const modules = await tx.studioModule.findMany({
    where: { tenantId, extension: { not: Prisma.DbNull }, status: 'enabled' },
    select: { id: true, published: true, extension: true },
    orderBy: { code: 'asc' },
  });
  const definitions = modules.map((m) => ({
    id: m.id,
    def: parseDefinition(m.published),
    events: installed(m)?.manifest.events ?? [],
  }));
  const { eligible } = await activePeople(tx, tenantId);
  const candidates = eligible
    .filter((p) => p.subscriber)
    .map((p) => ({
      id: p.id,
      name: p.name,
      modules: definitions
        .filter((d) => d.events.length && allowed(p, d.def))
        .map((d) => d.id),
    }))
    .filter((p) => p.modules.length);
  const grants = await tx.studioSubscription.findMany({
    where: { tenantId },
    orderBy: [{ name: 'asc' }, { moduleId: 'asc' }],
  });
  const people = new Map(eligible.map((p) => [p.id, p]));
  const sources = new Map(definitions.map((d) => [d.id, d]));
  const items = grants.map((row) => {
    const p = people.get(row.userId),
      d = sources.get(row.moduleId);
    return view(
      row,
      !!p &&
        p.membershipId === row.membershipId &&
        !!d &&
        allowed(p, d.def) &&
        row.events.every((e) => d.events.includes(e as SignalKind)),
    );
  });
  return { items, candidates };
}

function validateAccount(body: SubscriptionPause) {
  if (
    typeof body.userId !== 'string' ||
    !body.userId.trim() ||
    body.userId.length > 128 ||
    body.userId.includes('\0')
  )
    invalid('Choose a company account.', '请选择企业内的对接账号。');
}
export async function grantSubscription(
  tx: Tx,
  u: Actor,
  m: StudioModule,
  body: StudioGrant,
) {
  requireInstaller(u);
  validateBody(body, ['revision', 'userId', 'name', 'events', 'expiresAt']);
  validateAccount(body);
  const ext = installed(m);
  if (!ext) return missing();
  if (
    typeof body.name !== 'string' ||
    !body.name.trim() ||
    body.name.length > 80 ||
    /[\p{Cc}\p{Cs}]/u.test(body.name)
  )
    invalid(
      'Enter the partner name (1–80 characters).',
      '请填写 1 至 80 字的对接方名称。',
    );
  if (
    !Array.isArray(body.events) ||
    !body.events.length ||
    body.events.length > signalKinds.length ||
    new Set(body.events).size !== body.events.length ||
    body.events.some((e) => !ext.manifest.events.includes(e))
  )
    invalid(
      'Select distinct events declared by the extension.',
      '请选择扩展已声明的事件，不可重复。',
    );
  const expiresAt = new Date(
    typeof body.expiresAt === 'string' ? body.expiresAt : '',
  );
  if (
    !Number.isFinite(expiresAt.getTime()) ||
    expiresAt.toISOString() !== body.expiresAt ||
    expiresAt.getTime() <= Date.now()
  )
    invalid(
      'Enter a future ISO UTC expiry time.',
      '请使用未来的 UTC 到期时间。',
    );
  const where = key(u.tenantId, m.id, body.userId);
  const previous = await tx.studioSubscription.findUnique({ where });
  assertCurrent(previous?.revision ?? 0, body.revision);
  const { eligible } = await activePeople(tx, u.tenantId, [body.userId]);
  const member = eligible.find(
    (p) => p.id === body.userId && allowed(p, parseDefinition(m.published)),
  );
  if (!member)
    invalid(
      'The local account needs module read, export and subscription permissions.',
      '本企业对接账号须有当前模块的读取、导出及事件订阅权限。',
    );
  const data = {
    membershipId: member.membershipId,
    name: body.name.trim(),
    expiresAt,
    events: body.events,
  };
  const saved = previous
    ? await tx.studioSubscription.update({
        where,
        data: {
          ...data,
          paused: false,
          revision: { increment: 1 },
          issued: previous.cursor,
        },
      })
    : await tx.studioSubscription.create({
        data: { ...where.tenantId_moduleId_userId, ...data },
      });
  return view(saved, true);
}
export async function pauseSubscription(
  tx: Tx,
  u: Actor,
  m: StudioModule,
  body: SubscriptionPause,
) {
  requireInstaller(u);
  validateBody(body, ['revision', 'userId']);
  validateAccount(body);
  const where = key(u.tenantId, m.id, body.userId);
  const grant = await tx.studioSubscription.findUnique({ where });
  if (!grant) return missing();
  assertCurrent(grant.revision, body.revision);
  return view(
    await tx.studioSubscription.update({
      where,
      data: {
        paused: true,
        revision: { increment: 1 },
        issued: grant.cursor,
      },
    }),
    false,
  );
}

// Once either this module or this account is managed, an unregistered pair
// cannot bypass its allow-list by falling back to the old cursor endpoint.
async function resolve(tx: Tx, u: Actor, m: StudioModule, legacy = false) {
  if (
    !u.permissions.includes('tool:studio:export') ||
    !u.permissions.includes('tool:studio:subscribe')
  )
    forbidden();
  const grant = await tx.studioSubscription.findUnique({
    where: key(u.tenantId, m.id, u.id),
  });
  if (!grant) {
    if (
      legacy &&
      !(await tx.studioSubscription.findFirst({
        where: {
          tenantId: u.tenantId,
          OR: [{ userId: u.id }, { moduleId: m.id }],
        },
        select: { userId: true },
      }))
    )
      return;
    return forbidden();
  }
  const events = installed(m)?.manifest.events;
  if (
    grant.paused ||
    grant.expiresAt.getTime() <= Date.now() ||
    !events ||
    !grant.events.length ||
    !grant.events.every((e) => events.includes(e as SignalKind))
  )
    forbidden();
  const member = await tx.tenantMembership.findFirst({
    where: {
      tenantId: u.tenantId,
      id: grant.membershipId,
      userId: u.id,
      status: 'active',
      user: { enabled: true },
    },
    select: { id: true },
  });
  if (!member) forbidden();
  return grant;
}
export async function legacySignals(
  tx: Tx,
  u: Actor,
  m: StudioModule,
  body: SignalQuery,
) {
  const grant = await resolve(tx, u, m, true);
  return readSignals(
    tx,
    u,
    m,
    parseDefinition(m.published),
    body,
    grant?.events,
  );
}
export async function pullSubscription(
  tx: Tx,
  u: Actor,
  m: StudioModule,
  body: SubscriptionRead,
): Promise<SubscriptionPage> {
  validateBody(body, ['limit']);
  const grant = await resolve(tx, u, m);
  if (!grant) return forbidden();
  const page = await readSignals(
    tx,
    u,
    m,
    parseDefinition(m.published),
    { after: grant.cursor.toString(), limit: body.limit },
    grant.events,
  );
  const issued = BigInt(page.cursor);
  if (issued !== grant.issued)
    await tx.studioSubscription.update({
      where: key(u.tenantId, m.id, u.id),
      data: { issued },
    });
  return { ...page, revision: grant.revision };
}
export async function confirmSubscription(
  tx: Tx,
  u: Actor,
  m: StudioModule,
  body: SubscriptionConfirm,
): Promise<SubscriptionConfirm> {
  validateBody(body, ['cursor', 'revision']);
  const grant = await resolve(tx, u, m);
  if (!grant) return forbidden();
  assertCurrent(grant.revision, body.revision);
  if (body.cursor === grant.cursor.toString())
    return { revision: grant.revision, cursor: body.cursor };
  if (body.cursor !== grant.issued.toString())
    invalid(
      'Only the last issued page can be confirmed.',
      '只能确认最近一次实际交付的整页事件。',
    );
  await tx.studioSubscription.update({
    where: key(u.tenantId, m.id, u.id),
    data: { cursor: grant.issued },
  });
  return { revision: grant.revision, cursor: body.cursor };
}
