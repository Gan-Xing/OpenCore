import { Inject, Injectable } from '@nestjs/common';
import type { HealthCheckDto, HealthResponseDto } from './monitor.dto';
import {
  MONITOR_RUNTIME_DIAGNOSTICS,
  type MonitorRuntimeDiagnostics,
} from './monitor.runtime-diagnostics.service';

type Probes = Pick<MonitorRuntimeDiagnostics, 'checkDatabase' | 'checkRedis'>;
const deadlineMs = 2000;

@Injectable()
export class MonitorHealthService {
  private pending?: Promise<HealthResponseDto>;

  constructor(
    @Inject(MONITOR_RUNTIME_DIAGNOSTICS) private readonly probes: Probes,
  ) {}

  live(): HealthResponseDto {
    return this.createHealthResponse('ok', [
      { name: 'process', status: 'ok', critical: true },
    ]);
  }

  ready(): Promise<HealthResponseDto> {
    // Share in-flight checks, not the result. A failed probe should recover
    // immediately and an old success must never hide a subsequent outage.
    this.pending ??= this.checkReadiness().finally(() => {
      this.pending = undefined;
    });
    return this.pending;
  }

  private async checkReadiness(): Promise<HealthResponseDto> {
    const checks: HealthCheckDto[] = [
      { name: 'process', status: 'ok', critical: true },
      { name: 'config', status: 'ok', critical: true },
      ...(await Promise.all([
        this.check('database', () => this.probes.checkDatabase()),
        this.check('redis', () => this.probes.checkRedis()),
      ])),
    ];
    return this.createHealthResponse(
      checks.every((check) => check.status === 'ok') ? 'ready' : 'not_ready',
      checks,
    );
  }

  private async check(
    name: 'database' | 'redis',
    probe: Probes['checkDatabase'],
  ): Promise<HealthCheckDto> {
    // Only publish allow-listed names and states. Connection errors, DSNs,
    // diagnostic messages and stack traces stay out of this public endpoint.
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const ok = await Promise.race([
        probe().then((result) => result.status === 'ok'),
        new Promise<false>((resolve) => {
          timer = setTimeout(() => resolve(false), deadlineMs);
        }),
      ]);
      return { name, status: ok ? 'ok' : 'failed', critical: true };
    } catch {
      return { name, status: 'failed', critical: true };
    } finally {
      clearTimeout(timer);
    }
  }

  private createHealthResponse(
    status: HealthResponseDto['status'],
    checks: HealthCheckDto[],
  ): HealthResponseDto {
    return {
      status,
      service: 'opencore-api',
      version: process.env.OPENCORE_APP_VERSION || '0.0.0',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      checks,
    };
  }
}
