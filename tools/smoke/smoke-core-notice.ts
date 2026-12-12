#!/usr/bin/env node

import { createHmac } from 'node:crypto';
import http from 'node:http';
import { startSmokeSmtpServer } from './smtp';

import {
  HttpStatusError,
  assertArray,
  assertEqual,
  assertNumberAtLeast,
  assertString,
  createTypedSmokeRuntime,
} from './runtime';
import { disconnectSmokePrisma, getSmokePrisma } from './prisma';

const smoke = createTypedSmokeRuntime();
const { apiPrefix, baseUrl, checkDocs, login, timeoutMs, username } = smoke;
const apiRequest = smoke.apiRequest as any;
const request = smoke.request as any;

const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const fixtureUserId = `notice_target_${runId}`;
const fixtureUsername = `nt_${runId}`;
const fixtureEmail = `notice-${runId}@example.test`;
const fixtureMobile = '+12025550174';
const noticeTitles = [
  `OpenCore Smoke Notice ${runId}`,
  `OpenCore Smoke Notice Mark All ${runId}`,
];
const templateCode = `smoke.template.${runId}`;
const FOREIGN_TENANT_ID = `tenant_notice_foreign_${runId}`;
const FOREIGN_NOTICE_ID = `notice_foreign_${runId}`;
const FOREIGN_NOTICE_TITLE = `OpenCore Foreign Tenant Notice ${runId}`;
const FOREIGN_DELIVERY_ID = `notice_delivery_foreign_${runId}`;
const FOREIGN_READ_RECEIPT_ID = `notice_receipt_foreign_${runId}`;
const FOREIGN_TEMPLATE_ID = `notice_template_foreign_${runId}`;
const FOREIGN_TEMPLATE_CODE = `foreign.notice.template.${runId}`;
let token;
let smsHttpServer;
let smtpServer;
const createdNoticeIds: string[] = [];
const createdTemplateCodes: string[] = [];

