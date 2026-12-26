import { MonitorHealthService } from '@opencore/monitor';
import { HealthController } from './health.controller';

function controller(fail?: string) {
  async function test(name: string) {
    return {
      name,
      status: name === fail ? ('degraded' as const) : ('ok' as const),
      latencyMs: 2,
      message: 'private trace',
    };
  }
  return new HealthController(
    new MonitorHealthService({
      checkDatabase: () => test('database'),
      checkRedis: () => test('redis'),
    }),
  );
}

describe('HealthController', () => {
  it('reports process liveness even during a database failure', () => {
    expect(controller('database').live()).toEqual({
      status: 'ok',
      service: 'opencore-api',
      version: expect.any(String),
      timestamp: expect.any(String),
      uptimeSeconds: expect.any(Number),
      checks: [{ name: 'process', status: 'ok', critical: true }],
    });
  });

  it('returns HTTP 200 only with successful critical dependencies', async () => {
    const response = { statusCode: 0 };
    expect(await controller().ready(response)).toEqual({
      status: 'ready',
      service: 'opencore-api',
      version: expect.any(String),
      timestamp: expect.any(String),
      uptimeSeconds: expect.any(Number),
      checks: ['process', 'config', 'database', 'redis'].map((name) => ({
        name,
        status: 'ok',
        critical: true,
      })),
    });
    expect(response.statusCode).toBe(200);
  });

  it.each(['database', 'redis'])(
    'returns a safe HTTP 503 when %s is unavailable',
    async (name) => {
      const response = { statusCode: 200 };
      const result = await controller(name).ready(response);
      expect(response.statusCode).toBe(503);
      expect(result.status).toBe('not_ready');
      expect(result.checks).toContainEqual({
        name,
        status: 'failed',
        critical: true,
      });
      expect(JSON.stringify(result)).not.toContain('private trace');
    },
  );
});
