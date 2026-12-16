import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { CertificateStatus } from '@prisma/client';

type TransitionKey = `${CertificateStatus}->${CertificateStatus}`;

export interface TransitionRule {
  permission: string;
  /** Respaldo temporal mientras PR #96 (permisos dinámicos) se integra en develop. */
  fallbackRoles: readonly string[];
}

export interface TransitionActor {
  roles: readonly string[];
  permissions?: readonly string[];
}

/**
 * Tabla única de transiciones permitidas (docs/lecturas/01-dominio-estados.md).
 * Cualquier otra combinación devuelve 409 Conflict.
 */
export const ALLOWED_TRANSITIONS: Partial<Record<TransitionKey, TransitionRule>> = {
  'DRAFT->PENDING_REVIEW': { 
    permission: 'certificates.submit', 
    fallbackRoles: ['COORDINATOR', 'ADMINISTRATOR'] 
  },
  'PENDING_REVIEW->VERIFIED': { 
    permission: 'certificates.verify', 
    fallbackRoles: ['VERIFIER', 'ADMINISTRATOR'] 
  },
  'PENDING_REVIEW->DRAFT': { 
    permission: 'certificates.verify', 
    fallbackRoles: ['VERIFIER', 'ADMINISTRATOR'] 
  },
  'VERIFIED->PENDING_SIGNATURE': { 
    permission: 'certificates.request_signature', 
    fallbackRoles: ['COORDINATOR', 'ADMINISTRATOR'] 
  },
  // Temporal: valida permiso/rol hasta que exista el módulo de firmas digitales.
  'PENDING_SIGNATURE->SIGNED': { 
    permission: 'certificates.sign', 
    fallbackRoles: ['SIGNER', 'ADMINISTRATOR'] 
  },
  'PENDING_SIGNATURE->VERIFIED': { 
    permission: 'certificates.sign', 
    fallbackRoles: ['SIGNER', 'ADMINISTRATOR'] 
  },
  'SIGNED->ISSUED': { 
    permission: 'certificates.issue', 
    fallbackRoles: ['COORDINATOR', 'ADMINISTRATOR'] 
  },
  'ISSUED->AVAILABLE': { 
    permission: 'certificates.publish', 
    fallbackRoles: ['COORDINATOR', 'ADMINISTRATOR'] 
  },
};

/**
 * Valida transición y autorización. Prioriza permisos (`actor.permissions`, PR #96)
 * y cae a `fallbackRoles` solo si la sesión aún no incluye arreglo de permisos.
 */
export function assertStateTransition(
  from: CertificateStatus,
  to: CertificateStatus,
  actor: TransitionActor,
): void {
  const rule = ALLOWED_TRANSITIONS[`${from}->${to}`];
  if (!rule) {
    throw new ConflictException({
      code: 'INVALID_STATE_TRANSITION',
      message: `Transición de estado no permitida desde ${from} hacia ${to}`,
    });
  }

  const authorized = Array.isArray(actor.permissions)
    ? actor.permissions.includes(rule.permission) || actor.permissions.includes('*')
    : actor.roles.some((role) => rule.fallbackRoles.includes(role));

  if (!authorized) {
    throw new ForbiddenException({
      code: 'FORBIDDEN',
      message: `No tienes permisos para ejecutar la transición a ${to}`,
    });
  }
}
