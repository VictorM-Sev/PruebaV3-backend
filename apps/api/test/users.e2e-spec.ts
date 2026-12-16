import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PrismaService } from '../src/prisma/prisma.service';

const ADMIN = '11111111-1111-4111-8111-111111111111';
const COORDINADOR = '22222222-2222-4222-8222-222222222222';
const VERIFICADOR = '33333333-3333-4333-8333-333333333333';
const DESACTIVADO = '44444444-4444-4444-8444-444444444444';
const OBJETIVO = '55555555-5555-4555-8555-555555555555';
const NUEVO = '66666666-6666-4666-8666-666666666666';
const INEXISTENTE = '99999999-9999-4999-8999-999999999999';

const ROLES = [
  { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', code: 'ADMINISTRATOR', activo: true },
  { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', code: 'COORDINATOR', activo: true },
  { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', code: 'VERIFIER', activo: true },
  { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', code: 'SIGNER', activo: false },
  { id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', code: 'PARTICIPANT', activo: true },
];

interface FilaUsuario {
  id: string;
  email: string;
  fullName: string;
  status: string;
  mustChangePassword: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
  roles: Array<{ role: { code: string } }>;
}

function usuario(
  id: string,
  email: string,
  fullName: string,
  status: string,
  roles: string[],
): FilaUsuario {
  return {
    id,
    email,
    fullName,
    status,
    mustChangePassword: false,
    lastLoginAt: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    roles: roles.map((code) => ({ role: { code } })),
  };
}

const USUARIOS: FilaUsuario[] = [
  usuario(ADMIN, 'admin@sigce.uapa.edu.do', 'Administrador del Sistema', 'ACTIVE', [
    'ADMINISTRATOR',
  ]),
  usuario(COORDINADOR, 'coordinacion@sigce.uapa.edu.do', 'Coordinacion Academica', 'ACTIVE', [
    'COORDINATOR',
  ]),
  usuario(VERIFICADOR, 'verificador@sigce.uapa.edu.do', 'Oficina de Verificacion', 'ACTIVE', [
    'VERIFIER',
  ]),
  usuario(DESACTIVADO, 'baja@sigce.uapa.edu.do', 'Cuenta Desactivada', 'INACTIVE', [
    'ADMINISTRATOR',
  ]),
  usuario(OBJETIVO, 'objetivo@sigce.uapa.edu.do', 'Usuario Objetivo', 'ACTIVE', ['VERIFIER']),
];

interface WhereUsuario {
  status?: string | { in: string[] };
  roles?: { some: { revokedAt: null; role: { code: string } } };
  OR?: Array<{ fullName: { contains: string } }>;
}

function filtrar(where: WhereUsuario): FilaUsuario[] {
  return USUARIOS.filter((fila) => {
    if (typeof where.status === 'string' && fila.status !== where.status) return false;
    if (where.status && typeof where.status === 'object' && !where.status.in.includes(fila.status)) {
      return false;
    }
    if (where.roles && !fila.roles.some((rol) => rol.role.code === where.roles?.some.role.code)) {
      return false;
    }
    if (where.OR) {
      const texto = where.OR[0].fullName.contains.toLowerCase();
      const coincide =
        fila.fullName.toLowerCase().includes(texto) || fila.email.toLowerCase().includes(texto);

      if (!coincide) return false;
    }
    return true;
  });
}

const prismaFalso = {
  user: {
    findMany: jest.fn(async ({ where }: { where: WhereUsuario }) => filtrar(where)),
    findFirst: jest.fn(async ({ where }: { where: { email: { equals: string } } }) => {
      const buscado = where.email.equals.toLowerCase();
      return USUARIOS.find((fila) => fila.email.toLowerCase() === buscado) ?? null;
    }),
    findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
      return USUARIOS.find((fila) => fila.id === where.id) ?? null;
    }),
    create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
      ...usuario(NUEVO, String(data.email), String(data.fullName), 'ACTIVE', []),
      mustChangePassword: true,
      roles: (
        (data.roles as unknown as { create: Array<{ roleId: string }> }).create ?? []
      ).map((fila) => ({
        role: { code: ROLES.find((rol) => rol.id === fila.roleId)?.code ?? 'VERIFIER' },
      })),
    })),
    update: jest.fn(async ({ where, data }: { where: { id: string }; data: Partial<FilaUsuario> }) => {
      const fila = USUARIOS.find((item) => item.id === where.id) as FilaUsuario;
      return { ...fila, ...data };
    }),
  },
  userRole: {
    findMany: jest.fn(async ({ where }: { where: { userId: string; user?: { status: string } } }) => {
      const fila = USUARIOS.find((item) => item.id === where.userId);
      if (!fila) return [];
      if (where.user?.status && fila.status !== where.user.status) return [];
      return fila.roles;
    }),
    updateMany: jest.fn(async () => ({ count: 1 })),
    upsert: jest.fn(async () => ({})),
  },
  role: {
    findMany: jest.fn(
      async ({ where }: { where?: { code?: { in: string[] } } }) => {
        const activos = ROLES.filter((rol) => rol.activo);
        if (!where?.code) {
          return activos.map((rol) => ({ code: rol.code, _count: { users: 2 } }));
        }
        return activos
          .filter((rol) => where.code?.in.includes(rol.code))
          .map((rol) => ({ id: rol.id, code: rol.code }));
      },
    ),
  },
  $transaction: jest.fn(),
  $connect: async () => undefined,
  $disconnect: async () => undefined,
  isHealthy: async () => true,
};

