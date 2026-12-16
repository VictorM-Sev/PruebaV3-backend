import { Injectable, NotFoundException } from '@nestjs/common';
import type { CertificateStatus } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { QrService } from './qr.service';

/** Estado que ve el público; no expone la máquina de estados interna. */
export type PublicVerificationStatus = 'VALID' | 'EXPIRED' | 'REVOKED' | 'CANCELLED' | 'SUPERSEDED';

/**
 * Lo único que sale por la ruta pública. Sin cédula, correo, ids internos,
 * metadata, restricciones, motivo de revocación ni plantilla.
 */
export interface PublicVerificationResponse {
  folio: string;
  status: PublicVerificationStatus;
  holder: string;
  type: string;
  programName: string | null;
  campusName: string | null;
  areaName: string | null;
  issueDate: string;
  expirationDate: string | null;
  revokedAt: string | null;
  pdfSha256: string | null;
  verifiedAt: string;
}

/** Estados que nunca se publican: el certificado aún no se ha emitido. */
const NOT_ISSUED: readonly CertificateStatus[] = ['DRAFT', 'PENDING_REVIEW', 'VERIFIED', 'PENDING_SIGNATURE', 'SIGNED'];

const ACTIVE: readonly CertificateStatus[] = ['ISSUED', 'AVAILABLE'];

const day = (d: Date): string => d.toISOString().slice(0, 10);

/** "María José Pérez García" → "María J. P. G.": basta para cotejar con el documento sin publicar el nombre. */
export function maskName(fullName: string): string {
  const [first, ...rest] = fullName.trim().split(/\s+/).filter(Boolean);
  if (!first) return '';
  return [first, ...rest.map((part) => `${part[0].toLocaleUpperCase('es')}.`)].join(' ');
}

@Injectable()
export class PublicVerificationService {
  constructor(private readonly prisma: PrismaService) {}

  async verify(token: string, now = new Date()): Promise<PublicVerificationResponse> {
    const cert = await this.findPublishable(token);

    let status: PublicVerificationStatus;
    if (cert.status === 'REVOKED') status = 'REVOKED';
    else if (cert.status === 'CANCELLED') status = 'CANCELLED';
    else if (cert.status === 'EXPIRED' || (cert.expirationDate && cert.expirationDate <= now)) status = 'EXPIRED';
    else if (cert.supersededBy.length > 0) status = 'SUPERSEDED';
    else status = 'VALID';

    return {
      folio: cert.folio,
      status,
      holder: maskName(cert.participantNameSnapshot),
      type: cert.type,
      programName: cert.programNameSnapshot ?? cert.academicProgramLegacy,
      campusName: cert.campusNameSnapshot,
      areaName: cert.areaNameSnapshot,
      issueDate: day(cert.issueDate),
      expirationDate: cert.expirationDate ? day(cert.expirationDate) : null,
      revokedAt: cert.revokedAt ? cert.revokedAt.toISOString() : null,
      pdfSha256: cert.pdfSha256,
      verifiedAt: now.toISOString(),
    };
  }

  /** Comprueba que el token corresponde a un certificado publicable, para servir su QR. */
  async assertPublishable(token: string): Promise<void> {
    await this.findPublishable(token);
  }

  /**
   * Token mal formado, inexistente o de un certificado no emitido dan el mismo 404:
   * desde fuera no se puede distinguir un caso de otro.
   */
  private async findPublishable(token: string) {
    if (!QrService.isWellFormed(token)) throw this.notFound();
    const cert = await this.prisma.certificate.findUnique({
      where: { verificationToken: token },
      include: { supersededBy: { where: { status: { in: [...ACTIVE] } }, select: { id: true }, take: 1 } },
    });
    if (!cert || NOT_ISSUED.includes(cert.status)) throw this.notFound();
    // Un CANCELLED que nunca se emitió es un borrador descartado, no un certificado.
    if (cert.status === 'CANCELLED' && !cert.issuedAt) throw this.notFound();
    return cert;
  }

  private notFound(): NotFoundException {
    return new NotFoundException({ code: 'CERTIFICATE_NOT_FOUND', message: 'No existe un certificado con ese código de verificación' });
  }
}
