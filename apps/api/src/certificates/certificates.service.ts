import { randomBytes } from 'node:crypto';

import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type Certificate, type CertificateEvent, type CertificateStatus } from '@prisma/client';

import { AUDIT_ACTIONS, AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { QrService } from '../qr/qr.service';
import { assertStateTransition } from './certificate-state-machine';
import {
  ChangeCertificateStatusDto,
  CreateCertificateDto,
  QueryCertificateDto,
  UpdateCertificateDto,
} from './dto/certificate.dto';

const EDITABLE_STATUSES: readonly CertificateStatus[] = ['DRAFT', 'PENDING_REVIEW'];

export interface CertificateResponse {
  id: string;
  folio: string;
  participantId: string;
  participantName: string;
  programId: string | null;
  programName: string;
  campusId: string | null;
  campusName: string | null;
  academicAreaId: string | null;
  certificateTypeId: string | null;
  templateId: string | null;
  type: string;
  status: CertificateStatus;
  issueDate: string;
  expirationDate: string | null;
  verificationUrl: string;
  pdfSha256: string | null;
  metadata: Prisma.JsonValue | null;
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
  events?: CertificateEvent[];
}

export interface CertificateListResult {
  items: CertificateResponse[];
  nextCursor: string | null;
}

function parseDate(value: string, field: string): Date {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new BadRequestException({ code: 'INVALID_DATE', message: `${field} no es una fecha válida` });
  }
  return date;
}

function assertExpirationValid(issueDate: Date, expirationDate: Date | null): void {
  if (expirationDate && expirationDate <= issueDate) {
    throw new BadRequestException({ code: 'INVALID_DATE_RANGE', message: 'La fecha de expiración debe ser posterior a la emisión' });
  }
}

