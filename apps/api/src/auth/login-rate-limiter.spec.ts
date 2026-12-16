import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { hash } from '@node-rs/argon2';
import cookieParser from 'cookie-parser';
import request from 'supertest';

import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { LoginLockedException, LoginRateLimiterService } from './login-rate-limiter.service';

process.env.JWT_ACCESS_SECRET ??= 'secreto_de_prueba_de_al_menos_32_caracteres_1';
process.env.JWT_REFRESH_SECRET ??= 'secreto_de_prueba_de_al_menos_32_caracteres_2';

const USUARIO_A = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'ana@sigce.uapa.edu.do',
  fullName: 'Ana Prueba',
  status: 'ACTIVE',
  mustChangePassword: false,
  passwordHash: '',
  roles: [{ revokedAt: null, role: { code: 'COORDINATOR' } }],
};

const USUARIO_B = {
  ...USUARIO_A,
  id: '22222222-2222-4222-8222-222222222222',
  email: 'luis@sigce.uapa.edu.do',
  fullName: 'Luis Prueba',
};

describe('LoginRateLimiter (AUTH-04)', () => {
  describe('Unidad: ventana temporal y límite por IP', () => {
    afterEach(() => jest.useRealTimers());

    it('libera la cuenta cuando expira el tiempo de bloqueo temporal', () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-12-09T00:00:00.000Z'));
      const limiter = new LoginRateLimiterService();

      for (let i = 0; i < 5; i++) limiter.recordFailure('ana@uapa.edu.do', '10.0.0.1');
      expect(() => limiter.assertAllowed('ANA@uapa.edu.do', '10.0.0.1')).toThrow(LoginLockedException);

      jest.advanceTimersByTime(900_000);
      expect(() => limiter.assertAllowed('ana@uapa.edu.do', '10.0.0.1')).not.toThrow();
    });

    it('bloquea por IP tras 20 fallos multi-cuenta sin bloquear otra IP', () => {
      const limiter = new LoginRateLimiterService();
      for (let i = 0; i < 20; i++) limiter.recordFailure(`user${i}@uapa.edu.do`, '10.0.0.50');

      expect(() => limiter.assertAllowed('nuevo@uapa.edu.do', '10.0.0.50')).toThrow(LoginLockedException);
      expect(() => limiter.assertAllowed('nuevo@uapa.edu.do', '10.0.0.51')).not.toThrow();
    });
  });

  describe('HTTP: POST /api/v1/auth/login', () => {
    let app: INestApplication;
    let limiter: LoginRateLimiterService;
    const auditLogs: Array<Record<string, unknown>> = [];

    const prismaFalso = {
      user: {
        findUnique: jest.fn(async ({ where }: { where: { email?: string; id?: string } }) => {
          const email = where.email?.toLowerCase();
          if (email === USUARIO_A.email || where.id === USUARIO_A.id) return USUARIO_A;
          if (email === USUARIO_B.email || where.id === USUARIO_B.id) return USUARIO_B;
          return null;
        }),
        update: jest.fn(async () => USUARIO_A),
      },
      auditLog: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
          auditLogs.push(data);
          return data;
        }),
      },
      $connect: async () => undefined,
      $disconnect: async () => undefined,
      isHealthy: async () => true,
    };

    beforeAll(async () => {
      USUARIO_A.passwordHash = await hash('ClaveValida1!');
      USUARIO_B.passwordHash = USUARIO_A.passwordHash;

      const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(PrismaService)
        .useValue(prismaFalso)
        .compile();

      app = moduleRef.createNestApplication();
      app.setGlobalPrefix('api/v1');
      app.use(cookieParser());
      app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
      await app.init();
      limiter = moduleRef.get(LoginRateLimiterService);
    });

    afterAll(async () => {
      await app.close();
    });

    beforeEach(() => {
      auditLogs.length = 0;
      (limiter as unknown as { buckets: Map<string, unknown> }).buckets.clear();
    });

    it('al intentar entrar 10 veces seguidas bloquea tras 5 fallos con 429, Retry-After y no afecta a otros usuarios', async () => {
      const intentos: number[] = [];

      for (let i = 0; i < 10; i++) {
        const res = await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ email: USUARIO_A.email, password: 'Incorrecta-123!' });
        intentos.push(res.status);
        if (i >= 5) {
          expect(res.headers['retry-after']).toBeDefined();
          expect(res.body).toMatchObject({ statusCode: 429, code: 'TOO_MANY_REQUESTS' });
        }
      }

      expect(intentos).toEqual([401, 401, 401, 401, 401, 429, 429, 429, 429, 429]);
      expect(auditLogs).toHaveLength(10);
      expect(auditLogs[9]).toMatchObject({ action: 'AUTH_LOGIN_FAILED', after: { email: USUARIO_A.email, reason: expect.any(String) } });

      // Otro usuario desde la misma IP entra sin problemas.
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: USUARIO_B.email, password: 'ClaveValida1!' })
        .expect(200);
    });

    it('un inicio de sesión correcto reinicia el contador de fallos de esa cuenta', async () => {
      for (let i = 0; i < 4; i++) {
        await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ email: USUARIO_A.email, password: 'Incorrecta-123!' })
          .expect(401);
      }

      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: USUARIO_A.email, password: 'ClaveValida1!' })
        .expect(200);

      // Tras el login correcto vuelve a tener 5 intentos antes del bloqueo.
      for (let i = 0; i < 5; i++) {
        await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .send({ email: USUARIO_A.email, password: 'Incorrecta-123!' })
          .expect(401);
      }

      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: USUARIO_A.email, password: 'Incorrecta-123!' })
        .expect(429);
    });
  });
});
