import { Controller, Get, Header, HttpStatus, Res } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { HealthResponseDto, MonitorHealthService } from '@opencore/monitor';
import type { ServerResponse } from 'node:http';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly health: MonitorHealthService) {}

  @Get('live')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({
    description: 'Process liveness probe.',
    type: HealthResponseDto,
  })
  live(): HealthResponseDto {
    return this.health.live();
  }

  @Get('ready')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({
    description: 'PostgreSQL and Redis are reachable.',
    type: HealthResponseDto,
  })
  @ApiServiceUnavailableResponse({
    description: 'A critical dependency failed or timed out.',
    type: HealthResponseDto,
  })
  async ready(
    @Res({ passthrough: true }) response: Pick<ServerResponse, 'statusCode'>,
  ): Promise<HealthResponseDto> {
    const result = await this.health.ready();
    response.statusCode =
      result.status === 'ready'
        ? HttpStatus.OK
        : HttpStatus.SERVICE_UNAVAILABLE;
    return result;
  }
}
