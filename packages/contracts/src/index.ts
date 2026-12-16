/**
 * Tipos compartidos entre la API y el frontend.
 * Se mantienen a mano alineados con openapi.yaml mientras no haya generación automática.
 * Regla: si cambia openapi.yaml, cambia este archivo en el mismo PR.
 */

/** Código de un rol. No es una lista cerrada: el catálogo sale de `GET /roles`. */
export type RoleCode = string;

/** `view.*` decide qué pantallas se muestran; los demás son los permisos que exigen los endpoints. */
export type Permission =
  | 'view.dashboard'
  | 'view.certificates'
  | 'view.certificate-creation'
  | 'view.qr-validation'
  | 'view.certificate-statuses'
  | 'view.signatures'
  | 'view.participants'
  | 'view.templates'
  | 'view.reports'
  | 'view.programs'
  | 'view.data-integrity'
  | 'view.campuses'
  | 'view.areas'
  | 'view.certificate-types'
  | 'view.users'
  | 'view.roles'
  | 'view.signers'
  | 'view.institution'
  | 'view.portal'
  | 'users.read'
  | 'users.write'
  | 'roles.read'
  | 'roles.write'
  | 'certificates.read'
  | 'certificates.write'
  | 'certificates.sign'
  | 'reports.read'
  | 'templates.read'
  | 'templates.write'
  | 'signers.read'
  | 'signers.write'
  | 'media.read'
  | 'media.write'
  | 'institution.read'
  | 'institution.write';

export type CertificateStatus =
  | 'DRAFT'
  | 'PENDING_REVIEW'
  | 'VERIFIED'
  | 'PENDING_SIGNATURE'
  | 'SIGNED'
  | 'ISSUED'
  | 'AVAILABLE'
  | 'CANCELLED'
  | 'REVOKED'
  | 'EXPIRED';

export interface ApiError {
  statusCode: number;
  code: string;
  message: string;
  path?: string;
  requestId?: string | null;
  timestamp?: string;
}

export interface Paginated<T> {
  items: T[];
  nextCursor: string | null;
}

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  roles: RoleCode[];
  /** Suma de todos los roles activos, sin repetidos. */
  permissions: Permission[];
  mustChangePassword: boolean;
}

/** `GET /roles`. Las vistas y los permisos de datos se editan por separado. */
export interface Role {
  id: string;
  code: RoleCode;
  label: string;
  description: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  views: Extract<Permission, `view.${string}`>[];
  permissions: Exclude<Permission, `view.${string}`>[];
  userCount: number;
}

/** Estados que consideran un certificado válido para el público. */
export const PUBLICLY_VALID_STATUSES: readonly CertificateStatus[] = ['AVAILABLE'] as const;
