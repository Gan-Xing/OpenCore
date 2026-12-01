import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { BusinessLifecycleController } from './lifecycle.controller';
import { BusinessLifecycleRepository } from './lifecycle.repository';

describe('authenticated lifecycle operator', () => {
  let app: INestApplication;
  let origin: string;
  const repository = {
    enterPool: jest.fn(),
    claimPoolEntry: jest.fn(),
    assignPoolEntry: jest.fn(),
    transferPoolEntry: jest.fn(),
    recyclePoolEntry: jest.fn(),
    changeCustomerStage: jest.fn(),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [BusinessLifecycleController],
      providers: [
        { provide: BusinessLifecycleRepository, useValue: repository },
      ],
    }).compile();
    app = module.createNestApplication();
    // The authentication guard normally attaches this principal before dispatch.
    app.use(
      (
        req: { user?: { username: string } },
        _res: unknown,
        next: () => void,
      ) => {
        req.user = { username: 'sales-rep' };
        next();
      },
    );
    await app.listen(0, '127.0.0.1');
    origin = await app.getUrl();
  });

  afterAll(async () => {
    await app.close();
  });

  const cases: Array<{
    method: keyof typeof repository;
    endpoint: string;
    body: Record<string, string>;
  }> = [
    {
      method: 'enterPool',
      endpoint: 'pool',
      body: { targetType: 'customer', targetId: 'c1' },
    },
    {
      method: 'claimPoolEntry',
      endpoint: 'pool/p1/claim',
      body: { actor: 'admin' },
    },
    {
      method: 'assignPoolEntry',
      endpoint: 'pool/p1/assign',
      body: { toOwner: 'sales-owner' },
    },
    {
      method: 'transferPoolEntry',
      endpoint: 'pool/p1/transfer',
      body: { toOwner: 'sales-owner' },
    },
    {
      method: 'recyclePoolEntry',
      endpoint: 'pool/p1/recycle',
      body: { reason: 'returned' },
    },
    {
      method: 'changeCustomerStage',
      endpoint: 'customers/c1/stage',
      body: { toStage: 'won' },
    },
  ];

  it.each(cases)(
    'uses the signed-in username for $method',
    async ({ method, endpoint, body }) => {
      const response = await fetch(origin + '/business/lifecycle/' + endpoint, {
        method: method === 'enterPool' ? 'POST' : 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      expect(response.ok).toBe(true);
      expect(repository[method].mock.lastCall?.at(-1)).toEqual({
        ...body,
        actor: 'sales-rep',
      });
    },
  );
});
