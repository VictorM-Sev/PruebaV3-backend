import { randomBytes } from 'node:crypto';

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { hash } from '@node-rs/argon2';
import { Prisma, type UserStatus } from '@prisma/client';

import { AUDIT_ACTIONS, AuditService } from '../audit/audit.service';
import { userHasPermission } from '../auth/user-has-permission';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CreateUserDto,
  CreateUserResponse,
  ListUsersQueryDto,
  ManagedUserResponse,
  UpdateUserDto,
  UserListResult,
  UserStatusValue,
} from './dto/user.dto';

/**
 * El esquema de la base (DB-01) usa cuatro estados y el contrato publica tres.
 * `PENDING` (invitado que aún no entró) se publica como INACTIVE y `BLOCKED`
 * como LOCKED; al escribir, LOCKED se guarda como BLOCKED. Alinear el enum es
 * trabajo de una migración con aprobación, no de esta tarjeta.
 */
const STATUS_TO_DB: Record<UserStatusValue, UserStatus> = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
  LOCKED: 'BLOCKED',
};

const STATUS_FROM_DB: Record<UserStatus, UserStatusValue> = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
  PENDING: 'INACTIVE',
  BLOCKED: 'LOCKED',
};

/** Filtro de la lista: INACTIVE cubre también a los invitados que nunca entraron. */
const STATUS_FILTER: Record<UserStatusValue, Prisma.UserWhereInput['status']> = {
  ACTIVE: 'ACTIVE',
  INACTIVE: { in: ['INACTIVE', 'PENDING'] },
  LOCKED: 'BLOCKED',
};

const USER_INCLUDE = {
  roles: { where: { revokedAt: null }, select: { role: { select: { code: true } } } },
} satisfies Prisma.UserInclude;

type UserRecord = Prisma.UserGetPayload<{ include: typeof USER_INCLUDE }>;

/**
 * Contraseña temporal del alta: se devuelve una sola vez y el usuario debe
 * cambiarla al entrar (mustChangePassword). Mezcla mayúscula, minúscula,
 * dígito y símbolo para que sirva aunque el cambio exija complejidad.
 */
