import { disconnectSmokePrisma, getSmokePrisma } from './prisma';
import {
  assertArray,
  assertEqual,
  assertNumberAtLeast,
  assertOpenApiPath,
  assertString,
  createTypedSmokeRuntime,
} from './runtime';

const smoke = createTypedSmokeRuntime();
const { apiPrefix, baseUrl, checkDocs, clients, request, username } = smoke;
const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const runSafeId = runId.replace(/[^a-z0-9]/gi, '_').toLowerCase();
const ROOT_TENANT_ID = 'tenant_root';
const FOREIGN_TENANT_ID = `tenant_tickets_${runSafeId}`;
const MEMBER_USERNAME = `ticket_${runSafeId}`;
const FOREIGN_TICKET_ID = `ticket_foreign_${runSafeId}`;
const FOREIGN_CATEGORY_ID = `ticket_cat_foreign_${runSafeId}`;
const TICKET_SLA_JOB_CODE = 'collaboration.ticket-sla-reminders';

async function main() {
  const createdTicketIds: string[] = [];
  let token: string | undefined;
  let originalTicketSlaJob:
    | {
        cron?: string;
        enabled: boolean;
        name: string;
        payload?: Record<string, unknown>;
        queueName: string;
        retryLimit: number;
        timeoutSeconds: number;
      }
    | undefined;

  try {
    await request('/health/live', { expected: [200] });
    await request('/health/ready', { expected: [200] });

    if (checkDocs) {
      const openApi = await request(`${apiPrefix}/docs-json`, {
        expected: [200],
      });
      assertOpenApiPath(openApi, '/api/collaboration/tickets');
      assertOpenApiPath(openApi, '/api/collaboration/tickets/summary');
      assertOpenApiPath(openApi, '/api/collaboration/tickets/export');
      assertOpenApiPath(
        openApi,
        '/api/collaboration/tickets/transitions/export',
      );
      assertOpenApiPath(openApi, '/api/collaboration/tickets/sla/reminders');
      assertOpenApiPath(openApi, '/api/collaboration/tickets/batch/assign');
      assertOpenApiPath(openApi, '/api/collaboration/tickets/batch/close');
      assertOpenApiPath(openApi, '/api/collaboration/tickets/batch/archive');
      assertOpenApiPath(openApi, '/api/collaboration/tickets/{id}');
      assertOpenApiPath(openApi, '/api/collaboration/tickets/{id}/assign');
      assertOpenApiPath(openApi, '/api/collaboration/tickets/{id}/status');
      assertOpenApiPath(openApi, '/api/collaboration/tickets/{id}/close');
      assertOpenApiPath(openApi, '/api/collaboration/tickets/{id}/reopen');
      assertOpenApiPath(openApi, '/api/collaboration/tickets/{id}/comments');
      assertOpenApiPath(openApi, '/api/collaboration/tickets/{id}/attachments');
      assertOpenApiPath(openApi, '/api/collaboration/tickets/categories');
      assertOpenApiPath(openApi, '/api/collaboration/tickets/categories/{id}');
    }

    const loginResponse = await smoke.login();
    token = assertString(loginResponse.accessToken, 'login accessToken');
    await seedForeignTenantTicket();
    await assertForeignTenantTicketHidden(token);

    const categories = await clients.collaboration.listTicketCategories(token);
    assertPageContainsId(
      categories,
      'ticket_cat_support',
      'seeded ticket categories',
    );

    const seededTickets = await clients.collaboration.listTickets(token, {
      status: 'processing',
    });
    assertPageContainsId(
      seededTickets,
      'ticket_onboarding_access',
      'seeded tickets',
    );

    const seededDetail = await clients.collaboration.getTicket(
      token,
      'ticket_onboarding_access',
    );
    assertEqual(
      seededDetail.tenantId,
      ROOT_TENANT_ID,
      'seeded ticket tenant id',
    );
    assertEqual(seededDetail.status, 'processing', 'seeded ticket status');
    assertArray(seededDetail.comments, 'seeded ticket comments');
    assertArray(seededDetail.attachments, 'seeded ticket attachments');
    assertArray(seededDetail.transitions, 'seeded ticket transitions');

    const created = await clients.collaboration.createTicket(token, {
      categoryId: 'ticket_cat_support',
      createdBy: 'wrong-creator',
      description: 'Collaboration tickets smoke description.',
      dueAt: '2026-07-01T00:00:00.000Z',
      priority: 'medium',
      title: `Smoke ticket ${runId}`,
    });
    const createdTicketId = assertString(created.id, 'created ticket id');
    createdTicketIds.push(createdTicketId);
    assertEqual(created.tenantId, ROOT_TENANT_ID, 'created ticket tenant id');
    assertEqual(created.status, 'new', 'created ticket status');
    assertEqual(created.priority, 'medium', 'created ticket priority');
    assertString(created.number, 'created ticket number');
    assertPageContainsStatus(created.transitions, 'new', 'created transition');
    assertEqual(created.createdBy, username, 'authenticated creator');
    assertEqual(
      created.transitions[0]?.actor,
      username,
      'authenticated creation event',
    );
    await assertAssigneeScope(token, createdTicketId);

    const updated = await clients.collaboration.updateTicket(
      token,
      createdTicketId,
      {
        priority: 'high',
        title: `Smoke ticket updated ${runId}`,
      },
    );
    assertEqual(updated.priority, 'high', 'updated ticket priority');

    const assigned = await clients.collaboration.assignTicket(
      token,
      createdTicketId,
      {
        actor: 'wrong-actor',
        assignee: username,
        comment: 'smoke assignment',
      },
    );
    assertEqual(assigned.assignee, username, 'assigned ticket assignee');
    assertEqual(
      assigned.transitions.at(-1)?.actor,
      username,
      'authenticated assignment',
    );
    const retry = await clients.collaboration.assignTicket(
      token,
      createdTicketId,
      {
        assignee: username,
        comment: 'smoke assignment',
      },
    );
    assertEqual(
      retry.transitions.length,
      assigned.transitions.length,
      'assignment retry',
    );

    const [processing, duplicate] = await Promise.all([
      clients.collaboration.changeTicketStatus(token, createdTicketId, {
        status: 'processing',
      }),
      clients.collaboration.changeTicketStatus(token, createdTicketId, {
        actor: 'wrong-actor',
        status: 'processing',
      }),
    ]);
    assertEqual(
      duplicate.transitions.length,
      assigned.transitions.length + 1,
      'concurrent status retry',
    );
    assertEqual(
      processing.transitions.at(-1)?.actor,
      username,
      'authenticated status',
    );
    assertEqual(processing.status, 'processing', 'processing ticket status');

    await smoke.apiRequest(
      `/collaboration/tickets/${encodeURIComponent(createdTicketId)}/close`,
      {
        body: { actor: username },
        expected: [400],
        method: 'PATCH',
        token,
      },
    );

    const pending = await clients.collaboration.changeTicketStatus(
      token,
      createdTicketId,
      {
        actor: username,
        status: 'pending_confirmation',
      },
    );
    assertEqual(
      pending.status,
      'pending_confirmation',
      'pending confirmation ticket status',
    );

    const resolved = await clients.collaboration.changeTicketStatus(
      token,
      createdTicketId,
      {
        actor: username,
        status: 'resolved',
      },
    );
    assertEqual(resolved.status, 'resolved', 'resolved ticket status');
    assertString(resolved.resolvedAt, 'resolved ticket resolvedAt');

    const closed = await clients.collaboration.closeTicket(
      token,
      createdTicketId,
      {
        actor: username,
      },
    );
    assertEqual(closed.status, 'closed', 'closed ticket status');
    assertString(closed.closedAt, 'closed ticket closedAt');

    const reopened = await clients.collaboration.reopenTicket(
      token,
      createdTicketId,
      {
        actor: username,
      },
    );
    assertEqual(reopened.status, 'processing', 'reopened ticket status');

    const commented = await clients.collaboration.addTicketComment(
      token,
      createdTicketId,
      {
        author: 'wrong-author',
        body: 'Smoke ticket comment.',
      },
    );
    assertEqual(
      commented.comments.at(-1)?.author,
      username,
      'authenticated comment',
    );
    if (!commented.comments.some((comment) => comment.body.includes('Smoke'))) {
      throw new Error('Created ticket comment was not returned');
    }
    await assertTicketNotificationDelivered(created.number, 'assigned');
    await assertTicketNotificationDelivered(
      created.number,
      'status-processing',
    );
    await assertTicketNotificationDelivered(created.number, 'commented');

    await assertTicketAttachment(token, createdTicketId);

    const overdueTicket = await clients.collaboration.createTicket(token, {
      assignee: username,
      categoryId: 'ticket_cat_support',
      createdBy: username,
      description: 'Overdue collaboration ticket smoke description.',
      dueAt: '2026-06-01T00:00:00.000Z',
      priority: 'urgent',
      responseDueAt: '2026-06-01T00:00:00.000Z',
      resolutionDueAt: '2026-06-01T01:00:00.000Z',
      title: `Overdue smoke ticket ${runId}`,
    });
    createdTicketIds.push(assertString(overdueTicket.id, 'overdue ticket id'));
    assertEqual(overdueTicket.slaBreached, true, 'overdue ticket SLA marker');
    assertEqual(
      overdueTicket.responseOverdue,
      true,
      'overdue ticket response marker',
    );

    const overdueList = await clients.collaboration.listTickets(token, {
      keyword: 'Overdue smoke ticket',
      overdue: true,
    });
    assertPageContainsId(
      overdueList,
      overdueTicket.id,
      'overdue ticket filter',
    );

    const dashboard =
      await clients.collaboration.getTicketDashboardSummary(token);
    assertNumberAtLeast(dashboard.pending, 1, 'ticket dashboard pending');
    assertNumberAtLeast(dashboard.overdue, 1, 'ticket dashboard overdue');
    if (!dashboard.byAssignee.some((bucket) => bucket.key === username)) {
      throw new Error('Ticket dashboard assignee bucket is missing smoke user');
    }

    const reminders = await clients.collaboration.sendTicketSlaReminders(token);
    assertNumberAtLeast(reminders.markedOverdue, 1, 'SLA reminders marked');
    assertNumberAtLeast(reminders.notified, 1, 'SLA reminders notified');
    await assertTicketNotificationDelivered(
      overdueTicket.number,
      'sla-overdue',
    );

    const registry = await clients.operations.listJobRegistry(token);
    const ticketSlaRegistry = registry.find(
      (entry) => entry.code === TICKET_SLA_JOB_CODE,
    );
    if (!ticketSlaRegistry) {
      throw new Error('Expected scheduler registry to include ticket SLA job');
    }
    assertEqual(
      ticketSlaRegistry.handlerKey,
      'collaboration.ticketSlaReminders',
      'ticket SLA scheduler handler key',
    );
    assertEqual(
      ticketSlaRegistry.queueName,
      'collaboration',
      'ticket SLA scheduler queue',
    );

    originalTicketSlaJob = await clients.operations.getJob(
      token,
      TICKET_SLA_JOB_CODE,
    );
    const schedulerNow = createSchedulerSmokeNow();
    const schedulerCron = createCronFor(schedulerNow);
    await clients.operations.updateJob(token, TICKET_SLA_JOB_CODE, {
      cron: schedulerCron,
      enabled: true,
      name: originalTicketSlaJob.name,
      payload: { source: 'collaboration.tickets.scheduler-smoke', runId },
      queueName: 'collaboration',
      retryLimit: 1,
      timeoutSeconds: 60,
    });
    const schedulerOverdueTicket = await clients.collaboration.createTicket(
      token,
      {
        assignee: username,
        categoryId: 'ticket_cat_support',
        createdBy: username,
        description: 'Scheduler overdue collaboration ticket smoke.',
        dueAt: '2026-06-01T00:00:00.000Z',
        priority: 'urgent',
        responseDueAt: '2026-06-01T00:00:00.000Z',
        resolutionDueAt: '2026-06-01T01:00:00.000Z',
        title: `Scheduler overdue smoke ticket ${runId}`,
      },
    );
    createdTicketIds.push(
      assertString(schedulerOverdueTicket.id, 'scheduler overdue ticket id'),
    );

    const dispatch = await clients.operations.dispatchDueJobs(token, {
      actor: username,
      limit: 5,
      metadata: { source: 'collaboration.tickets.scheduler-dispatch', runId },
      now: schedulerNow.toISOString(),
      queueName: 'collaboration',
    });
    assertNumberAtLeast(
      dispatch.dispatchedCount,
      1,
      'ticket SLA scheduler dispatch count',
    );
    const queuedTicketSlaRun = dispatch.queuedRuns.find(
      (run) => run.jobCode === TICKET_SLA_JOB_CODE,
    );
    if (!queuedTicketSlaRun) {
      throw new Error('Ticket SLA scheduler run was not queued');
    }

    const worker = await clients.operations.claimQueuedJobs(token, {
      actor: username,
      limit: 5,
      metadata: { source: 'collaboration.tickets.scheduler-worker', runId },
      queueName: 'collaboration',
    });
    const workerTicketSlaRun = worker.runs.find(
      (run) => run.id === queuedTicketSlaRun.id,
    );
    if (!workerTicketSlaRun) {
      throw new Error('Ticket SLA scheduler run was not claimed');
    }
    assertEqual(
      workerTicketSlaRun.status,
      'completed',
      'ticket SLA scheduler run status',
    );
    const schedulerResult = workerTicketSlaRun.metadata?.result;
    if (!isRecord(schedulerResult)) {
      throw new Error('Ticket SLA scheduler result metadata is missing');
    }
    assertNumberAtLeast(
      Number(schedulerResult.markedOverdue ?? 0),
      1,
      'ticket SLA scheduler marked overdue',
    );
    assertNumberAtLeast(
      Number(schedulerResult.notified ?? 0),
      1,
      'ticket SLA scheduler notified count',
    );
    await assertTicketNotificationDelivered(
      schedulerOverdueTicket.number,
      'sla-overdue',
    );

    const ticketExport = await clients.collaboration.exportTickets(token, {
      keyword: 'Overdue smoke ticket',
      overdue: true,
    });
    assertEqual(
      ticketExport.contentType,
      'text/csv;charset=utf-8',
      'ticket export content type',
    );
    assertString(ticketExport.contentBase64, 'ticket export body');
    assertDecodedExportIncludes(
      ticketExport.contentBase64,
      overdueTicket.number,
      'ticket export number',
    );

    const transitionExport =
      await clients.collaboration.exportTicketTransitions(token, {
        ticketId: createdTicketId,
      });
    assertDecodedExportIncludes(
      transitionExport.contentBase64,
      createdTicketId,
      'ticket transition export ticket id',
    );

    const batchAssign = await clients.collaboration.batchAssignTickets(token, {
      actor: username,
      assignee: username,
      ids: [createdTicketId, overdueTicket.id, FOREIGN_TICKET_ID],
    });
    assertEqual(batchAssign.updated, 2, 'batch assign updated count');
    assertEqual(batchAssign.skipped, 1, 'batch assign skipped count');

    await clients.collaboration.changeTicketStatus(token, createdTicketId, {
      actor: username,
      status: 'pending_confirmation',
    });
    await clients.collaboration.changeTicketStatus(token, createdTicketId, {
      actor: username,
      status: 'resolved',
    });
    const batchClose = await clients.collaboration.batchCloseTickets(token, {
      actor: username,
      ids: [createdTicketId, FOREIGN_TICKET_ID],
    });
    assertEqual(batchClose.updated, 1, 'batch close updated count');
    assertEqual(batchClose.skipped, 1, 'batch close skipped count');

    const batchArchiveTicketA = await clients.collaboration.createTicket(
      token,
      {
        assignee: username,
        createdBy: username,
        description: 'Batch archive smoke ticket A.',
        priority: 'low',
        title: `Batch archive A ${runId}`,
      },
    );
    const batchArchiveTicketB = await clients.collaboration.createTicket(
      token,
      {
        assignee: username,
        createdBy: username,
        description: 'Batch archive smoke ticket B.',
        priority: 'low',
        title: `Batch archive B ${runId}`,
      },
    );
    createdTicketIds.push(batchArchiveTicketA.id, batchArchiveTicketB.id);
    const batchArchive = await clients.collaboration.batchArchiveTickets(
      token,
      {
        actor: username,
        ids: [
          batchArchiveTicketA.id,
          batchArchiveTicketB.id,
          FOREIGN_TICKET_ID,
        ],
      },
    );
    assertEqual(batchArchive.updated, 2, 'batch archive updated count');
    assertEqual(batchArchive.skipped, 1, 'batch archive skipped count');
    await assertForeignTenantTicketPreserved();

    await assertTicketAuditRecorded('assign');

    await clients.collaboration.archiveTicket(token, createdTicketId);
    const hiddenAfterArchive = await clients.collaboration.listTickets(token, {
      keyword: runId,
    });
    assertPageExcludesId(
      hiddenAfterArchive,
      createdTicketId,
      'archived ticket default list',
    );
    const visibleArchived = await clients.collaboration.listTickets(token, {
      includeArchived: true,
      keyword: runId,
    });
    assertPageContainsId(
      visibleArchived,
      createdTicketId,
      'archived ticket includeArchived list',
    );

    await cleanupCreatedTickets(createdTicketIds);
    createdTicketIds.length = 0;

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
                'openapi.collaboration-ticket-list-path',
                'openapi.collaboration-ticket-summary-path',
                'openapi.collaboration-ticket-export-path',
                'openapi.collaboration-ticket-transition-export-path',
                'openapi.collaboration-ticket-sla-reminder-path',
                'openapi.collaboration-ticket-batch-paths',
                'openapi.collaboration-ticket-detail-path',
                'openapi.collaboration-ticket-assign-path',
                'openapi.collaboration-ticket-status-path',
                'openapi.collaboration-ticket-close-path',
                'openapi.collaboration-ticket-reopen-path',
                'openapi.collaboration-ticket-comments-path',
                'openapi.collaboration-ticket-attachments-path',
                'openapi.collaboration-ticket-categories-path',
              ]
            : []),
          'auth.login',
          'collaboration.tickets.foreign-hidden',
          'collaboration.tickets.authenticated-identity',
          'collaboration.tickets.assignee-scope',
          'collaboration.tickets.action-retry',
          'collaboration.tickets.seeded-list-detail',
          'collaboration.tickets.create',
          'collaboration.tickets.update',
          'collaboration.tickets.assign',
          'collaboration.tickets.invalid-close-guard',
          'collaboration.tickets.status-flow',
          'collaboration.tickets.close',
          'collaboration.tickets.reopen',
          'collaboration.tickets.comment',
          'collaboration.tickets.attachment',
          'collaboration.tickets.attachment-download-retry-scope',
          'collaboration.tickets.sla-overdue-filter',
          'collaboration.tickets.sla-reminder-notification',
          'collaboration.tickets.sla-scheduler-registry',
          'collaboration.tickets.sla-scheduler-dispatch-worker',
          'collaboration.tickets.dashboard-summary',
          'collaboration.tickets.export',
          'collaboration.tickets.transition-export',
          'collaboration.tickets.batch-assign',
          'collaboration.tickets.batch-close',
          'collaboration.tickets.batch-archive',
          'collaboration.tickets.audit',
          'collaboration.tickets.archive',
        ],
      }),
    );
  } catch (error) {
    await cleanupCreatedTickets(createdTicketIds);
    throw error;
  } finally {
    if (token && originalTicketSlaJob) {
      await restoreTicketSlaSchedulerJob(token, originalTicketSlaJob).catch(
        () => undefined,
      );
    }
    await cleanupForeignTenantTicket().catch(() => undefined);
    await disconnectSmokePrisma();
  }
}