async function main() {
  try {
    await request('/health/live', { expected: [200] });
    await request('/health/ready', { expected: [200] });

    if (checkDocs) {
      await request(`${apiPrefix}/docs-json`, { expected: [200] });
    }

    await request(`${apiPrefix}/core/notices/inbox`, { expected: [401] });
    await request(`${apiPrefix}/core/notices/inbox/events`, {
      expected: [401],
    });

    const loginResponse = await login();
    token = assertString(loginResponse.accessToken, 'login accessToken');
    const smokeUserId = assertString(loginResponse.user.id, 'login user id');
    const smokeDisplayName =
      typeof loginResponse.user.displayName === 'string'
        ? loginResponse.user.displayName
        : username;
    smoke.setToken(token);

    await seedForeignTenantNotice(smokeUserId, smokeDisplayName);
    await assertForeignTenantNoticeHidden(smokeUserId);
    await assertForeignTenantNoticePreserved();

    await apiRequest('/core/notices/templates/simple-list', {
      expected: [200],
    }).then((templates) => {
      assertArray(templates, 'notice template simple-list');
      assertItemsContainCode(
        templates,
        'release.window',
        'notice template simple-list',
      );
    });
    await apiRequest('/core/notices/templates/release.window/render', {
      method: 'POST',
      body: {
        templateParams: {
          owner: 'Ops',
          version: '2026.6',
          window: '02:00 UTC',
        },
      },
    }).then((preview) => {
      assertEqual(
        preview.title,
        'Release window: 2026.6',
        'seed notice template rendered title',
      );
      assertEqual(
        preview.content,
        'Version 2026.6 is scheduled for 02:00 UTC. Owner: Ops.',
        'seed notice template rendered content',
      );
    });
    await apiRequest('/core/notices/templates/release.window/render', {
      method: 'POST',
      expected: [400],
      body: {
        templateParams: {
          owner: 'Ops',
          version: '2026.6',
        },
      },
    });
    await apiRequest('/core/notices/templates/release.window/render', {
      method: 'POST',
      expected: [400],
      body: {
        templateParams: {
          extra: 'blocked',
          owner: 'Ops',
          version: '2026.6',
          window: '02:00 UTC',
        },
      },
    });
    await apiRequest('/core/notices/templates', {
      method: 'POST',
      expected: [400],
      body: {
        code: `${templateCode}.bad`,
        name: 'Invalid Notice Template Boolean',
        type: 'maintenance',
        titleTemplate: 'Invalid {{service}}',
        contentTemplate: 'Invalid {{service}}',
        enabled: 'not-boolean',
      },
    });

    const smokeTemplate = await apiRequest('/core/notices/templates', {
      method: 'POST',
      body: {
        code: templateCode,
        name: 'OpenCore Smoke Notice Template',
        type: 'maintenance',
        titleTemplate: 'Smoke maintenance {{service}}',
        contentTemplate: '{{service}} window {{time}} by {{owner}}.',
        enabled: true,
        remark: `Created by notice smoke ${runId}`,
      },
    });
    createdTemplateCodes.push(templateCode);
    assertEqual(smokeTemplate.code, templateCode, 'created template code');
    assertArrayIncludes(
      smokeTemplate.params,
      'service',
      'created template params',
    );
    assertArrayIncludes(
      smokeTemplate.params,
      'time',
      'created template params',
    );
    assertArrayIncludes(
      smokeTemplate.params,
      'owner',
      'created template params',
    );
    assertPageItemsContainCode(
      await apiRequest(
        `/core/notices/templates?type=maintenance&enabled=true&keyword=${encodeURIComponent('OpenCore Smoke')}&createdFrom=2020-01-01T00%3A00%3A00.000Z&createdTo=2100-01-01T00%3A00%3A00.000Z`,
      ),
      templateCode,
      'notice template list',
    );

    const smokeTemplatePreview = await apiRequest(
      `/core/notices/templates/${encodeURIComponent(templateCode)}/render`,
      {
        method: 'POST',
        body: {
          templateParams: {
            owner: 'Ops',
            service: 'API',
            time: '09:00 UTC',
          },
        },
      },
    );
    assertEqual(
      smokeTemplatePreview.title,
      'Smoke maintenance API',
      'created template rendered title',
    );
    assertEqual(
      smokeTemplatePreview.content,
      'API window 09:00 UTC by Ops.',
      'created template rendered content',
    );
    await apiRequest(
      `/core/notices/templates/${encodeURIComponent(templateCode)}/create-notice`,
      {
        method: 'POST',
        expected: [400],
        body: {
          audience: 'admin',
          createdBy: username,
          pinned: 'not-boolean',
          templateParams: {
            owner: 'Ops',
            service: 'API',
            time: '09:00 UTC',
          },
        },
      },
    );

    const templateNotice = await apiRequest(
      `/core/notices/templates/${encodeURIComponent(templateCode)}/create-notice`,
      {
        method: 'POST',
        body: {
          audience: 'admin',
          createdBy: username,
          pinned: true,
          templateParams: {
            owner: 'Ops',
            service: 'API',
            time: '09:00 UTC',
          },
        },
      },
    );
    createdNoticeIds.push(
      assertString(templateNotice.id, 'template notice id'),
    );
    assertEqual(
      templateNotice.title,
      'Smoke maintenance API',
      'template notice title',
    );
    assertEqual(templateNotice.status, 'draft', 'template notice status');
    assertEqual(templateNotice.pinned, true, 'template notice pinned');

    await apiRequest(
      `/core/notices/templates/${encodeURIComponent(templateCode)}/test-send`,
      {
        method: 'POST',
        expected: [404],
        body: {
          createdBy: username,
          recipientUserId: 'missing_notice_recipient',
          templateParams: {
            owner: 'Ops',
            service: 'API',
            time: '09:00 UTC',
          },
        },
      },
    );
    const templateTestSend = await apiRequest(
      `/core/notices/templates/${encodeURIComponent(templateCode)}/test-send`,
      {
        method: 'POST',
        body: {
          createdBy: username,
          recipientUserId: smokeUserId,
          templateParams: {
            owner: 'Ops',
            service: 'API',
            time: '09:00 UTC',
          },
        },
      },
    );
    createdNoticeIds.push(
      assertString(templateTestSend.notice.id, 'template test notice id'),
    );
    assertEqual(
      templateTestSend.notice.status,
      'published',
      'template test notice status',
    );
    assertEqual(
      templateTestSend.delivery.userId,
      smokeUserId,
      'template test delivery user',
    );
    assertEqual(
      templateTestSend.delivery.providerStatus,
      'sent',
      'template test delivery provider status',
    );
    assertPageItemsContainDelivery(
      await apiRequest(
        `/core/notices/deliveries?channel=in_app&providerStatus=sent&type=maintenance&noticeId=${encodeURIComponent(templateTestSend.notice.id)}&noticeTitle=${encodeURIComponent('Smoke maintenance')}&username=${encodeURIComponent(username)}&createdFrom=2020-01-01T00%3A00%3A00.000Z&createdTo=2100-01-01T00%3A00%3A00.000Z`,
      ),
      username,
      'delivered',
      false,
      'sent',
      'global template test delivery records',
    );

    // Keep every external delivery on an isolated profile. An admin broadcast
    // could include other users whose real contact details must never be used.
    const prisma = getSmokePrisma();
    await prisma.user.create({
      data: {
        id: fixtureUserId,
        username: fixtureUsername,
        displayName: 'Notice delivery test recipient',
        enabled: true,
        passwordHash: 'no-login-for-notice-smoke',
        tenantMemberships: {
          create: { tenantId: 'tenant_root', status: 'active' },
        },
      },
    });
    const { notice: targetedNotice } = await apiRequest(
      `/core/notices/templates/${encodeURIComponent(templateCode)}/test-send`,
      {
        method: 'POST',
        body: {
          createdBy: username,
          recipientUserId: fixtureUserId,
          templateParams: {
            owner: 'Ops',
            service: fixtureUsername,
            time: '09:00 UTC',
          },
        },
      },
    );
    createdNoticeIds.push(
      assertString(targetedNotice.id, 'targeted notice id'),
    );
    await apiRequest(
      `/core/notices/inbox/${encodeURIComponent(targetedNotice.id)}`,
      { expected: [404] },
    );
    await apiRequest('/core/notices/inbox/read', {
      method: 'POST',
      expected: [404],
      body: { ids: [targetedNotice.id] },
    });
    for (const channel of ['mail', 'sms']) {
      await apiRequest(
        `/core/notices/${encodeURIComponent(targetedNotice.id)}/dispatch`,
        {
          method: 'POST',
          expected: [400],
          body: { channel },
        },
      );
    }
    await prisma.user.update({
      where: { id: fixtureUserId },
      data: { email: fixtureEmail, mobile: fixtureMobile },
    });

    const disabledTemplate = await apiRequest(
      `/core/notices/templates/${encodeURIComponent(templateCode)}`,
      {
        method: 'PATCH',
        body: { enabled: false },
      },
    );
    assertEqual(disabledTemplate.enabled, false, 'disabled template state');
    await apiRequest(
      `/core/notices/templates/${encodeURIComponent(templateCode)}/render`,
      {
        method: 'POST',
        expected: [400],
        body: {
          templateParams: {
            owner: 'Ops',
            service: 'API',
            time: '09:00 UTC',
          },
        },
      },
    );
    await apiRequest(
      `/core/notices/templates/${encodeURIComponent(templateCode)}`,
      {
        method: 'DELETE',
      },
    );
    createdTemplateCodes.pop();

    await apiRequest('/core/notices/inbox?readStatus=not-boolean', {
      expected: [400],
    });
    await apiRequest('/core/notices/inbox/read', {
      method: 'POST',
      expected: [400],
      body: { ids: [] },
    });
    await apiRequest('/core/notices/inbox/read', {
      method: 'POST',
      expected: [400],
      body: { ids: ['notice_welcome', 'notice_welcome'] },
    });
    await apiRequest(
      '/core/notices/missing_notice/read-users?page=1&pageSize=10',
      {
        expected: [404],
      },
    );
    await apiRequest(
      '/core/notices/missing_notice/deliveries?page=1&pageSize=10',
      {
        expected: [404],
      },
    );

    const draftNotice = await createNotice(noticeTitles[0]);
    const publishRealtimeStream = await openSseStream(
      '/core/notices/inbox/events',
    );
    const publishRealtimeSnapshot = await publishRealtimeStream.nextEvent();
    assertEqual(
      publishRealtimeSnapshot.event,
      'snapshot',
      'notice realtime snapshot event name',
    );
    assertEqual(
      publishRealtimeSnapshot.data.type,
      'snapshot',
      'notice realtime snapshot type',
    );
    assertNumberAtLeast(
      publishRealtimeSnapshot.data.unreadCount,
      0,
      'notice realtime snapshot unread count',
    );
    assertArray(
      publishRealtimeSnapshot.data.notices,
      'notice realtime snapshot notices',
    );
    await apiRequest(
      `/core/notices/inbox/${encodeURIComponent(draftNotice.id)}`,
      {
        expected: [404],
      },
    );
    await apiRequest('/core/notices/inbox/read', {
      method: 'POST',
      expected: [404],
      body: { ids: [draftNotice.id] },
    });
    await apiRequest(
      `/core/notices/${encodeURIComponent(draftNotice.id)}/dispatch`,
      {
        method: 'POST',
        expected: [400],
      },
    );
    await apiRequest(
      `/core/notices/${encodeURIComponent(draftNotice.id)}/deliveries?readStatus=not-boolean`,
      {
        expected: [400],
      },
    );
    await apiRequest(
      `/core/notices/${encodeURIComponent(draftNotice.id)}/deliveries?channel=email`,
      {
        expected: [400],
      },
    );
    await apiRequest(
      `/core/notices/${encodeURIComponent(draftNotice.id)}/deliveries?providerStatus=unknown`,
      {
        expected: [400],
      },
    );

    const publishedNotice = await apiRequest(
      `/core/notices/${encodeURIComponent(draftNotice.id)}/publish`,
      {
        method: 'PATCH',
      },
    );
    assertEqual(publishedNotice.status, 'published', 'published notice status');
    const publishRealtimeEvent = await publishRealtimeStream.nextEvent();
    assertEqual(
      publishRealtimeEvent.event,
      'notice.published',
      'notice realtime publish event name',
    );
    assertEqual(
      publishRealtimeEvent.data.type,
      'notice.published',
      'notice realtime publish event type',
    );
    assertArrayIncludes(
      publishRealtimeEvent.data.noticeIds,
      draftNotice.id,
      'notice realtime publish event notice ids',
    );
    await publishRealtimeStream.close();
    const deliveryPage = await apiRequest(
      `/core/notices/${encodeURIComponent(draftNotice.id)}/deliveries?channel=in_app&providerStatus=pending&readStatus=false&username=${encodeURIComponent(username)}`,
    );
    assertPageItemsContainDelivery(
      deliveryPage,
      username,
      'delivered',
      false,
      'pending',
      'published notice delivery records',
    );
    const dispatchResult = await apiRequest(
      `/core/notices/${encodeURIComponent(draftNotice.id)}/dispatch`,
      {
        method: 'POST',
      },
    );
    assertEqual(dispatchResult.deliveredCount, 0, 'repeat dispatch new count');
    assertNumberAtLeast(
      dispatchResult.skippedCount,
      1,
      'repeat dispatch skipped count',
    );
    assertNumberAtLeast(
      dispatchResult.pendingCount,
      1,
      'repeat dispatch pending provider count',
    );

    const executeResult = await apiRequest(
      `/core/notices/${encodeURIComponent(draftNotice.id)}/deliveries/execute`,
      {
        method: 'POST',
      },
    );
    assertEqual(executeResult.provider, 'in_app.local', 'execute provider');
    assertNumberAtLeast(
      executeResult.attemptedCount,
      1,
      'execute attempted count',
    );
    assertNumberAtLeast(executeResult.sentCount, 1, 'execute sent count');
    assertEqual(executeResult.pendingCount, 0, 'execute pending count');

    const sentDeliveryPage = await apiRequest(
      `/core/notices/${encodeURIComponent(draftNotice.id)}/deliveries?channel=in_app&providerStatus=sent&username=${encodeURIComponent(username)}`,
    );
    assertPageItemsContainDelivery(
      sentDeliveryPage,
      username,
      'delivered',
      false,
      'sent',
      'sent notice delivery provider records',
    );
    const repeatExecuteResult = await apiRequest(
      `/core/notices/${encodeURIComponent(draftNotice.id)}/deliveries/execute`,
      {
        method: 'POST',
      },
    );
    assertEqual(
      repeatExecuteResult.attemptedCount,
      0,
      'repeat execute attempted count',
    );

    await apiRequest('/integrations/providers/mail.sandbox/disable', {
      method: 'PATCH',
    });
    const mailDispatchResult = await apiRequest(
      `/core/notices/${encodeURIComponent(targetedNotice.id)}/dispatch`,
      {
        method: 'POST',
        body: { channel: 'mail' },
      },
    );
    assertEqual(
      mailDispatchResult.totalRecipientCount,
      1,
      'private mail recipient count',
    );
    assertEqual(mailDispatchResult.channel, 'mail', 'mail dispatch channel');
    assertEqual(
      mailDispatchResult.provider,
      'mail.sandbox',
      'mail dispatch provider',
    );
    assertNumberAtLeast(
      mailDispatchResult.deliveredCount,
      1,
      'mail dispatch new count',
    );
    assertNumberAtLeast(
      mailDispatchResult.pendingCount,
      1,
      'mail dispatch pending count',
    );
    await apiRequest(
      `/core/notices/${encodeURIComponent(targetedNotice.id)}/deliveries/execute`,
      {
        method: 'POST',
        expected: [400],
        body: { channel: 'mail' },
      },
    );
    await apiRequest('/integrations/providers/mail.sandbox/enable', {
      method: 'PATCH',
    });
    // Removing an address after dispatch must block a stale queued target.
    await prisma.user.update({
      where: { id: fixtureUserId },
      data: { email: null },
    });
    await apiRequest(
      `/core/notices/${encodeURIComponent(targetedNotice.id)}/deliveries/execute`,
      { method: 'POST', expected: [400], body: { channel: 'mail' } },
    );
    await prisma.user.update({
      where: { id: fixtureUserId },
      data: { email: fixtureEmail },
    });
    const mailExecuteResult = await apiRequest(
      `/core/notices/${encodeURIComponent(targetedNotice.id)}/deliveries/execute`,
      {
        method: 'POST',
        body: { channel: 'mail' },
      },
    );
    assertEqual(
      mailExecuteResult.provider,
      'mail.sandbox',
      'mail execute provider',
    );
    assertNumberAtLeast(
      mailExecuteResult.queuedOutboxCount,
      1,
      'mail queued outbox count',
    );
    assertEqual(mailExecuteResult.sentCount, 0, 'mail execute sent count');
    assertNumberAtLeast(
      mailExecuteResult.pendingCount,
      1,
      'mail execute pending count',
    );
    const mailDeliveryPage = await apiRequest(
      `/core/notices/${encodeURIComponent(targetedNotice.id)}/deliveries?channel=mail&providerStatus=pending&username=${encodeURIComponent(fixtureUsername)}`,
    );
    const mailDelivery = assertPageItemsContainDelivery(
      mailDeliveryPage,
      fixtureUsername,
      'delivered',
      false,
      'pending',
      'mail queued notice delivery provider records',
      { channel: 'mail', provider: 'mail.sandbox' },
    );
    assertEqual(
      mailDelivery.recipient,
      fixtureEmail,
      'mail delivery recipient',
    );
    assertString(
      mailDelivery.providerMessageId,
      'mail delivery provider message id',
    );
    const mailOutboxPage = await apiRequest(
      '/integrations/mail/outbox?status=queued&providerCode=mail.sandbox',
    );
    const noticeMailOutbox = assertOutboxContainsNotice(
      mailOutboxPage,
      targetedNotice.id,
      mailDelivery.providerMessageId,
      'mail notice integration outbox',
    );
    assertEqual(
      noticeMailOutbox.subject,
      targetedNotice.title,
      'mail notice integration outbox subject',
    );
    const repeatMailExecuteResult = await apiRequest(
      `/core/notices/${encodeURIComponent(targetedNotice.id)}/deliveries/execute`,
      {
        method: 'POST',
        body: { channel: 'mail' },
      },
    );
    assertEqual(
      repeatMailExecuteResult.attemptedCount,
      0,
      'repeat mail execute attempted count',
    );
    await apiRequest(
      `/integrations/mail/outbox/${encodeURIComponent(mailDelivery.providerMessageId)}/failed`,
      {
        method: 'PATCH',
        expected: [400],
        body: { error: ' ' },
      },
    );
    const failedMailOutbox = await apiRequest(
      `/integrations/mail/outbox/${encodeURIComponent(mailDelivery.providerMessageId)}/failed`,
      {
        method: 'PATCH',
        body: { error: 'Sandbox SMTP rejected the notice' },
      },
    );
    assertEqual(failedMailOutbox.status, 'failed', 'mail outbox failed status');
    assertEqual(failedMailOutbox.retryCount, 1, 'mail outbox retry count');
    assertEqual(
      failedMailOutbox.error,
      'Sandbox SMTP rejected the notice',
      'mail outbox error',
    );
    const mailProviderDiagnostics = await apiRequest(
      '/integrations/providers/mail.sandbox/diagnostics',
    );
    assertEqual(
      mailProviderDiagnostics.provider.code,
      'mail.sandbox',
      'mail provider diagnostics provider',
    );
    assertEqual(
      mailProviderDiagnostics.channel,
      'mail',
      'mail provider diagnostics channel',
    );
    assertEqual(
      mailProviderDiagnostics.readiness,
      'blocked',
      'mail provider diagnostics readiness',
    );
    assertNumberAtLeast(
      mailProviderDiagnostics.outbox.failed,
      1,
      'mail provider diagnostics failed outbox',
    );
    assertEqual(
      mailProviderDiagnostics.outbox.lastFailure.id,
      mailDelivery.providerMessageId,
      'mail provider diagnostics last failure',
    );
    assertArrayIncludes(
      mailProviderDiagnostics.checks.map((check) => check.code),
      'outbox.failed',
      'mail provider diagnostics checks',
    );
    assertArrayIncludes(
      mailProviderDiagnostics.actions,
      'Inspect and retry failed outbox messages.',
      'mail provider diagnostics actions',
    );
    const failedMailDeliveryPage = await apiRequest(
      `/core/notices/${encodeURIComponent(targetedNotice.id)}/deliveries?channel=mail&providerStatus=failed&username=${encodeURIComponent(fixtureUsername)}`,
    );
    assertPageItemsContainDelivery(
      failedMailDeliveryPage,
      fixtureUsername,
      'delivered',
      false,
      'failed',
      'mail failed notice delivery provider records',
      { channel: 'mail', provider: 'mail.sandbox' },
    );
    const retriedMailOutbox = await apiRequest(
      `/integrations/mail/outbox/${encodeURIComponent(mailDelivery.providerMessageId)}/retry`,
      { method: 'PATCH' },
    );
    assertEqual(retriedMailOutbox.status, 'queued', 'mail outbox retry status');
    assertEqual(retriedMailOutbox.error, undefined, 'mail outbox retry error');
    const retriedMailDeliveryPage = await apiRequest(
      `/core/notices/${encodeURIComponent(targetedNotice.id)}/deliveries?channel=mail&providerStatus=pending&username=${encodeURIComponent(fixtureUsername)}`,
    );
    assertPageItemsContainDelivery(
      retriedMailDeliveryPage,
      fixtureUsername,
      'delivered',
      false,
      'pending',
      'mail retried notice delivery provider records',
      { channel: 'mail', provider: 'mail.sandbox' },
    );
    await apiRequest('/integrations/mail/outbox/callback', {
      method: 'POST',
      expected: [400],
      body: {
        providerCode: 'mail.sandbox',
        messageId: mailDelivery.providerMessageId,
        status: 'sent',
        signature: '0'.repeat(64),
      },
    });
    await apiRequest('/integrations/mail/outbox/callback', {
      method: 'POST',
      expected: [400],
      body: {
        providerCode: 'mail.sandbox',
        messageId: mailDelivery.providerMessageId,
        status: 'failed',
        error: ' ',
        signature: signOutboxCallback({
          channel: 'mail',
          providerCode: 'mail.sandbox',
          messageId: mailDelivery.providerMessageId,
          status: 'failed',
          error: '',
        }),
      },
    });
    await apiRequest('/integrations/mail/outbox/callback', {
      method: 'POST',
      expected: [400],
      body: {
        providerCode: 'sms.sandbox',
        messageId: mailDelivery.providerMessageId,
        status: 'sent',
        signature: signOutboxCallback({
          channel: 'mail',
          providerCode: 'sms.sandbox',
          messageId: mailDelivery.providerMessageId,
          status: 'sent',
        }),
      },
    });
    const callbackMailOutbox = await apiRequest(
      '/integrations/mail/outbox/callback',
      {
        method: 'POST',
        body: {
          providerCode: 'mail.sandbox',
          messageId: mailDelivery.providerMessageId,
          status: 'sent',
          signature: signOutboxCallback({
            channel: 'mail',
            providerCode: 'mail.sandbox',
            messageId: mailDelivery.providerMessageId,
            status: 'sent',
          }),
        },
      },
    );
    assertEqual(callbackMailOutbox.status, 'sent', 'mail callback sent status');
    const sentMailOutbox = await apiRequest(
      `/integrations/mail/outbox/${encodeURIComponent(mailDelivery.providerMessageId)}`,
    );
    assertEqual(sentMailOutbox.status, 'sent', 'mail outbox sent status');
    assertString(sentMailOutbox.sentAt, 'mail outbox sentAt');
    const sentMailDeliveryPage = await apiRequest(
      `/core/notices/${encodeURIComponent(targetedNotice.id)}/deliveries?channel=mail&providerStatus=sent&username=${encodeURIComponent(fixtureUsername)}`,
    );
    assertPageItemsContainDelivery(
      sentMailDeliveryPage,
      fixtureUsername,
      'delivered',
      false,
      'sent',
      'mail sent notice delivery provider records',
      { channel: 'mail', provider: 'mail.sandbox' },
    );

    smtpServer = await startSmokeSmtpServer({
      password: 'opencore-local-smtp-password',
      username: 'smtp-user',
    });
    const smtpProviderCode = 'mail.smtp.smoke';
    const smtpAttachmentBody = `SMTP smoke attachment ${runId}\n`;
    const smtpAttachmentBase64 =
      Buffer.from(smtpAttachmentBody).toString('base64');
    const startTlsProviderCode = 'mail.smtp.starttls-required.smoke';
    await upsertIntegrationProvider(startTlsProviderCode, {
      type: 'mail',
      name: 'Mail SMTP STARTTLS Policy Smoke',
      enabled: true,
      secretRef: 'secret://config/integration.mail.smtp.password.secret',
      config: {
        adapter: 'smtp',
        authMethod: 'PLAIN',
        from: 'no-reply@opencore.test',
        host: '127.0.0.1',
        port: smtpServer.port,
        tlsMode: 'starttls-required',
        timeoutMs: 5000,
        username: 'smtp-user',
      },
    });
    const startTlsCommandsBefore = countSmtpCommands(smtpServer, 'STARTTLS');
    await apiRequest(
      `/integrations/providers/${encodeURIComponent(startTlsProviderCode)}/health-check`,
      {
        method: 'POST',
      },
    ).then((provider) => {
      assertEqual(
        provider.healthStatus,
        'degraded',
        'Mail SMTP STARTTLS-required provider health',
      );
    });
    assertNumberAtLeast(
      countSmtpCommands(smtpServer, 'STARTTLS') - startTlsCommandsBefore,
      1,
      'Mail SMTP STARTTLS-required command count',
    );
    await upsertIntegrationProvider(smtpProviderCode, {
      type: 'mail',
      name: 'Mail SMTP Smoke',
      enabled: true,
      secretRef: 'secret://config/integration.mail.smtp.password.secret',
      config: {
        adapter: 'smtp',
        authMethod: 'PLAIN',
        from: 'no-reply@opencore.test',
        host: '127.0.0.1',
        port: smtpServer.port,
        tlsMode: 'plain',
        timeoutMs: 5000,
        username: 'smtp-user',
      },
    });
    const plainStartTlsCommandsBefore = countSmtpCommands(
      smtpServer,
      'STARTTLS',
    );
    await apiRequest(
      `/integrations/providers/${encodeURIComponent(smtpProviderCode)}/health-check`,
      {
        method: 'POST',
      },
    ).then((provider) => {
      assertEqual(
        provider.healthStatus,
        'healthy',
        'Mail SMTP provider health',
      );
    });
    assertEqual(
      countSmtpCommands(smtpServer, 'STARTTLS'),
      plainStartTlsCommandsBefore,
      'Mail SMTP plain provider skips STARTTLS',
    );
    const smtpOutbox = await apiRequest('/integrations/mail/outbox', {
      method: 'POST',
      body: {
        providerCode: smtpProviderCode,
        recipient: fixtureEmail,
        subject: `SMTP smoke subject ${runId}`,
        attachments: [
          {
            filename: `smtp-smoke-${runId}.txt`,
            contentType: 'text/plain',
            contentBase64: smtpAttachmentBase64,
          },
        ],
        payload: {
          body: `SMTP smoke body ${runId}`,
        },
      },
    });
    assertEqual(smtpOutbox.status, 'queued', 'Mail SMTP outbox queued status');
    assertEqual(
      smtpOutbox.subject,
      `SMTP smoke subject ${runId}`,
      'Mail SMTP outbox subject',
    );
    assertEqual(
      smtpOutbox.attachments?.[0]?.filename,
      `smtp-smoke-${runId}.txt`,
      'Mail SMTP outbox attachment filename',
    );
    assertEqual(
      smtpOutbox.attachments?.[0]?.contentType,
      'text/plain',
      'Mail SMTP outbox attachment contentType',
    );
    const smtpProcess = await apiRequest('/integrations/mail/outbox/process', {
      method: 'POST',
      body: {
        providerCode: smtpProviderCode,
        limit: 100,
      },
    });
    assertNumberAtLeast(
      smtpProcess.attemptedCount,
      1,
      'Mail SMTP process attempted count',
    );
    assertNumberAtLeast(
      smtpProcess.sentCount,
      1,
      'Mail SMTP process sent count',
    );
    assertEqual(smtpProcess.failedCount, 0, 'Mail SMTP process failed count');
    const sentSmtpOutbox = await apiRequest(
      `/integrations/mail/outbox/${encodeURIComponent(smtpOutbox.id)}`,
    );
    assertEqual(sentSmtpOutbox.status, 'sent', 'Mail SMTP outbox sent status');
    assertEqual(
      sentSmtpOutbox.subject,
      `SMTP smoke subject ${runId}`,
      'Mail SMTP sent outbox subject',
    );
    assertEqual(
      sentSmtpOutbox.attachments?.[0]?.filename,
      `smtp-smoke-${runId}.txt`,
      'Mail SMTP sent outbox attachment filename',
    );
    assertStringIncludes(
      smtpServer.messages.join('\n'),
      `SMTP smoke subject ${runId}`,
      'Mail SMTP received subject',
    );
    assertStringIncludes(
      smtpServer.messages.join('\n'),
      `SMTP smoke body ${runId}`,
      'Mail SMTP received body',
    );
    assertStringIncludes(
      smtpServer.messages.join('\n'),
      `smtp-smoke-${runId}.txt`,
      'Mail SMTP received attachment filename',
    );
    assertStringIncludes(
      smtpServer.messages.join('\n'),
      smtpAttachmentBase64,
      'Mail SMTP received attachment body',
    );
    assertEqual(
      countSmtpCommands(smtpServer, 'STARTTLS'),
      plainStartTlsCommandsBefore,
      'Mail SMTP plain delivery skips STARTTLS',
    );
    const mailTestSend = await apiRequest('/integrations/mail/test-send', {
      method: 'POST',
      body: {
        providerCode: smtpProviderCode,
        recipient: fixtureEmail,
        templateCode: 'mail.welcome',
        payload: { name: runId },
      },
    });
    assertEqual(mailTestSend.status, 'sent', 'SMTP test-send status');
    assertString(mailTestSend.message.sentAt, 'SMTP test-send timestamp');
    assertStringIncludes(
      smtpServer.messages.join('\n'),
      `Welcome ${runId}`,
      'SMTP test-send received',
    );
    await smtpServer.close();
    smtpServer = undefined;

    await apiRequest('/integrations/providers/sms.sandbox/enable', {
      method: 'PATCH',
    });
    const smsDispatchResult = await apiRequest(
      `/core/notices/${encodeURIComponent(targetedNotice.id)}/dispatch`,
      {
        method: 'POST',
        body: { channel: 'sms' },
      },
    );
    assertEqual(
      smsDispatchResult.totalRecipientCount,
      1,
      'private SMS recipient count',
    );
    assertEqual(smsDispatchResult.channel, 'sms', 'SMS dispatch channel');
    assertEqual(
      smsDispatchResult.provider,
      'sms.sandbox',
      'SMS dispatch provider',
    );
    const smsExecuteResult = await apiRequest(
      `/core/notices/${encodeURIComponent(targetedNotice.id)}/deliveries/execute`,
      {
        method: 'POST',
        body: { channel: 'sms' },
      },
    );
    assertNumberAtLeast(
      smsExecuteResult.queuedOutboxCount,
      1,
      'SMS queued outbox count',
    );
    assertEqual(smsExecuteResult.sentCount, 0, 'SMS execute sent count');
    const smsDeliveryPage = await apiRequest(
      `/core/notices/${encodeURIComponent(targetedNotice.id)}/deliveries?channel=sms&providerStatus=pending&username=${encodeURIComponent(fixtureUsername)}`,
    );
    const smsDelivery = assertPageItemsContainDelivery(
      smsDeliveryPage,
      fixtureUsername,
      'delivered',
      false,
      'pending',
      'SMS queued notice delivery provider records',
      { channel: 'sms', provider: 'sms.sandbox' },
    );
    assertString(
      smsDelivery.providerMessageId,
      'SMS delivery provider message id',
    );
    assertEqual(smsDelivery.recipient, fixtureMobile, 'SMS delivery recipient');
    const smsOutboxPage = await apiRequest(
      '/integrations/sms/outbox?status=queued&providerCode=sms.sandbox',
    );
    assertOutboxContainsNotice(
      smsOutboxPage,
      targetedNotice.id,
      smsDelivery.providerMessageId,
      'SMS notice integration outbox',
    );
    await apiRequest('/integrations/outbox/schedule/run', {
      method: 'POST',
      expected: [400],
      body: { channels: ['push'] },
    });
    await apiRequest('/integrations/outbox/schedule/run', {
      method: 'POST',
      expected: [400],
      body: { channels: ['sms'], providerCode: 'mail.sandbox' },
    });
    const failedSmsOutbox = await apiRequest(
      `/integrations/sms/outbox/${encodeURIComponent(smsDelivery.providerMessageId)}/failed`,
      {
        method: 'PATCH',
        body: { error: 'Sandbox SMS gateway throttled' },
      },
    );
    assertEqual(failedSmsOutbox.status, 'failed', 'SMS outbox failed status');
    assertEqual(failedSmsOutbox.retryCount, 1, 'SMS outbox retry count');
    const cappedSmsSchedule = await apiRequest(
      '/integrations/outbox/schedule/run',
      {
        method: 'POST',
        body: {
          channels: ['sms'],
          providerCode: 'sms.sandbox',
          maxRetryCount: 1,
        },
      },
    );
    assertEqual(
      cappedSmsSchedule.retriedCount,
      0,
      'SMS capped schedule retries',
    );
    assertEqual(
      cappedSmsSchedule.attemptedCount,
      0,
      'SMS capped schedule attempted count',
    );
    const processedSmsOutbox = await apiRequest(
      '/integrations/outbox/schedule/run',
      {
        method: 'POST',
        body: {
          channels: ['sms'],
          providerCode: 'sms.sandbox',
          retryFailed: true,
          maxRetryCount: 3,
          limit: 100,
        },
      },
    );
    assertNumberAtLeast(
      processedSmsOutbox.retriedCount,
      1,
      'SMS schedule retried count',
    );
    assertNumberAtLeast(
      processedSmsOutbox.attemptedCount,
      1,
      'SMS schedule attempted count',
    );
    assertEqual(processedSmsOutbox.sentCount, 0, 'SMS sandbox cannot deliver');
    assertEqual(
      processedSmsOutbox.failedCount,
      processedSmsOutbox.attemptedCount,
      'SMS sandbox failures',
    );
    const failedSandbox = await apiRequest(
      `/integrations/sms/outbox/${encodeURIComponent(smsDelivery.providerMessageId)}`,
    );
    assertEqual(
      failedSandbox.status,
      'failed',
      'SMS retry reports sandbox failure',
    );
    assertStringIncludes(
      failedSandbox.error,
      'Sandbox',
      'SMS retry explains missing provider',
    );
    // Exercise the explicit delivery receipt separately from the adapter result.
    await apiRequest('/integrations/sms/outbox/callback', {
      method: 'POST',
      body: {
        providerCode: 'sms.sandbox',
        messageId: smsDelivery.providerMessageId,
        status: 'sent',
        signature: signOutboxCallback({
          channel: 'sms',
          providerCode: 'sms.sandbox',
          messageId: smsDelivery.providerMessageId,
          status: 'sent',
        }),
      },
    });
    const sentSmsOutbox = await apiRequest(
      `/integrations/sms/outbox/${encodeURIComponent(smsDelivery.providerMessageId)}`,
    );
    assertEqual(sentSmsOutbox.status, 'sent', 'SMS outbox sent status');
    const sentSmsDeliveryPage = await apiRequest(
      `/core/notices/${encodeURIComponent(targetedNotice.id)}/deliveries?channel=sms&providerStatus=sent&username=${encodeURIComponent(fixtureUsername)}`,
    );
    assertPageItemsContainDelivery(
      sentSmsDeliveryPage,
      fixtureUsername,
      'delivered',
      false,
      'sent',
      'SMS sent notice delivery provider records',
      { channel: 'sms', provider: 'sms.sandbox' },
    );
    await apiRequest(
      `/integrations/sms/outbox/${encodeURIComponent(smsDelivery.providerMessageId)}/failed`,
      {
        method: 'PATCH',
        expected: [400],
        body: { error: 'too late' },
      },
    );

    const smsHttpProviderCode = 'sms.http.smoke';
    const smsHttpSecret = 'opencore-local-sms-api-key';
    smsHttpServer = await startSmokeSmsHttpServer({
      apiKey: smsHttpSecret,
    });
    const smsHttpEndpoint = `http://127.0.0.1:${smsHttpServer.port}/send`;
    const smsHttpHost = new URL(smsHttpEndpoint).host;
    await upsertIntegrationProvider(smsHttpProviderCode, {
      type: 'sms',
      name: 'SMS HTTP Smoke',
      enabled: true,
      secretRef: 'secret://config/integration.sms.http.api-key.secret',
      config: {
        adapter: 'http',
        endpoint: smsHttpEndpoint,
        allowedHosts: [smsHttpHost],
        headers: {
          'x-provider': 'opencore-smoke',
        },
        method: 'POST',
        secretInjections: [
          {
            target: 'header',
            name: 'Authorization',
            secretRef: 'secret://config/integration.sms.http.api-key.secret',
            prefix: 'Bearer ',
          },
          {
            target: 'query',
            name: 'api_key',
            secretRef: 'secret://config/integration.sms.http.api-key.secret',
          },
          {
            target: 'body',
            name: 'apiToken',
            secretRef: 'secret://config/integration.sms.http.api-key.secret',
          },
        ],
        successStatus: 202,
        timeoutMs: 5000,
      },
    });
    await apiRequest(
      `/integrations/providers/${encodeURIComponent(smsHttpProviderCode)}/health-check`,
      {
        method: 'POST',
      },
    ).then((provider) => {
      assertEqual(provider.healthStatus, 'healthy', 'SMS HTTP provider health');
    });
    const smsHttpOutbox = await apiRequest('/integrations/sms/outbox', {
      method: 'POST',
      body: {
        providerCode: smsHttpProviderCode,
        templateCode: 'sms.otp',
        recipient: fixtureMobile,
        payload: { code: '872341' },
      },
    });
    assertEqual(
      smsHttpOutbox.status,
      'queued',
      'SMS HTTP outbox queued status',
    );
    const smsHttpProcess = await apiRequest(
      '/integrations/sms/outbox/process',
      {
        method: 'POST',
        body: {
          providerCode: smsHttpProviderCode,
          limit: 100,
        },
      },
    );
    assertNumberAtLeast(
      smsHttpProcess.attemptedCount,
      1,
      'SMS HTTP process attempted count',
    );
    assertNumberAtLeast(
      smsHttpProcess.sentCount,
      1,
      'SMS HTTP process sent count',
    );
    assertEqual(smsHttpProcess.failedCount, 0, 'SMS HTTP process failed count');
    assertNumberAtLeast(
      smsHttpServer.requests.length,
      1,
      'SMS HTTP smoke receiver request count',
    );
    const smsHttpRequest = smsHttpServer.requests[0];
    assertEqual(
      smsHttpRequest.authorization,
      `Bearer ${smsHttpSecret}`,
      'SMS HTTP secret injection header',
    );
    assertEqual(
      smsHttpRequest.queryApiKey,
      smsHttpSecret,
      'SMS HTTP secret injection query',
    );
    assertEqual(
      smsHttpRequest.body?.apiToken,
      smsHttpSecret,
      'SMS HTTP secret injection body',
    );
    assertStringIncludes(
      JSON.stringify(smsHttpRequest.body),
      '872341',
      'SMS HTTP secret injection payload',
    );
    const sentSmsHttpOutbox = await apiRequest(
      `/integrations/sms/outbox/${encodeURIComponent(smsHttpOutbox.id)}`,
    );
    assertEqual(
      sentSmsHttpOutbox.status,
      'sent',
      'SMS HTTP outbox sent status',
    );
    const smsTestSend = await apiRequest('/integrations/sms/test-send', {
      method: 'POST',
      body: {
        providerCode: smsHttpProviderCode,
        recipient: fixtureMobile,
        templateCode: 'sms.otp',
        payload: { code: '357238' },
      },
    });
    assertEqual(smsTestSend.status, 'sent', 'HTTP SMS test-send status');
    assertString(smsTestSend.message.sentAt, 'HTTP SMS test-send timestamp');
    assertStringIncludes(
      JSON.stringify(smsHttpServer.requests.at(-1)?.body),
      '357238',
      'HTTP SMS test-send received',
    );
    await smsHttpServer.close();
    smsHttpServer = undefined;

    const inboxItem = await apiRequest(
      `/core/notices/inbox/${encodeURIComponent(draftNotice.id)}`,
    );
    assertEqual(inboxItem.id, draftNotice.id, 'inbox item id');
    assertEqual(inboxItem.read, false, 'new inbox item read state');
    assertEqual(inboxItem.readAt, undefined, 'new inbox item readAt');

    const unreadPage = await apiRequest(
      `/core/notices/inbox?readStatus=false&type=announcement&keyword=${encodeURIComponent(draftNotice.title)}&createdFrom=2020-01-01T00%3A00%3A00.000Z&createdTo=2100-01-01T00%3A00%3A00.000Z`,
    );
    assertPageItemsContain(unreadPage, draftNotice.id, 'unread inbox page');
    const unreadList = await apiRequest(
      '/core/notices/inbox/unread-list?limit=10',
    );
    assertArray(unreadList, 'unread notice list');
    assertItemsContain(unreadList, draftNotice.id, 'unread notice list');
    const unreadCount = await apiRequest('/core/notices/inbox/unread-count');
    assertNumberAtLeast(unreadCount.unreadCount, 1, 'unread count');

    await apiRequest('/core/notices/inbox/read', {
      method: 'POST',
      expected: [404],
      body: { ids: [draftNotice.id, `missing_${draftNotice.id}`] },
    });

    const readRealtimeStream = await openSseStream(
      '/core/notices/inbox/events',
    );
    const readRealtimeSnapshot = await readRealtimeStream.nextEvent();
    assertEqual(
      readRealtimeSnapshot.event,
      'snapshot',
      'notice realtime read snapshot event name',
    );
    assertArray(
      readRealtimeSnapshot.data.notices,
      'notice realtime read notices',
    );
    assertItemsContain(
      readRealtimeSnapshot.data.notices,
      draftNotice.id,
      'notice realtime read snapshot notices',
    );
    const readResult = await apiRequest('/core/notices/inbox/read', {
      method: 'POST',
      body: { ids: [draftNotice.id] },
    });
    assertEqual(readResult.markedReadCount, 1, 'first read mutation count');
    assertArrayIncludes(
      readResult.ids,
      draftNotice.id,
      'first read mutation id',
    );
    const readRealtimeEvent = await readRealtimeStream.nextEvent();
    assertEqual(
      readRealtimeEvent.event,
      'notice.read',
      'notice realtime read event name',
    );
    assertEqual(
      readRealtimeEvent.data.type,
      'notice.read',
      'notice realtime read event type',
    );
    assertArrayIncludes(
      readRealtimeEvent.data.noticeIds,
      draftNotice.id,
      'notice realtime read event notice ids',
    );
    await readRealtimeStream.close();

    const rereadResult = await apiRequest('/core/notices/inbox/read', {
      method: 'POST',
      body: { ids: [draftNotice.id] },
    });
    assertEqual(rereadResult.markedReadCount, 0, 'repeat read mutation count');

    const readItem = await apiRequest(
      `/core/notices/inbox/${encodeURIComponent(draftNotice.id)}`,
    );
    assertEqual(readItem.read, true, 'read inbox item state');
    assertString(readItem.readAt, 'read inbox item readAt');
    const readPage = await apiRequest(
      `/core/notices/inbox?readStatus=true&type=announcement&keyword=${encodeURIComponent(draftNotice.title)}&createdFrom=2020-01-01T00%3A00%3A00.000Z&createdTo=2100-01-01T00%3A00%3A00.000Z`,
    );
    assertPageItemsContain(readPage, draftNotice.id, 'read inbox page');
    const readDeliveryPage = await apiRequest(
      `/core/notices/${encodeURIComponent(draftNotice.id)}/deliveries?readStatus=true&username=${encodeURIComponent(username)}`,
    );
    assertPageItemsContainDelivery(
      readDeliveryPage,
      username,
      'read',
      true,
      'sent',
      'read notice delivery records',
    );
    const readUsersPage = await apiRequest(
      `/core/notices/${encodeURIComponent(draftNotice.id)}/read-users?page=1&pageSize=10`,
    );
    assertPageItemsContainUsername(
      readUsersPage,
      username,
      'notice read users page',
    );
    assertItemsExclude(
      await apiRequest('/core/notices/inbox/unread-list?limit=10'),
      draftNotice.id,
      'unread list after mark read',
    );

    const markAllNotice = await createNotice(noticeTitles[1]);
    await apiRequest(
      `/core/notices/${encodeURIComponent(markAllNotice.id)}/publish`,
      {
        method: 'PATCH',
      },
    );
    assertEqual(
      (
        await apiRequest(
          `/core/notices/inbox/${encodeURIComponent(markAllNotice.id)}`,
        )
      ).read,
      false,
      'mark-all setup read state',
    );
    const markAllResult = await apiRequest('/core/notices/inbox/read-all', {
      method: 'POST',
    });
    assertArrayIncludes(
      markAllResult.ids,
      markAllNotice.id,
      'mark-all mutation ids',
    );
    assertEqual(markAllResult.unreadCount, 0, 'mark-all unread count');

    await cleanupCreatedTemplates();
    await cleanupCreatedNotices();
    await assertForeignTenantNoticePreserved();
    await cleanupForeignTenantNotice();
    await cleanupFixtureUser();
    await disconnectSmokePrisma();

    console.log(
      JSON.stringify({
        status: 'pass',
        baseUrl,
        apiPrefix,
        checks: [
          'health.live',
          'health.ready',
          ...(checkDocs ? ['openapi.docs-json'] : []),
          'core.notice.inbox.auth-required',
          'core.notice.realtime.auth-required',
          'auth.login',
          'core.notice.foreign-hidden',
          'core.notice.private-recipient-only',
          'core.notice.real-profile-contact-required',
          'core.notice.foreign-preserved',
          'core.notice.realtime.snapshot',
          'core.notice.realtime.read-event',
          'core.notice.template.simple-list',
          'core.notice.template.render',
          'core.notice.template.missing-param-guard',
          'core.notice.template.extra-param-guard',
          'core.notice.template.enabled-deserialization-guard',
          'core.notice.template.create',
          'core.notice.template.list-filter',
          'core.notice.template.render-created',
          'core.notice.template.pinned-deserialization-guard',
          'core.notice.template.create-notice',
          'core.notice.template.test-send-recipient-guard',
          'core.notice.template.test-send',
          'core.notice.deliveries.global-records',
          'core.notice.template.update',
          'core.notice.template.disabled-render-guard',
          'core.notice.template.delete',
          'core.notice.inbox.bad-read-status-guard',
          'core.notice.inbox.empty-read-ids-guard',
          'core.notice.inbox.duplicate-read-ids-guard',
          'core.notice.read-users.missing-guard',
          'core.notice.deliveries.missing-guard',
          'core.notice.inbox.draft-hidden',
          'core.notice.inbox.mark-draft-hidden-guard',
          'core.notice.deliveries.dispatch-draft-guard',
          'core.notice.deliveries.bad-read-status-guard',
          'core.notice.deliveries.bad-channel-guard',
          'core.notice.deliveries.bad-provider-status-guard',
          'core.notice.publish',
          'core.notice.deliveries.unread-records',
          'core.notice.deliveries.dispatch-idempotent',
          'core.notice.deliveries.provider-execute',
          'core.notice.deliveries.provider-sent-records',
          'core.notice.deliveries.provider-execute-idempotent',
          'core.notice.deliveries.mail-outbox-provider',
          'core.notice.deliveries.mail-outbox-subject',
          'core.notice.deliveries.mail-provider-diagnostics',
          'core.notice.deliveries.mail-smtp-adapter',
          'core.notice.deliveries.mail-smtp-subject',
          'core.notice.deliveries.mail-smtp-attachments',
          'core.notice.deliveries.mail-smtp-starttls-policy',
          'core.notice.deliveries.outbox-failed-retry-sent-sync',
          'core.notice.deliveries.outbox-callback-signature',
          'core.notice.deliveries.outbox-schedule-retry',
          'core.notice.deliveries.sms-outbox-provider',
          'core.notice.deliveries.sms-http-adapter',
          'core.notice.deliveries.sms-http-secret-injection',
          'core.notice.inbox.unread-item',
          'core.notice.inbox.unread-page',
          'core.notice.inbox.unread-list',
          'core.notice.inbox.unread-count',
          'core.notice.inbox.missing-read-id-guard',
          'core.notice.inbox.mark-read',
          'core.notice.inbox.repeat-read-idempotent',
          'core.notice.inbox.read-page',
          'core.notice.deliveries.read-records',
          'core.notice.read-users.list',
          'core.notice.inbox.unread-list-after-read',
          'core.notice.inbox.mark-all-read',
          'core.notice.cleanup',
        ],
      }),
    );
  } catch (error) {
    await smsHttpServer?.close().catch(() => undefined);
    await smtpServer?.close().catch(() => undefined);
    await cleanupCreatedTemplates().catch(() => undefined);
    await cleanupCreatedNotices().catch(() => undefined);
    await cleanupForeignTenantNotice().catch(() => undefined);
    await cleanupFixtureUser().catch(() => undefined);
    await disconnectSmokePrisma().catch(() => undefined);
    console.error(
      JSON.stringify({
        status: 'fail',
        baseUrl,
        apiPrefix,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    process.exitCode = 1;
  }
}

void main();

async function cleanupFixtureUser() {
  await getSmokePrisma().user.deleteMany({ where: { id: fixtureUserId } });
}

async function seedForeignTenantNotice(userId, displayName) {
  await cleanupForeignTenantNotice();
  const prisma = getSmokePrisma();
  const now = new Date();

  await prisma.tenant.create({
    data: {
      id: FOREIGN_TENANT_ID,
      code: FOREIGN_TENANT_ID,
      slug: FOREIGN_TENANT_ID,
      name: 'Notice Smoke Foreign Tenant',
      status: 'active',
    },
  });
  await prisma.systemNotice.create({
    data: {
      id: FOREIGN_NOTICE_ID,
      tenantId: FOREIGN_TENANT_ID,
      title: FOREIGN_NOTICE_TITLE,
      content: 'Foreign tenant notice hidden from root smoke requests.',
      type: 'announcement',
      status: 'published',
      audience: 'admin',
      pinned: false,
      publishedAt: now,
      createdBy: username,
    },
  });
  await prisma.systemNoticeTemplate.create({
    data: {
      id: FOREIGN_TEMPLATE_ID,
      tenantId: FOREIGN_TENANT_ID,
      code: FOREIGN_TEMPLATE_CODE,
      name: 'Foreign Notice Template',
      type: 'announcement',
      titleTemplate: 'Foreign {{name}}',
      contentTemplate: 'Foreign tenant {{name}}.',
      params: ['name'],
      enabled: true,
      remark: 'Foreign tenant smoke fixture.',
    },
  });
  await prisma.systemNoticeDelivery.create({
    data: {
      id: FOREIGN_DELIVERY_ID,
      tenantId: FOREIGN_TENANT_ID,
      noticeId: FOREIGN_NOTICE_ID,
      userId,
      username,
      displayName,
      channel: 'in_app',
      status: 'delivered',
      provider: 'in_app.local',
      providerStatus: 'sent',
      attemptCount: 1,
      title: FOREIGN_NOTICE_TITLE,
      content: 'Foreign tenant notice hidden from root smoke requests.',
      type: 'announcement',
      audience: 'admin',
      deliveredAt: now,
      lastAttemptAt: now,
      sentAt: now,
    },
  });
  await prisma.systemNoticeReadReceipt.create({
    data: {
      id: FOREIGN_READ_RECEIPT_ID,
      tenantId: FOREIGN_TENANT_ID,
      noticeId: FOREIGN_NOTICE_ID,
      userId,
      readAt: now,
    },
  });
}

async function assertForeignTenantNoticeHidden(userId) {
  await apiRequest(`/core/notices/${encodeURIComponent(FOREIGN_NOTICE_ID)}`, {
    expected: [404],
  });
  await apiRequest(
    `/core/notices?keyword=${encodeURIComponent(FOREIGN_NOTICE_TITLE)}`,
  ).then((page) => {
    assertArray(page.items, 'foreign notice list items');
    assertItemsExclude(page.items, FOREIGN_NOTICE_ID, 'foreign notice list');
  });
  await apiRequest(`/core/notices/${encodeURIComponent(FOREIGN_NOTICE_ID)}`, {
    method: 'PATCH',
    expected: [404],
    body: { title: `${FOREIGN_NOTICE_TITLE} mutated` },
  });
  await apiRequest(
    `/core/notices/${encodeURIComponent(FOREIGN_NOTICE_ID)}/publish`,
    { method: 'PATCH', expected: [404] },
  );
  await apiRequest(`/core/notices/${encodeURIComponent(FOREIGN_NOTICE_ID)}`, {
    method: 'DELETE',
    expected: [404],
  });
  await apiRequest(
    `/core/notices/${encodeURIComponent(FOREIGN_NOTICE_ID)}/read-users?page=1&pageSize=10`,
    { expected: [404] },
  );
  await apiRequest(
    `/core/notices/${encodeURIComponent(FOREIGN_NOTICE_ID)}/deliveries?page=1&pageSize=10`,
    { expected: [404] },
  );
  await apiRequest(
    `/core/notices/deliveries?noticeId=${encodeURIComponent(FOREIGN_NOTICE_ID)}`,
  ).then((page) => {
    assertArray(page.items, 'foreign delivery list items');
    assertItemsExclude(
      page.items,
      FOREIGN_DELIVERY_ID,
      'foreign delivery list',
    );
  });
  await apiRequest(
    `/core/notices/inbox/${encodeURIComponent(FOREIGN_NOTICE_ID)}`,
    { expected: [404] },
  );
  await apiRequest('/core/notices/inbox/read', {
    method: 'POST',
    expected: [404],
    body: { ids: [FOREIGN_NOTICE_ID] },
  });
  await apiRequest(
    `/core/notices/templates/${encodeURIComponent(FOREIGN_TEMPLATE_CODE)}`,
    { expected: [404] },
  );
  await apiRequest(
    `/core/notices/templates/${encodeURIComponent(FOREIGN_TEMPLATE_CODE)}`,
    {
      method: 'PATCH',
      expected: [404],
      body: { name: 'Mutated Foreign Notice Template' },
    },
  );
  await apiRequest(
    `/core/notices/templates/${encodeURIComponent(FOREIGN_TEMPLATE_CODE)}`,
    { method: 'DELETE', expected: [404] },
  );
  await apiRequest(
    `/core/notices/templates/${encodeURIComponent(FOREIGN_TEMPLATE_CODE)}/render`,
    {
      method: 'POST',
      expected: [404],
      body: { templateParams: { name: username } },
    },
  );
  await apiRequest(
    `/core/notices/templates?keyword=${encodeURIComponent(FOREIGN_TEMPLATE_CODE)}`,
  ).then((page) => {
    assertArray(page.items, 'foreign template list items');
    if (page.items.some((item) => item?.code === FOREIGN_TEMPLATE_CODE)) {
      throw new Error('foreign template list must not include foreign code');
    }
  });

  assertString(userId, 'foreign tenant smoke user id');
}

async function assertForeignTenantNoticePreserved() {
  const prisma = getSmokePrisma();
  const notice = await prisma.systemNotice.findUnique({
    where: { id: FOREIGN_NOTICE_ID },
    select: { status: true, tenantId: true, title: true },
  });
  assertEqual(notice?.tenantId, FOREIGN_TENANT_ID, 'foreign notice tenant');
  assertEqual(notice?.title, FOREIGN_NOTICE_TITLE, 'foreign notice title');
  assertEqual(notice?.status, 'published', 'foreign notice status');

  const delivery = await prisma.systemNoticeDelivery.findUnique({
    where: { id: FOREIGN_DELIVERY_ID },
    select: { status: true, tenantId: true, readAt: true },
  });
  assertEqual(delivery?.tenantId, FOREIGN_TENANT_ID, 'foreign delivery tenant');
  assertEqual(delivery?.status, 'delivered', 'foreign delivery status');
  assertEqual(delivery?.readAt, null, 'foreign delivery readAt preserved');

  const receipt = await prisma.systemNoticeReadReceipt.findUnique({
    where: { id: FOREIGN_READ_RECEIPT_ID },
    select: { tenantId: true },
  });
  assertEqual(receipt?.tenantId, FOREIGN_TENANT_ID, 'foreign receipt tenant');

  const template = await prisma.systemNoticeTemplate.findUnique({
    where: { id: FOREIGN_TEMPLATE_ID },
    select: { name: true, tenantId: true },
  });
  assertEqual(template?.tenantId, FOREIGN_TENANT_ID, 'foreign template tenant');
  assertEqual(
    template?.name,
    'Foreign Notice Template',
    'foreign template name',
  );
}

async function cleanupForeignTenantNotice() {
  const prisma = getSmokePrisma();
  await prisma.systemNoticeReadReceipt.deleteMany({
    where: { tenantId: FOREIGN_TENANT_ID },
  });
  await prisma.systemNoticeDelivery.deleteMany({
    where: { tenantId: FOREIGN_TENANT_ID },
  });
  await prisma.systemNoticeTemplate.deleteMany({
    where: { tenantId: FOREIGN_TENANT_ID },
  });
  await prisma.systemNotice.deleteMany({
    where: { tenantId: FOREIGN_TENANT_ID },
  });
  await prisma.tenant.deleteMany({
    where: { id: FOREIGN_TENANT_ID },
  });
}

async function createNotice(title) {
  const notice = await apiRequest('/core/notices', {
    method: 'POST',
    body: {
      title,
      content: `Smoke notice content for ${runId}`,
      type: 'announcement',
      audience: 'admin',
      createdBy: username,
    },
  });
  createdNoticeIds.push(assertString(notice.id, 'created notice id'));
  assertEqual(notice.status, 'draft', 'created notice status');
  return notice;
}

async function cleanupCreatedNotices() {
  while (createdNoticeIds.length > 0) {
    const id = createdNoticeIds.pop();
    if (!id) {
      continue;
    }
    await apiRequest(`/core/notices/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      expected: [200, 404],
    }).catch(() => undefined);
  }
}

async function cleanupCreatedTemplates() {
  while (createdTemplateCodes.length > 0) {
    const code = createdTemplateCodes.pop();
    if (!code) {
      continue;
    }
    await apiRequest(`/core/notices/templates/${encodeURIComponent(code)}`, {
      method: 'DELETE',
      expected: [200, 404],
    }).catch(() => undefined);
  }
}

async function upsertIntegrationProvider(code, body) {
  try {
    await apiRequest(`/integrations/providers/${encodeURIComponent(code)}`);
    return apiRequest(`/integrations/providers/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      body: {
        name: body.name,
        enabled: body.enabled,
        secretRef: body.secretRef,
        config: body.config,
      },
    });
  } catch (error) {
    if (error instanceof HttpStatusError && error.status === 404) {
      return apiRequest('/integrations/providers', {
        method: 'POST',
        body: {
          code,
          ...body,
        },
      });
    }

    throw error;
  }
}

async function startSmokeSmsHttpServer({ apiKey }: any) {
  const requests: any[] = [];
  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://127.0.0.1');
      if (request.method !== 'POST' || url.pathname !== '/send') {
        response.writeHead(404);
        response.end('not found');
        return;
      }

      const rawBody = await readHttpRequestBody(request);
      let body: any = {};
      try {
        body = rawBody ? JSON.parse(rawBody) : {};
      } catch {
        response.writeHead(400);
        response.end('invalid json');
        return;
      }

      const received = {
        authorization: request.headers.authorization,
        body,
        queryApiKey: url.searchParams.get('api_key'),
      };
      requests.push(received);

      if (
        received.authorization !== `Bearer ${apiKey}` ||
        received.queryApiKey !== apiKey ||
        received.body?.apiToken !== apiKey
      ) {
        response.writeHead(401);
        response.end('missing secret injection');
        return;
      }

      response.writeHead(202, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ queued: true }));
    } catch (error) {
      response.writeHead(500);
      response.end(error instanceof Error ? error.message : String(error));
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen({ host: '127.0.0.1', port: 0 }, () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Smoke SMS HTTP server address is unavailable');
  }

  return {
    requests,
    port: address.port,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

function readHttpRequestBody(request: http.IncomingMessage) {
  return new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    request.on('error', reject);
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });
}

