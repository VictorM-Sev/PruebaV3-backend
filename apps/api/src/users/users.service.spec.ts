import { ConflictException, NotFoundException } from '@nestjs/common';

import { AuditService } from '../audit/audit.service';
import type { CreateUserDto, ListUsersQueryDto } from './dto/user.dto';
import { UsersService } from './users.service';

const ADMIN = '11111111-1111-4111-8111-111111111111';
const OBJETIVO = '55555555-5555-4555-8555-555555555555';
const ROL_ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ROL_COORD = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function filaUsuario(cambios: Record<string, unknown> = {}) {
  return {
    id: OBJETIVO,
    email: 'objetivo@sigce.uapa.edu.do',
    fullName: 'Usuario Objetivo',
    passwordHash: 'hash',
    status: 'ACTIVE',
    mustChangePassword: false,
    lastLoginAt: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    roles: [{ role: { code: 'VERIFIER' } }],
    ...cambios,
  };
}

/** Prisma falso: registra las llamadas y devuelve filas con la forma del include. */
interface PrismaFalso {
  user: {
    findMany: jest.Mock;
    findFirst: jest.Mock;
    findUnique: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
  };
  userRole: { updateMany: jest.Mock; upsert: jest.Mock };
  role: { findMany: jest.Mock; count: jest.Mock };
  auditLog: { create: jest.Mock };
  $transaction: jest.Mock;
}

function crearPrisma(): PrismaFalso {
  const prisma: PrismaFalso = {
    user: {
      findMany: jest.fn(async () => [filaUsuario()]),
      findFirst: jest.fn(async () => null),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        where.id === OBJETIVO ? filaUsuario() : null,
      ),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const asignados = (data.roles as { create: Array<{ roleId: string }> }).create;
        const codigo = (rolId: string) => (rolId === ROL_ADMIN ? 'ADMINISTRATOR' : 'COORDINATOR');

        return filaUsuario({
          email: data.email,
          fullName: data.fullName,
          passwordHash: data.passwordHash,
          status: data.status,
          mustChangePassword: data.mustChangePassword,
          roles: asignados.map((fila) => ({ role: { code: codigo(fila.roleId) } })),
        });
      }),
      update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => filaUsuario(data)),
    },
    userRole: {
      updateMany: jest.fn(async () => ({ count: 1 })),
      upsert: jest.fn(async () => ({})),
    },
    role: {
      findMany: jest.fn(async () => [
        { id: ROL_ADMIN, code: 'ADMINISTRATOR' },
        { id: ROL_COORD, code: 'COORDINATOR' },
      ]),
      count: jest.fn(async () => 0),
    },
    auditLog: { create: jest.fn(async () => ({})) },
    $transaction: jest.fn(),
  };

  prisma.$transaction.mockImplementation(async (callback: (tx: PrismaFalso) => Promise<unknown>) =>
    callback(prisma),
  );

  return prisma;
}

function servicio() {
  const prisma = crearPrisma();
  return { prisma, users: new UsersService(prisma as never, new AuditService(prisma as never)) };
}