async function restoreTicketSlaSchedulerJob(
  token: string,
  job: {
    cron?: string;
    enabled: boolean;
    name: string;
    payload?: Record<string, unknown>;
    queueName: string;
    retryLimit: number;
    timeoutSeconds: number;
  },
) {
  await clients.operations.updateJob(token, TICKET_SLA_JOB_CODE, {
    cron: job.cron,
    enabled: job.enabled,
    name: job.name,
    payload: job.payload,
    queueName: job.queueName,
    retryLimit: job.retryLimit,
    timeoutSeconds: job.timeoutSeconds,
  });
}

async function cleanupCreatedTickets(ids: readonly string[]) {
  if (ids.length === 0) {
    return;
  }

  const prisma = getSmokePrisma();
  const where = { tenantId: ROOT_TENANT_ID, id: { in: [...ids] } };
  const created = await prisma.ticket.findMany({
    where,
    select: { number: true },
  });
  if (!created.length) return;
  await prisma.systemNotice.deleteMany({
    where: {
      tenantId: ROOT_TENANT_ID,
      OR: created.map(({ number }) => ({
        title: { startsWith: 'Ticket ', endsWith: `: ${number}` },
      })),
    },
  });
  await prisma.ticket.deleteMany({ where });
}

async function seedForeignTenantTicket() {
  const prisma = getSmokePrisma();

  await cleanupForeignTenantTicket();
  await prisma.tenant.upsert({
    where: { id: FOREIGN_TENANT_ID },
    update: {
      code: `ticket-${runSafeId.replaceAll('_', '-')}`,
      slug: `ticket-${runSafeId.replaceAll('_', '-')}`,
      name: 'Collaboration Ticket Smoke Foreign',
      status: 'active',
    },
    create: {
      id: FOREIGN_TENANT_ID,
      code: `ticket-${runSafeId.replaceAll('_', '-')}`,
      slug: `ticket-${runSafeId.replaceAll('_', '-')}`,
      name: 'Collaboration Ticket Smoke Foreign',
      status: 'active',
    },
  });
  await prisma.ticketCategory.create({
    data: {
      id: FOREIGN_CATEGORY_ID,
      tenantId: FOREIGN_TENANT_ID,
      code: `foreign-${runSafeId}`,
      name: 'Foreign Ticket Category',
    },
  });
  await prisma.ticket.create({
    data: {
      id: FOREIGN_TICKET_ID,
      tenantId: FOREIGN_TENANT_ID,
      number: `TCK-FOREIGN-${runSafeId}`,
      title: `Foreign smoke ticket ${runId}`,
      description: 'Foreign tenant ticket description.',
      status: 'new',
      priority: 'medium',
      categoryId: FOREIGN_CATEGORY_ID,
      createdBy: 'foreign-admin',
      assignee: 'foreign-admin',
    },
  });
  await prisma.ticketTransition.create({
    data: {
      tenantId: FOREIGN_TENANT_ID,
      ticketId: FOREIGN_TICKET_ID,
      toStatus: 'new',
      actor: 'foreign-admin',
      comment: 'created',
    },
  });
}