describe('Usuarios y roles (HTTP)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    prismaFalso.$transaction = (async (
      callback: (tx: typeof prismaFalso) => Promise<unknown>,
    ) => callback(prismaFalso)) as never;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaFalso)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const como = (actor: string | null) => (actor ? { 'x-actor-id': actor } : {});

  it('sin identidad responde 403', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/users').expect(403);

    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('un verificador no entra a la gestión de usuarios', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/users')
      .set(como(VERIFICADOR))
      .expect(403);

    expect(res.body.message).toContain('administrador y coordinador');
  });

  it('una cuenta desactivada pierde el acceso aunque tenga rol de administrador', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/users')
      .set(como(DESACTIVADO))
      .expect(403);

    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('el administrador ve la página y el estado llega como en el contrato', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/users')
      .set(como(ADMIN))
      .expect(200);

    expect(res.body.nextCursor).toBeNull();
    const baja = res.body.items.find((item: { id: string }) => item.id === DESACTIVADO);
    expect(baja.status).toBe('INACTIVE');
    expect(baja.email).toBe('baja@sigce.uapa.edu.do');
  });

  it('filtra por estado y búsqueda', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/users?status=INACTIVE&search=baja')
      .set(como(ADMIN))
      .expect(200);

    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].id).toBe(DESACTIVADO);
  });

  it('el coordinador consulta el catálogo de roles con sus conteos', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/roles')
      .set(como(COORDINADOR))
      .expect(200);

    expect(res.body.map((rol: { code: string }) => rol.code)).toEqual([
      'ADMINISTRATOR',
      'COORDINATOR',
      'VERIFIER',
      'SIGNER',
      'PARTICIPANT',
    ]);
    expect(res.body[0]).toEqual({ code: 'ADMINISTRATOR', label: 'Administrador', userCount: 2 });
  });

  it('el alta responde 201 con contraseña temporal y cambio obligatorio', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set(como(ADMIN))
      .send({ email: 'nuevo@sigce.uapa.edu.do', fullName: 'Nuevo Usuario', roles: ['VERIFIER'] })
      .expect(201);

    expect(res.body.temporaryPassword.length).toBeGreaterThanOrEqual(8);
    expect(res.body.user.mustChangePassword).toBe(true);
    expect(res.body.user.status).toBe('ACTIVE');
    expect(res.body.user.roles).toEqual(['VERIFIER']);
  });

  it('el correo repetido responde 409', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set(como(ADMIN))
      .send({
        email: 'Admin@SIGCE.uapa.edu.do',
        fullName: 'Duplicado',
        roles: ['ADMINISTRATOR'],
      })
      .expect(409);

    expect(res.body.code).toBe('EMAIL_TAKEN');
  });

  it('rechaza un alta sin roles', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set(como(ADMIN))
      .send({ email: 'sinrol@sigce.uapa.edu.do', fullName: 'Sin Rol' })
      .expect(400);

    expect(res.body.code).toBe('ERROR');
  });

  it('no deja desactivar la propia cuenta', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/users/${ADMIN}/status`)
      .set(como(ADMIN))
      .send({ status: 'INACTIVE' })
      .expect(400);

    expect(res.body.code).toBe('SELF_DEACTIVATION');
  });

  it('desactiva a otro usuario', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/users/${OBJETIVO}/status`)
      .set(como(ADMIN))
      .send({ status: 'INACTIVE' })
      .expect(200);

    expect(res.body.id).toBe(OBJETIVO);
    expect(prismaFalso.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: OBJETIVO }, data: { status: 'INACTIVE' } }),
    );
  });

  it('edita nombre y roles', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/users/${OBJETIVO}`)
      .set(como(ADMIN))
      .send({ fullName: 'Usuario Renombrado', roles: ['COORDINATOR'] })
      .expect(200);

    expect(res.body.fullName).toBe('Usuario Renombrado');
    expect(prismaFalso.userRole.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId_roleId: {
            userId: OBJETIVO,
            roleId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          },
        },
      }),
    );
  });

  it('responde 404 con un usuario inexistente', async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/users/${INEXISTENTE}`)
      .set(como(ADMIN))
      .expect(404);
  });
});
