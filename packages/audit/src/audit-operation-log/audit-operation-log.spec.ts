import { BadRequestException, type ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { randomUUID } from 'node:crypto';
import { lastValueFrom, of, throwError } from 'rxjs';
import { runWithRequestContext } from '@opencore/core';
import { PrismaService } from '@opencore/database';
import {
  AUDIT_OPERATION_KEY,
  AuditOperation,
} from './audit-operation-log.decorators';
import {
  AuditOperationLogInterceptor,
  redactAuditMetadata,
} from './audit-operation-log.interceptor';
import { PrismaAuditOperationLogRepository } from './audit-operation-log.prisma-repository';
import { SeedAuditOperationLogRepository } from './audit-operation-log.seed-repository';
import { AuditOperationLogService } from './audit-operation-log.service';

const ROOT_TENANT_ID = 'tenant_root';

describe('@opencore/audit audit-operation-log', () => {
  it('sets operation metadata and redacts sensitive metadata recursively', () => {
    class Target {}

    AuditOperation({
      action: 'publish',
      resource: 'core.notice',
      resourceIdField: 'id',
    })(Target);

    expect(readMetadata(AUDIT_OPERATION_KEY, Target)).toEqual({
      action: 'publish',
      resource: 'core.notice',
      resourceIdField: 'id',
    });
    expect(
      redactAuditMetadata({
        username: 'admin',
        password: 'admin123',
        nested: {
          token: 'secret-token',
        },
      }),
    ).toEqual({
      username: 'admin',
      password: '[REDACTED]',
      nested: {
        token: '[REDACTED]',
      },
    });
  });

  it('lists, filters, records and exports seed operation logs', async () => {
    const repository = new SeedAuditOperationLogRepository();
    const service = new AuditOperationLogService(repository);

    await expect(
      service.listOperationLogs({ resource: 'core.config' }),
    ).resolves.toMatchObject({
      total: 1,
      items: [
        expect.objectContaining({
          resource: 'core.config',
          action: 'read',
        }),
      ],
    });

    await service.recordOperation({
      actorUsername: 'operator',
      action: 'CREATE',
      resource: 'core.notice',
      resourceId: 'notice_1',
      method: 'POST',
      path: '/api/core/notices',
      statusCode: 201,
      ip: '127.0.0.1',
      location: 'Loopback',
      userAgent: 'jest',
      requestId: 'req_seed_audit_create',
      durationMs: 25,
      metadata: {
        body: {
          password: 'secret',
        },
      },
    });

    await expect(
      service.listOperationLogs({ actorUsername: 'operator' }),
    ).resolves.toMatchObject({
      total: 1,
      items: [
        expect.objectContaining({
          requestId: 'req_seed_audit_create',
          durationMs: 25,
          location: 'Loopback',
          metadata: {
            body: {
              password: '[REDACTED]',
            },
          },
        }),
      ],
    });
    await expect(service.getOperationLog('audit_3')).resolves.toMatchObject({
      requestId: 'req_seed_audit_create',
      metadata: {
        body: {
          password: '[REDACTED]',
        },
      },
    });
    await expect(service.createExportPreview()).resolves.toMatchObject({
      filename: 'opencore-audit-logs.csv',
      scope: 'current-page',
      columns: [
        'createdAt',
        'tenantId',
        'actorUsername',
        'action',
        'resource',
        'statusCode',
        'durationMs',
        'location',
      ],
      rowCount: 3,
    });
    await expect(
      service.listOperationLogs({
        location: 'Loopback',
        minDurationMs: 20,
        maxDurationMs: 30,
        status: 'success',
      }),
    ).resolves.toMatchObject({
      total: 1,
      items: [
        expect.objectContaining({
          durationMs: 25,
          location: 'Loopback',
          requestId: 'req_seed_audit_create',
        }),
      ],
    });
    await expectHttpExceptionCode(
      service.listOperationLogs({ minDurationMs: 40, maxDurationMs: 10 }),
      'AUDIT_OPERATION_DURATION_RANGE_INVALID',
    );

    await expectHttpExceptionCode(
      service.deleteOperationLogs({ ids: [] }),
      'AUDIT_OPERATION_IDS_EMPTY',
    );
    await expectHttpExceptionCode(
      service.deleteOperationLogs({ ids: ['audit_3', 'audit_3'] }),
      'AUDIT_OPERATION_ID_DUPLICATED',
    );
    await expectHttpExceptionCode(
      service.deleteOperationLogs({ ids: ['audit_3', 'missing_audit_log'] }),
      'AUDIT_OPERATION_LOG_NOT_FOUND',
    );
    await expect(
      service.deleteOperationLogs({ ids: ['audit_3'] }),
    ).resolves.toEqual({
      deleted: true,
      affected: 1,
      ids: ['audit_3'],
    });
    await expectHttpExceptionCode(
      service.getOperationLog('audit_3'),
      'AUDIT_OPERATION_LOG_NOT_FOUND',
    );
    await expect(
      service.cleanOperationLogs({ retentionDays: 0 }),
    ).resolves.toEqual({
      deleted: true,
      affected: 2,
      cutoffBefore: expect.any(String),
      retentionDays: 0,
    });
    await expect(service.listOperationLogs()).resolves.toMatchObject({
      total: 0,
      items: [],
    });
  });

  it('records write operations through the interceptor and skips disabled metadata', async () => {
    const repository = new SeedAuditOperationLogRepository();
    const service = new AuditOperationLogService(repository);
    const interceptor = new AuditOperationLogInterceptor(
      service,
      createReflector({
        action: 'update',
        resource: 'core.config',
        resourceIdField: 'id',
      }),
    );

    await expect(
      lastValueFrom(
        interceptor.intercept(
          createContext({
            body: { password: 'secret' },
            headers: {
              authorization: 'Bearer secret',
              'user-agent': 'jest',
            },
            ip: '127.0.0.1',
            method: 'PATCH',
            originalUrl: '/api/core/config/site.name',
            params: { id: 'site.name' },
            user: { username: 'admin' },
          }),
          { handle: () => of({ ok: true }) },
        ),
      ),
    ).resolves.toEqual({ ok: true });

    await expect(
      service.listOperationLogs({
        actorUsername: 'admin',
        resource: 'core.config',
      }),
    ).resolves.toMatchObject({
      items: expect.arrayContaining([
        expect.objectContaining({
          action: 'update',
          resourceId: 'site.name',
          metadata: expect.objectContaining({
            body: { password: '[REDACTED]' },
            headers: expect.objectContaining({
              authorization: '[REDACTED]',
            }),
          }),
          durationMs: expect.any(Number),
          location: 'Loopback',
        }),
      ]),
    });

    const skipped = new AuditOperationLogInterceptor(
      service,
      createReflector({ disabled: true }),
    );
    await lastValueFrom(
      skipped.intercept(createContext({ method: 'POST' }), {
        handle: () => of(null),
      }),
    );
    await expect(
      service.listOperationLogs({ resource: 'unknown' }),
    ).resolves.toMatchObject({ total: 0 });
  });

  it.each([200, 400])(
    'redactBody hides arbitrary Studio data while retaining audit attribution for HTTP %i',
    async (statusCode) => {
      class Target {}
      AuditOperation({
        action: 'import',
        resource: 'tool.studio',
        resourceIdField: 'moduleId',
        redactBody: true,
      })(Target);
      const service = new AuditOperationLogService(
        new SeedAuditOperationLogRepository(),
      );
      const interceptor = new AuditOperationLogInterceptor(
        service,
        createReflector(readMetadata(AUDIT_OPERATION_KEY, Target)),
      );
      const body = {
        contentBase64: 'cHJpdmF0ZQ==',
        values: { arbitraryField: 'Confidential customer note' },
      };
      const failure = new BadRequestException('Invalid input');
      const call = lastValueFrom(
        interceptor.intercept(
          createContext({
            body,
            headers: { authorization: 'Bearer audit-token' },
            method: 'POST',
            originalUrl: '/api/tools/studio/modules/assets/import',
            params: { moduleId: 'assets' },
            user: { username: 'operator' },
          }),
          {
            handle: () =>
              statusCode === 200 ? of({ ok: true }) : throwError(() => failure),
          },
        ),
      );
      if (statusCode === 200) await expect(call).resolves.toEqual({ ok: true });
      else await expect(call).rejects.toBe(failure);
      const logs = await service.listOperationLogs({ resource: 'tool.studio' });
      expect(logs.total).toBe(1);
      expect(logs.items[0]).toMatchObject({
        action: 'import',
        actorUsername: 'operator',
        resourceId: 'assets',
        statusCode,
        metadata: {
          body: '[REDACTED]',
          headers: { authorization: '[REDACTED]' },
        },
      });
      const stored = JSON.stringify(logs);
      expect(stored).not.toContain(body.contentBase64);
      expect(stored).not.toContain(body.values.arbitraryField);
      expect(stored).not.toContain('audit-token');
    },
  );

  it('records failed operations with error status codes', async () => {
    const repository = new SeedAuditOperationLogRepository();
    const service = new AuditOperationLogService(repository);
    const interceptor = new AuditOperationLogInterceptor(
      service,
      createReflector(undefined),
    );

    await expect(
      lastValueFrom(
        interceptor.intercept(
          createContext({
            headers: {},
            method: 'POST',
            originalUrl: '/api/core/config',
            user: { username: 'admin' },
          }),
          {
            handle: () =>
              throwError(() => new BadRequestException('Invalid config')),
          },
        ),
      ),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.listOperationLogs({ resource: '/api/core/config' }),
    ).resolves.toMatchObject({
      items: expect.arrayContaining([
        expect.objectContaining({
          statusCode: 400,
          durationMs: expect.any(Number),
          location: 'Unknown',
        }),
      ]),
    });
  });

  describe('PrismaAuditOperationLogRepository integration', () => {
    const prisma = new PrismaService();
    const repository = new PrismaAuditOperationLogRepository(prisma);
    const service = new AuditOperationLogService(repository);
    const testRunId = randomUUID().slice(0, 8);
    const requestId = `req_audit_${testRunId}`;
    const seedRequestId = `req_s7_seed_config_${testRunId}`;
    const scopedRootRequestId = `req_audit_root_${testRunId}`;
    const scopedOtherRequestId = `req_audit_other_${testRunId}`;
    const otherCleanRequestId = `req_audit_other_clean_${testRunId}`;
    const otherTenantId = `tenant_audit_${testRunId}`;
    const otherCleanLogId = `audit_other_clean_${testRunId}`;

    beforeEach(async () => {
      await cleanupTestRows();
      await prisma.tenant.upsert({
        where: { id: ROOT_TENANT_ID },
        update: {},
        create: {
          id: ROOT_TENANT_ID,
          code: 'root',
          slug: 'root',
          name: 'Root Tenant',
          status: 'active',
        },
      });
      await prisma.tenant.create({
        data: {
          id: otherTenantId,
          code: `audit-${testRunId}`,
          slug: `audit-${testRunId}`,
          name: `Audit ${testRunId}`,
          status: 'active',
        },
      });
    });

    afterEach(async () => {
      await cleanupTestRows();
    });

    afterAll(async () => {
      await prisma.$disconnect();
    });

    it('reads seeded operation logs and persists redacted operations through Prisma', async () => {
      await prisma.auditLog.create({
        data: {
          actorUsername: 'admin',
          action: 'read',
          resource: 'core.config',
          method: 'GET',
          path: '/api/core/config',
          statusCode: 200,
          ip: '127.0.0.1',
          location: 'Loopback',
          userAgent: 'jest',
          requestId: seedRequestId,
          durationMs: 14,
          metadata: {
            filter: 'current-page',
          },
        },
      });

      await expect(
        service.listOperationLogs({ resource: 'core.config', pageSize: 20 }),
      ).resolves.toEqual(
        expect.objectContaining({
          items: expect.arrayContaining([
            expect.objectContaining({
              requestId: seedRequestId,
              resource: 'core.config',
              tenantId: ROOT_TENANT_ID,
            }),
          ]),
        }),
      );

      await service.recordOperation({
        actorUsername: 'operator',
        action: 'CREATE',
        resource: `test.resource.${testRunId}`,
        method: 'POST',
        path: '/api/test',
        statusCode: 201,
        ip: '127.0.0.1',
        location: 'Loopback',
        userAgent: 'jest',
        requestId,
        durationMs: 35,
        metadata: {
          authorization: 'Bearer secret',
        },
      });

      await expect(
        service.listOperationLogs({ resource: `test.resource.${testRunId}` }),
      ).resolves.toMatchObject({
        total: 1,
        items: [
          expect.objectContaining({
            requestId,
            durationMs: 35,
            location: 'Loopback',
            metadata: {
              authorization: '[REDACTED]',
            },
          }),
        ],
      });
      await expect(
        service.listOperationLogs({
          location: 'Loopback',
          minDurationMs: 30,
          resource: `test.resource.${testRunId}`,
          status: 'success',
        }),
      ).resolves.toMatchObject({
        total: 1,
        items: [
          expect.objectContaining({
            requestId,
          }),
        ],
      });
      const page = await service.listOperationLogs({
        resource: `test.resource.${testRunId}`,
      });
      const recordedLog = page.items[0];

      await expect(service.getOperationLog(recordedLog.id)).resolves.toEqual(
        expect.objectContaining({
          id: recordedLog.id,
          requestId,
          durationMs: 35,
          location: 'Loopback',
          metadata: {
            authorization: '[REDACTED]',
          },
        }),
      );
      await expectHttpExceptionCode(
        service.deleteOperationLogs({ ids: [] }),
        'AUDIT_OPERATION_IDS_EMPTY',
      );
      await expectHttpExceptionCode(
        service.deleteOperationLogs({
          ids: [recordedLog.id, recordedLog.id],
        }),
        'AUDIT_OPERATION_ID_DUPLICATED',
      );
      await expectHttpExceptionCode(
        service.deleteOperationLogs({
          ids: [recordedLog.id, `missing_${testRunId}`],
        }),
        'AUDIT_OPERATION_LOG_NOT_FOUND',
      );
      await expect(service.getOperationLog(recordedLog.id)).resolves.toEqual(
        expect.objectContaining({
          requestId,
        }),
      );
      await expect(
        service.deleteOperationLogs({ ids: [recordedLog.id] }),
      ).resolves.toEqual({
        deleted: true,
        affected: 1,
        ids: [recordedLog.id],
      });
      await expectHttpExceptionCode(
        service.getOperationLog(recordedLog.id),
        'AUDIT_OPERATION_LOG_NOT_FOUND',
      );

      const oldRequestId = `req_old_${testRunId}`;
      const recentRequestId = `req_recent_${testRunId}`;

      await prisma.auditLog.createMany({
        data: [
          {
            actorUsername: 'operator',
            action: 'DELETE',
            createdAt: new Date('2000-01-01T00:00:00.000Z'),
            durationMs: 45,
            ip: '127.0.0.1',
            location: 'Loopback',
            method: 'DELETE',
            path: '/api/test/old',
            requestId: oldRequestId,
            resource: `test.retention.${testRunId}`,
            statusCode: 200,
            userAgent: 'jest',
          },
          {
            actorUsername: 'operator',
            action: 'DELETE',
            durationMs: 15,
            ip: '127.0.0.1',
            location: 'Loopback',
            method: 'DELETE',
            path: '/api/test/recent',
            requestId: recentRequestId,
            resource: `test.retention.${testRunId}`,
            statusCode: 200,
            userAgent: 'jest',
          },
        ],
      });
      await expect(
        service.cleanOperationLogs({ retentionDays: 3650 }),
      ).resolves.toMatchObject({
        deleted: true,
        retentionDays: 3650,
      });
      await expect(
        prisma.auditLog.findFirst({ where: { requestId: oldRequestId } }),
      ).resolves.toBeNull();
      await expect(
        prisma.auditLog.findFirst({ where: { requestId: recentRequestId } }),
      ).resolves.toMatchObject({ requestId: recentRequestId });
    });

    it('scopes Prisma operation-log operations to the request tenant', async () => {
      await runInTenant(ROOT_TENANT_ID, () =>
        service.recordOperation({
          actorUsername: 'admin',
          action: 'POST',
          resource: `tenant.audit.${testRunId}`,
          method: 'POST',
          path: '/api/test/root',
          statusCode: 201,
          ip: '127.0.0.1',
          location: 'Loopback',
          userAgent: 'jest',
          requestId: scopedRootRequestId,
          durationMs: 21,
        }),
      );
      await runInTenant(otherTenantId, () =>
        service.recordOperation({
          actorUsername: 'admin',
          action: 'POST',
          resource: `tenant.audit.${testRunId}`,
          method: 'POST',
          path: '/api/test/other',
          statusCode: 201,
          ip: '127.0.0.2',
          location: 'Loopback',
          userAgent: 'jest',
          requestId: scopedOtherRequestId,
          durationMs: 22,
        }),
      );
      await prisma.auditLog.create({
        data: {
          id: otherCleanLogId,
          tenantId: otherTenantId,
          actorUsername: 'admin',
          action: 'DELETE',
          resource: `tenant.audit.clean.${testRunId}`,
          method: 'DELETE',
          path: '/api/test/other-clean',
          statusCode: 200,
          ip: '127.0.0.3',
          location: 'Loopback',
          userAgent: 'jest',
          requestId: otherCleanRequestId,
          durationMs: 23,
          createdAt: new Date('2000-01-01T00:00:00.000Z'),
        },
      });

      const otherLog = await prisma.auditLog.findFirstOrThrow({
        where: { requestId: scopedOtherRequestId },
      });
      const rootPage = await runInTenant(ROOT_TENANT_ID, () =>
        service.listOperationLogs({
          page: 1,
          pageSize: 100,
          resource: `tenant.audit.${testRunId}`,
        }),
      );
      expect(rootPage.items.map((log) => log.requestId)).toEqual(
        expect.arrayContaining([scopedRootRequestId]),
      );
      expect(rootPage.items.map((log) => log.requestId)).not.toEqual(
        expect.arrayContaining([scopedOtherRequestId, otherCleanRequestId]),
      );

      await expectHttpExceptionCode(
        runInTenant(ROOT_TENANT_ID, () => service.getOperationLog(otherLog.id)),
        'AUDIT_OPERATION_LOG_NOT_FOUND',
      );
      await expectHttpExceptionCode(
        runInTenant(ROOT_TENANT_ID, () =>
          service.deleteOperationLogs({ ids: [otherLog.id] }),
        ),
        'AUDIT_OPERATION_LOG_NOT_FOUND',
      );
      await expect(
        prisma.auditLog.findUnique({ where: { id: otherLog.id } }),
      ).resolves.toMatchObject({ id: otherLog.id });

      await expect(
        runInTenant(otherTenantId, () => service.getOperationLog(otherLog.id)),
      ).resolves.toMatchObject({
        id: otherLog.id,
        tenantId: otherTenantId,
        requestId: scopedOtherRequestId,
      });
      await runInTenant(ROOT_TENANT_ID, () =>
        service.cleanOperationLogs({ retentionDays: 3650 }),
      );
      await expect(
        prisma.auditLog.findUnique({ where: { id: otherCleanLogId } }),
      ).resolves.toMatchObject({ id: otherCleanLogId });
    });

    async function cleanupTestRows(): Promise<void> {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            {
              requestId: {
                in: [
                  requestId,
                  seedRequestId,
                  `req_old_${testRunId}`,
                  `req_recent_${testRunId}`,
                  scopedRootRequestId,
                  scopedOtherRequestId,
                  otherCleanRequestId,
                ],
              },
            },
            { id: otherCleanLogId },
          ],
        },
      });
      await prisma.tenant.deleteMany({ where: { id: otherTenantId } });
    }
  });
});

