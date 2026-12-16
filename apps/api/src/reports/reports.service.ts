import { BadRequestException, Injectable } from '@nestjs/common';
import type { CertificateStatus, Prisma } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { ReportSummaryQueryDto } from './dto/report-summary-query.dto';

/** Estados que cuentan como certificado emitido para el público. */
export const ISSUED_STATUSES: CertificateStatus[] = ['ISSUED', 'AVAILABLE'];

/** Estados en los que el certificado todavía no se ha emitido. */
export const PENDING_STATUSES: CertificateStatus[] = [
  'DRAFT',
  'PENDING_REVIEW',
  'VERIFIED',
  'PENDING_SIGNATURE',
  'SIGNED',
];

export interface ReportSummary {
  totalCertificates: number;
  issued: number;
  revoked: number;
  pending: number;
  participants: number;
  from: string;
  to: string;
}

export interface ReportProgram {
  programId: string;
  programName: string;
  total: number;
  issued: number;
  revoked: number;
}

/** Sin `from` se cuenta desde el inicio del registro; sin `to`, hasta hoy (UTC). */
const DEFAULT_FROM = '1970-01-01';
const END_OF_DAY_MS = 86_399_999;

/** Valida AAAA-MM-DD sin aceptar fechas que el calendario corrige (2026-02-31). */
function parseDate(value: string, field: 'from' | 'to'): Date {
  const date = new Date(`${value}T00:00:00.000Z`);

  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new BadRequestException({
      code: 'INVALID_DATE',
      message: `«${field}» no es una fecha válida (${value})`,
    });
  }

  return date;
}

/** `groupBy` devuelve `_count: { _all }`; se lee sin confiar en el genérico. */
function totalDe(fila: { _count?: unknown }): number {
  const cuenta = fila._count;

  if (typeof cuenta === 'object' && cuenta !== null && '_all' in cuenta) {
    const total = (cuenta as { _all?: unknown })._all;
    return typeof total === 'number' ? total : 0;
  }

  return 0;
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Indicadores del rango. `issueDate` es la fecha que se filtra (día completo,
   * en UTC) y `programId` limita a un programa. Los cuatro conteos y la lista de
   * participantes salen de la misma foto de la base.
   */
  async summary(query: ReportSummaryQueryDto): Promise<ReportSummary> {
    const fromValue = query.from ?? DEFAULT_FROM;
    const toValue = query.to ?? new Date().toISOString().slice(0, 10);
    const from = parseDate(fromValue, 'from');
    const to = parseDate(toValue, 'to');

    if (from > to) {
      throw new BadRequestException({
        code: 'INVALID_DATE_RANGE',
        message: '«from» no puede ser posterior a «to»',
      });
    }

    const where: Prisma.CertificateWhereInput = {
      issueDate: { gte: from, lte: new Date(to.getTime() + END_OF_DAY_MS) },
      ...(query.programId ? { programId: query.programId } : {}),
    };

    const [totalCertificates, issued, revoked, pending, participants] =
      await this.prisma.$transaction([
        this.prisma.certificate.count({ where }),
        this.prisma.certificate.count({ where: { ...where, status: { in: ISSUED_STATUSES } } }),
        this.prisma.certificate.count({ where: { ...where, status: 'REVOKED' } }),
        this.prisma.certificate.count({ where: { ...where, status: { in: PENDING_STATUSES } } }),
        this.prisma.certificate.groupBy({
          by: ['participantId'],
          where,
          orderBy: { participantId: 'asc' },
        }),
      ]);

    return {
      totalCertificates,
      issued,
      revoked,
      pending,
      participants: participants.length,
      from: fromValue,
      to: toValue,
    };
  }

  /**
   * Certificados agrupados por programa académico (histórico completo, sin
   * rango: el contrato de GET /reports/programs no recibe fechas). Los
   * certificados sin programa no se agrupan porque el contrato exige un uuid.
   */
  async byProgram(): Promise<ReportProgram[]> {
    const conPrograma: Prisma.CertificateWhereInput = { programId: { not: null } };

    const [totales, emitidos, revocados, programas] = await this.prisma.$transaction([
      this.prisma.certificate.groupBy({
        by: ['programId'],
        where: conPrograma,
        orderBy: { programId: 'asc' },
        _count: { _all: true },
      }),
      this.prisma.certificate.groupBy({
        by: ['programId'],
        where: { ...conPrograma, status: { in: ISSUED_STATUSES } },
        orderBy: { programId: 'asc' },
        _count: { _all: true },
      }),
      this.prisma.certificate.groupBy({
        by: ['programId'],
        where: { ...conPrograma, status: 'REVOKED' },
        orderBy: { programId: 'asc' },
        _count: { _all: true },
      }),
      this.prisma.academicProgram.findMany({ select: { id: true, name: true } }),
    ]);

    const nombres = new Map(programas.map((programa) => [programa.id, programa.name]));
    const emitidosPorPrograma = new Map(
      emitidos.map((fila) => [fila.programId, totalDe(fila)] as const),
    );
    const revocadosPorPrograma = new Map(
      revocados.map((fila) => [fila.programId, totalDe(fila)] as const),
    );

    return totales
      .flatMap((fila) => {
        if (!fila.programId) return [];

        return [
          {
            programId: fila.programId,
            programName: nombres.get(fila.programId) ?? fila.programId,
            total: totalDe(fila),
            issued: emitidosPorPrograma.get(fila.programId) ?? 0,
            revoked: revocadosPorPrograma.get(fila.programId) ?? 0,
          },
        ];
      })
      .sort((a, b) => b.total - a.total || a.programName.localeCompare(b.programName));
  }
}
