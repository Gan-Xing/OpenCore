import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { AuditOperation } from '@opencore/audit';
import { createApiErrorBody } from '@opencore/common';
import type { SecurityRequestWithAuth } from '@opencore/security';
import { RequirePermission } from '../../core/rbac/permissions.decorator';
import {
  AssignTicketDto,
  BatchAssignTicketsDto,
  BatchTicketActionDto,
  ChangeTicketStatusDto,
  CreateTicketAttachmentDto,
  CreateTicketCategoryDto,
  CreateTicketCommentDto,
  CreateTicketDto,
  TicketActionDto,
  TicketBatchMutationDto,
  TicketCategoryDto,
  TicketCategoryPageDto,
  TicketCategoryQueryDto,
  TicketDashboardSummaryDto,
  TicketDto,
  TicketExportPreviewDto,
  TicketPageDto,
  TicketQueryDto,
  TicketSlaReminderDto,
  TicketTransitionExportQueryDto,
  UpdateTicketCategoryDto,
  UpdateTicketDto,
} from './ticket.dto';
import { TicketRepository } from './ticket.repository';

class DeleteResultDto {
  deleted!: true;
}

@ApiBearerAuth()
@ApiTags('Collaboration Tickets')
@Controller('collaboration/tickets')
export class TicketController {
  constructor(private readonly repository: TicketRepository) {}

  @Get('categories')
  @ApiTags('Collaboration Tickets')
  @RequirePermission('collaboration:ticket:read')
  @ApiOkResponse({ type: TicketCategoryPageDto })
  listCategories(
    @Query() query: TicketCategoryQueryDto,
  ): Promise<TicketCategoryPageDto> {
    return this.repository.listCategories(query);
  }

  @Post('categories')
  @ApiTags('Collaboration Tickets')
  @RequirePermission('collaboration:ticket:create')
  @AuditOperation({
    action: 'create-category',
    resource: 'collaboration.ticket',
  })
  @ApiOkResponse({ type: TicketCategoryDto })
  createCategory(
    @Body() body: CreateTicketCategoryDto,
  ): Promise<TicketCategoryDto> {
    return this.repository.createCategory(body);
  }

  @Patch('categories/:id')
  @ApiTags('Collaboration Tickets')
  @RequirePermission('collaboration:ticket:update')
  @AuditOperation({
    action: 'update-category',
    resource: 'collaboration.ticket',
    resourceIdField: 'id',
  })
  @ApiOkResponse({ type: TicketCategoryDto })
  updateCategory(
    @Param('id') id: string,
    @Body() body: UpdateTicketCategoryDto,
  ): Promise<TicketCategoryDto> {
    return this.repository.updateCategory(id, body);
  }

  @Get()
  @ApiTags('Collaboration Tickets')
  @RequirePermission('collaboration:ticket:read')
  @ApiOkResponse({ type: TicketPageDto })
  listTickets(@Query() query: TicketQueryDto): Promise<TicketPageDto> {
    return this.repository.listTickets(query);
  }

  @Get('summary')
  @ApiTags('Collaboration Tickets')
  @RequirePermission('collaboration:ticket:read')
  @ApiOkResponse({ type: TicketDashboardSummaryDto })
  getDashboardSummary(): Promise<TicketDashboardSummaryDto> {
    return this.repository.getDashboardSummary();
  }

  @Get('export')
  @ApiTags('Collaboration Tickets')
  @RequirePermission('collaboration:ticket:read')
  @ApiOkResponse({ type: TicketExportPreviewDto })
  exportTickets(
    @Query() query: TicketQueryDto,
  ): Promise<TicketExportPreviewDto> {
    return this.repository.exportTickets(query);
  }

  @Get('transitions/export')
  @ApiTags('Collaboration Tickets')
  @RequirePermission('collaboration:ticket:read')
  @ApiOkResponse({ type: TicketExportPreviewDto })
  exportTicketTransitions(
    @Query() query: TicketTransitionExportQueryDto,
  ): Promise<TicketExportPreviewDto> {
    return this.repository.exportTicketTransitions(query);
  }

  @Post('sla/reminders')
  @ApiTags('Collaboration Tickets')
  @RequirePermission('collaboration:ticket:update')
  @AuditOperation({
    action: 'sla-reminder',
    resource: 'collaboration.ticket',
  })
  @ApiOkResponse({ type: TicketSlaReminderDto })
  sendSlaReminders(): Promise<TicketSlaReminderDto> {
    return this.repository.sendSlaReminders();
  }