async function assertTicketAttachment(token: string, ticketId: string) {
  const filename = `ticket-${runSafeId}.txt`;
  const content = `Ticket attachment ${runSafeId}`;
  const file = await clients.system.uploadFileAsset(token, {
    mimeType: 'text/plain',
    originalName: filename,
    contentBase64: Buffer.from(content).toString('base64'),
    uploadedBy: username,
  });
  try {
    const body = {
      originalName: file.originalName,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      storageKey: file.storageKey,
      uploadedBy: 'wrong-uploader',
    };
    const path =
      `/collaboration/tickets/${encodeURIComponent(ticketId)}/attachments` as const;
    const foreignKey = `runtime/tenant/${FOREIGN_TENANT_ID}/file-assets/${filename}`;
    await getSmokePrisma().fileAsset.create({
      data: {
        ...body,
        tenantId: FOREIGN_TENANT_ID,
        storageKey: foreignKey,
      },
    });
    for (const invalid of [
      { ...body, storageKey: foreignKey },
      { ...body, sizeBytes: file.sizeBytes + 1 },
    ]) {
      await smoke.apiRequest(path, {
        method: 'POST',
        token,
        body: invalid,
        expected: [400],
      });
    }
    const attached = await clients.collaboration.addTicketAttachment(
      token,
      ticketId,
      body,
    );
    assertEqual(attached.attachments.length, 1, 'valid ticket attachment');
    assertEqual(
      attached.attachments[0].uploadedBy,
      username,
      'authenticated uploader',
    );
    assertEqual(attached.attachments[0].fileId, file.id, 'same-company file');
    assertEqual(
      attached.attachments[0].storageKey,
      file.storageKey,
      'stored file key',
    );
    const retried = await clients.collaboration.addTicketAttachment(
      token,
      ticketId,
      body,
    );
    assertEqual(retried.attachments.length, 1, 'ticket attachment retry');
    const downloaded = await smoke.apiRequest<string>(
      clients.system.getFileDownloadPath(file.id),
      { token },
    );
    assertEqual(downloaded, content, 'ticket attachment download');
  } finally {
    await clients.system.deleteFile(token, file.id);
  }
  const historical = await clients.collaboration.getTicket(token, ticketId);
  assertEqual(
    historical.attachments[0].fileId,
    undefined,
    'deleted file unavailable',
  );
}

