import { Controller, Get, Header, Param, Query, Res, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Response } from 'express';

import { Public } from '../auth/public.decorator';
import { PublicVerificationService, type PublicVerificationResponse } from './public-verification.service';
import { QrService } from './qr.service';

/**
 * Verificación pública (QR-01). Sin sesión, con límite por IP para que
 * probar tokens al azar no sea práctico.
 */
@Public()
@UseGuards(ThrottlerGuard)
@Throttle({ default: { limit: 30, ttl: 60_000 } })
@Controller('public/verify')
export class QrController {
  constructor(
    private readonly verification: PublicVerificationService,
    private readonly qr: QrService,
  ) {}

  @Get(':token')
  @Header('Cache-Control', 'no-store')
  verify(@Param('token') token: string): Promise<PublicVerificationResponse> {
    return this.verification.verify(token);
  }

  /** QR que apunta a la página pública de verificación. `?format=svg` para vectorial; PNG por defecto. */
  @Get(':token/qr')
  async qrImage(@Param('token') token: string, @Query('format') format: string | undefined, @Res() res: Response): Promise<void> {
    await this.verification.assertPublishable(token);
    res.setHeader('Cache-Control', 'no-store');
    if (format === 'svg') {
      res.type('image/svg+xml').send(await this.qr.toSvg(token));
      return;
    }
    res.type('image/png').send(await this.qr.toPng(token));
  }
}
