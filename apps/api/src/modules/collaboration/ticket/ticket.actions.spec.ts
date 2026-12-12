import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { SecurityRequestWithAuth } from '@opencore/security';
import { TicketController } from './ticket.controller';
import type { TicketRepository } from './ticket.repository';

function requestWith(...permissionCodes: string[]): SecurityRequestWithAuth {
  return {
    headers: {},
    user: {
      id: 'member-id',
      username: 'member',
      displayName: 'Member',
      accessMode: 'tenant',
      roleCodes: [],
      postCodes: [],
      enabledModuleCodes: ['collaboration.ticket'],
      tenantOptions: [],
      permissionCodes,
    },
  };
}

describe('TicketController authenticated actions', () => {
  const repository = {
    createTicket: jest.fn(),
    updateTicket: jest.fn(),
    assignTicket: jest.fn(),
    changeTicketStatus: jest.fn(),
    closeTicket: jest.fn(),
    reopenTicket: jest.fn(),
    archiveTicket: jest.fn(),
    addComment: jest.fn(),
    addAttachment: jest.fn(),
    batchAssignTickets: jest.fn(),
    batchCloseTickets: jest.fn(),
    batchArchiveTickets: jest.fn(),
  };
  const controller = new TicketController(
    repository as unknown as TicketRepository,
  );
  const request = requestWith(
    'core:file:read',
    'collaboration:ticket:assign',
    'collaboration:ticket:close',
  );
  const create = { title: 'Laptop', description: 'Screen broken' };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('takes every ticket identity from the authenticated session', () => {
    controller.createTicket({ ...create, createdBy: 'admin' }, request);
    expect(repository.createTicket).toHaveBeenCalledWith({
      ...create,
      createdBy: 'member',
    });
    controller.assignTicket(
      '1',
      { actor: 'admin', assignee: 'alice' },
      request,
    );
    expect(repository.assignTicket).toHaveBeenCalledWith('1', {
      actor: 'member',
      assignee: 'alice',
    });
    controller.changeTicketStatus(
      '1',
      { actor: 'admin', status: 'processing' },
      request,
    );
    expect(repository.changeTicketStatus).toHaveBeenCalledWith('1', {
      actor: 'member',
      status: 'processing',
    });
    controller.closeTicket('1', {}, request);
    controller.reopenTicket('1', { actor: 'admin' }, request);
    controller.archiveTicket('1', request);
    expect(repository.closeTicket).toHaveBeenCalledWith('1', {
      actor: 'member',
    });
    expect(repository.reopenTicket).toHaveBeenCalledWith('1', {
      actor: 'member',
    });
    expect(repository.archiveTicket).toHaveBeenCalledWith('1', 'member');
    controller.addComment('1', { author: 'admin', body: 'Received' }, request);
    expect(repository.addComment).toHaveBeenCalledWith('1', {
      author: 'member',
      body: 'Received',
    });
    const attachment = {
      storageKey: 'key',
      originalName: 'a.txt',
      mimeType: 'text/plain',
      sizeBytes: 1,
    };
    controller.addAttachment(
      '1',
      { ...attachment, uploadedBy: 'admin' },
      request,
    );
    expect(repository.addAttachment).toHaveBeenCalledWith('1', {
      ...attachment,
      uploadedBy: 'member',
    });
  });

  it('overrides caller-supplied identities in all batch commands', () => {
    const batch = { ids: ['1'], actor: 'admin' };
    controller.batchAssignTickets({ ...batch, assignee: 'alice' }, request);
    controller.batchCloseTickets(batch, request);
    controller.batchArchiveTickets(batch, request);
    expect(repository.batchAssignTickets).toHaveBeenCalledWith({
      ids: ['1'],
      actor: 'member',
      assignee: 'alice',
    });
    expect(repository.batchCloseTickets).toHaveBeenCalledWith({
      ids: ['1'],
      actor: 'member',
    });
    expect(repository.batchArchiveTickets).toHaveBeenCalledWith({
      ids: ['1'],
      actor: 'member',
    });
  });

  it('requires permission to read a file before linking it to a ticket', () => {
    const body = {
      storageKey: 'key',
      originalName: 'a.txt',
      mimeType: 'text/plain',
      sizeBytes: 1,
    };
    expect(() =>
      controller.addAttachment(
        '1',
        body,
        requestWith('collaboration:ticket:update'),
      ),
    ).toThrow(ForbiddenException);
    expect(repository.addAttachment).not.toHaveBeenCalled();
  });

  it('requires assignment and close permissions through alternate write routes', () => {
    const editor = requestWith(
      'collaboration:ticket:update',
      'collaboration:ticket:create',
    );
    expect(() =>
      controller.createTicket({ ...create, assignee: 'alice' }, editor),
    ).toThrow(ForbiddenException);
    expect(() =>
      controller.updateTicket('1', { assignee: null }, editor),
    ).toThrow(ForbiddenException);
    expect(() =>
      controller.changeTicketStatus('1', { status: 'closed' }, editor),
    ).toThrow(ForbiddenException);
    expect(repository.createTicket).not.toHaveBeenCalled();
    expect(repository.updateTicket).not.toHaveBeenCalled();
    expect(repository.changeTicketStatus).not.toHaveBeenCalled();
    controller.createTicket(create, editor);
    expect(repository.createTicket).toHaveBeenCalledWith({
      ...create,
      createdBy: 'member',
    });
  });

  it('fails closed if the request has no authenticated user', () => {
    expect(() =>
      controller.createTicket(
        { ...create, createdBy: 'admin' },
        { headers: {} },
      ),
    ).toThrow(UnauthorizedException);
    expect(repository.createTicket).not.toHaveBeenCalled();
  });
});
