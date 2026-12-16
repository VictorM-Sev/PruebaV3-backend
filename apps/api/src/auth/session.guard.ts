import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { AuthService } from './auth.service';
import { IS_PUBLIC_KEY } from './public.decorator';

export const ACCESS_COOKIE = 'sigce_session';

/**
 * Guard global: toda ruta exige sesión salvo las marcadas con @Public().
 * Responde 401 (no autenticado); el 403 queda para "autenticado sin permiso".
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<{
      cookies?: Record<string, string>;
      user?: unknown;
    }>();

    const token = request.cookies?.[ACCESS_COOKIE];
    if (!token) {
      throw new UnauthorizedException('No hay sesión activa');
    }

    try {
      const payload = await this.auth.verifyAccess(token);
      // Los guards de dominio leen user.id; el JWT lo lleva en sub.
      request.user = { ...payload, id: payload.sub };
    } catch {
      throw new UnauthorizedException('La sesión caducó, vuelve a entrar');
    }

    return true;
  }
}
