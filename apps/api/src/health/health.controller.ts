import { Controller, Get, HttpCode, ServiceUnavailableException } from '@nestjs/common';

import { Public } from '../auth/public.decorator';
import { PrismaService } from '../prisma/prisma.service';

@Public()
@Controller()
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('health')
  health(): { status: string; uptime: number; version: string } {
    return {
      status: 'ok',
      uptime: Math.round(process.uptime()),
      version: process.env.npm_package_version ?? '0.1.0',
    };
  }

  @Get('ready')
  @HttpCode(200)
  async ready(): Promise<{ status: string; database: string }> {
    const database = await this.prisma.isHealthy();

    if (!database) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'La base de datos no responde',
      });
    }

    return { status: 'ready', database: 'up' };
  }
}
