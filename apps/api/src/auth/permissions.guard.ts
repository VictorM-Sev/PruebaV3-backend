import { CanActivate, ExecutionContext, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { PrismaService } from '../prisma/prisma.service';
import type { Permission } from './permissions';
import { IS_PUBLIC_KEY } from './public.decorator';
import { PERMISSION_KEY, SESSION_ONLY_KEY } from './require-permission.decorator';
import { userHasPermission } from './user-has-permission';

interface SessionRequest {
  method: string;
  url: string;
  user?: { id?: unknown };
}

/**
 * Guard global de permisos (AUTH-03). Corre después de SessionGuard, que ya
 * dejó `request.user` o respondió 401.
 *
 * - La identidad sale solo de la sesión; la cabecera `x-actor-id` no cuenta.
 * - Los roles y sus permisos se leen de la base en cada petición: revocar un rol,
 *   quitarle un permiso o desactivar la cuenta corta el acceso al instante.
 * - Falla cerrado: una ruta sin `@Public`, `@SessionOnly` ni `@RequirePermission`
 *   se rechaza, para que un endpoint nuevo no quede abierto por olvido.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  private readonly logger = new Logger(PermissionsGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;

    const request = context.switchToHttp().getRequest<SessionRequest>();
    const userId = typeof request.user?.id === 'string' ? request.user.id : null;
    if (!userId) throw this.forbidden('Se requiere un usuario autenticado');

    if (this.reflector.getAllAndOverride<boolean>(SESSION_ONLY_KEY, targets)) return true;

    const permission = this.reflector.getAllAndOverride<Permission | undefined>(PERMISSION_KEY, targets);
    if (!permission) {
      this.logger.error(`${request.method} ${request.url} no declara permiso; se rechaza por defecto`);
      throw this.forbidden('Esta operación no tiene permisos configurados');
    }

    if (!(await userHasPermission(this.prisma, userId, permission))) {
      throw this.forbidden('Tu rol no tiene permiso para esta operación');
    }
    return true;
  }

  private forbidden(message: string): ForbiddenException {
    return new ForbiddenException({ code: 'FORBIDDEN', message });
  }
}
