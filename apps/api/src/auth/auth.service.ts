import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { verify } from '@node-rs/argon2';
import type { Prisma } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { effectivePermissions, type SessionPermission } from './permissions';

export interface SessionPayload {
  sub: string;
  email: string;
  fullName: string;
  roles: string[];
  mustChangePassword: boolean;
}

/** Lo que se responde al cliente. Los permisos no van en el token: quedarían viejos al cambiar un rol. */
export interface SessionProfile extends SessionPayload {
  permissions: SessionPermission[];
}

const USER_WITH_ROLES = {
  roles: { include: { role: { include: { permissions: true } } } },
} satisfies Prisma.UserInclude;

type UserWithRoles = Prisma.UserGetPayload<{ include: typeof USER_WITH_ROLES }>;

export interface LoginResult {
  user: {
    id: string;
    email: string;
    fullName: string;
    roles: string[];
    permissions: SessionPermission[];
    mustChangePassword: boolean;
  };
  mustChangePassword: boolean;
  accessToken: string;
  refreshToken: string;
}

const ACCESS_TTL = '15m';
const REFRESH_TTL = '7d';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  private accessSecret(): string {
    const secret = process.env.JWT_ACCESS_SECRET;
    if (!secret) throw new Error('Falta JWT_ACCESS_SECRET en el entorno');
    return secret;
  }

  private refreshSecret(): string {
    const secret = process.env.JWT_REFRESH_SECRET;
    if (!secret) throw new Error('Falta JWT_REFRESH_SECRET en el entorno');
    return secret;
  }

  /** Comprueba correo y contraseña. Mensaje idéntico en ambos fallos para no filtrar qué correo existe. */
  async validate(email: string, password: string): Promise<SessionProfile> {
    const invalid = new UnauthorizedException('Correo o contraseña incorrectos');

    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      include: USER_WITH_ROLES,
    });

    if (!user || !user.passwordHash) throw invalid;
    if (user.status !== 'ACTIVE') throw new UnauthorizedException('La cuenta no está activa');

    const matches = await verify(user.passwordHash, password).catch(() => false);
    if (!matches) throw invalid;

    return this.toProfile(user);
  }

  async login(email: string, password: string): Promise<LoginResult> {
    const { permissions, ...payload } = await this.validate(email, password);

    await this.prisma.user.update({
      where: { id: payload.sub },
      data: { lastLoginAt: new Date() },
    });

    return {
      user: {
        id: payload.sub,
        email: payload.email,
        fullName: payload.fullName,
        roles: payload.roles,
        permissions,
        mustChangePassword: payload.mustChangePassword,
      },
      mustChangePassword: payload.mustChangePassword,
      accessToken: await this.signAccess(payload),
      refreshToken: await this.signRefresh(payload),
    };
  }

  /** Cambia el token de acceso por uno nuevo usando el token de refresco. */
  async refresh(refreshToken: string | undefined): Promise<{ accessToken: string; refreshToken: string }> {
    if (!refreshToken) throw new UnauthorizedException('No hay sesión activa');

    let payload: SessionPayload;
    try {
      payload = await this.jwt.verifyAsync<SessionPayload>(refreshToken, {
        secret: this.refreshSecret(),
      });
    } catch {
      throw new UnauthorizedException('La sesión caducó, vuelve a entrar');
    }

    // El usuario pudo ser desactivado desde que se emitió el token.
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { status: true },
    });
    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('La cuenta no está activa');
    }

    return {
      accessToken: await this.signAccess(payload),
      refreshToken: await this.signRefresh(payload),
    };
  }

  async profile(userId: string): Promise<SessionProfile> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: USER_WITH_ROLES,
    });
    if (!user) throw new UnauthorizedException('La cuenta ya no existe');

    return this.toProfile(user);
  }

  private toProfile(user: UserWithRoles): SessionProfile {
    const assigned = user.roles.filter((r) => !r.revokedAt);
    // Mismo criterio que PermissionsGuard: cuenta activa y rol activo.
    const effective = user.status === 'ACTIVE' ? assigned.filter((r) => r.role.isActive) : [];

    return {
      sub: user.id,
      email: user.email,
      fullName: user.fullName,
      roles: assigned.map((r) => r.role.code),
      permissions: effectivePermissions(effective.flatMap((r) => r.role.permissions.map((p) => p.permission))),
      mustChangePassword: user.mustChangePassword,
    };
  }

  /** Quita exp e iat: un token ya firmado no se puede volver a firmar con expiración. */
  private limpio(payload: SessionPayload): SessionPayload {
    const { exp: _exp, iat: _iat, ...resto } = payload as SessionPayload & {
      exp?: number;
      iat?: number;
    };
    return resto;
  }

  signAccess(payload: SessionPayload): Promise<string> {
    return this.jwt.signAsync(this.limpio(payload), { secret: this.accessSecret(), expiresIn: ACCESS_TTL });
  }

  signRefresh(payload: SessionPayload): Promise<string> {
    return this.jwt.signAsync(this.limpio(payload), { secret: this.refreshSecret(), expiresIn: REFRESH_TTL });
  }

  verifyAccess(token: string): Promise<SessionPayload> {
    return this.jwt.verifyAsync<SessionPayload>(token, { secret: this.accessSecret() });
  }
}