function temporaryPassword(): string {
  return `Sigce-${randomBytes(6).toString('base64url')}1!`;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListUsersQueryDto): Promise<UserListResult> {
    const limit = query.limit ?? 25;

    if (query.cursor) {
      // Un cursor inexistente revienta dentro de Prisma con 500; aquí se responde 404.
      await this.findRecordOrFail(query.cursor);
    }

    const items = await this.prisma.user.findMany({
      where: {
        ...(query.status ? { status: STATUS_FILTER[query.status] } : {}),
        ...(query.role
          ? { roles: { some: { revokedAt: null, role: { code: query.role } } } }
          : {}),
        ...(query.search
          ? {
              OR: [
                { fullName: { contains: query.search, mode: 'insensitive' } },
                { email: { contains: query.search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      take: limit,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: USER_INCLUDE,
    });

    return {
      items: items.map((user) => this.toManaged(user)),
      nextCursor: items.length === limit ? items[items.length - 1].id : null,
    };
  }

  /** Alta interna: el correo es único y la contraseña nace temporal. */
  async create(dto: CreateUserDto, actorId: string | null): Promise<CreateUserResponse> {
    const email = dto.email.trim().toLowerCase();
    const existente = await this.prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id: true },
    });

    if (existente) {
      throw new ConflictException({
        code: 'EMAIL_TAKEN',
        message: `El correo ${email} ya está registrado`,
      });
    }

    const roles = await this.resolveRoles(dto.roles);
    await this.assertCanChangeRoles(dto.roles, actorId);
    const plain = temporaryPassword();
    const passwordHash = await hash(plain);

    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          fullName: dto.fullName.trim(),
          passwordHash,
          status: 'ACTIVE',
          mustChangePassword: true,
          roles: {
            create: roles.map((role) => ({ roleId: role.id, assignedBy: actorId ?? undefined })),
          },
        },
        include: USER_INCLUDE,
      });

      // Sin la contraseña temporal: la auditoría no guarda secretos.
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.userCreated,
          entity: 'User',
          entityId: user.id,
          actorId,
          after: this.auditSnapshot(user),
        },
        tx,
      );

      return user;
    });

    return { user: this.toManaged(created), temporaryPassword: plain };
  }

  async findOne(id: string): Promise<ManagedUserResponse> {
    return this.toManaged(await this.findRecordOrFail(id));
  }

  /** Edita nombre y roles. Los roles que no vienen en la lista quedan revocados. */
  async update(
    id: string,
    dto: UpdateUserDto,
    actorId: string | null,
  ): Promise<ManagedUserResponse> {
    const previous = await this.findRecordOrFail(id);
    const roles = dto.roles ? await this.resolveRoles(dto.roles) : null;
    if (dto.roles) {
      const current = previous.roles.map((fila) => fila.role.code);
      const added = dto.roles.filter((code) => !current.includes(code));
      const removed = current.filter((code) => !dto.roles?.includes(code));
      await this.assertCanChangeRoles([...added, ...removed], actorId);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (roles) {
        await tx.userRole.updateMany({
          where: {
            userId: id,
            revokedAt: null,
            roleId: { notIn: roles.map((role) => role.id) },
          },
          data: { revokedAt: new Date() },
        });

        for (const role of roles) {
          await tx.userRole.upsert({
            where: { userId_roleId: { userId: id, roleId: role.id } },
            create: { userId: id, roleId: role.id, assignedBy: actorId ?? undefined },
            update: { revokedAt: null, assignedAt: new Date(), assignedBy: actorId ?? undefined },
          });
        }
      }

      const user = await tx.user.update({
        where: { id },
        data: { ...(dto.fullName ? { fullName: dto.fullName.trim() } : {}) },
        include: USER_INCLUDE,
      });

      const before = this.auditSnapshot(previous);
      const after = this.auditSnapshot(user);
      const rolesChanged = before.roles.join() !== after.roles.join();

      if (rolesChanged || before.fullName !== after.fullName) {
        await this.audit.record(
          {
            action: rolesChanged ? AUDIT_ACTIONS.userRolesChanged : AUDIT_ACTIONS.userUpdated,
            entity: 'User',
            entityId: id,
            actorId,
            before,
            after,
          },
          tx,
        );
      }

      return user;
    });

    return this.toManaged(updated);
  }

  /**
   * Activa o desactiva la cuenta. Desactivarse a sí mismo deja el sistema sin
   * quien administre, así que se rechaza con 400.
   */
  async changeStatus(
    id: string,
    status: UserStatusValue,
    actorId: string | null,
  ): Promise<ManagedUserResponse> {
    const previous = await this.findRecordOrFail(id);

    if (id === actorId && status !== 'ACTIVE') {
      throw new BadRequestException({
        code: 'SELF_DEACTIVATION',
        message: 'No puedes desactivar tu propia cuenta',
      });
    }

    if (previous.status === STATUS_TO_DB[status]) return this.toManaged(previous);
    await this.assertCanChangeRoles(previous.roles.map((fila) => fila.role.code), actorId);

    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id },
        data: { status: STATUS_TO_DB[status] },
        include: USER_INCLUDE,
      });

      await this.audit.record(
        {
          action: AUDIT_ACTIONS.userStatusChanged,
          entity: 'User',
          entityId: id,
          actorId,
          before: { status: previous.status },
          after: { status: user.status },
        },
        tx,
      );

      return user;
    });

    return this.toManaged(updated);
  }

  /**
   * Dar o quitar un rol que administra roles, o cambiar el estado de quien lo
   * tiene, exige administrar roles. Sin esto, quien solo tiene `users.write`
   * podría hacerse Administrador o dejar fuera a los administradores.
   */
  private async assertCanChangeRoles(codes: string[], actorId: string | null): Promise<void> {
    const privileged = await this.prisma.role.count({
      where: { code: { in: codes }, permissions: { some: { permission: 'roles.write' } } },
    });
    if (privileged === 0) return;
    if (actorId && (await userHasPermission(this.prisma, actorId, 'roles.write'))) return;

    throw new ForbiddenException({
      code: 'FORBIDDEN',
      message: 'Solo quien administra los roles puede cambiar el acceso de un administrador',
    });
  }

  /** Traduce RoleCode del contrato a filas de la tabla roles; un rol inactivo no se asigna. */
  private async resolveRoles(codes: string[]): Promise<Array<{ id: string }>> {
    const roles = await this.prisma.role.findMany({
      where: { code: { in: codes }, isActive: true },
      select: { id: true, code: true },
    });

    const faltan = codes.filter((code) => !roles.some((role) => role.code === code));

    if (faltan.length > 0) {
      throw new BadRequestException({
        code: 'ROLE_NOT_AVAILABLE',
        message: `Estos roles no existen o están inactivos: ${faltan.join(', ')}`,
      });
    }

    return roles;
  }

  private async findRecordOrFail(id: string): Promise<UserRecord> {
    const user = await this.prisma.user.findUnique({ where: { id }, include: USER_INCLUDE });

    if (!user) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'El usuario no existe' });
    }

    return user;
  }

  /** Lo que se guarda del usuario en la auditoría: nunca hash ni contraseña. */
  private auditSnapshot(user: UserRecord) {
    return {
      email: user.email,
      fullName: user.fullName,
      status: user.status,
      roles: this.toManaged(user).roles,
    };
  }

  private toManaged(user: UserRecord): ManagedUserResponse {
    const roles = user.roles.map((fila) => fila.role.code).sort();

    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      roles,
      mustChangePassword: user.mustChangePassword,
      status: STATUS_FROM_DB[user.status],
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
    };
  }
}
