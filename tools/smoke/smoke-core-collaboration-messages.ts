import { createCollaborationMember } from './collaboration-member';
import {
  assertArray,
  assertEqual,
  assertNumberAtLeast,
  assertOpenApiPath,
  assertString,
  createTypedSmokeRuntime,
} from './runtime';
import { disconnectSmokePrisma, getSmokePrisma } from './prisma';

const smoke = createTypedSmokeRuntime();
const { apiPrefix, baseUrl, checkDocs, clients, request, username } = smoke;
const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const runSafeId = runId.replace(/[^a-z0-9]/gi, '_').toLowerCase();
const ROOT_TENANT_ID = 'tenant_root';
const FOREIGN_TENANT_ID = 'tenant_collaboration_message_smoke_foreign';
const FOREIGN_MESSAGE_ID = `msg_foreign_${runSafeId}`;
let token: string | undefined;
let createdMessageId: string | undefined;

async function main() {
  let cleanupMember: (() => Promise<void>) | undefined;
  try {
    await request('/health/live', { expected: [200] });
    await request('/health/ready', { expected: [200] });

    if (checkDocs) {
      const openApi = await request(`${apiPrefix}/docs-json`, {
        expected: [200],
      });
      assertOpenApiPath(openApi, '/api/collaboration/summary');
      assertOpenApiPath(openApi, '/api/collaboration/messages');
      assertOpenApiPath(openApi, '/api/collaboration/messages/{id}');
      assertOpenApiPath(openApi, '/api/collaboration/messages/{id}/read');
      assertOpenApiPath(openApi, '/api/collaboration/messages/{id}/archive');
    }

    const loginResponse = await smoke.login();
    token = assertString(loginResponse.accessToken, 'login accessToken');
    await seedForeignTenantMessage();
    await assertForeignTenantMessageHidden(token);

    const summary = await clients.collaboration.getSummary(token);
    assertNumberAtLeast(summary.messages.total, 1, 'seeded message total');
    assertNumberAtLeast(summary.messages.unread, 1, 'seeded unread messages');

    const seededMessages = await clients.collaboration.listMessages(token, {
      recipient: 'admin',
      status: 'unread',
    });
    assertPageContainsId(
      seededMessages,
      'msg_welcome_admin',
      'seeded admin unread messages',
    );

    const seededDetail = await clients.collaboration.getMessage(
      token,
      'msg_welcome_admin',
    );
    assertEqual(
      seededDetail.id,
      'msg_welcome_admin',
      'seeded message detail id',
    );
    assertEqual(
      seededDetail.tenantId,
      ROOT_TENANT_ID,
      'seeded message tenant id',
    );
    assertEqual(seededDetail.status, 'unread', 'seeded message status');

    const peer = await createCollaborationMember(smoke, token, [
      'collaboration:message:read',
      'collaboration:message:update',
      'collaboration:message:delete',
    ]);
    cleanupMember = peer.cleanup;
    await smoke.apiRequest('/collaboration/messages', {
      token,
      method: 'POST',
      expected: [400],
      body: {
        title: 'Invalid target',
        body: 'test',
        recipient: 'nonmember-' + runSafeId,
        sender: username,
      },
    });
    const created = await clients.collaboration.createMessage(token, {
      body: 'Collaboration messages smoke body.',
      businessId: runId,
      businessType: 'smoke',
      recipient: peer.username,
      sender: 'incorrect-sender',
      title: `Smoke message ${runId}`,
    });
    createdMessageId = assertString(created.id, 'created message id');
    assertEqual(created.tenantId, ROOT_TENANT_ID, 'created message tenant id');
    assertEqual(created.status, 'unread', 'created message status');
    assertEqual(created.businessId, runId, 'created message business id');

    assertEqual(created.sender, username, 'authenticated sender');
    await smoke.apiRequest(`/collaboration/messages/${createdMessageId}`, {
      token,
      expected: [404],
    });
    const filtered = await clients.collaboration.listMessages(token, {
      recipient: peer.username,
    });
    assertPageExcludesId(filtered, createdMessageId, 'peer inbox private');
    const before = await clients.collaboration.getSummary(peer.token);
    assertEqual(before.messages.unread, 1, 'new peer unread messages');
    const listedCreated = await clients.collaboration.listMessages(peer.token, {
      recipient: peer.username,
      status: 'unread',
    });
    assertPageContainsId(
      listedCreated,
      createdMessageId,
      'created unread messages',
    );

    const detail = await clients.collaboration.getMessage(
      peer.token,
      createdMessageId,
    );
    assertEqual(detail.id, createdMessageId, 'created message detail id');

    const read = await clients.collaboration.markMessageRead(
      peer.token,
      createdMessageId,
    );
    assertEqual(read.status, 'read', 'read message status');
    assertString(read.readAt, 'read message readAt');

    const repeatedRead = await clients.collaboration.markMessageRead(
      peer.token,
      createdMessageId,
    );
    assertEqual(repeatedRead.status, 'read', 'repeat read message status');
    assertString(repeatedRead.readAt, 'repeat read message readAt');
    assertEqual(repeatedRead.readAt, read.readAt, 'first receipt retained');

    const archived = await clients.collaboration.archiveMessage(
      peer.token,
      createdMessageId,
    );
    assertEqual(archived.status, 'archived', 'archived message status');
    assertString(archived.archivedAt, 'archived message archivedAt');

    const listedArchived = await clients.collaboration.listMessages(
      peer.token,
      {
        recipient: peer.username,
        status: 'archived',
      },
    );
    assertPageContainsId(listedArchived, createdMessageId, 'archived messages');

    await clients.collaboration.deleteMessage(peer.token, createdMessageId);
    await smoke.apiRequest(
      `/collaboration/messages/${encodeURIComponent(createdMessageId)}`,
      {
        expected: [404],
        token: peer.token,
      },
    );
    const postDeleteList = await clients.collaboration.listMessages(
      peer.token,
      {
        recipient: peer.username,
      },
    );
    assertPageExcludesId(
      postDeleteList,
      createdMessageId,
      'post-delete message list',
    );
    assertEqual(
      (await clients.collaboration.getSummary(peer.token)).messages.unread,
      0,
      'peer unread after read',
    );
    createdMessageId = undefined;

    console.log(
      JSON.stringify({
        status: 'pass',
        baseUrl,
        apiPrefix,
        checks: [
          'health.live',
          'health.ready',
          ...(checkDocs
            ? [
                'openapi.collaboration-summary-path',
                'openapi.collaboration-message-list-path',
                'openapi.collaboration-message-detail-path',
                'openapi.collaboration-message-read-path',
                'openapi.collaboration-message-archive-path',
              ]
            : []),
          'auth.login',
          'collaboration.messages.member-only-inbox',
          'collaboration.messages.authenticated-sender',
          'collaboration.messages.foreign-hidden',
          'collaboration.summary.seeded',
          'collaboration.messages.seeded-list-detail',
          'collaboration.messages.create',
          'collaboration.messages.list-filter',
          'collaboration.messages.detail',
          'collaboration.messages.mark-read',
          'collaboration.messages.idempotent-read',
          'collaboration.messages.archive',
          'collaboration.messages.delete',
          'collaboration.messages.deleted-hidden',
        ],
      }),
    );
  } finally {
    await cleanupMember?.();
    await cleanupCreatedMessage();
    await cleanupForeignTenantMessage().catch(() => undefined);
    await disconnectSmokePrisma().catch(() => undefined);
  }
}