async function assertAssigneeScope(token: string, ticketId: string) {
  const prisma = getSmokePrisma();
  const member = await prisma.user.create({
    data: {
      username: MEMBER_USERNAME,
      passwordHash: 'unusable',
      displayName: 'Ticket assignee scope check',
      tenantMemberships: { create: { tenantId: FOREIGN_TENANT_ID } },
    },
  });
  const path =
    `/collaboration/tickets/${encodeURIComponent(ticketId)}` as const;
  const body = { assignee: member.username };
  await smoke.apiRequest(`${path}/assign`, {
    method: 'PATCH',
    body,
    token,
    expected: [400],
  });
  await smoke.apiRequest(path, {
    method: 'PATCH',
    body,
    token,
    expected: [400],
  });
  await smoke.apiRequest('/collaboration/tickets', {
    method: 'POST',
    body: { ...body, title: 'Invalid assignee', description: runId },
    token,
    expected: [400],
  });
  const membership = await prisma.tenantMembership.create({
    data: { tenantId: ROOT_TENANT_ID, userId: member.id, status: 'suspended' },
  });
  await smoke.apiRequest(`${path}/assign`, {
    method: 'PATCH',
    body,
    token,
    expected: [400],
  });
  const untouched = await clients.collaboration.getTicket(token, ticketId);
  assertEqual(
    untouched.transitions.length,
    1,
    'rejected assignments leave history intact',
  );
  assertEqual(
    untouched.assignee,
    undefined,
    'rejected assignments leave assignee intact',
  );
  await prisma.tenantMembership.update({
    where: { id: membership.id },
    data: { status: 'active' },
  });
  const updated = await clients.collaboration.assignTicket(
    token,
    ticketId,
    body,
  );
  assertEqual(
    updated.assignee,
    member.username,
    'active local member may be assigned',
  );
  await prisma.user.update({
    where: { id: member.id },
    data: { enabled: false },
  });
  await smoke.apiRequest(`${path}/assign`, {
    method: 'PATCH',
    body,
    token,
    expected: [400],
  });
}

