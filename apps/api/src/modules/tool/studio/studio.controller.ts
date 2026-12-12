import {
  Controller,
  Body,
  Param,
  Post,
  Get,
  Patch,
  Delete,
  Query,
  HttpCode,
  ParseIntPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { AuditOperation } from '@opencore/audit';
import { RequirePermission } from '../../core/rbac/permissions.decorator';
import * as dto from './studio.dto';
import { StudioService } from './studio.service';

@ApiBearerAuth()
@ApiTags('Business Studio')
@Controller('tools/studio')
export class StudioController {
  constructor(private readonly service: StudioService) {}

  @Get('catalog')
  @RequirePermission('tool:studio:read')
  @ApiOkResponse({ type: dto.StudioCatalogDto })
  catalog() {
    return this.service.catalog();
  }

  @Post('modules')
  @HttpCode(200)
  @RequirePermission('tool:studio:read', 'tool:studio:manage')
  @AuditOperation({ resource: 'tool.studio', action: 'save', redactBody: true })
  @ApiOkResponse({ type: dto.StudioModuleDto })
  save(@Body() body: dto.StudioSaveDto) {
    return this.service.save(body);
  }

  @Get('modules/:moduleId/versions')
  @RequirePermission('tool:studio:read', 'tool:studio:manage')
  @ApiOkResponse({ type: dto.StudioVersionDto, isArray: true })
  versions(@Param('moduleId') moduleId: string) {
    return this.service.versions(moduleId);
  }

  @Post('modules/:moduleId/lifecycle')
  @HttpCode(200)
  @RequirePermission('tool:studio:read', 'tool:studio:manage')
  @AuditOperation({
    resource: 'tool.studio',
    action: 'lifecycle',
    redactBody: true,
    resourceIdField: 'moduleId',
  })
  @ApiOkResponse({ type: dto.StudioModuleDto })
  lifecycle(
    @Param('moduleId') moduleId: string,
    @Body() body: dto.StudioLifecycleDto,
  ) {
    return this.service.lifecycle(moduleId, body);
  }

  @Post('modules/:moduleId/search')
  @HttpCode(200)
  @RequirePermission('tool:studio:read')
  @AuditOperation({
    resource: 'tool.studio',
    action: 'list',
    redactBody: true,
    resourceIdField: 'moduleId',
  })
  @ApiOkResponse({ type: dto.StudioPageDto })
  list(@Param('moduleId') moduleId: string, @Body() body: dto.StudioQueryDto) {
    return this.service.list(moduleId, body);
  }

  @Post('modules/:moduleId/records')
  @HttpCode(200)
  @RequirePermission('tool:studio:read', 'tool:studio:create')
  @AuditOperation({
    resource: 'tool.studio',
    action: 'create',
    redactBody: true,
    resourceIdField: 'moduleId',
  })
  @ApiOkResponse({ type: dto.StudioRecordDto })
  create(
    @Param('moduleId') moduleId: string,
    @Body() body: dto.StudioCreateRowDto,
  ) {
    return this.service.create(moduleId, body);
  }

  @Get('modules/:moduleId/records/:id')
  @RequirePermission('tool:studio:read')
  @ApiOkResponse({ type: dto.StudioRecordDto })
  get(@Param('moduleId') moduleId: string, @Param('id') id: string) {
    return this.service.get(moduleId, id);
  }

  @Patch('modules/:moduleId/records/:id')
  @RequirePermission('tool:studio:read', 'tool:studio:update')
  @AuditOperation({
    resource: 'tool.studio',
    action: 'update',
    redactBody: true,
    resourceIdField: 'id',
  })
  @ApiOkResponse({ type: dto.StudioRecordDto })
  update(
    @Param('moduleId') moduleId: string,
    @Param('id') id: string,
    @Body() body: dto.StudioUpdateRowDto,
  ) {
    return this.service.update(moduleId, id, body);
  }

  @Delete('modules/:moduleId/records/:id')
  @RequirePermission('tool:studio:read', 'tool:studio:delete')
  @AuditOperation({
    resource: 'tool.studio',
    action: 'remove',
    redactBody: true,
    resourceIdField: 'id',
  })
  @ApiOkResponse({ type: dto.StudioDeletedDto })
  remove(
    @Param('moduleId') moduleId: string,
    @Param('id') id: string,
    @Query('revision', ParseIntPipe) revision: number,
  ) {
    return this.service.remove(moduleId, id, revision);
  }

  @Post('modules/:moduleId/records/:id/transition')
  @HttpCode(200)
  @RequirePermission('tool:studio:read')
  @AuditOperation({
    resource: 'tool.studio',
    action: 'transition',
    redactBody: true,
    resourceIdField: 'id',
  })
  @ApiOkResponse({ type: dto.StudioRecordDto })
  transition(
    @Param('moduleId') moduleId: string,
    @Param('id') id: string,
    @Body() body: dto.StudioTransitionDto,
  ) {
    return this.service.transition(moduleId, id, body);
  }

  @Post('modules/:moduleId/import')
  @HttpCode(200)
  @RequirePermission('tool:studio:read', 'tool:studio:import')
  @AuditOperation({
    resource: 'tool.studio',
    action: 'import',
    redactBody: true,
    resourceIdField: 'moduleId',
  })
  @ApiOkResponse({ type: dto.StudioImportDto })
  import(
    @Param('moduleId') moduleId: string,
    @Body() body: dto.StudioImportInputDto,
  ) {
    return this.service.import(moduleId, body);
  }

  @Post('modules/:moduleId/export')
  @HttpCode(200)
  @RequirePermission('tool:studio:read', 'tool:studio:export')
  @AuditOperation({
    resource: 'tool.studio',
    action: 'export',
    redactBody: true,
    resourceIdField: 'moduleId',
  })
  @ApiOkResponse({ type: dto.StudioFileDto })
  export(
    @Param('moduleId') moduleId: string,
    @Body() body: dto.StudioExportInputDto,
  ) {
    return this.service.export(moduleId, body);
  }

  @Post('modules/:moduleId/report')
  @HttpCode(200)
  @RequirePermission('tool:studio:read')
  @AuditOperation({
    resource: 'tool.studio',
    action: 'report',
    redactBody: true,
    resourceIdField: 'moduleId',
  })
  @ApiOkResponse({ type: dto.StudioResultDto })
  report(
    @Param('moduleId') moduleId: string,
    @Body() body: dto.StudioReportInputDto,
  ) {
    return this.service.report(moduleId, body);
  }
}
