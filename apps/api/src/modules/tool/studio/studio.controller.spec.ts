import 'reflect-metadata';
import {
  BadRequestException,
  ForbiddenException,
  RequestMethod,
  UnauthorizedException,
} from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import {
  AuditOperationLogInterceptor,
  AuditOperationLogService,
  SeedAuditOperationLogRepository,
} from '@opencore/audit';
import { lastValueFrom, of, throwError } from 'rxjs';
import { AuthService } from '../../core/rbac/auth.service';
import { PermissionGuard } from '../../core/rbac/permission.guard';
import { REQUIRED_PERMISSIONS_KEY } from '../../core/rbac/permissions.decorator';
import { SeedRbacRepository } from '../../core/rbac/seed-rbac.repository';
import { StudioController } from './studio.controller';

const modulePath = 'modules/:moduleId';
const rowPath = modulePath + '/records/:id';
type Route = [
  name: keyof StudioController,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  additionalPermission?: string,
  auditId?: 'id' | 'moduleId',
];
const matrix: Route[] = [
  ['impact', 'POST', 'extensions/impact', 'manage install'],
  ['installProcurement', 'POST', 'templates/procurement', 'manage install'],
  ['trialApprovals', 'POST', 'modules/:moduleId/trials', 'manage', 'moduleId'],
  [
    'archivePivot',
    'POST',
    'modules/:moduleId/archives',
    'manage export archive',
    'moduleId',
  ],
  [
    'archives',
    'POST',
    'modules/:moduleId/archives/search',
    'export archive',
    'moduleId',
  ],
  ['archive', 'GET', 'modules/:moduleId/archives/:id', 'export archive', 'id'],
  [
    'exportArchive',
    'POST',
    'modules/:moduleId/archives/:id/export',
    'export archive',
    'id',
  ],
  [
    'recalculateArchive',
    'POST',
    'modules/:moduleId/archives/:id/recalculate',
    'export archive',
    'id',
  ],
  ['subscriptions', 'GET', 'subscriptions', 'manage install'],
  [
    'grantSubscription',
    'POST',
    'modules/:moduleId/subscriptions/grant',
    'manage install',
    'moduleId',
  ],
  [
    'pauseSubscription',
    'POST',
    'modules/:moduleId/subscriptions/pause',
    'manage install',
    'moduleId',
  ],
  [
    'pullSubscription',
    'POST',
    'modules/:moduleId/subscriptions/pull',
    'export subscribe',
    'moduleId',
  ],
  [
    'confirmSubscription',
    'POST',
    'modules/:moduleId/subscriptions/confirm',
    'export subscribe',
    'moduleId',
  ],
  ['reviewPlan', 'GET', rowPath + '/review-plan', 'update'],
  ['extensions', 'GET', 'extensions', 'manage install'],
  ['previewExtension', 'POST', 'extensions/preview', 'manage install'],
  ['installExtension', 'POST', 'extensions/apply', 'manage install'],
  [
    'rebindExtension',
    'POST',
    'modules/:moduleId/bindings',
    'manage install',
    'moduleId',
  ],
  ['setFeatures', 'POST', 'modules/:moduleId/features', 'manage', 'moduleId'],
  [
    'reassign',
    'POST',
    'modules/:moduleId/records/:id/reassign',
    'manage',
    'id',
  ],
  [
    'signals',
    'POST',
    'modules/:moduleId/signals',
    'export subscribe',
    'moduleId',
  ],
  ['pivot', 'POST', 'modules/:moduleId/pivot', undefined, 'moduleId'],
  [
    'pivotDrill',
    'POST',
    'modules/:moduleId/pivot/drill',
    undefined,
    'moduleId',
  ],
  [
    'pivotExport',
    'POST',
    'modules/:moduleId/pivot/export',
    'export',
    'moduleId',
  ],
  ['catalog', 'GET', 'catalog'],
  ['navigation', 'GET', 'navigation'],
  ['templates', 'GET', 'templates', 'manage'],
  [
    'publishTemplate',
    'POST',
    'modules/:moduleId/templates',
    'manage',
    'moduleId',
  ],
  ['importTemplate', 'POST', 'templates/import', 'manage'],
  ['exportTemplate', 'POST', 'templates/export', 'manage'],
  ['installTemplate', 'POST', 'templates/install', 'manage'],
  [
    'upgradeTemplate',
    'POST',
    'modules/:moduleId/upgrade',
    'manage',
    'moduleId',
  ],
  ['save', 'POST', 'modules', 'manage'],
  ['versions', 'GET', modulePath + '/versions', 'manage'],
  ['lifecycle', 'POST', modulePath + '/lifecycle', 'manage', 'moduleId'],
  ['list', 'POST', modulePath + '/search', undefined, 'moduleId'],
  ['create', 'POST', modulePath + '/records', 'create', 'moduleId'],
  ['get', 'GET', rowPath],
  ['update', 'PATCH', rowPath, 'update', 'id'],
  ['remove', 'DELETE', rowPath, 'delete', 'id'],
  // The service checks update or assign after resolving the action and actor.
  ['transition', 'POST', rowPath + '/transition', undefined, 'id'],
  ['import', 'POST', modulePath + '/import', 'import', 'moduleId'],
  ['export', 'POST', modulePath + '/export', 'export', 'moduleId'],
  ['report', 'POST', modulePath + '/report', undefined, 'moduleId'],
];
const routes = matrix.map(([name, method, path, permission, auditId]) => ({
  name,
  method,
  path,
  permission,
  auditId,
}));
const reflector = new Reflector();
const guard = new PermissionGuard(
  reflector,
  new AuthService(new SeedRbacRepository([])),
);

