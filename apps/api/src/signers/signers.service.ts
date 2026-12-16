import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type Signer } from '@prisma/client';

import { AUDIT_ACTIONS, AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  ListSignersQueryDto,
  SignerInputDto,
  SignerResponse,
  SignerStatusValue,
} from './dto/signer.dto';

/** Acciones de auditoría de este módulo, tomadas del catálogo único. */
export const SIGNER_AUDIT_ACTIONS = {
  created: AUDIT_ACTIONS.signerCreated,
  updated: AUDIT_ACTIONS.signerUpdated,
  statusChanged: AUDIT_ACTIONS.signerStatusChanged,
} as const;

const AUDIT_ENTITY = 'Signer';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SignerListResult {
  items: SignerResponse[];
  nextCursor: string | null;
}

/** Datos de una fila de auditoría; la fecha la pone la base. */
interface AuditEntry {
  actorId: string;
  action: (typeof SIGNER_AUDIT_ACTIONS)[keyof typeof SIGNER_AUDIT_ACTIONS];
  signerId: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}

/** Campos que el contrato deja escribir en un firmante. */
interface SignerFields {
  fullName: string;
  position: string;
  institution: string | null;
  status: SignerStatusValue;
  signatureMediaId: string | null;
  userId: string | null;
}

@Injectable()
export class SignersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Alta: valida referencias y deja el cambio auditado en la misma transacción. */
  async create(dto: SignerInputDto, actorId: string | null): Promise<SignerResponse> {
    const actor = await this.requireActor(actorId);
    const fields = this.signerFields(dto);

    await this.ensureSignatureMedia(fields.signatureMediaId);
    await this.ensureUser(fields.userId);

    const created = await this.prisma.$transaction(async (tx) => {
      // `allowedEmails` es legado de la v0.1 y no está en el contrato: nace vacío.
      const signer = await tx.signer.create({ data: { ...fields, allowedEmails: [] } });

      await this.writeAudit(tx, {
        actorId: actor,
        action: SIGNER_AUDIT_ACTIONS.created,
        signerId: signer.id,
        after: auditSnapshot(signer),
      });

      return signer;
    });

    return toSigner(created);
  }

  async list(query: ListSignersQueryDto): Promise<SignerListResult> {
    const limit = query.limit ?? 25;

    // Un cursor inexistente revienta dentro de Prisma con 500; aquí se responde 404.
    if (query.cursor) {
      await this.findRecordOrFail(query.cursor);
    }

    const rows = await this.prisma.signer.findMany({
      where: {
        ...(query.status ? { status: query.status } : {}),
        ...(query.search
          ? {
              OR: [
                { fullName: { contains: query.search, mode: 'insensitive' } },
                { position: { contains: query.search, mode: 'insensitive' } },
                { institution: { contains: query.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      take: limit,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    });

    return {
      items: rows.map((row) => toSigner(row)),
      nextCursor: rows.length === limit ? rows[rows.length - 1].id : null,
    };
  }

  async findOne(id: string): Promise<SignerResponse> {
    return toSigner(await this.findRecordOrFail(id));
  }

  /** Edición completa del firmante, con la firma escaneada del módulo de archivos. */
  async update(id: string, dto: SignerInputDto, actorId: string | null): Promise<SignerResponse> {
    const actor = await this.requireActor(actorId);
    const existing = await this.findRecordOrFail(id);
    const fields = this.signerFields(dto);

    await this.ensureSignatureMedia(fields.signatureMediaId);
    await this.ensureUser(fields.userId, existing.id);

    const before = auditSnapshot(existing);

    const updated = await this.prisma.$transaction(async (tx) => {
      const signer = await tx.signer.update({ where: { id }, data: fields });

      await this.writeAudit(tx, {
        actorId: actor,
        action: SIGNER_AUDIT_ACTIONS.updated,
        signerId: id,
        before,
        after: auditSnapshot(signer),
      });

      return signer;
    });

    return toSigner(updated);
  }

  /** Activa o inactiva; repetir el estado actual no genera cambio ni auditoría. */
  async changeStatus(
    id: string,
    status: SignerStatusValue,
    actorId: string | null,
  ): Promise<SignerResponse> {
    const actor = await this.requireActor(actorId);
    const existing = await this.findRecordOrFail(id);

    if (existing.status === status) {
      return toSigner(existing);
    }

    const before = { status: existing.status };

    const updated = await this.prisma.$transaction(async (tx) => {
      const signer = await tx.signer.update({ where: { id }, data: { status } });

      await this.writeAudit(tx, {
        actorId: actor,
        action: SIGNER_AUDIT_ACTIONS.statusChanged,
        signerId: id,
        before,
        after: { status: signer.status },
      });

      return signer;
    });

    return toSigner(updated);
  }

  /**
   * Puerta única del flujo de firma: un firmante inactivo no puede firmar.
   * La usan los casos de uso de firma al resolver `signerId` de un certificado.
   */
  async assertCanSign(id: string): Promise<SignerResponse> {
    const signer = await this.findRecordOrFail(id);

    if (signer.status !== 'ACTIVE') {
      throw new ConflictException({
        code: 'SIGNER_INACTIVE',
        message: `El firmante «${signer.fullName}» está inactivo: actívalo antes de firmar.`,
      });
    }

    return toSigner(signer);
  }

  private async findRecordOrFail(id: string): Promise<Signer> {
    const signer = await this.prisma.signer.findUnique({ where: { id } });

    if (!signer) {
      throw new NotFoundException({
        code: 'SIGNER_NOT_FOUND',
        message: 'El firmante no existe.',
      });
    }

    return signer;
  }

  /** Sin autor no hay auditoría válida: escribir exige una sesión identificada. */
  private async requireActor(actorId: string | null): Promise<string> {
    if (!actorId) {
      throw new BadRequestException({
        code: 'ACTOR_REQUIRED',
        message: 'No hay usuario en la sesión: no se puede registrar quién hace el cambio.',
      });
    }

    if (!UUID_PATTERN.test(actorId)) {
      throw new BadRequestException({
        code: 'ACTOR_INVALID',
        message: 'El usuario de la sesión no tiene un identificador válido.',
      });
    }

    const actor = await this.prisma.user.findUnique({
      where: { id: actorId },
      select: { id: true },
    });

    if (!actor) {
      throw new BadRequestException({
        code: 'ACTOR_INVALID',
        message: 'El usuario que hace el cambio no existe.',
      });
    }

    return actor.id;
  }

  /** La firma escaneada sale del módulo de archivos y debe estar marcada como SIGNATURE. */
  private async ensureSignatureMedia(mediaId: string | null): Promise<void> {
    if (!mediaId) {
      return;
    }

    const media = await this.prisma.media.findUnique({
      where: { id: mediaId },
      select: { usage: true },
    });

    if (!media) {
      throw new BadRequestException({
        code: 'SIGNATURE_MEDIA_NOT_FOUND',
        message: 'La firma escaneada no existe en el módulo de archivos.',
      });
    }

    if (media.usage !== 'SIGNATURE') {
      throw new BadRequestException({
        code: 'SIGNATURE_MEDIA_WRONG_USAGE',
        message: `El archivo está marcado como ${media.usage}: la firma escaneada tiene que estar marcada como SIGNATURE.`,
      });
    }
  }

  /** El usuario vinculado tiene que existir y no estar ya en otro firmante. */
  private async ensureUser(userId: string | null, currentSignerId?: string): Promise<void> {
    if (!userId) {
      return;
    }

    const [user, taken] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, select: { id: true } }),
      this.prisma.signer.findUnique({ where: { userId }, select: { id: true } }),
    ]);

    if (!user) {
      throw new BadRequestException({
        code: 'SIGNER_USER_NOT_FOUND',
        message: 'El usuario que se quiere vincular no existe.',
      });
    }

    if (taken && taken.id !== currentSignerId) {
      throw new ConflictException({
        code: 'SIGNER_USER_TAKEN',
        message: 'Ese usuario ya está vinculado a otro firmante.',
      });
    }
  }

  private async writeAudit(tx: Prisma.TransactionClient, entry: AuditEntry): Promise<void> {
    await this.audit.record(
      {
        actorId: entry.actorId,
        action: entry.action,
        entity: AUDIT_ENTITY,
        entityId: entry.signerId,
        before: entry.before,
        after: entry.after,
      },
      tx,
    );
  }

  private signerFields(dto: SignerInputDto): SignerFields {
    return {
      fullName: this.requiredText(dto.fullName, 'El nombre del firmante'),
      position: this.requiredText(dto.position, 'El cargo del firmante'),
      institution: this.optionalText(dto.institution),
      status: dto.status,
      signatureMediaId: dto.signatureMediaId ?? null,
      userId: dto.userId ?? null,
    };
  }

  private requiredText(value: string, label: string): string {
    const clean = value.trim();

    if (clean.length === 0) {
      throw new BadRequestException({
        code: 'SIGNER_INVALID',
        message: `${label} no puede estar vacío.`,
      });
    }

    return clean;
  }

  private optionalText(value: string | null | undefined): string | null {
    if (value === null || value === undefined) {
      return null;
    }

    const clean = value.trim();
    return clean.length === 0 ? null : clean;
  }
}

/** Lo que queda guardado en `audit_logs`, sin campos internos ni timestamps. */
function auditSnapshot(signer: Signer): Record<string, unknown> {
  return {
    fullName: signer.fullName,
    position: signer.position,
    institution: signer.institution,
    status: signer.status,
    signatureMediaId: signer.signatureMediaId,
    userId: signer.userId,
  };
}

/** Forma exacta de Signer en el contrato: sin `updatedAt` ni `allowedEmails`. */
function toSigner(signer: Signer): SignerResponse {
  return {
    id: signer.id,
    fullName: signer.fullName,
    position: signer.position,
    institution: signer.institution,
    status: signer.status as SignerStatusValue,
    signatureMediaId: signer.signatureMediaId,
    userId: signer.userId,
    createdAt: signer.createdAt,
  };
}
