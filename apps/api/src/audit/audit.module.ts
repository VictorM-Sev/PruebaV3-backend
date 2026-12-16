import { Global, Module } from '@nestjs/common';

import { AuditService } from './audit.service';

/** Global: cualquier módulo de dominio audita sin importarlo. */
@Global()
@Module({
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
