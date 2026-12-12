import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readDatabaseOptionsFromEnv } from '@opencore/database';
import { readFileStorageOptionsFromEnv } from '@opencore/file';
import { readRedisOptionsFromEnv } from '@opencore/redis';
import { loadRuntimeConfig, RuntimeConfigError } from './runtime-config';

describe('delivery environment isolation', () => {
  const directory = mkdtempSync(join(tmpdir(), 'opencore-env-'));
  beforeAll(() => {
    writeFileSync(
      join(directory, '.env.opencore.local'),
      'LOCAL_MARKER=demo\nBLANK_MARKER=demo\n',
    );
  });
  afterAll(() => rmSync(directory, { recursive: true, force: true }));
  beforeEach(() => {
    jest.spyOn(process, 'cwd').mockReturnValue(directory);
    jest.replaceProperty(process, 'env', {
      NODE_ENV: 'test',
      BLANK_MARKER: '',
    });
  });
  afterEach(() => jest.restoreAllMocks());

  it('keeps Prisma CLI off the demo database for an explicit delivery installation', async () => {
    process.env.OPENCORE_SEED_PROFILE = 'delivery';
    const { default: config } = await import('../../../../../prisma.config');
    expect(config.datasource).toBeUndefined();
    expect(process.env.LOCAL_MARKER).toBeUndefined();
  });

  it.each([
    ['API', loadRuntimeConfig],
    ['database', readDatabaseOptionsFromEnv],
    ['file storage', readFileStorageOptionsFromEnv],
    ['Redis', readRedisOptionsFromEnv],
  ] as const)(
    '%s keeps local demo defaults out of delivery and production',
    (_, read) => {
      process.env.OPENCORE_SEED_PROFILE = 'delivery';
      read();
      expect(process.env.LOCAL_MARKER).toBeUndefined();
      delete process.env.OPENCORE_SEED_PROFILE;
      process.env.NODE_ENV = 'production';
      // The API requires explicit production infrastructure settings.
      if (read === loadRuntimeConfig)
        expect(() => read()).toThrow(RuntimeConfigError);
      else read();
      expect(process.env.LOCAL_MARKER).toBeUndefined();
      process.env.NODE_ENV = 'development';
      read();
      expect(process.env.LOCAL_MARKER).toBe('demo');
      expect(process.env.BLANK_MARKER).toBe('');
    },
  );
});
