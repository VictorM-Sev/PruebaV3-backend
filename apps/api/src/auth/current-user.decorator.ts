import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface SessionUser {
  sub: string;
  id: string;
  email: string;
  fullName: string;
  roles: string[];
  mustChangePassword: boolean;
}

/** Inyecta el usuario de la sesión validada por SessionGuard. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): SessionUser => {
    const request = ctx.switchToHttp().getRequest<{ user?: SessionUser }>();
    if (!request.user) {
      throw new Error('CurrentUser se usó en una ruta pública: falta @Public() en la ruta de login');
    }
    return request.user;
  },
);
