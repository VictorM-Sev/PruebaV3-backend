import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';

import defaultRoles from '../../prisma/default-roles.json';
import { AppModule } from '../app.module';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { PrismaService } from '../prisma/prisma.service';

const ADMIN = 'af6a74f1-3253-439b-9841-7d9944018b84';
const COORDINADOR = '4af90e19-0762-43e6-b0dd-b3e3bb3e7fc2';

const LOGO = '5b0c3a52-6f1d-4c55-9a8e-2f0b7d1e9c01';
const FONDO = '6c1d4b63-7a2e-4d66-8b9f-3a1c8e2fad12';

process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET ?? 'secreto_de_pruebas_con_al_menos_32_caracteres_01';
const firmador = new JwtService();

const ROL: Record<string, string> = {
  [ADMIN]: 'ADMINISTRATOR',
  [COORDINADOR]: 'COORDINATOR',
};

/** Cookie de sesión real firmada con el secreto de pruebas. */
const sesion = (id: string): string =>
  'sigce_session=' +
  firmador.sign(
    { sub: id, email: 'prueba@sigce.test', fullName: 'Prueba', roles: [ROL[id]], mustChangePassword: false },
    { secret: process.env.JWT_ACCESS_SECRET, expiresIn: '15m' },
  );

interface FilaAjuste {
  key: string;
  value: unknown;
  updatedBy: string | null;
  updatedAt: Date;
}

/** La tabla `system_settings` en memoria. */
const tabla = new Map<string, FilaAjuste>();

const upsertAjuste = jest.fn(
  async ({ where, update }: { where: { key: string }; update: { value: unknown; updatedBy: string } }) => {
    const fila = { key: where.key, ...update, updatedAt: new Date('2026-12-14T10:00:00.000Z') };
    tabla.set(where.key, fila);
    return fila;
  },
);
const crearAuditoria = jest.fn(async (_args: unknown) => ({}));

const prismaFalso: Record<string, unknown> = {
  $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>): Promise<unknown> => fn(prismaFalso)),
  // Igual que userHasPermission: ¿algún rol del usuario concede el permiso pedido?
  userRole: {
    findFirst: jest.fn(
      async ({ where }: { where: { userId: string; role: { permissions: { some: { permission: { in: string[] } } } } } }) => {
        const delRol = defaultRoles.find((rol) => rol.code === ROL[where.userId])?.permissions ?? [];
        const pedidos = where.role.permissions.some.permission.in;
        return pedidos.some((nombre) => delRol.includes(nombre)) ? { id: 'asignacion' } : null;
      },
    ),
  },
  systemSettings: {
    findUnique: jest.fn(async ({ where }: { where: { key: string } }) => tabla.get(where.key) ?? null),
    upsert: upsertAjuste,
  },
  media: {
    findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
      where.id === LOGO ? { usage: 'LOGO' } : where.id === FONDO ? { usage: 'BACKGROUND' } : null,
    ),
  },
  auditLog: { create: crearAuditoria },
};

const datosValidos = {
  name: '  Centro de Aprendizaje  ',
  shortName: 'CAP',
  address: 'Calle Principal 1',
  phone: '809-555-0101',
  email: 'info@ejemplo.edu',
  website: 'https://www.ejemplo.edu',
  logoMediaId: LOGO,
};

