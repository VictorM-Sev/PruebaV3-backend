import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';

import { PublicVerificationService } from './public-verification.service';
import { QrController } from './qr.controller';
import { QrService } from './qr.service';

@Module({
  // El límite real lo fija @Throttle en el controlador; esto solo registra el almacén en memoria.
  imports: [ThrottlerModule.forRoot([{ name: 'default', limit: 30, ttl: 60_000 }])],
  controllers: [QrController],
  providers: [QrService, PublicVerificationService],
  // PDF-01 usará QrService para incrustar el QR en el PDF.
  exports: [QrService],
})
export class QrModule {}
