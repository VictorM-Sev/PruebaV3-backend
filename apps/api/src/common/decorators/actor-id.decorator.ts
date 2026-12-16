import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/** Forma mínima de la petición que hace falta para resolver al autor. */
interface ActorRequest {
  user?: { id?: unknown };
}

/**
 * Autor del cambio, tomado solo de la sesión que validó SessionGuard. La
 * cabecera `x-actor-id` que servía de puente ya no se acepta: cualquiera podía
 * escribirla y firmar la auditoría con el nombre de otro.
 */
export const ActorId = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string | null => {
    const sessionUser = context.switchToHttp().getRequest<ActorRequest>().user?.id;

    return typeof sessionUser === 'string' && sessionUser.trim().length > 0
      ? sessionUser.trim()
      : null;
  },
);