async function assertForeignTenantTicketHidden(rootToken: string) {
  const list = await clients.collaboration.listTickets(rootToken, {
    status: 'new',
  });
  assertPageExcludesId(list, FOREIGN_TICKET_ID, 'foreign ticket list');

  await smoke.apiRequest(
    `/collaboration/tickets/${encodeURIComponent(FOREIGN_TICKET_ID)}`,
    { expected: [404], token: rootToken },
  );
  await smoke.apiRequest(
    `/collaboration/tickets/${encodeURIComponent(FOREIGN_TICKET_ID)}/assign`,
    {
      body: { actor: username, assignee: 'admin' },
      expected: [404],
      method: 'PATCH',
      token: rootToken,
    },
  );
  await smoke.apiRequest(
    `/collaboration/tickets/${encodeURIComponent(FOREIGN_TICKET_ID)}/status`,
    {
      body: { actor: username, status: 'processing' },
      expected: [404],
      method: 'PATCH',
      token: rootToken,
    },
  );
  await smoke.apiRequest(
    `/collaboration/tickets/${encodeURIComponent(FOREIGN_TICKET_ID)}/comments`,
    {
      body: { author: username, body: 'cross tenant comment' },
      expected: [404],
      method: 'POST',
      token: rootToken,
    },
  );
  await smoke.apiRequest(
    `/collaboration/tickets/${encodeURIComponent(
      FOREIGN_TICKET_ID,
    )}/attachments`,
    {
      body: {
        mimeType: 'text/plain',
        originalName: 'foreign.txt',
        sizeBytes: 12,
        storageKey: `tenant/${FOREIGN_TENANT_ID}/tickets/foreign.txt`,
        uploadedBy: username,
      },
      expected: [404],
      method: 'POST',
      token: rootToken,
    },
  );
  await smoke.apiRequest(
    `/collaboration/tickets/${encodeURIComponent(FOREIGN_TICKET_ID)}`,
    {
      expected: [404],
      method: 'DELETE',
      token: rootToken,
    },
  );
  await assertForeignTenantTicketPreserved();
}

