import { SetMetadata } from '@nestjs/common';

import type { Permission } from './permissions';

export const PERMISSION_KEY = 'permission';
export const SESSION_ONLY_KEY = 'sessionOnly';

/** El endpoint exige un rol que tenga `permission` en la base. */
export const RequirePermission = (permission: Permission) => SetMetadata(PERMISSION_KEY, permission);

/**
 * Basta con tener sesión, sea cual sea el rol (p. ej. `GET /auth/me`).
 * Es explícito a propósito: una ruta sin nada declarado se rechaza.
 */
export const SessionOnly = () => SetMetadata(SESSION_ONLY_KEY, true);