async function cleanupCreatedMessage() {
  if (!token || !createdMessageId) {
    return;
  }

  await smoke.apiRequest(
    `/collaboration/messages/${encodeURIComponent(createdMessageId)}`,
    {
      expected: [200, 400, 404],
      method: 'DELETE',
      token,
    },
  );
}

async function seedForeignTenantMessage() {
  const prisma = getSmokePrisma();

  await cleanupForeignTenantMessage();
  await prisma.tenant.upsert({
    where: { id: FOREIGN_TENANT_ID },
    update: {
      code: 'collab-message-smoke-foreign',
      slug: 'collab-message-smoke-foreign',
      name: 'Collaboration Message Smoke Foreign',
      status: 'active',
    },
    create: {
      id: FOREIGN_TENANT_ID,
      code: 'collab-message-smoke-foreign',
      slug: 'collab-message-smoke-foreign',
      name: 'Collaboration Message Smoke Foreign',
      status: 'active',
    },
  });
  await prisma.collaborationMessage.create({
    data: {
      id: FOREIGN_MESSAGE_ID,
      tenantId: FOREIGN_TENANT_ID,
      title: `Foreign smoke message ${runId}`,
      body: 'Foreign tenant message body.',
      sender: 'foreign-admin',
      recipient: 'admin',
      status: 'unread',
      businessType: 'smoke',
      businessId: `foreign-${runId}`,
    },
  });
}

async function assertForeignTenantMessageHidden(rootToken: string) {
  const list = await clients.collaboration.listMessages(rootToken, {
    recipient: 'admin',
    status: 'unread',
  });
  assertPageExcludesId(list, FOREIGN_MESSAGE_ID, 'foreign message list');

  await smoke.apiRequest(
    `/collaboration/messages/${encodeURIComponent(FOREIGN_MESSAGE_ID)}`,
    { expected: [404], token: rootToken },
  );
  await smoke.apiRequest(
    `/collaboration/messages/${encodeURIComponent(FOREIGN_MESSAGE_ID)}/read`,
    { expected: [404], method: 'PATCH', token: rootToken },
  );
  await smoke.apiRequest(
    `/collaboration/messages/${encodeURIComponent(FOREIGN_MESSAGE_ID)}/archive`,
    { expected: [404], method: 'PATCH', token: rootToken },
  );
  await smoke.apiRequest(
    `/collaboration/messages/${encodeURIComponent(FOREIGN_MESSAGE_ID)}`,
    { expected: [404], method: 'DELETE', token: rootToken },
  );
  await assertForeignTenantMessagePreserved();
}

async function assertForeignTenantMessagePreserved() {
  const message = await getSmokePrisma().collaborationMessage.findUnique({
    where: { id: FOREIGN_MESSAGE_ID },
  });

  if (!message || message.tenantId !== FOREIGN_TENANT_ID) {
    throw new Error('Foreign tenant collaboration message was changed');
  }
}

async function cleanupForeignTenantMessage() {
  const prisma = getSmokePrisma();

  await prisma.collaborationMessage.deleteMany({
    where: { id: FOREIGN_MESSAGE_ID },
  });
  await prisma.tenant.deleteMany({ where: { id: FOREIGN_TENANT_ID } });
}

function assertPageContainsId(
  page: { items: readonly { id: string }[] },
  id: string,
  label: string,
) {
  assertArray(page.items, `${label} items`);
  if (!page.items.some((item) => item.id === id)) {
    throw new Error(`${label} must contain ${id}`);
  }
}

function assertPageExcludesId(
  page: { items: readonly { id: string }[] },
  id: string,
  label: string,
) {
  assertArray(page.items, `${label} items`);
  if (page.items.some((item) => item.id === id)) {
    throw new Error(`${label} must not contain ${id}`);
  }
}

main().catch((error: unknown) => {
  console.error(
    JSON.stringify({
      status: 'fail',
      baseUrl,
      apiPrefix,
      error: error instanceof Error ? error.message : String(error),
    }),
  );
  process.exitCode = 1;
});
