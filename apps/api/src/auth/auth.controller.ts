import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';

import { AUDIT_ACTIONS, AuditService } from '../audit/audit.service';
import { currentRequestContext } from '../audit/request-context';
import { AuthService } from './auth.service';
import { CurrentUser } from './current-user.decorator';
import type { SessionPayload } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { LoginLockedException, LoginRateLimiterService } from './login-rate-limiter.service';
import { Public } from './public.decorator';
import { SessionOnly } from './require-permission.decorator';
import { ACCESS_COOKIE } from './session.guard';

const REFRESH_COOKIE = 'sigce_refresh';
const ACCESS_MAX_AGE = 15 * 60 * 1000;
const REFRESH_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly audit: AuditService,
    private readonly limiter: LoginRateLimiterService,
  ) {}

  private cookieOptions(maxAge: number) {
    return {
      httpOnly: true,
      sameSite: 'lax' as const,
      // COOKIE_SECURE=false permite probar en http (p. ej. Docker en local);
      // sin definir, queda activa en producción como antes.
      secure: process.env.COOKIE_SECURE
        ? process.env.COOKIE_SECURE === 'true'
        : process.env.NODE_ENV === 'production',
      path: '/',
      maxAge,
    };
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ user: unknown; mustChangePassword: boolean }> {
    const email = dto.email.trim().toLowerCase();
    const ip = currentRequestContext()?.ip ?? ((req.ip ?? req.socket?.remoteAddress ?? '').slice(0, 45) || null);
    let result: Awaited<ReturnType<AuthService['login']>>;
    try {
      this.limiter.assertAllowed(email, ip);
      result = await this.auth.login(dto.email, dto.password);
    } catch (error) {
      if (error instanceof LoginLockedException) {
        res.setHeader('Retry-After', String(error.retryAfterSeconds));
        await this.audit.recordAccess({
          action: AUDIT_ACTIONS.loginFailed,
          entity: 'User',
          actorId: null,
          after: { email, reason: error.message },
        });
      } else if (error instanceof UnauthorizedException) {
        this.limiter.recordFailure(email, ip);
        // Solo el correo intentado: la contraseña nunca se registra.
        await this.audit.recordAccess({
          action: AUDIT_ACTIONS.loginFailed,
          entity: 'User',
          actorId: null,
          after: { email, reason: error.message },
        });
      }
      throw error;
    }

    this.limiter.resetEmail(email);

    await this.audit.recordAccess({
      action: AUDIT_ACTIONS.loginSucceeded,
      entity: 'User',
      entityId: result.user.id,
      actorId: result.user.id,
    });

    // Los tokens viajan solo en cookies httpOnly: el JavaScript del navegador no los ve.
    res.cookie(ACCESS_COOKIE, result.accessToken, this.cookieOptions(ACCESS_MAX_AGE));
    res.cookie(REFRESH_COOKIE, result.refreshToken, this.cookieOptions(REFRESH_MAX_AGE));

    return { user: result.user, mustChangePassword: result.mustChangePassword };
  }

  @Public()
  @Post('refresh')
  @HttpCode(204)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const incoming = (req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE];
    const tokens = await this.auth.refresh(incoming);

    res.cookie(ACCESS_COOKIE, tokens.accessToken, this.cookieOptions(ACCESS_MAX_AGE));
    res.cookie(REFRESH_COOKIE, tokens.refreshToken, this.cookieOptions(REFRESH_MAX_AGE));
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    // La ruta es pública (se puede salir con la sesión caducada): el actor sale del token si aún vale.
    const token = (req.cookies as Record<string, string> | undefined)?.[ACCESS_COOKIE];
    const actorId = token ? await this.auth.verifyAccess(token).then((p) => p.sub, () => null) : null;
    await this.audit.recordAccess({
      action: AUDIT_ACTIONS.logout,
      entity: 'User',
      entityId: actorId,
      actorId,
    });

    res.clearCookie(ACCESS_COOKIE, { path: '/' });
    res.clearCookie(REFRESH_COOKIE, { path: '/' });
  }

  @Get('me')
  @SessionOnly()
  async me(@CurrentUser() session: SessionPayload): Promise<unknown> {
    const user = await this.auth.profile(session.sub);
    return {
      id: user.sub,
      email: user.email,
      fullName: user.fullName,
      roles: user.roles,
      permissions: user.permissions,
      mustChangePassword: user.mustChangePassword,
    };
  }
}
