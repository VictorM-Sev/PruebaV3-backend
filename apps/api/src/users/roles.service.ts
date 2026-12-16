import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { AUDIT_ACTIONS, AuditService } from '../audit/audit.service';
import { PERMISSIONS, VIEWS, type Permission, type View } from '../auth/permissions';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateRoleDto, RoleResponse, RoleStatusValue, UpdateRoleDto } from './dto/role.dto';

/** Siempre debe haber quien administre los roles: este no se elimina, no se desactiva ni pierde esto. */
const PROTECTED_ROLE = 'ADMINISTRATOR';
const PROTECTED_VIEWS: readonly View[] = ['view.roles'];
const PROTECTED_PERMISSIONS: readonly Permission[] = ['roles.read', 'roles.write'];

const ROLE_INCLUDE = {
  permissions: true,
  _count: { select: { users: { where: { revokedAt: null, user: { status: 'ACTIVE' } } } } },
} satisfies Prisma.RoleInclude;

type RoleRecord = Prisma.RoleGetPayload<{ include: typeof ROLE_INCLUDE }>;

const isPrismaError = (error: unknown, code: string) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;

/** Catálogo de roles (USR-03). */
@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Activos e inactivos, por nombre, con cuántos usuarios activos tiene cada uno. */
  async list(): Promise<RoleResponse[]> {
    const roles = await this.prisma.role.findMany({ orderBy: { name: 'asc' }, include: ROLE_INCLUDE });
    return roles.map((role) => this.toResponse(role));
  }

  async findOne(id: string): Promise<RoleResponse> {
    return this.toResponse(await this.findOrFail(id));
  }

  async create(dto: CreateRoleDto, actorId: string | null): Promise<RoleResponse> {
    const names = [...(dto.views ?? []), ...(dto.permissions ?? [])];
    try {
      return await this.prisma.$transaction(async (tx) => {
        const role = await tx.role.create({
          data: {
            code: dto.code,
            name: dto.label.trim(),
            description: dto.description?.trim() || null,
            isActive: dto.status !== 'INACTIVE',
            permissions: { create: names.map((permission) => ({ permission })) },
          },
          include: ROLE_INCLUDE,
        });
        await this.audit.record(
          { action: AUDIT_ACTIONS.roleCreated, entity: 'Role', entityId: role.id, actorId, after: this.snapshot(role) },
          tx,
        );
        return this.toResponse(role);
      });
    } catch (error) {
      if (!isPrismaError(error, 'P2002')) throw error;
      throw new ConflictException({ code: 'ROLE_CODE_TAKEN', message: `Ya existe un rol con el código ${dto.code}` });
    }
  }

  async update(id: string, dto: UpdateRoleDto, actorId: string | null): Promise<RoleResponse> {
    const previous = await this.findOrFail(id);
    const { views, permissions } = dto;
    const losesAdmin =
      (views && !PROTECTED_VIEWS.every((name) => views.includes(name))) ||
      (permissions && !PROTECTED_PERMISSIONS.every((name) => permissions.includes(name)));
    if (previous.code === PROTECTED_ROLE && losesAdmin) {
      throw this.protectedRole('El rol Administrador no puede perder la administración de roles');
    }

    return this.prisma.$transaction(async (tx) => {
      if (views) await this.replace(tx, id, VIEWS, views);
      if (permissions) await this.replace(tx, id, PERMISSIONS, permissions);
      const role = await tx.role.update({
        where: { id },
        data: {
          ...(dto.label ? { name: dto.label.trim() } : {}),
          ...(dto.description != null ? { description: dto.description.trim() || null } : {}),
        },
        include: ROLE_INCLUDE,
      });
      const before = this.snapshot(previous);
      const after = this.snapshot(role);
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        await this.audit.record(
          { action: AUDIT_ACTIONS.roleUpdated, entity: 'Role', entityId: id, actorId, before, after },
          tx,
        );
      }
      return this.toResponse(role);
    });
  }

  /** Al desactivarlo, quienes lo tienen pierden sus permisos en la siguiente petición. */
  async changeStatus(id: string, status: RoleStatusValue, actorId: string | null): Promise<RoleResponse> {
    const previous = await this.findOrFail(id);
    const isActive = status === 'ACTIVE';
    if (previous.isActive === isActive) return this.toResponse(previous);
    if (previous.code === PROTECTED_ROLE && !isActive) {
      throw this.protectedRole('El rol Administrador no se puede desactivar');
    }

    return this.prisma.$transaction(async (tx) => {
      const role = await tx.role.update({ where: { id }, data: { isActive }, include: ROLE_INCLUDE });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.roleStatusChanged,
          entity: 'Role',
          entityId: id,
          actorId,
          before: this.snapshot(previous),
          after: this.snapshot(role),
        },
        tx,
      );
      return this.toResponse(role);
    });
  }

  /** Solo si nadie lo tiene asignado, ni siquiera una cuenta inactiva. */
  async remove(id: string, actorId: string | null): Promise<void> {
    const previous = await this.findOrFail(id);
    if (previous.code === PROTECTED_ROLE) throw this.protectedRole('El rol Administrador no se puede eliminar');

    try {
      await this.prisma.$transaction(async (tx) => {
        if ((await tx.userRole.count({ where: { roleId: id, revokedAt: null } })) > 0) throw this.roleInUse();
        // Las revocadas no cuentan. Si alguien lo asigna justo ahora, la clave foránea impide el borrado.
        await tx.userRole.deleteMany({ where: { roleId: id, revokedAt: { not: null } } });
        await tx.role.delete({ where: { id } });
        await this.audit.record(
          { action: AUDIT_ACTIONS.roleDeleted, entity: 'Role', entityId: id, actorId, before: this.snapshot(previous) },
          tx,
        );
      });
    } catch (error) {
      throw isPrismaError(error, 'P2003') ? this.roleInUse() : error;
    }
  }

  private roleInUse(): ConflictException {
    return new ConflictException({
      code: 'ROLE_IN_USE',
      message: 'Hay usuarios con este rol. Asígnales otro antes de eliminarlo, o desactívalo',
    });
  }

  /** Cambia solo los nombres de `group`: las vistas no pisan los permisos ni al revés. */
  private async replace(tx: Prisma.TransactionClient, roleId: string, group: readonly string[], names: string[]) {
    const removed = group.filter((name) => !names.includes(name));
    await tx.rolePermission.deleteMany({ where: { roleId, permission: { in: removed } } });
    await tx.rolePermission.createMany({
      data: names.map((permission) => ({ roleId, permission })),
      skipDuplicates: true,
    });
  }

  private async findOrFail(id: string): Promise<RoleRecord> {
    const role = await this.prisma.role.findUnique({ where: { id }, include: ROLE_INCLUDE });
    if (!role) throw new NotFoundException({ code: 'NOT_FOUND', message: 'El rol no existe' });
    return role;
  }

  private protectedRole(message: string): ConflictException {
    return new ConflictException({ code: 'ROLE_PROTECTED', message });
  }

  private snapshot(role: RoleRecord): Record<string, unknown> {
    const { id: _id, userCount: _userCount, ...data } = this.toResponse(role);
    return data;
  }

  private toResponse(role: RoleRecord): RoleResponse {
    const names = new Set(role.permissions.map((row) => row.permission));
    return {
      id: role.id,
      code: role.code,
      label: role.name,
      description: role.description,
      status: role.isActive ? 'ACTIVE' : 'INACTIVE',
      views: VIEWS.filter((name) => names.has(name)),
      permissions: PERMISSIONS.filter((name) => names.has(name)),
      userCount: role._count.users,
    };
  }
}
