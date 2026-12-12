import { strict as assert } from 'node:assert';
import type { Page, Request } from 'playwright-core';
import type { TicketSummary } from '@opencore/sdk';

const ticketApi = '/api/collaboration/tickets';

async function ticketAction(
  page: Page,
  method: 'POST' | 'PATCH',
  suffix: string,
  click: () => Promise<void>,
): Promise<TicketSummary> {
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        candidate.request().method() === method &&
        new URL(candidate.url()).pathname === ticketApi + suffix,
    ),
    click(),
  ]);
  assert.ok(
    response.ok(),
    `Ticket ${method} ${suffix} returned ${response.status()}`,
  );
  const ticket: TicketSummary = await response.json();
  const drawer = page.locator('.ant-drawer:visible');
  await drawer.getByText(ticket.title, { exact: true }).waitFor();
  await drawer.locator('.ant-drawer-close').click();
  await drawer.waitFor({ state: 'hidden' });
  return ticket;
}

function confirmModal(page: Page) {
  return page
    .locator('.ant-modal:visible .ant-modal-footer .ant-btn-primary')
    .click();
}

export async function verifyTickets(
  page: Page,
  employee: Page,
  username: string,
) {
  const title = `显示器故障 ${Date.now()}`;
  const row = (viewer: Page) =>
    viewer.getByRole('row').filter({ hasText: title });
  const modal = page.locator('.ant-modal:visible');
  await page.goto('/collaboration/tickets');
  await page.getByRole('button', { name: '创建工单' }).click();
  await confirmModal(page);
  await modal.locator('.ant-form-item-explain-error').first().waitFor();
  assert.equal(await modal.getByLabel('创建人').count(), 0);
  await modal.getByLabel('标题').fill(title);
  await modal.getByLabel('描述').fill('显示器间歇黑屏，请检查线缆。');
  let submitted = 0;
  const countCreates = (request: Request) => {
    if (
      request.method() === 'POST' &&
      new URL(request.url()).pathname === ticketApi
    )
      submitted++;
  };
  page.on('request', countCreates);
  const created = await ticketAction(page, 'POST', '', () =>
    modal
      .locator('.ant-modal-footer .ant-btn-primary')
      .evaluate((button: HTMLButtonElement) => {
        button.click();
        button.click();
      }),
  );
  page.off('request', countCreates);
  assert.equal(submitted, 1, 'A double click must create a single ticket');
  assert.equal(created.status, 'new');
  assert.ok(created.createdBy && created.createdBy !== username);
  assert.equal(created.transitions[0]?.actor, created.createdBy);

  await row(page)
    .locator('button')
    .filter({ hasText: /^分\s*配$/ })
    .click();
  const assignee = modal.getByRole('combobox');
  await modal.locator('.ant-select').click();
  await assignee.fill(username);
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: username })
    .click();
  const assigned = await ticketAction(
    page,
    'PATCH',
    `/${created.id}/assign`,
    () => confirmModal(page),
  );
  assert.equal(assigned.assignee, username);
  assert.equal(assigned.transitions.at(-1)?.actor, created.createdBy);

  const filename = `support-${created.id}.txt`;
  const content = Buffer.from(`Monitor log for ${title}\n`);
  await row(page)
    .locator('button')
    .filter({ hasText: /^附\s*件$/ })
    .click();
  await modal.locator('input[type=file]').setInputFiles({
    name: filename,
    mimeType: 'text/plain',
    buffer: content,
  });
  await modal.getByText(filename, { exact: true }).waitFor();
  const attached = await ticketAction(
    page,
    'POST',
    `/${created.id}/attachments`,
    () => confirmModal(page),
  );
  assert.equal(attached.attachments.length, 1);
  assert.equal(attached.attachments[0].uploadedBy, created.createdBy);
  assert.ok(attached.attachments[0].fileId);

  await employee.goto('/collaboration/tickets');
  await row(employee).getByText(username, { exact: true }).waitFor();
  for (const [status, label] of [
    ['processing', '处理中'],
    ['pending_confirmation', '待确认'],
    ['resolved', '已解决'],
  ] as const) {
    await row(employee)
      .getByRole('button', { name: /^状\s*态$/ })
      .click();
    await employee.locator('.ant-modal:visible .ant-select').click();
    await employee
      .locator('.ant-select-dropdown:visible .ant-select-item-option-content')
      .filter({ hasText: label })
      .click();
    const changed = await ticketAction(
      employee,
      'PATCH',
      `/${created.id}/status`,
      () => confirmModal(employee),
    );
    assert.equal(changed.status, status);
    assert.equal(changed.transitions.at(-1)?.actor, username);
    await row(employee).getByText(label, { exact: true }).waitFor();
  }

  await page.reload();
  const closed = await ticketAction(page, 'PATCH', `/${created.id}/close`, () =>
    row(page)
      .locator('button')
      .filter({ hasText: /^关\s*闭$/ })
      .click(),
  );
  assert.equal(closed.status, 'closed');
  assert.equal(closed.transitions.at(-1)?.actor, created.createdBy);
  await employee.reload();
  await row(employee).getByText('已关闭', { exact: true }).waitFor();

  const reopened = await ticketAction(
    page,
    'PATCH',
    `/${created.id}/reopen`,
    () => row(page).getByRole('button', { name: '重新打开' }).click(),
  );
  assert.equal(reopened.status, 'processing');
  assert.equal(reopened.closedAt, undefined);
  assert.equal(reopened.transitions.at(-1)?.actor, created.createdBy);
  await employee.reload();
  await row(employee).getByText('处理中', { exact: true }).waitFor();
  await row(employee).getByText(title, { exact: true }).click();
  const history = employee.locator('.ant-drawer:visible');
  await history
    .getByText(`${username} · 待确认 → 已解决`, { exact: false })
    .waitFor();
  await history
    .getByText(`${created.createdBy} · 已关闭 → 处理中`, { exact: false })
    .waitFor();
  const [download] = await Promise.all([
    employee.waitForEvent('download'),
    history.getByRole('button', { name: `下载 ${filename}` }).click(),
  ]);
  assert.equal(download.suggestedFilename(), filename);
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk);
  assert.deepEqual(
    Buffer.concat(chunks),
    content,
    'Employee downloaded the original ticket attachment',
  );
  await history.locator('.ant-drawer-close').click();
}