@Injectable()
export class CertificatesService {
  private readonly verifyBaseUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
    @Optional() private readonly audit?: AuditService,
  ) {
    this.verifyBaseUrl = (config.get<string>('PUBLIC_VERIFY_URL') ?? 'http://localhost:3000/verify').replace(/\/+$/, '');
  }

  /** Lista certificados paginados por cursor (`status`, `q`, `cursor`, `limit`). */
  async list(query: QueryCertificateDto): Promise<CertificateListResult> {
    const limit = query.limit ?? 25;
    if (query.cursor) await this.findRecordOrFail(query.cursor);
    const rows = await this.prisma.certificate.findMany({
      where: {
        ...(query.status && { status: query.status }),
        ...(query.q && {
          OR: [
            { folio: { contains: query.q, mode: 'insensitive' } },
            { participantNameSnapshot: { contains: query.q, mode: 'insensitive' } },
            { cedulaSnapshot: { contains: query.q, mode: 'insensitive' } },
          ],
        }),
      },
      take: limit,
      ...(query.cursor && { cursor: { id: query.cursor }, skip: 1 }),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return { items: rows.map((r) => this.toResponse(r)), nextCursor: rows.length === limit ? rows[rows.length - 1].id : null };
  }

  async findOne(id: string): Promise<CertificateResponse> {
    const row = await this.prisma.certificate.findUnique({
      where: { id },
      include: { events: { orderBy: [{ changedAt: 'asc' }, { id: 'asc' }] } },
    });
    if (!row) throw new NotFoundException({ code: 'NOT_FOUND', message: 'El certificado especificado no existe' });
    return this.toResponse(row);
  }

  /** Crea certificado en DRAFT, reserva folio atómicamente y audita en `certificate_events`. */
  async create(dto: CreateCertificateDto, actorId: string | null): Promise<CertificateResponse> {
    const issueDate = dto.issueDate ? parseDate(dto.issueDate, 'issueDate') : new Date();
    const expirationDate = dto.expirationDate ? parseDate(dto.expirationDate, 'expirationDate') : null;
    assertExpirationValid(issueDate, expirationDate);
    const refs = await this.validateReferences(dto);
    const unit = (dto.type ?? refs.certType?.code ?? refs.program?.kind ?? 'CAP').trim().toUpperCase();

    const created = await this.prisma.$transaction(async (tx) => {
      const folio = await this.reserveFolio(tx, issueDate.getUTCFullYear(), unit);
      const cert = await tx.certificate.create({
        data: {
          folio,
          type: unit.slice(0, 32),
          status: 'DRAFT',
          participantId: refs.participant!.id,
          participantNameSnapshot: `${refs.participant!.firstName} ${refs.participant!.lastName}`.trim(),
          participantEmailSnapshot: refs.participant!.email,
          cedulaSnapshot: refs.participant!.cedula,
          academicAreaId: refs.area?.id ?? refs.program!.academicAreaId ?? null,
          ...this.relationFields(refs, false),
          issueDate,
          expirationDate,
          verificationToken: QrService.newToken(),
          metadata: dto.metadata as Prisma.InputJsonValue | undefined,
          createdBy: actorId ?? undefined,
        },
      });
      const event = await this.appendEvent(tx, cert.id, null, 'DRAFT', actorId, dto.reason ?? 'Creación de solicitud de certificado', 'CERTIFICATE_CREATED');
      return { ...cert, events: [event] };
    });
    return this.toResponse(created);
  }

  /** Actualiza campos editables y registra evento append-only en la misma transacción. */
  async update(id: string, dto: UpdateCertificateDto, actorId: string | null): Promise<CertificateResponse> {
    const existing = await this.findRecordOrFail(id);
    if (!EDITABLE_STATUSES.includes(existing.status)) {
      throw new ConflictException({ code: 'CERTIFICATE_NOT_EDITABLE', message: `No se puede editar un certificado en estado ${existing.status}` });
    }
    const { reason, ...patch } = dto;
    if (Object.values(patch).every((v) => v === undefined)) {
      throw new BadRequestException({ code: 'EMPTY_UPDATE', message: 'Debe enviar al menos un campo a actualizar' });
    }
    const issueDate = dto.issueDate ? parseDate(dto.issueDate, 'issueDate') : existing.issueDate;
    const expirationDate = dto.expirationDate === undefined ? existing.expirationDate : dto.expirationDate === null ? null : parseDate(dto.expirationDate, 'expirationDate');
    assertExpirationValid(issueDate, expirationDate);
    const refs = await this.validateReferences(dto);

    const updated = await this.prisma.$transaction(async (tx) => {
      const cert = await tx.certificate.update({
        where: { id },
        data: {
          ...this.relationFields(refs, true),
          ...(dto.type !== undefined && { type: dto.type.trim().toUpperCase().slice(0, 32) }),
          ...(dto.issueDate !== undefined && { issueDate }),
          ...(dto.expirationDate !== undefined && { expirationDate }),
          ...(dto.metadata !== undefined && { metadata: dto.metadata as Prisma.InputJsonValue }),
        },
      });
      const event = await this.appendEvent(tx, id, existing.status, cert.status, actorId, reason ?? 'Actualización de solicitud de certificado', 'CERTIFICATE_UPDATED');
      return { ...cert, events: [event] };
    });
    return this.toResponse(updated);
  }

  /** Ejecuta una transición válida de la máquina de 8 estados y audita en `certificate_events`. */
  async changeStatus(
    id: string,
    dto: ChangeCertificateStatusDto,
    actorId: string | null,
    sessionPermissions?: readonly string[],
  ): Promise<CertificateResponse> {
    if (!actorId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Se requiere usuario autenticado' });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.certificate.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'El certificado especificado no existe' });
      }

      const activeRoles = await tx.userRole.findMany({
        where: { userId: actorId, revokedAt: null, user: { status: 'ACTIVE' }, role: { isActive: true } },
        select: { role: { select: { code: true } } },
      });
      assertStateTransition(existing.status, dto.targetState, {
        roles: activeRoles.map((r) => String(r.role.code)),
        permissions: sessionPermissions,
      });

      const isIssuance = dto.targetState === 'ISSUED' || dto.targetState === 'AVAILABLE';
      let cert: Certificate;
      try {
        cert = await tx.certificate.update({
          where: { id },
          data: {
            status: dto.targetState,
            ...(isIssuance && {
              issuedAt: existing.issuedAt ?? new Date(),
              issuedBy: existing.issuedBy ?? actorId,
            }),
          },
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new ConflictException({
            code: 'ACTIVE_CERTIFICATE_EXISTS',
            message: 'El participante ya tiene un certificado vigente para este programa',
          });
        }
        throw error;
      }

      const comment = dto.reason?.trim() || 'Cambio de estado de certificado';
      const event = await this.appendEvent(
        tx,
        id,
        existing.status,
        dto.targetState,
        actorId,
        comment,
        'CERTIFICATE_STATUS_CHANGED',
      );
      await this.audit?.record(
        {
          action: AUDIT_ACTIONS.certificateStatusChanged,
          entity: 'Certificate',
          entityId: id,
          actorId,
          before: { status: existing.status },
          after: { status: dto.targetState, comment },
        },
        tx,
      );
      return { ...cert, events: [event] };
    });

    return this.toResponse(updated);
  }

  private async validateReferences(dto: CreateCertificateDto | UpdateCertificateDto) {
    const [participant, program, campus, area, certType, template] = await Promise.all([
      dto.participantId ? this.prisma.participant.findUnique({ where: { id: dto.participantId } }) : null,
      dto.programId ? this.prisma.academicProgram.findUnique({ where: { id: dto.programId } }) : null,
      dto.campusId ? this.prisma.campus.findUnique({ where: { id: dto.campusId } }) : null,
      dto.academicAreaId ? this.prisma.academicArea.findUnique({ where: { id: dto.academicAreaId } }) : null,
      dto.certificateTypeId ? this.prisma.certificateType.findUnique({ where: { id: dto.certificateTypeId } }) : null,
      dto.templateId ? this.prisma.certificateTemplate.findUnique({ where: { id: dto.templateId } }) : null,
    ]);
    const missing: Array<[string | undefined, unknown, string, string]> = [
      [dto.participantId, participant, 'PARTICIPANT_NOT_FOUND', 'El participante especificado no existe'],
      [dto.programId, program, 'PROGRAM_NOT_FOUND', 'El programa académico especificado no existe'],
      [dto.campusId, campus, 'CAMPUS_NOT_FOUND', 'El recinto especificado no existe'],
      [dto.academicAreaId, area, 'AREA_NOT_FOUND', 'El área académica especificada no existe'],
      [dto.certificateTypeId, certType, 'CERTIFICATE_TYPE_NOT_FOUND', 'El tipo de certificado especificado no existe'],
      [dto.templateId, template, 'TEMPLATE_NOT_FOUND', 'La plantilla especificada no existe'],
    ];
    for (const [id, record, code, message] of missing) {
      if (id && !record) throw new NotFoundException({ code, message });
    }
    if (participant && (!participant.firstName?.trim() || !participant.lastName?.trim())) {
      throw new BadRequestException({ code: 'PARTICIPANT_INCOMPLETE', message: 'El participante tiene datos incompletos' });
    }
    if (program && program.isActive === false) throw new BadRequestException({ code: 'PROGRAM_INACTIVE', message: 'El programa académico especificado está inactivo' });
    if (campus && campus.isActive === false) throw new BadRequestException({ code: 'CAMPUS_INACTIVE', message: 'El recinto especificado está inactivo' });
    return { participant, program, campus, area, certType, template };
  }

  private relationFields(refs: Awaited<ReturnType<CertificatesService['validateReferences']>>, includeParticipant: boolean) {
    return {
      ...(includeParticipant && refs.participant && {
        participantId: refs.participant.id,
        participantNameSnapshot: `${refs.participant.firstName} ${refs.participant.lastName}`.trim(),
        participantEmailSnapshot: refs.participant.email,
        cedulaSnapshot: refs.participant.cedula,
      }),
      ...(refs.program && { programId: refs.program.id, programNameSnapshot: refs.program.name, programCodeSnapshot: refs.program.code }),
      ...(refs.campus && { campusId: refs.campus.id, campusNameSnapshot: refs.campus.name }),
      ...(refs.area && { academicAreaId: refs.area.id, areaNameSnapshot: refs.area.name }),
      ...(refs.certType && { certificateTypeId: refs.certType.id }),
      ...(refs.template && { templateId: refs.template.id }),
    };
  }

  private appendEvent(
    tx: Prisma.TransactionClient,
    certificateId: string,
    fromStatus: CertificateStatus | null,
    toStatus: CertificateStatus,
    actorId: string | null,
    comment: string,
    action: string,
  ) {
    return tx.certificateEvent.create({
      data: { certificateId, fromStatus, toStatus, changedBy: actorId ?? undefined, comment: comment.trim(), metadata: { action } },
    });
  }

  private async reserveFolio(tx: Prisma.TransactionClient, year: number, unit: string): Promise<string> {
    const cleanUnit = unit.replace(/[^A-Z0-9]/g, '').slice(0, 10) || 'GEN';
    const prefix = `UAPA-${year}-${cleanUnit}-`;
    if (typeof (tx as unknown as { $executeRaw?: unknown }).$executeRaw === 'function') {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${prefix}))`;
    }
    const latest = await tx.certificate.findFirst({ where: { folio: { startsWith: prefix } }, orderBy: { folio: 'desc' }, select: { folio: true } });
    const lastNum = latest ? Number(latest.folio.slice(prefix.length)) : 0;
    return `${prefix}${String(Number.isFinite(lastNum) ? lastNum + 1 : 1).padStart(5, '0')}`;
  }

  private async findRecordOrFail(id: string): Promise<Certificate> {
    const cert = await this.prisma.certificate.findUnique({ where: { id } });
    if (!cert) throw new NotFoundException({ code: 'NOT_FOUND', message: 'El certificado especificado no existe' });
    return cert;
  }

  private toResponse(row: Certificate & { events?: CertificateEvent[] }): CertificateResponse {
    return {
      id: row.id, folio: row.folio, participantId: row.participantId, participantName: row.participantNameSnapshot,
      programId: row.programId, programName: row.programNameSnapshot ?? '', campusId: row.campusId, campusName: row.campusNameSnapshot,
      academicAreaId: row.academicAreaId, certificateTypeId: row.certificateTypeId, templateId: row.templateId,
      type: row.type, status: row.status, issueDate: row.issueDate.toISOString().slice(0, 10),
      expirationDate: row.expirationDate ? row.expirationDate.toISOString().slice(0, 10) : null,
      verificationUrl: `${this.verifyBaseUrl}/${row.verificationToken}`, pdfSha256: row.pdfSha256,
      metadata: row.metadata, createdBy: row.createdBy, createdAt: row.createdAt, updatedAt: row.updatedAt,
      ...(row.events && { events: row.events }),
    };
  }
}
