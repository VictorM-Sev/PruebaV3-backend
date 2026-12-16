import { randomBytes } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import QRCode from 'qrcode';

/** Bytes del token: 32 bytes → 64 caracteres hex, lo máximo que admite `verification_token`. */
const TOKEN_BYTES = 32;

/** Formato aceptado: hex en minúsculas, de 32 (mínimo del CHECK en BD) a 64 caracteres. */
const TOKEN_PATTERN = /^[a-f0-9]{32,64}$/;

const QR_OPTIONS = { errorCorrectionLevel: 'M', margin: 1 } as const;

/**
 * Token opaco de verificación y su QR.
 * El QR lleva la URL pública con el token, nunca el id del certificado:
 * así no se puede adivinar el siguiente ni saber cuántos hay.
 */
@Injectable()
export class QrService {
  private readonly verifyBaseUrl: string;

  constructor(config: ConfigService) {
    this.verifyBaseUrl = (config.get<string>('PUBLIC_VERIFY_URL') ?? 'http://localhost:3000/verify').replace(/\/+$/, '');
  }

  static newToken(): string {
    return randomBytes(TOKEN_BYTES).toString('hex');
  }

  static isWellFormed(token: string): boolean {
    return TOKEN_PATTERN.test(token);
  }

  verificationUrl(token: string): string {
    return `${this.verifyBaseUrl}/${token}`;
  }

  toPng(token: string): Promise<Buffer> {
    return QRCode.toBuffer(this.verificationUrl(token), { ...QR_OPTIONS, type: 'png', width: 320 });
  }

  toSvg(token: string): Promise<string> {
    return QRCode.toString(this.verificationUrl(token), { ...QR_OPTIONS, type: 'svg' });
  }
}
