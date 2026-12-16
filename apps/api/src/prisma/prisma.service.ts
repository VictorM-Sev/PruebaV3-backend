import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
      this.logger.log('Conexión a PostgreSQL establecida');
    } catch (error) {
      // La API debe arrancar aunque la base no esté disponible:
      // /health responde 200 y /ready responde 503 hasta que se recupere.
      this.logger.error(
        'No se pudo conectar a PostgreSQL al arrancar; /ready responderá 503',
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  /** Verificación usada por /ready. Devuelve false en lugar de lanzar. */
  async isHealthy(): Promise<boolean> {
    try {
      await this.$queryRaw`SELECT 1`;
      return true;
    } catch (error) {
      this.logger.error('Base de datos no responde', error as Error);
      return false;
    }
  }
}
