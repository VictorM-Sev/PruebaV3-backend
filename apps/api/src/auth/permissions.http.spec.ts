import { INestApplication, RequestMethod, ValidationPipe } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ModulesContainer, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';

import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { PermissionsGuard } from './permissions.guard';
import defaultRoles from '../../prisma/default-roles.json';
import { PERMISSIONS, VIEWS, type Permission } from './permissions';
import { IS_PUBLIC_KEY } from './public.decorator';
import { PERMISSION_KEY, SESSION_ONLY_KEY } from './require-permission.decorator';
import { ACCESS_COOKIE } from './session.guard';

process.env.JWT_ACCESS_SECRET ??= 'secreto_de_prueba_de_al_menos_32_caracteres_1';
process.env.JWT_REFRESH_SECRET ??= 'secreto_de_prueba_de_al_menos_32_caracteres_2';

const ID = '00000000-0000-4000-8000-000000000000';

type RoleCode = 'ADMINISTRATOR' | 'COORDINATOR' | 'VERIFIER' | 'SIGNER' | 'PARTICIPANT';

/** Lo que la migración deja en `role_permissions`. */
const puede = (rol: RoleCode | null, permission: string) =>
  defaultRoles.some((r) => r.code === rol && r.permissions.includes(permission));

/** Un usuario por rol; el id es lo que viaja en la cookie de prueba. */
const USUARIOS: Record<RoleCode, string> = {
  ADMINISTRATOR: '11111111-1111-4111-8111-111111111111',
  COORDINATOR: '22222222-2222-4222-8222-222222222222',
  VERIFIER: '33333333-3333-4333-8333-333333333333',
  SIGNER: '44444444-4444-4444-8444-444444444444',
  PARTICIPANT: '55555555-5555-4555-8555-555555555555',
};
const rolDe = (userId: string) => (Object.entries(USUARIOS).find(([, id]) => id === userId)?.[0] ?? null) as RoleCode | null;

/** Todos los endpoints protegidos, con el permiso que deben exigir. */
const ENDPOINTS: Array<[method: 'get' | 'post' | 'patch' | 'delete', path: string, permission: Permission]> = [
  ['get', '/users', 'users.read'],
  ['post', '/users', 'users.write'],
  ['get', `/users/${ID}`, 'users.read'],
  ['patch', `/users/${ID}`, 'users.write'],
  ['patch', `/users/${ID}/status`, 'users.write'],
  ['get', '/roles', 'roles.read'],
  ['post', '/roles', 'roles.write'],
  ['get', `/roles/${ID}`, 'roles.read'],
  ['patch', `/roles/${ID}`, 'roles.write'],
  ['patch', `/roles/${ID}/status`, 'roles.write'],
  ['delete', `/roles/${ID}`, 'roles.write'],
  ['get', '/certificates', 'certificates.read'],
  ['post', '/certificates', 'certificates.write'],
  ['get', `/certificates/${ID}`, 'certificates.read'],
  ['patch', `/certificates/${ID}`, 'certificates.write'],
  ['get', '/reports/summary', 'reports.read'],
  ['get', '/reports/programs', 'reports.read'],
  ['get', '/templates', 'templates.read'],
  ['post', '/templates', 'templates.write'],
  ['get', `/templates/${ID}`, 'templates.read'],
  ['get', `/templates/${ID}/preview`, 'templates.read'],
  ['patch', `/templates/${ID}`, 'templates.write'],
  ['delete', `/templates/${ID}`, 'templates.write'],
  ['patch', `/templates/${ID}/status`, 'templates.write'],
  ['post', `/templates/${ID}/duplicate`, 'templates.write'],
  ['get', '/signers', 'signers.read'],
  ['post', '/signers', 'signers.write'],
  ['get', `/signers/${ID}`, 'signers.read'],
  ['patch', `/signers/${ID}`, 'signers.write'],
  ['patch', `/signers/${ID}/status`, 'signers.write'],
  ['get', '/media', 'media.read'],
  ['post', '/media', 'media.write'],
  ['get', `/media/${ID}`, 'media.read'],
  ['delete', `/media/${ID}`, 'media.write'],
];

