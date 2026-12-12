import { UnauthorizedException } from '@nestjs/common';
import { runWithRequestContext } from '@opencore/core';
import { OperationsController } from '../../monitor/operations/operations.controller';
import { SystemManagementController } from '../system-management/system-management.controller';

const identity = {
  requestId: 'actor-test',
  traceId: 'trace',
  actorUsername: 'employee',
  actorUserId: 'user_employee',
};
const unused = {} as never;
function controllers() {
  const config = {
    rotateSecretConfig: jest.fn(),
    rotateConfigVaultKey: jest.fn(),
  };
  const repository = {
    createFileAsset: jest.fn(async (body) => ({
      ...body,
      storageKey: 'storage/test',
    })),
    updateFileAsset: jest.fn(),
  };
  const files = { storeObjectAtKey: jest.fn() };
  const scheduler = {
    dispatchDueJobs: jest.fn(),
    claimQueuedJobs: jest.fn(),
    triggerJob: jest.fn(),
  };
  return {
    config,
    repository,
    files,
    scheduler,
    system: new SystemManagementController(
      unused,
      config as never,
      unused,
      unused,
      unused,
      unused,
      unused,
      unused,
      repository as never,
      files as never,
    ),
    jobs: new OperationsController(unused, scheduler as never, unused, unused),
  };
}

describe('Authenticated request actor', () => {
  it('uses the signed-in account for secret and vault rotation', async () => {
    const { system, config } = controllers();
    await runWithRequestContext(identity, async () => {
      await system.rotateConfigSecret('test.key', {
        value: 'value',
        rotatedBy: 'impersonated',
      });
      await system.rotateConfigVaultKey({ rotatedBy: 'impersonated' });
    });
    expect(config.rotateSecretConfig).toHaveBeenCalledWith('test.key', {
      value: 'value',
      rotatedBy: 'employee',
    });
    expect(config.rotateConfigVaultKey).toHaveBeenCalledWith({
      rotatedBy: 'employee',
    });
  });

  it('keeps uploader identity consistent across file metadata and storage and immutable on edits', async () => {
    const { system, repository, files } = controllers();
    const file = {
      originalName: 'test.txt',
      mimeType: 'text/plain',
      uploadedBy: 'impersonated',
    };
    await runWithRequestContext(identity, async () => {
      await system.createFileAsset({ ...file, sizeBytes: 1 });
      await system.uploadFileAsset({ ...file, contentBase64: 'YQ==' });
      await system.updateFileAsset('f', {
        originalName: 'renamed.txt',
        uploadedBy: 'impersonated',
      });
    });
    expect(repository.createFileAsset).toHaveBeenCalledTimes(2);
    for (const [body] of repository.createFileAsset.mock.calls) {
      expect(body.uploadedBy).toBe('employee');
    }
    expect(files.storeObjectAtKey).toHaveBeenCalledWith(
      expect.objectContaining({ uploadedBy: 'employee' }),
    );
    expect(repository.updateFileAsset).toHaveBeenCalledWith('f', {
      originalName: 'renamed.txt',
    });
  });

  it('uses the authenticated actor on trigger, dispatch, and claim', async () => {
    const { jobs, scheduler } = controllers();
    const body = { actor: 'impersonated', metadata: { source: 'test' } };
    await runWithRequestContext(identity, async () => {
      await jobs.triggerJob('job', body);
      await jobs.dispatchDueJobs(body);
      await jobs.claimQueuedJobs(body);
    });
    const expected = { actor: 'employee', metadata: body.metadata };
    expect(scheduler.triggerJob).toHaveBeenCalledWith('job', expected);
    expect(scheduler.dispatchDueJobs).toHaveBeenCalledWith(expected);
    expect(scheduler.claimQueuedJobs).toHaveBeenCalledWith(expected);
  });

  it('fails closed without an authenticated identity', () => {
    const { jobs, system } = controllers();
    expect(() => jobs.triggerJob('job', { actor: 'impersonated' })).toThrow(
      UnauthorizedException,
    );
    expect(() =>
      system.rotateConfigVaultKey({ rotatedBy: 'impersonated' }),
    ).toThrow(UnauthorizedException);
  });
});