  @Patch('batch/assign')
  @ApiTags('Collaboration Tickets')
  @RequirePermission('collaboration:ticket:assign')
  @AuditOperation({
    action: 'batch-assign',
    resource: 'collaboration.ticket',
  })
  @ApiOkResponse({ type: TicketBatchMutationDto })
  batchAssignTickets(
    @Body() body: BatchAssignTicketsDto,
    @Req() request: SecurityRequestWithAuth,
  ): Promise<TicketBatchMutationDto> {
    return this.repository.batchAssignTickets({
      ...body,
      actor: authenticatedActor(request),
    });
  }

  @Patch('batch/close')
  @ApiTags('Collaboration Tickets')
  @RequirePermission('collaboration:ticket:close')
  @AuditOperation({
    action: 'batch-close',
    resource: 'collaboration.ticket',
  })
  @ApiOkResponse({ type: TicketBatchMutationDto })
  batchCloseTickets(
    @Body() body: BatchTicketActionDto,
    @Req() request: SecurityRequestWithAuth,
  ): Promise<TicketBatchMutationDto> {
    return this.repository.batchCloseTickets({
      ...body,
      actor: authenticatedActor(request),
    });
  }

  @Patch('batch/archive')
  @ApiTags('Collaboration Tickets')
  @RequirePermission('collaboration:ticket:delete')
  @AuditOperation({
    action: 'batch-archive',
    resource: 'collaboration.ticket',
  })
  @ApiOkResponse({ type: TicketBatchMutationDto })
  batchArchiveTickets(
    @Body() body: BatchTicketActionDto,
    @Req() request: SecurityRequestWithAuth,
  ): Promise<TicketBatchMutationDto> {
    return this.repository.batchArchiveTickets({
      ...body,
      actor: authenticatedActor(request),
    });
  }

  @Get(':id')
  @ApiTags('Collaboration Tickets')
  @RequirePermission('collaboration:ticket:read')
  @ApiOkResponse({ type: TicketDto })
  getTicket(@Param('id') id: string): Promise<TicketDto> {
    return this.repository.getTicket(id);
  }

  @Post()
  @ApiTags('Collaboration Tickets')
  @RequirePermission('collaboration:ticket:create')
  @AuditOperation({
    action: 'create',
    resource: 'collaboration.ticket',
  })
  @ApiOkResponse({ type: TicketDto })
  createTicket(
    @Body() body: CreateTicketDto,
    @Req() request: SecurityRequestWithAuth,
  ): Promise<TicketDto> {
    return this.repository.createTicket({
      ...body,
      createdBy: authenticatedActor(
        request,
        body.assignee != null ? 'collaboration:ticket:assign' : undefined,
      ),
    });
  }

  @Patch(':id')
  @ApiTags('Collaboration Tickets')
  @RequirePermission('collaboration:ticket:update')
  @AuditOperation({
    action: 'update',
    resource: 'collaboration.ticket',
    resourceIdField: 'id',
  })
  @ApiOkResponse({ type: TicketDto })
  updateTicket(
    @Param('id') id: string,
    @Body() body: UpdateTicketDto,
    @Req() request: SecurityRequestWithAuth,
  ): Promise<TicketDto> {
    const actor = authenticatedActor(
      request,
      body.assignee !== undefined ? 'collaboration:ticket:assign' : undefined,
    );
    return this.repository.updateTicket(id, body, actor);
  }

  @Patch(':id/assign')
  @ApiTags('Collaboration Tickets')
  @RequirePermission('collaboration:ticket:assign')
  @AuditOperation({
    action: 'assign',
    resource: 'collaboration.ticket',
    resourceIdField: 'id',
  })
  @ApiOkResponse({ type: TicketDto })
  assignTicket(
    @Param('id') id: string,
    @Body() body: AssignTicketDto,
    @Req() request: SecurityRequestWithAuth,
  ): Promise<TicketDto> {
    return this.repository.assignTicket(id, {
      ...body,
      actor: authenticatedActor(request),
    });
  }