function runInTenant<T>(tenantId: string, callback: () => T): T {
  return runWithRequestContext(
    {
      requestId: `test-${tenantId}`,
      traceId: `test-${tenantId}`,
      tenantId,
    },
    callback,
  );
}

function createReflector(options: unknown): Reflector {
  return {
    getAllAndOverride: (metadataKey: string) =>
      metadataKey === AUDIT_OPERATION_KEY ? options : undefined,
  } as unknown as Reflector;
}

function createContext(request: unknown): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    getType: () => 'http',
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({ statusCode: 200 }),
    }),
  } as ExecutionContext;
}

function readMetadata(key: string, target: object): unknown {
  return (
    Reflect as unknown as {
      getMetadata(metadataKey: string, metadataTarget: object): unknown;
    }
  ).getMetadata(key, target);
}

async function expectHttpExceptionCode(
  promise: Promise<unknown>,
  code: string,
): Promise<void> {
  try {
    await promise;
  } catch (error) {
    expect(getHttpExceptionResponse(error)).toMatchObject({ code });
    return;
  }

  throw new Error(`Expected HTTP exception code ${code}`);
}

function getHttpExceptionResponse(error: unknown): unknown {
  if (
    error &&
    typeof error === 'object' &&
    'getResponse' in error &&
    typeof error.getResponse === 'function'
  ) {
    return error.getResponse();
  }

  return undefined;
}
