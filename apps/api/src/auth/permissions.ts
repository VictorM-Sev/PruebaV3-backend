/**
 * Permisos que existen en la API. Qué rol tiene cada uno vive en la base
 * (`role_permissions`, USR-02); los roles de partida están en
 * `prisma/default-roles.json`. Cada endpoint declara uno con `@RequirePermission`.
 */
export const PERMISSIONS = [
  'users.read',
  'users.write',
  'roles.read',
  'roles.write',
  'certificates.read',
  'certificates.write',
  'certificates.sign',
  'reports.read',
  'templates.read',
  'templates.write',
  'signers.read',
  'signers.write',
  'media.read',
  'media.write',
  'institution.read',
  'institution.write',
] as const;

/**
 * Vistas del menú (AUTH-06): qué pantallas muestra el frontend. Van aparte
 * porque un endpoint no se protege con una vista: `@RequirePermission` no las acepta.
 */
export const VIEWS = [
  'view.dashboard',
  'view.certificates',
  'view.certificate-creation',
  'view.qr-validation',
  'view.certificate-statuses',
  'view.signatures',
  'view.participants',
  'view.templates',
  'view.reports',
  'view.programs',
  'view.data-integrity',
  'view.campuses',
  'view.areas',
  'view.certificate-types',
  'view.users',
  'view.roles',
  'view.signers',
  'view.institution',
  'view.portal',
] as const;

export type Permission = (typeof PERMISSIONS)[number];
export type View = (typeof VIEWS)[number];

/** Lo que recibe el frontend en la sesión: vistas y permisos de datos. */
export type SessionPermission = View | Permission;

/**
 * Lectura que necesita cada pantalla (USR-03). Marcar la vista la incluye, para
 * que nadie abra una pantalla y reciba 403. Nunca da permisos de escritura.
 */
const VIEW_READS: Partial<Record<View, readonly Extract<Permission, `${string}.read`>[]>> = {
  'view.certificates': ['certificates.read'],
  'view.certificate-statuses': ['certificates.read'],
  'view.signatures': ['certificates.read', 'signers.read'],
  'view.templates': ['templates.read', 'media.read'],
  'view.reports': ['reports.read'],
  'view.users': ['users.read', 'roles.read'],
  'view.roles': ['roles.read'],
  'view.signers': ['signers.read', 'media.read'],
  'view.institution': ['institution.read'],
};

/** Nombres que, guardados en un rol, conceden `permission`: él mismo y las vistas que lo incluyen. */
export function grantedBy(permission: Permission): SessionPermission[] {
  const views = VIEWS.filter((view) => (VIEW_READS[view] as readonly Permission[] | undefined)?.includes(permission));
  return [permission, ...views];
}

/** Permisos efectivos, en orden y sin repetidos. Un nombre de la base que ya no exista en el código se ignora. */
export function effectivePermissions(stored: Iterable<string>): SessionPermission[] {
  const names = new Set(stored);
  return [
    ...VIEWS.filter((view) => names.has(view)),
    ...PERMISSIONS.filter((permission) => grantedBy(permission).some((name) => names.has(name))),
  ];
}
