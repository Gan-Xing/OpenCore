// The offline kit compiles these same parsers as the server. This entry point
// deliberately has no dependency on Nest, Prisma, React or a workspace alias.
import type { StudioRecord } from '../../packages/contracts/src/studio';
import {
  signalKinds,
  type StudioSignal,
  type SignalPage,
} from '../../packages/contracts/src/studio-extension';
export type * from '../../packages/contracts/src/studio';
export * from '../../packages/contracts/src/studio-extension';
export * from '../../packages/contracts/src/studio-extension-rules';
export { workflowPath } from '../../packages/contracts/src/studio-workflow';
export {
  parsePivot,
  pivotLabel,
} from '../../packages/contracts/src/studio-pivot';
export { StudioRuleError } from '../../packages/contracts/src/studio-validation';

export type ExtensionConnection = {
  apiUrl: string;
  token: string;
  moduleId: string;
};
export type SignalHandler = (event: StudioSignal, key: string) => Promise<void>;
export type Checkpoint = (sequence: string) => Promise<void>;

function component(value: string) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(value))
    throw Error('Expected an OpenCore ID.');
  return value;
}
function cursor(value: string) {
  if (
    typeof value !== 'string' ||
    !/^(0|[1-9][0-9]{0,18})$/.test(value) ||
    BigInt(value) > 9223372036854775807n
  )
    throw Error('Expected a non-negative cursor string.');
  return value;
}

export function createExtensionReader({
  apiUrl,
  token,
  moduleId,
}: ExtensionConnection) {
  const url = new URL(apiUrl);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw Error('Use an HTTPS API root, or HTTP on loopback.');
  const path =
    url.href.replace(/\/+$/, '') +
    '/tools/studio/modules/' +
    component(moduleId);
  if (typeof token !== 'string' || !token.trim())
    throw Error('A session token is required.');
  const send = async (target: string, body?: object) => {
    const res = await fetch(path + target, {
      method: body ? 'POST' : 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
      headers: {
        Authorization: 'Bearer ' + token,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body && { body: JSON.stringify(body) }),
    });
    if (!res.ok) throw Error('OpenCore HTTP ' + res.status);
    return res.json();
  };
  async function read(recordId: string): Promise<StudioRecord> {
    const data = await send('/records/' + component(recordId));
    if (data?.id !== recordId || data.moduleId !== moduleId)
      throw Error('Unexpected OpenCore record.');
    return data;
  }
  async function page(after = '0', limit = 50): Promise<SignalPage> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100)
      throw Error('Page size must be 1–100.');
    const data = await send('/signals', { after: cursor(after), limit });
    if (
      !Array.isArray(data?.items) ||
      data.items.length > limit ||
      typeof data.more !== 'boolean' ||
      (data.more && !data.items.length)
    )
      throw Error('Unexpected event page.');
    let last = after;
    for (const item of data.items) {
      if (
        BigInt(cursor(item.sequence)) <= BigInt(last) ||
        !signalKinds.includes(item.kind) ||
        !Number.isSafeInteger(item.revision) ||
        item.revision < 1
      )
        throw Error('Unexpected event sequence or metadata.');
      component(item.recordId);
      last = item.sequence;
    }
    if (last !== data.cursor) throw Error('Inconsistent event cursor.');
    return data;
  }
  // Acknowledge each successful side effect, never the last item in a failed
  // page. Persist the idempotency key with the side effect before checkpointing.
  async function consume(
    after: string,
    handle: SignalHandler,
    checkpoint: Checkpoint,
    limit = 50,
  ) {
    const batch = await page(after, limit);
    for (const event of batch.items) {
      const sequence = event.sequence;
      await handle(event, moduleId + ':' + sequence);
      await checkpoint(sequence);
    }
    return { cursor: batch.cursor, more: batch.more };
  }
  return { read, page, consume };
}
