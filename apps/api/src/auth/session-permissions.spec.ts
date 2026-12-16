import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { hash } from '@node-rs/argon2';
import cookieParser from 'cookie-parser';
import request from 'supertest';

import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import defaultRoles from '../../prisma/default-roles.json';
import { PERMISSIONS, VIEWS } from './permissions';

process.env.JWT_ACCESS_SECRET ??= 'secreto_de_prueba_de_al_menos_32_caracteres_1';
process.env.JWT_REFRESH_SECRET ??= 'secreto_de_prueba_de_al_menos_32_caracteres_2';

const CLAVE = 'Correcta-123!';

type RoleCode = 'ADMINISTRATOR' | 'COORDINATOR' | 'VERIFIER' | 'SIGNER' | 'PARTICIPANT';

// Escrito a mano, sin leer default-roles.json: si alguien cambia los roles de partida, esto avisa.
const INTERNAS = ['view.dashboard', 'view.certificates', 'view.certificate-creation', 'view.qr-validation'];
const GESTION = [
  ...INTERNAS,
  'view.certificate-statuses', 'view.participants', 'view.templates', 'view.reports', 'view.programs',
  'users.read', 'users.write', 'roles.read', 'certificates.read', 'certificates.write', 'reports.read',
  'templates.read', 'templates.write', 'signers.read', 'media.read', 'media.write',
];
const ESPERADOS: Record<RoleCode, string[]> = {
  ADMINISTRATOR: [
    ...GESTION,
    'view.signatures', 'view.data-integrity', 'view.campuses', 'view.areas', 'view.certificate-types',
    'view.users', 'view.roles', 'view.signers', 'view.institution', 'roles.write', 'signers.write',
    'institution.read', 'institution.write',
  ],
  COORDINATOR: GESTION,
  VERIFIER: [...INTERNAS, 'view.participants', 'certificates.read', 'reports.read'],
  SIGNER: [
    ...INTERNAS,
    'view.signatures', 'certificates.read', 'certificates.sign',
    'signers.read', 'signers.write', 'media.read', 'media.write',
  ],
  PARTICIPANT: ['view.portal'],
};

describe('Permisos en la sesión (AUTH-06)', () => {
  let app: INestApplication;

  const usuario = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'persona@sigce.test',
    fullName: 'Persona de Prueba',
    status: 'ACTIVE',
    mustChangePassword: false,
    passwordHash: '',
    roles: [] as Array<{ revokedAt: Date | null; role: { code: string; isActive: boolean; permissions: Array<{ permission: string }> } }>,
  };
  const asignar = (...roles: RoleCode[]) => {
    usuario.roles = roles.map((code) => {
      const permissions = defaultRoles.find((rol) => rol.code === code)?.permissions ?? [];
      return { revokedAt: null, role: { code, isActive: true, permissions: permissions.map((permission) => ({ permission })) } };
    });
  };

  const prismaFalso = {
    user: { findUnique: jest.fn(async () => usuario), update: jest.fn(async () => usuario) },
    auditLog: { create: jest.fn(async () => ({})) },
    $connect: async () => undefined,
    $disconnect: async () => undefined,
    isHealthy: async () => true,
  };

  async function entrar() {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: usuario.email, password: CLAVE })
      .expect(200);
    const cookies = res.headers['set-cookie'] as unknown as string[];
    return { user: res.body.user as { roles: string[]; permissions: string[] }, cookies };
  }

  async function perfil(cookies: string[]) {
    const res = await request(app.getHttpServer()).get('/api/v1/auth/me').set('Cookie', cookies).expect(200);
    return res.body as { roles: string[]; permissions: string[] };
  }

  beforeAll(async () => {
    usuario.passwordHash = await hash(CLAVE);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaFalso)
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

  beforeEach(() => {
    usuario.status = 'ACTIVE';
  });

  it.each(Object.keys(ESPERADOS) as RoleCode[])('%s: login y /auth/me devuelven lo mismo', async (rol) => {
    asignar(rol);
    const { user, cookies } = await entrar();

    expect([...user.permissions].sort()).toEqual([...ESPERADOS[rol]].sort());
    expect(await perfil(cookies)).toEqual(user);
  });

  it('con dos roles suma los permisos sin repetirlos', async () => {
    asignar('VERIFIER', 'SIGNER');
    const { user } = await entrar();

    const union = new Set([...ESPERADOS.VERIFIER, ...ESPERADOS.SIGNER]);
    expect([...user.permissions].sort()).toEqual([...union].sort());
  });

  it('al revocar un rol, /auth/me deja de devolver sus permisos con la misma sesión', async () => {
    asignar('PARTICIPANT', 'ADMINISTRATOR');
    const { cookies } = await entrar();
    usuario.roles[1].revokedAt = new Date();

    expect(await perfil(cookies)).toMatchObject({ roles: ['PARTICIPANT'], permissions: ['view.portal'] });
  });

  it('un rol desactivado no aporta permisos, igual que en el guard', async () => {
    asignar('ADMINISTRATOR');
    usuario.roles[0].role.isActive = false;

    expect((await entrar()).user.permissions).toEqual([]);
  });

  it('una cuenta desactivada con la sesión viva se queda sin permisos', async () => {
    asignar('ADMINISTRATOR');
    const { cookies } = await entrar();
    usuario.status = 'INACTIVE';

    expect((await perfil(cookies)).permissions).toEqual([]);
  });

  it('un rol nuevo recibe solo lo que tiene en la base, sin nombres que ya no existen', async () => {
    const permissions = ['certificates.read', 'view.certificates', 'permiso.retirado'].map((permission) => ({ permission }));
    usuario.roles = [{ revokedAt: null, role: { code: 'AUDITOR', isActive: true, permissions } }];

    expect((await entrar()).user).toMatchObject({
      roles: ['AUDITOR'],
      permissions: ['view.certificates', 'certificates.read'],
    });
  });

  it('los tokens no llevan los permisos', async () => {
    asignar('ADMINISTRATOR');
    const { cookies } = await entrar();

    expect(cookies).toHaveLength(2);
    for (const cookie of cookies) {
      const payload = new JwtService({}).decode(cookie.split(';')[0].split('=')[1]);
      expect(payload).toHaveProperty('roles');
      expect(payload).not.toHaveProperty('permissions');
    }
  });
});

describe('El contrato lista los mismos permisos que el código', () => {
  const codigo = [...VIEWS, ...PERMISSIONS].sort();
  const leer = (ruta: string) =>
    readFileSync(resolve(__dirname, '../../../../packages/contracts', ruta), 'utf8').replace(/\r\n/g, '\n');

  it('openapi.yaml', () => {
    const bloque = leer('openapi.yaml').match(/\n {4}Permission:\n[\s\S]*?enum:\n((?: {8}- .+\n)+)/)?.[1] ?? '';
    expect([...bloque.matchAll(/- (\S+)/g)].map((m) => m[1]).sort()).toEqual(codigo);
  });

  it('src/index.ts', () => {
    const bloque = leer('src/index.ts').match(/export type Permission =([^;]+);/)?.[1] ?? '';
    expect([...bloque.matchAll(/'([^']+)'/g)].map((m) => m[1]).sort()).toEqual(codigo);
  });
});