describe('Settings: datos de la institución (HTTP)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({
        ...prismaFalso,
        $connect: async () => undefined,
        $disconnect: async () => undefined,
        isHealthy: async () => true,
      })
      .compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    tabla.clear();
  });

  afterAll(() => app.close());

  const put = (body: unknown, id = ADMIN) =>
    request(app.getHttpServer())
      .put('/api/v1/settings/institution')
      .set('Cookie', sesion(id))
      .send(body as object);

  it('401 sin sesión y 403 con un rol sin acceso, al leer y al editar', async () => {
    await request(app.getHttpServer()).get('/api/v1/settings/institution').expect(401);

    const leer = await request(app.getHttpServer())
      .get('/api/v1/settings/institution')
      .set('Cookie', sesion(COORDINADOR))
      .expect(403);
    const editar = await put(datosValidos, COORDINADOR).expect(403);

    expect(leer.body.code).toBe('FORBIDDEN');
    expect(editar.body.code).toBe('FORBIDDEN');
    expect(upsertAjuste).not.toHaveBeenCalled();
  });

  it('sin datos guardados responde 200 con los campos vacíos', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/settings/institution')
      .set('Cookie', sesion(ADMIN))
      .expect(200);

    expect(res.body).toEqual({
      name: '',
      shortName: '',
      address: null,
      phone: null,
      email: null,
      website: null,
      logoMediaId: null,
      updatedAt: null,
    });
  });

  it('guarda, devuelve los datos nuevos y deja la auditoría con antes y después', async () => {
    const res = await put(datosValidos).expect(200);

    expect(res.body).toEqual({
      ...datosValidos,
      name: 'Centro de Aprendizaje',
      updatedAt: '2026-12-14T10:00:00.000Z',
    });
    expect(tabla.get('institution')?.updatedBy).toBe(ADMIN);
    expect(crearAuditoria).toHaveBeenCalledTimes(1);
    expect(crearAuditoria).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: ADMIN,
        action: 'INSTITUTION_SETTINGS_UPDATED',
        entity: 'SystemSettings',
        entityId: 'institution',
        after: expect.objectContaining({ name: 'Centro de Aprendizaje', shortName: 'CAP' }),
      }),
    });

    // Un segundo cambio guarda en la auditoría los valores anteriores.
    await put({ name: 'Centro de Aprendizaje', shortName: 'CAP-2' }).expect(200);
    const segundo = crearAuditoria.mock.calls[1] as unknown as [
      { data: { before: Record<string, unknown>; after: Record<string, unknown> } },
    ];
    expect(segundo[0].data.before).toMatchObject({ shortName: 'CAP', email: 'info@ejemplo.edu' });
    expect(segundo[0].data.after).toMatchObject({ shortName: 'CAP-2', email: null, logoMediaId: null });

    const leido = await request(app.getHttpServer())
      .get('/api/v1/settings/institution')
      .set('Cookie', sesion(ADMIN))
      .expect(200);
    expect(leido.body.shortName).toBe('CAP-2');
  });

  it('si no cambia nada no escribe ni audita', async () => {
    await put(datosValidos).expect(200);
    jest.clearAllMocks();

    await put(datosValidos).expect(200);

    expect(upsertAjuste).not.toHaveBeenCalled();
    expect(crearAuditoria).not.toHaveBeenCalled();
  });

  it('un texto vacío en un campo opcional se guarda como null', async () => {
    const res = await put({ ...datosValidos, email: '', website: '   ', logoMediaId: null }).expect(200);

    expect(res.body.email).toBeNull();
    expect(res.body.website).toBeNull();
    expect(res.body.logoMediaId).toBeNull();
  });

  it.each([
    ['falta name', { ...datosValidos, name: undefined }, 'name es obligatorio'],
    ['name en blanco', { ...datosValidos, name: '   ' }, 'name es obligatorio'],
    ['shortName muy largo', { ...datosValidos, shortName: 'X'.repeat(21) }, 'shortName'],
    ['address muy larga', { ...datosValidos, address: 'X'.repeat(256) }, 'address admite hasta 255'],
    ['correo inválido', { ...datosValidos, email: 'no-es-correo' }, 'email no es un correo válido'],
    ['URL sin protocolo', { ...datosValidos, website: 'ejemplo.edu' }, 'website tiene que ser una URL'],
    ['logo que no es uuid', { ...datosValidos, logoMediaId: '123' }, 'logoMediaId tiene que ser un uuid'],
    ['campo desconocido', { ...datosValidos, color: 'azul' }, 'color'],
  ])('rechaza con 400: %s', async (_caso, body, mensaje) => {
    const res = await put(body).expect(400);

    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(res.body.message).toContain(mensaje);
    expect(upsertAjuste).not.toHaveBeenCalled();
  });

  it('el logo tiene que existir y estar marcado como LOGO', async () => {
    const otroUso = await put({ ...datosValidos, logoMediaId: FONDO }).expect(400);
    const noExiste = await put({
      ...datosValidos,
      logoMediaId: '7d2e5c74-8b3f-4e77-9c0a-4b2d9f3e0e23',
    }).expect(400);

    expect(otroUso.body.code).toBe('LOGO_MEDIA_WRONG_USAGE');
    expect(noExiste.body.code).toBe('LOGO_MEDIA_NOT_FOUND');
    expect(upsertAjuste).not.toHaveBeenCalled();
  });
});