describe('Permisos por endpoint (AUTH-03)', () => {
  let app: INestApplication;
  const auditoria: Array<Record<string, unknown>> = [];

  // Solo lo que usan los guards y el filtro; lo demás que toque un servicio
  // falla con 500, y para esta prueba eso cuenta como "pasó el guard".
  const prismaFalso = {
    userRole: {
      findFirst: jest.fn(
        async ({ where }: { where: { userId: string; role: { permissions: { some: { permission: { in: string[] } } } } } }) =>
          where.role.permissions.some.permission.in.some((nombre) => puede(rolDe(where.userId), nombre)) ? { id: ID } : null,
      ),
    },
    auditLog: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        auditoria.push(data);
        return data;
      }),
    },
    $connect: async () => undefined,
    $disconnect: async () => undefined,
    isHealthy: async () => true,
  };

  // La sesión se simula: la cookie lleva el id del usuario. Así la prueba se
  // centra en el permiso y no en el login, que ya cubre audit.http.spec.ts.
  const authFalso = {
    verifyAccess: jest.fn(async (token: string) => ({ sub: token, email: 'x@x', roles: [] })),
    profile: jest.fn(async (sub: string) => ({ sub, email: 'x@x', fullName: 'X', roles: [], mustChangePassword: false })),
  };

  const como = (rol: RoleCode, method: (typeof ENDPOINTS)[number][0], path: string) =>
    request(app.getHttpServer())[method](`/api/v1${path}`).set('Cookie', `${ACCESS_COOKIE}=${USUARIOS[rol]}`);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaFalso)
      .overrideProvider(AuthService)
      .useValue(authFalso)
      .compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  describe.each(Object.keys(USUARIOS) as RoleCode[])('rol %s', (rol) => {
    it.each(ENDPOINTS)('%s %s', async (method, path, permission) => {
      const res = await como(rol, method, path);
      const permitido = puede(rol, permission);

      expect(res.status).not.toBe(401);
      if (permitido) {
        expect(res.status).not.toBe(403);
      } else {
        expect(res.status).toBe(403);
        expect(res.body).toMatchObject({ code: 'FORBIDDEN' });
      }
    });
  });

  it('sin sesión responde 401 antes de mirar el rol', async () => {
    await request(app.getHttpServer()).get('/api/v1/users').expect(401);
  });

  it('la cabecera x-actor-id no sirve para hacerse pasar por un administrador', async () => {
    await como('PARTICIPANT', 'get', '/users').set('x-actor-id', USUARIOS.ADMINISTRATOR).expect(403);
  });

  it('el 403 queda auditado con el usuario real', async () => {
    auditoria.length = 0;
    await como('SIGNER', 'get', '/reports/summary').expect(403);
    expect(auditoria.at(-1)).toMatchObject({ action: 'ACCESS_DENIED', actorId: USUARIOS.SIGNER });
  });

  it('los roles se leen de la base en cada petición, solo los vigentes de cuentas activas', async () => {
    prismaFalso.userRole.findFirst.mockClear();
    await como('ADMINISTRATOR', 'get', '/roles');
    expect(prismaFalso.userRole.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: USUARIOS.ADMINISTRATOR,
          revokedAt: null,
          user: { status: 'ACTIVE' },
          role: { isActive: true, permissions: { some: { permission: { in: ['roles.read', 'view.users', 'view.roles'] } } } },
        },
      }),
    );
  });

  it('un rol revocado pierde el acceso aunque la sesión siga viva', async () => {
    prismaFalso.userRole.findFirst.mockResolvedValueOnce(null);
    await como('ADMINISTRATOR', 'get', '/users').expect(403);
  });

  it('/auth/me solo pide sesión, también a un participante', async () => {
    await como('PARTICIPANT', 'get', '/auth/me').expect(200);
  });

  it('toda ruta declara @Public, @SessionOnly o @RequirePermission', () => {
    const reflector = new Reflector();
    const sinDeclarar: string[] = [];
    let rutas = 0;

    for (const mod of app.get(ModulesContainer).values()) {
      for (const wrapper of mod.controllers.values()) {
        const ctrl = wrapper.metatype as (new (...args: never[]) => object) | null;
        if (!ctrl) continue;
        for (const name of Object.getOwnPropertyNames(ctrl.prototype)) {
          const handler = (ctrl.prototype as Record<string, unknown>)[name];
          if (name === 'constructor' || typeof handler !== 'function') continue;
          if (Reflect.getMetadata(PATH_METADATA, handler) === undefined) continue;
          rutas++;
          const targets = [handler, ctrl];
          const declarado =
            reflector.getAllAndOverride(IS_PUBLIC_KEY, targets) ||
            reflector.getAllAndOverride(SESSION_ONLY_KEY, targets) ||
            reflector.getAllAndOverride(PERMISSION_KEY, targets);
          if (!declarado) {
            sinDeclarar.push(`${RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as number]} ${ctrl.name}.${name}`);
          }
        }
      }
    }

    expect(rutas).toBeGreaterThan(ENDPOINTS.length);
    expect(sinDeclarar).toEqual([]);
  });
});

describe('PermissionsGuard', () => {
  const ctx = (user?: { id: string }) =>
    ({
      getHandler: () => () => undefined,
      getClass: () => class {},
      switchToHttp: () => ({ getRequest: () => ({ method: 'GET', url: '/x', user }) }),
    }) as never;

  it('falla cerrado: una ruta sin permiso declarado se rechaza con 403', async () => {
    const prisma = { userRole: { findFirst: jest.fn() } };
    const guard = new PermissionsGuard({ getAllAndOverride: () => undefined } as unknown as Reflector, prisma as never);

    await expect(guard.canActivate(ctx({ id: USUARIOS.ADMINISTRATOR }))).rejects.toMatchObject({
      response: { code: 'FORBIDDEN' },
    });
    expect(prisma.userRole.findFirst).not.toHaveBeenCalled();
  });
});

describe('default-roles.json', () => {
  it('solo usa permisos que existen y cada uno lo tiene algún rol', () => {
    const usados = new Set(defaultRoles.flatMap((rol) => rol.permissions));
    expect([...usados].sort()).toEqual([...VIEWS, ...PERMISSIONS].sort());
  });

  it('PARTICIPANT no tiene permisos de datos', () => {
    expect(defaultRoles.find((rol) => rol.code === 'PARTICIPANT')?.permissions).toEqual(['view.portal']);
  });
});