describe('StudioController permission matrix', () => {
  it('covers every registered Studio route', () => {
    expect(Reflect.getMetadata(PATH_METADATA, StudioController)).toBe(
      'tools/studio',
    );
    const handlers = Object.getOwnPropertyNames(
      StudioController.prototype,
    ).filter(
      (name) =>
        name !== 'constructor' &&
        Reflect.hasMetadata(
          METHOD_METADATA,
          Reflect.get(StudioController.prototype, name),
        ),
    );
    expect(routes.map(({ name }) => name).sort()).toEqual(handlers.sort());
  });

  it.each(routes)(
    '$name requires read and every additional permission',
    async ({ name, method, path, permission }) => {
      const handler = StudioController.prototype[name];
      const required = ['tool:studio:read'];
      if (permission)
        required.push(...permission.split(' ').map((p) => 'tool:studio:' + p));
      expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(path);
      expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
        RequestMethod[method],
      );
      expect(Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, handler)).toEqual(
        required,
      );
      const authorize = (permissionCodes?: string[]) =>
        guard.canActivate(
          new ExecutionContextHost(
            [
              {
                headers: {},
                user: permissionCodes
                  ? {
                      id: 'staff',
                      username: 'staff',
                      roleCodes: [],
                      permissionCodes,
                    }
                  : undefined,
              },
            ],
            StudioController,
            handler,
          ),
        );
      await expect(authorize()).rejects.toBeInstanceOf(UnauthorizedException);
      for (const missing of required) {
        await expect(
          authorize(required.filter((p) => p !== missing)),
        ).rejects.toBeInstanceOf(ForbiddenException);
      }
      await expect(authorize(required)).resolves.toBe(true);
    },
  );
});

describe('StudioController operation logs', () => {
  it.each(routes.filter(({ method }) => method !== 'GET'))(
    '$name retains attribution and redacts the entire body on success and failure',
    async ({ name, method, path, auditId }) => {
      const params = { moduleId: 'module-1', id: 'row-2' };
      const request = {
        method,
        params,
        originalUrl:
          '/api/tools/studio/' +
          path.replace(':moduleId', params.moduleId).replace(':id', params.id),
        user: { username: 'maker' },
        headers: { authorization: 'Bearer private' },
        body: {
          values: { field: 'private values' },
          contentBase64: 'private workbook',
          comment: 'private review',
        },
      };
      const context = new ExecutionContextHost(
        [request, { statusCode: 200 }],
        StudioController,
        StudioController.prototype[name],
      );
      const service = new AuditOperationLogService(
        new SeedAuditOperationLogRepository(),
      );
      const interceptor = new AuditOperationLogInterceptor(service, reflector);
      await lastValueFrom(
        interceptor.intercept(context, { handle: () => of({ ok: true }) }),
      );
      const error = new BadRequestException();
      await expect(
        lastValueFrom(
          interceptor.intercept(context, {
            handle: () => throwError(() => error),
          }),
        ),
      ).rejects.toBe(error);
      const logs = await service.listOperationLogs({ resource: 'tool.studio' });
      expect(logs.items.map((log) => log.statusCode).sort()).toEqual([
        200, 400,
      ]);
      for (const log of logs.items) {
        expect(log).toMatchObject({
          method,
          actorUsername: 'maker',
          action: name,
          path: request.originalUrl,
          metadata: {
            body: '[REDACTED]',
            headers: { authorization: '[REDACTED]' },
          },
        });
        expect(log.resourceId).toBe(auditId ? params[auditId] : undefined);
        expect(JSON.stringify(log)).not.toContain('private');
      }
    },
  );
});
