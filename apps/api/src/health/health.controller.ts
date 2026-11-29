import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { Public } from '../auth/decorators';
import { ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('health')
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /** Liveness: the process is up. */
  @Get('live')
  live() {
    return { status: 'ok' };
  }

  /** Readiness: dependencies are reachable. */
  @Get('ready')
  async ready() {
    const database = await this.prisma.isHealthy();
    if (!database) throw new ServiceUnavailableException({ status: 'unavailable', checks: { database: 'down' } });
    return { status: 'ok', checks: { database: 'up' } };
  }
}
