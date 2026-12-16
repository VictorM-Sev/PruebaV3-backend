import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Marca una ruta como accesible sin sesión.
 * Se usa solo en: /health, /ready, /auth/login, /auth/refresh y /public/verify/{token}.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