  @Patch(':id/status')
  @ApiTags('Collaboration Tickets')
  @RequirePermission('collaboration:ticket:update')
  @AuditOperation({
    action: 'change-status',
    resource: 'collaboration.ticket',
    resourceIdField: 'id',
  })
  @ApiOkResponse({ type: TicketDto })
  changeTicketStatus(
    @Param('id') id: string,
    @Body() body: ChangeTicketStatusDto,
    @Req() request: SecurityRequestWithAuth,
  ): Promise<TicketDto> {
    return this.repository.changeTicketStatus(id, {
      ...body,
      actor: authenticatedActor(
        request,
        body.status === 'closed' ? 'collaboration:ticket:close' : undefined,
      ),
    });
  }

  @Patch(':id/close')
  @ApiTags('Collaboration Tickets')
  @RequirePermission('collaboration:ticket:close')
  @AuditOperation({
    action: 'close',
    resource: 'collaboration.ticket',
    resourceIdField: 'id',
  })
  @ApiOkResponse({ type: TicketDto })
  closeTicket(
    @Param('id') id: string,
    @Body() body: TicketActionDto,
    @Req() request: SecurityRequestWithAuth,
  ): Promise<TicketDto> {
    return this.repository.closeTicket(id, {
      ...body,
      actor: authenticatedActor(request),
    });
  }

  @Patch(':id/reopen')
  @ApiTags('Collaboration Tickets')
  @RequirePermission('collaboration:ticket:update')
  @AuditOperation({
    action: 'reopen',
    resource: 'collaboration.ticket',
    resourceIdField: 'id',
  })
  @ApiOkResponse({ type: TicketDto })
  reopenTicket(
    @Param('id') id: string,
    @Body() body: TicketActionDto,
    @Req() request: SecurityRequestWithAuth,
  ): Promise<TicketDto> {
    return this.repository.reopenTicket(id, {
      ...body,
      actor: authenticatedActor(request),
    });
  }

  @Post(':id/comments')
  @ApiTags('Collaboration Tickets')
  @RequirePermission('collaboration:ticket:comment')
  @AuditOperation({
    action: 'comment',
    resource: 'collaboration.ticket',
    resourceIdField: 'id',
  })
  @ApiOkResponse({ type: TicketDto })
  addComment(
    @Param('id') id: string,
    @Body() body: CreateTicketCommentDto,
    @Req() request: SecurityRequestWithAuth,
  ): Promise<TicketDto> {
    return this.repository.addComment(id, {
      ...body,
      author: authenticatedActor(request),
    });
  }

  @Post(':id/attachments')
  @ApiTags('Collaboration Tickets')
  @RequirePermission('collaboration:ticket:update')
  @AuditOperation({
    action: 'attach',
    resource: 'collaboration.ticket',
    resourceIdField: 'id',
  })
  @ApiOkResponse({ type: TicketDto })
  addAttachment(
    @Param('id') id: string,
    @Body() body: CreateTicketAttachmentDto,
    @Req() request: SecurityRequestWithAuth,
  ): Promise<TicketDto> {
    return this.repository.addAttachment(id, {
      ...body,
      uploadedBy: authenticatedActor(request, 'core:file:read'),
    });
  }

  @Delete(':id')
  @ApiTags('Collaboration Tickets')
  @RequirePermission('collaboration:ticket:delete')
  @AuditOperation({
    action: 'archive',
    resource: 'collaboration.ticket',
    resourceIdField: 'id',
  })
  @ApiOkResponse({ type: DeleteResultDto })
  archiveTicket(
    @Param('id') id: string,
    @Req() request: SecurityRequestWithAuth,
  ): Promise<{ deleted: true }> {
    return this.repository.archiveTicket(id, authenticatedActor(request));
  }
}

function authenticatedActor(
  request: SecurityRequestWithAuth,
  additionalPermission?: string,
): string {
  const user = request.user;
  if (!user?.username) {
    throw new UnauthorizedException(
      createApiErrorBody({
        code: 'AUTH_USER_MISSING',
        message: 'Missing authenticated user',
      }),
    );
  }
  if (
    additionalPermission &&
    !user.permissionCodes.includes(additionalPermission)
  ) {
    throw new ForbiddenException(
      createApiErrorBody({
        code: 'RBAC_PERMISSION_MISSING',
        message: `Missing permission: ${additionalPermission}`,
        details: { permissionCode: additionalPermission },
      }),
    );
  }
  return user.username;
}
