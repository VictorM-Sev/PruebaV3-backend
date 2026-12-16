import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { hash } from '@node-rs/argon2';
import cookieParser from 'cookie-parser';
import request, { type Response } from 'supertest';

import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';

process.env.JWT_ACCESS_SECRET ??= 'secreto_de_prueba_de_al_menos_32_caracteres_1';
process.env.JWT_REFRESH_SECRET ??= 'secreto_de_prueba_de_al_menos_32_caracteres_2';

const VERIFICADOR = '33333333-3333-4333-8333-333333333333';
const ADMIN = '11111111-1111-4111-8111-111111111111';
const CLAVE = 'Correcta-123!';

const cookiesDe = (res: Response): string[] => (res.headers['set-cookie'] as unknown as string[]) ?? [];

/** Auditoría, sesión y roles de AUD-01 vistos desde fuera: lo que recibe el navegador y lo que queda en audit_logs. */
describe('Auditoría de accesos (HTTP)', () => {
  let app: INestApplication;
  const auditoria: Array<Record<string, unknown>> = [];

  const verificador = {
    id: VERIFICADOR,
    email: 'verificador@sigce.uapa.edu.do',
    fullName: 'Oficina de Verificacion',
    status: 'ACTIVE',
    mustChangePassword: false,
    passwordHash: '',
    roles: [{ revokedAt: null, role: { code: 'VERIFIER', isActive: true, permissions: [] } }],
  };

  const prismaFalso = {
    user: {
      findUnique: jest.fn(async ({ where }: { where: { email?: string; id?: string } }) =>
        where.email === verificador.email || where.id === VERIFICADOR ? verificador : null,
      ),
      update: jest.fn(async () => verificador),
    },
    userRole: {
      // El verificador no tiene ninguno de los permisos que se piden aquí.
      findFirst: jest.fn(async () => null),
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

  const ultima = () => auditoria[auditoria.length - 1];

  async function entrar(): Promise<string[]> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: verificador.email, password: CLAVE })
      .expect(200);
    return cookiesDe(res);
  }

  beforeAll(async () => {
    verificador.passwordHash = await hash(CLAVE);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaFalso)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    auditoria.length = 0;
  });

  it('el login deja los tokens solo en cookies httpOnly y audita actor, IP y request-id', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: verificador.email, password: CLAVE })
      .expect(200);

    expect(JSON.stringify(res.body)).not.toMatch(/token/i);
    const cookies = cookiesDe(res);
    expect(cookies).toHaveLength(2);
    cookies.forEach((cookie) => expect(cookie).toMatch(/HttpOnly/i));

    const requestId = res.get('x-request-id');
    expect(requestId).toBeTruthy();
    expect(ultima()).toMatchObject({
      action: 'AUTH_LOGIN_SUCCEEDED',
      actorId: VERIFICADOR,
      requestId,
      ipAddress: expect.any(String),
    });
  });

  it('un login fallido queda registrado con el correo y sin la contraseña', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('x-request-id', 'req-desde-el-front-001')
      .send({ email: verificador.email, password: 'Incorrecta-999!' })
      .expect(401);

    expect(ultima()).toMatchObject({
      action: 'AUTH_LOGIN_FAILED',
      actorId: null,
      requestId: 'req-desde-el-front-001',
      after: { email: verificador.email, reason: expect.any(String) },
    });
    expect(JSON.stringify(ultima())).not.toContain('Incorrecta-999!');
  });

  it('sin sesión la API rechaza con 401 y un código estable', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/users').expect(401);
    expect(res.body).toMatchObject({ code: 'UNAUTHORIZED', requestId: res.get('x-request-id') });
  });

  it('un rol sin permiso recibe 403 claro y el intento queda auditado', async () => {
    const cookies = await entrar();
    auditoria.length = 0;

    const res = await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Cookie', cookies)
      // La cabecera puente ya no sirve para hacerse pasar por otro usuario.
      .set('x-actor-id', ADMIN)
      .expect(403);

    expect(res.body).toMatchObject({ code: 'FORBIDDEN', message: expect.any(String) });
    expect(ultima()).toMatchObject({
      action: 'ACCESS_DENIED',
      actorId: VERIFICADOR,
      requestId: res.get('x-request-id'),
      after: { method: 'GET', path: '/api/v1/users' },
    });
  });

  it('el cierre de sesión registra quién salió', async () => {
    const cookies = await entrar();

    await request(app.getHttpServer()).post('/api/v1/auth/logout').set('Cookie', cookies).expect(204);

    expect(ultima()).toMatchObject({ action: 'AUTH_LOGOUT', actorId: VERIFICADOR });
  });
});