function countSmtpCommands(server, command) {
  return server.commands.filter((item) => item === command.toUpperCase())
    .length;
}

async function openSseStream(path) {
  const controller = new AbortController();
  const response = await fetch(`${baseUrl}${apiPrefix}${path}`, {
    headers: { authorization: `Bearer ${token}` },
    signal: controller.signal,
  });

  if (response.status !== 200) {
    controller.abort();
    throw new Error(`GET ${path} SSE returned ${response.status}`);
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('text/event-stream')) {
    controller.abort();
    throw new Error(`GET ${path} did not return text/event-stream`);
  }

  if (!response.body) {
    controller.abort();
    throw new Error(`GET ${path} SSE response body is unavailable`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  return {
    async close() {
      controller.abort();
      await reader.cancel().catch(() => undefined);
    },
    async nextEvent() {
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      try {
        while (true) {
          const parsed = readSseEventFromBuffer(buffer);
          if (parsed) {
            buffer = parsed.remaining;
            return parsed.event;
          }

          const { done, value } = await reader.read();
          if (done) {
            throw new Error(`GET ${path} SSE closed before next event`);
          }
          buffer += decoder.decode(value, { stream: true });
        }
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}

function readSseEventFromBuffer(buffer) {
  const boundary = buffer.indexOf('\n\n');
  if (boundary === -1) {
    return undefined;
  }

  const rawEvent = buffer.slice(0, boundary);
  const remaining = buffer.slice(boundary + 2);
  const event = parseSseEvent(rawEvent);

  if (!event) {
    return readSseEventFromBuffer(remaining);
  }

  return { event, remaining };
}

function parseSseEvent(rawEvent) {
  const lines = rawEvent.split(/\r?\n/);
  const eventName =
    lines
      .find((line) => line.startsWith('event:'))
      ?.slice('event:'.length)
      .trim() ?? 'message';
  const data = lines
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice('data:'.length).trimStart())
    .join('\n');

  if (!data) {
    return undefined;
  }

  return {
    event: eventName,
    data: JSON.parse(data),
  };
}

function assertPageItemsContain(page, id, label) {
  assertArray(page.items, `${label} items`);
  assertItemsContain(page.items, id, label);
}

function assertPageItemsContainCode(page, code, label) {
  assertArray(page.items, `${label} items`);
  assertItemsContainCode(page.items, code, label);
}

function assertPageItemsContainUsername(page, username, label) {
  assertArray(page.items, `${label} items`);
  const item = page.items.find((candidate) => candidate?.username === username);

  if (!item) {
    throw new Error(`${label} must include username ${username}`);
  }

  assertString(item.readAt, `${label} readAt`);
}

function assertPageItemsContainDelivery(
  page,
  username,
  status,
  expectReadAt,
  providerStatus,
  label,
  expected = { channel: 'in_app', provider: 'in_app.local' },
) {
  assertArray(page.items, `${label} items`);
  const item = page.items.find((candidate) => candidate?.username === username);

  if (!item) {
    throw new Error(`${label} must include username ${username}`);
  }

  assertEqual(item.channel, expected.channel, `${label} channel`);
  assertEqual(item.status, status, `${label} status`);
  assertEqual(item.provider, expected.provider, `${label} provider`);
  assertEqual(item.providerStatus, providerStatus, `${label} provider status`);
  assertString(item.deliveredAt, `${label} deliveredAt`);

  if (providerStatus === 'sent') {
    assertNumberAtLeast(item.attemptCount, 1, `${label} attempt count`);
    assertString(item.lastAttemptAt, `${label} lastAttemptAt`);
    assertString(item.sentAt, `${label} sentAt`);
    assertEqual(item.lastError, undefined, `${label} lastError`);
  } else if (providerStatus === 'failed') {
    assertNumberAtLeast(item.attemptCount, 1, `${label} attempt count`);
    assertString(item.lastAttemptAt, `${label} lastAttemptAt`);
    assertString(item.lastError, `${label} lastError`);
  } else {
    assertEqual(item.sentAt, undefined, `${label} sentAt`);
    assertEqual(item.lastError, undefined, `${label} lastError`);
  }

  if (expectReadAt) {
    assertString(item.readAt, `${label} readAt`);
  } else if (item.readAt !== undefined) {
    throw new Error(`${label} readAt must be empty before read`);
  }

  return item;
}

function assertOutboxContainsNotice(page, noticeId, providerMessageId, label) {
  assertArray(page.items, `${label} items`);
  const item = page.items.find(
    (candidate) =>
      candidate?.id === providerMessageId &&
      candidate?.payload?.noticeId === noticeId,
  );

  if (!item) {
    throw new Error(
      `${label} must include provider message ${providerMessageId} for notice ${noticeId}`,
    );
  }

  assertEqual(item.status, 'queued', `${label} status`);
  assertString(item.preview, `${label} preview`);
  return item;
}

function signOutboxCallback(input) {
  const signingKey =
    input.providerCode === 'sms.sandbox'
      ? 'secret://integration/sms/sandbox'
      : 'secret://integration/mail/sandbox';
  return createHmac('sha256', signingKey)
    .update(
      [
        input.channel,
        input.providerCode,
        input.messageId,
        input.status,
        input.error ?? '',
      ].join('\n'),
    )
    .digest('hex');
}

function assertItemsContain(items, id, label) {
  if (!items.some((item) => item?.id === id)) {
    throw new Error(`${label} must include ${id}`);
  }
}

function assertItemsContainCode(items, code, label) {
  if (!items.some((item) => item?.code === code)) {
    throw new Error(`${label} must include code ${code}`);
  }
}

function assertItemsExclude(items, id, label) {
  if (items.some((item) => item?.id === id)) {
    throw new Error(`${label} must not include ${id}`);
  }
}

function assertArrayIncludes(values, expected, label) {
  assertArray(values, label);
  if (!values.includes(expected)) {
    throw new Error(`${label} must include ${expected}`);
  }
}

function assertStringIncludes(value, expected, label) {
  assertString(value, label);
  if (!value.includes(expected)) {
    throw new Error(`${label} must include ${expected}`);
  }
}
