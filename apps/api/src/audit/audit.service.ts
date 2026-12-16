import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { currentRequestContext } from './request-context';

/** Catálogo único de acciones auditadas: un nombre por hecho, en pasado. */
export const AUDIT_ACTIONS = {
  loginSucceeded: 'AUTH_LOGIN_SUCCEEDED',
  loginFailed: 'AUTH_LOGIN_FAILED',
  logout: 'AUTH_LOGOUT',
  accessDenied: 'ACCESS_DENIED',
  userCreated: 'USER_CREATED',
  userUpdated: 'USER_UPDATED',
  userRolesChanged: 'USER_ROLES_CHANGED',
  userStatusChanged: 'USER_STATUS_CHANGED',
  roleCreated: 'ROLE_CREATED',
  roleUpdated: 'ROLE_UPDATED',
  roleStatusChanged: 'ROLE_STATUS_CHANGED',
  roleDeleted: 'ROLE_DELETED',
  signerCreated: 'SIGNER_CREATED',
  signerUpdated: 'SIGNER_UPDATED',
  signerStatusChanged: 'SIGNER_STATUS_CHANGED',
  templateCreated: 'TEMPLATE_CREATED',
  templateUpdated: 'TEMPLATE_UPDATED',
  templateDeleted: 'TEMPLATE_DELETED',
  templateStatusChanged: 'TEMPLATE_STATUS_CHANGED',
  templateDuplicated: 'TEMPLATE_DUPLICATED',
  mediaUploaded: 'MEDIA_UPLOADED',
  mediaDeleted: 'MEDIA_DELETED',
  institutionSettingsUpdated: 'INSTITUTION_SETTINGS_UPDATED',
  certificateStatusChanged: 'CERTIFICATE_STATUS_CHANGED',
} as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS];

export interface AuditInput {
  action: AuditAction;
  entity: string;
  entityId?: string | null;
  /** Si no se indica, se toma el usuario de la sesión de la petición en curso. */
  actorId?: string | null;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}

type AuditWriter = Pick<Prisma.TransactionClient, 'auditLog'>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function asUuid(value: unknown): string | null {
  return typeof value === 'string' && UUID.test(value) ? value : null;
}

/**
 * Escribe en audit_logs quién hizo qué, desde qué IP y en qué petición.
 * IP y request-id salen del contexto de la petición, nunca del cuerpo ni de
 * cabeceras que el cliente controle (salvo el request-id, que solo correlaciona).
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Para cambios de datos: pásale la transacción y la auditoría se guarda o se
   * pierde junto con el cambio.
   */
  async record(input: AuditInput, tx?: AuditWriter): Promise<void> {
    const ctx = currentRequestContext();
    const actorId =
      input.actorId !== undefined ? asUuid(input.actorId) : asUuid(ctx?.request.user?.id);

    await (tx ?? this.prisma).auditLog.create({
      data: {
        actorId,
        action: input.action,
        entity: input.entity,
        entityId: input.entityId ?? null,
        before: input.before ? (input.before as Prisma.InputJsonValue) : Prisma.DbNull,
        after: input.after ? (input.after as Prisma.InputJsonValue) : Prisma.DbNull,
        ipAddress: ctx?.ip ?? null,
        requestId: ctx?.requestId ?? null,
      },
    });
  }

  /**
   * Para accesos (login, logout, rechazos): si la auditoría falla se anota en
   * el log del servidor, pero la respuesta al usuario no cambia.
   */
  async recordAccess(input: AuditInput): Promise<void> {
    try {
      await this.record(input);
    } catch (error) {
      this.logger.error(
        `No se pudo auditar ${input.action}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}