describe('UsersService', () => {
  it('traduce los estados del esquema al contrato', async () => {
    const { prisma, users } = servicio();
    prisma.user.findUnique.mockResolvedValueOnce(filaUsuario({ status: 'PENDING' }) as never);

    const user = await users.findOne(OBJETIVO);

    expect(user.status).toBe('INACTIVE');
    expect(user.roles).toEqual(['VERIFIER']);
  });

  it('filtra por búsqueda, rol y estado inactivo (incluye PENDING)', async () => {
    const { prisma, users } = servicio();
    const query = {
      search: 'ana',
      role: 'COORDINATOR',
      status: 'INACTIVE',
      limit: 10,
    } as ListUsersQueryDto;

    await users.list(query);

    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 10,
        where: {
          status: { in: ['INACTIVE', 'PENDING'] },
          roles: { some: { revokedAt: null, role: { code: 'COORDINATOR' } } },
          OR: [
            { fullName: { contains: 'ana', mode: 'insensitive' } },
            { email: { contains: 'ana', mode: 'insensitive' } },
          ],
        },
      }),
    );
  });

  it('devuelve nextCursor cuando la página viene llena', async () => {
    const { users } = servicio();

    const pagina = await users.list({ limit: 1 } as ListUsersQueryDto);

    expect(pagina.nextCursor).toBe(OBJETIVO);
  });

  it('rechaza con 409 el correo repetido, sin importar mayúsculas', async () => {
    const { prisma, users } = servicio();
    prisma.user.findFirst.mockResolvedValueOnce({ id: OBJETIVO } as never);

    await expect(
      users.create(
        { email: 'Objetivo@SIGCE.uapa.edu.do', fullName: 'Otro', roles: ['VERIFIER'] },
        ADMIN,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('el alta devuelve contraseña temporal y obliga a cambiarla', async () => {
    const { prisma, users } = servicio();
    prisma.role.findMany.mockResolvedValueOnce([{ id: ROL_ADMIN, code: 'ADMINISTRATOR' }] as never);

    const alta = await users.create(
      { email: 'Nuevo@Sigce.uapa.edu.do', fullName: '  Nuevo Usuario  ', roles: ['ADMINISTRATOR'] },
      ADMIN,
    );

    expect(alta.temporaryPassword.length).toBeGreaterThanOrEqual(8);
    expect(alta.user.mustChangePassword).toBe(true);
    expect(alta.user.email).toBe('nuevo@sigce.uapa.edu.do');
    expect(alta.user.fullName).toBe('Nuevo Usuario');

    const guardado = prisma.user.create.mock.calls[0][0].data as Record<string, unknown>;
    expect(guardado.passwordHash).toEqual(expect.any(String));
    expect(guardado.passwordHash).not.toBe(alta.temporaryPassword);
    expect(guardado.roles).toEqual({
      create: [{ roleId: ROL_ADMIN, assignedBy: ADMIN }],
    });
  });

  it('audita el alta con autor y sin guardar la contraseña', async () => {
    const { prisma, users } = servicio();
    prisma.role.findMany.mockResolvedValueOnce([{ id: ROL_ADMIN, code: 'ADMINISTRATOR' }] as never);

    const alta = await users.create(
      { email: 'nuevo@sigce.uapa.edu.do', fullName: 'Nuevo', roles: ['ADMINISTRATOR'] },
      ADMIN,
    );

    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
    const fila = prisma.auditLog.create.mock.calls[0][0].data;
    expect(fila).toMatchObject({ actorId: ADMIN, action: 'USER_CREATED', entity: 'User' });
    expect(JSON.stringify(fila)).not.toContain(alta.temporaryPassword);
    expect(JSON.stringify(fila)).not.toContain('passwordHash');
  });

  it('rechaza un rol que no está en el catálogo activo', async () => {
    const { users } = servicio();

    await expect(
      users.create(
        { email: 'x@sigce.uapa.edu.do', fullName: 'X', roles: ['SIGNER'] },
        ADMIN,
      ),
    ).rejects.toMatchObject({ response: { code: 'ROLE_NOT_AVAILABLE' } });
  });

  it('no deja desactivar la propia cuenta', async () => {
    const { prisma, users } = servicio();
    prisma.user.findUnique.mockResolvedValueOnce(filaUsuario({ id: ADMIN }) as never);

    await expect(users.changeStatus(ADMIN, 'INACTIVE', ADMIN)).rejects.toMatchObject({
      response: { code: 'SELF_DEACTIVATION' },
    });
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('desactiva a otro usuario guardando BLOCKED cuando el contrato dice LOCKED', async () => {
    const { prisma, users } = servicio();

    await users.changeStatus(OBJETIVO, 'LOCKED', ADMIN);

    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: OBJETIVO }, data: { status: 'BLOCKED' } }),
    );
  });

  it('audita el cambio de estado y no hace nada si el estado se repite', async () => {
    const { prisma, users } = servicio();

    await users.changeStatus(OBJETIVO, 'INACTIVE', ADMIN);
    expect(prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({
      actorId: ADMIN,
      action: 'USER_STATUS_CHANGED',
      entityId: OBJETIVO,
      before: { status: 'ACTIVE' },
      after: { status: 'INACTIVE' },
    });

    prisma.user.update.mockClear();
    prisma.auditLog.create.mockClear();
    await users.changeStatus(OBJETIVO, 'ACTIVE', ADMIN);
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('un cambio de roles queda auditado con el antes y el después', async () => {
    const { prisma, users } = servicio();
    prisma.role.findMany.mockResolvedValueOnce([{ id: ROL_COORD, code: 'COORDINATOR' }] as never);
    prisma.user.update.mockResolvedValueOnce(
      filaUsuario({ roles: [{ role: { code: 'COORDINATOR' } }] }) as never,
    );

    await users.update(OBJETIVO, { roles: ['COORDINATOR'] }, ADMIN);

    expect(prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({
      actorId: ADMIN,
      action: 'USER_ROLES_CHANGED',
      before: { roles: ['VERIFIER'] },
      after: { roles: ['COORDINATOR'] },
    });
  });

  it('al editar roles revoca los que sobran y reactiva los enviados', async () => {
    const { prisma, users } = servicio();
    prisma.role.findMany.mockResolvedValueOnce([{ id: ROL_COORD, code: 'COORDINATOR' }] as never);

    await users.update(OBJETIVO, { roles: ['COORDINATOR'] }, ADMIN);

    expect(prisma.userRole.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: OBJETIVO, revokedAt: null, roleId: { notIn: [ROL_COORD] } },
      }),
    );
    expect(prisma.userRole.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId_roleId: { userId: OBJETIVO, roleId: ROL_COORD } },
        update: expect.objectContaining({ revokedAt: null, assignedBy: ADMIN }),
      }),
    );
  });

  it('responde 404 si el usuario no existe', async () => {
    const { users } = servicio();

    await expect(users.findOne('99999999-9999-4999-8999-999999999999')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
