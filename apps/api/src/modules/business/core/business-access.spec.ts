import { BadRequestException } from '@nestjs/common';
import { runWithRequestContext } from '@opencore/core';
import type { PrismaService } from '@opencore/database';
import { PrismaBusinessRepository } from './prisma-business.repository';

describe('business page export', () => {
  // No database calls are allowed before validating the controller's scope.
  const repository = new PrismaBusinessRepository({} as PrismaService);
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['core', 'leads'],
    ['core', 'opportunities'],
    ['sales', 'contacts'],
    ['sales', 'customers'],
    ['sales', 'activity'],
    ['sales', 'tasks'],
    ['sales', 'tags'],
  ] as const)('rejects %s requests for %s', async (domain, resource) => {
    await expect(
      repository.exportBusiness({ resource }, domain),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('preserves list filters and produces escaped tag names without internal IDs', async () => {
    const createdAt = new Date().toISOString();
    const list = jest.spyOn(repository, 'listTags').mockResolvedValue({
      items: [
        {
          id: 'internal',
          tenantId: 'private',
          name: ' =a,"b"',
          code: 'sales',
          enabled: true,
          createdAt,
          updatedAt: createdAt,
        },
      ],
      page: 2,
      pageSize: 1,
      total: 2,
      totalPages: 2,
    });
    const filters = {
      resource: 'tags',
      enabled: 'true',
      page: 2,
      pageSize: 1,
    } as const;
    const file = await repository.exportBusiness(filters, 'core');
    expect(list).toHaveBeenCalledWith(filters);
    expect(file).toMatchObject({ scope: 'current-page', rowCount: 1 });
    const csv = Buffer.from(file.contentBase64, 'base64').toString('utf8');
    expect(csv).toContain(`"sales","' =a,""b""","true"`);
    expect(csv).not.toMatch(/internal|private/);
  });
});

it('does not query customer and task totals for a sales-only overview', async () => {
  const sales = {
    count: jest.fn().mockResolvedValue(3),
    groupBy: jest.fn().mockResolvedValue([]),
    aggregate: jest.fn().mockResolvedValue({ _sum: { amount: null } }),
  };
  const core = {
    count: jest.fn().mockResolvedValue(7),
    groupBy: jest.fn().mockResolvedValue([]),
  };
  const repository = new PrismaBusinessRepository({
    salesLead: sales,
    salesOpportunity: sales,
    businessCustomer: core,
    businessContact: core,
    businessTask: core,
  } as unknown as PrismaService);
  const overview = (actorPermissionCodes: string[]) =>
    runWithRequestContext(
      {
        requestId: 'test',
        traceId: 'test',
        tenantId: 'test',
        actorPermissionCodes,
      },
      () => repository.getSummary(),
    );
  const salesOnly = await overview(['business:sales:read']);
  expect(salesOnly).toMatchObject({ leads: 3, opportunities: 3 });
  expect(salesOnly).not.toHaveProperty('customers');
  expect(salesOnly).not.toHaveProperty('openTasks');
  expect(core.count).not.toHaveBeenCalled();
  expect(core.groupBy).not.toHaveBeenCalled();
  await expect(
    overview(['business:sales:read', 'business:core:read']),
  ).resolves.toMatchObject({
    customers: 7,
    contacts: 7,
    openTasks: 7,
    overdueTasks: 7,
    customersByLevel: [],
  });
});
