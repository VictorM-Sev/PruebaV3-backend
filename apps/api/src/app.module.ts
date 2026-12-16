import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';

import { AuditModule } from './audit/audit.module';
import { requestContextMiddleware } from './audit/request-context';
import { AuthModule } from './auth/auth.module';
import { PermissionsGuard } from './auth/permissions.guard';
import { SessionGuard } from './auth/session.guard';
import { CertificatesModule } from './certificates/certificates.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { HealthModule } from './health/health.module';
import { MediaModule } from './media/media.module';
import { PrismaModule } from './prisma/prisma.module';
import { QrModule } from './qr/qr.module';
import { SignersModule } from './signers/signers.module';
import { StorageModule } from './storage/storage.module';
import { TemplatesModule } from './templates/templates.module';
import { UsersModule } from './users/users.module';
import { ReportsModule } from './reports/reports.module';
import { SettingsModule } from './settings/settings.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env'],
      cache: true,
    }),
    PrismaModule,
    AuditModule,
    AuthModule,
    HealthModule,
    TemplatesModule,
    SignersModule,
    UsersModule,
    ReportsModule,
    MediaModule,
    StorageModule,
    CertificatesModule,
    QrModule,
    SettingsModule,
    // Próximos módulos (uno por dominio, no por persona):
    // CatalogsModule, ParticipantsModule, CertificatesModule,
    // DocumentsModule, PublicModule
  ],
  providers: [
    // Toda ruta exige sesión salvo las marcadas con @Public().
    { provide: APP_GUARD, useClass: SessionGuard },
    // Después de la sesión: el rol, según permissions.ts (AUTH-03).
    { provide: APP_GUARD, useClass: PermissionsGuard },
    // Formato único de error; además deja auditados los 403.
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Request-id e IP para la auditoría, antes que cualquier guard.
    consumer.apply(requestContextMiddleware).forRoutes('{*path}');
  }
}