async function assertForeignTenantTicketPreserved() {
  const prisma = getSmokePrisma();
  const ticket = await prisma.ticket.findUnique({
    where: { id: FOREIGN_TICKET_ID },
  });
  const comments = await prisma.ticketComment.count({
    where: { ticketId: FOREIGN_TICKET_ID },
  });
  const attachments = await prisma.ticketAttachment.count({
    where: { ticketId: FOREIGN_TICKET_ID },
  });

  if (
    !ticket ||
    ticket.tenantId !== FOREIGN_TENANT_ID ||
    ticket.status !== 'new' ||
    ticket.archivedAt ||
    comments !== 0 ||
    attachments !== 0
  ) {
    throw new Error('Foreign tenant collaboration ticket was changed');
  }
}

function assertDecodedExportIncludes(
  contentBase64: string,
  expected: string,
  label: string,
) {
  const decoded = Buffer.from(contentBase64, 'base64').toString('utf8');

  if (!decoded.includes(expected)) {
    throw new Error(`${label} export must include ${expected}`);
  }
}

async function assertTicketNotificationDelivered(
  ticketNumber: string,
  action: string,
) {
  await retryUntil(
    async () =>
      (await getSmokePrisma().systemNoticeDelivery.count({
        where: {
          tenantId: ROOT_TENANT_ID,
          title: { contains: `Ticket ${action}` },
          content: { contains: ticketNumber },
        },
      })) > 0,
    `ticket notification ${action}`,
  );
}

