import { Controller, Get, Module, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../common/prisma/prisma.service';
import { getEnv } from '../../config/env';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get('live')
  live() {
    return {
      status: 'ok',
      service: 'analystiq-api',
      timestamp: new Date().toISOString(),
    };
  }

  @Public()
  @Get('ready')
  async ready() {
    const env = getEnv();
    let database: 'ok' | 'error' = 'error';
    let ollama: 'ok' | 'unreachable' | 'skipped' = 'skipped';

    try {
      await this.prisma.$queryRaw`SELECT 1`;
      database = 'ok';
    } catch {
      database = 'error';
    }

    if (env.AI_PROVIDER === 'ollama') {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 1500);
        const res = await fetch(`${env.OLLAMA_BASE_URL.replace(/\/$/, '')}/api/tags`, {
          signal: controller.signal,
        });
        clearTimeout(timer);
        ollama = res.ok ? 'ok' : 'unreachable';
      } catch {
        ollama = 'unreachable';
      }
    }

    const payload = {
      status: database === 'ok' ? 'ok' : 'degraded',
      checks: {
        database,
        aiProvider: env.AI_PROVIDER,
        ollama,
      },
      timestamp: new Date().toISOString(),
    };

    if (database !== 'ok') {
      throw new ServiceUnavailableException(payload);
    }

    return payload;
  }
}

@Module({
  controllers: [HealthController],
})
export class HealthModule {}
