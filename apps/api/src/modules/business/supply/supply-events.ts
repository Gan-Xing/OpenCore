import { createHash, randomUUID } from 'node:crypto';
import type { SupplyAction, SupplyResult } from '@opencore/contracts';
import type { BusinessOrderEvent } from '@prisma/client';
import { conflict, invalid, missing, id, type Session } from './supply-policy';

export const documentNumber = (prefix: string) =>
  prefix +
  '-' +
  new Date().toISOString().slice(2, 10).replace(/-/g, '') +
  '-' +
  randomUUID().slice(0, 8).toUpperCase();

export async function loadOrder(
  s: Session,
  orderId: string,
  kind: 'purchase' | 'sale',
) {
  return (
    (await s.tx.businessOrder.findFirst({
      where: { tenantId: s.tenantId, id: id(orderId), kind },
      include: { lines: true },
    })) ?? missing()
  );
}
type Entry = {
  action: SupplyAction;
  number?: string;
  note?: string;
  reference?: string;
  amount?: string;
  orderId?: string;
};
type RequestProof = { commandKey: string; fingerprint: string };

export function event(s: Session, entry: Entry, proof?: RequestProof) {
  return s.tx.businessOrderEvent.create({
    data: {
      ...entry,
      ...proof,
      number: entry.number ?? documentNumber('EV'),
      tenantId: s.tenantId,
      actorId: s.userId,
      actor: s.username,
    },
  });
}

function result(entry: BusinessOrderEvent, replay: boolean): SupplyResult {
  return { id: entry.orderId ?? entry.id, number: entry.number, replay };
}

// Canonical object order allows browser and SDK retries to send the same
// payload regardless of JSON field order. Do not put raw request bodies in logs.
export function requestProof(
  userId: string,
  operation: string,
  body: { commandKey: string },
): RequestProof {
  if (
    typeof body.commandKey !== 'string' ||
    !/^[a-zA-Z0-9_-]{12,96}$/.test(body.commandKey)
  )
    invalid(
      'A unique request key is required.',
      '每次操作必须提供唯一请求标识。',
    );
  const json = JSON.stringify([userId, operation, body], (_, v: unknown) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
    return Object.fromEntries(
      Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    );
  });
  return {
    commandKey: body.commandKey,
    fingerprint: createHash('sha256').update(json).digest('hex'),
  };
}

export async function once(
  s: Session,
  operation: string,
  body: { commandKey: string },
  run: (proof: RequestProof) => Promise<BusinessOrderEvent>,
): Promise<SupplyResult> {
  const proof = requestProof(s.userId, operation, body);
  const existing = await s.tx.businessOrderEvent.findUnique({
    where: {
      tenantId_commandKey: {
        tenantId: s.tenantId,
        commandKey: proof.commandKey,
      },
    },
  });
  if (!existing) return result(await run(proof), false);
  if (
    existing.actorId !== s.userId ||
    existing.fingerprint !== proof.fingerprint
  )
    conflict(
      'This request key was used for another operation.',
      '该请求标识已用于其他操作，请刷新后重试。',
    );
  return result(existing, true);
}