async function assertTicketAuditRecorded(action: string) {
  await retryUntil(
    async () =>
      (await getSmokePrisma().auditLog.count({
        where: {
          tenantId: ROOT_TENANT_ID,
          action,
          resource: 'collaboration.ticket',
        },
      })) > 0,
    `ticket audit ${action}`,
  );
}

async function retryUntil(predicate: () => Promise<boolean>, label: string) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    if (await predicate()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  throw new Error(`${label} was not recorded`);
}

function createSchedulerSmokeNow(): Date {
  const offsetMinutes = 360 + Math.floor(Math.random() * 120);
  const now = new Date(Date.now() + offsetMinutes * 60 * 1000);
  now.setUTCSeconds(0, 0);

  return now;
}

function createCronFor(date: Date): string {
  return `${date.getUTCMinutes()} ${date.getUTCHours()} * * *`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

async function cleanupForeignTenantTicket() {
  const prisma = getSmokePrisma();

  await prisma.ticket.deleteMany({ where: { id: FOREIGN_TICKET_ID } });
  await prisma.ticketCategory.deleteMany({
    where: { id: FOREIGN_CATEGORY_ID },
  });
  await prisma.user.deleteMany({ where: { username: MEMBER_USERNAME } });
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

function assertPageContainsStatus(
  rows: readonly { toStatus: string }[],
  status: string,
  label: string,
) {
  if (!rows.some((row) => row.toStatus === status)) {
    throw new Error(`${label} must contain status ${status}`);
  }
}

void main();
