import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';

import { JwtService } from '@nestjs/jwt';

import { AppModule } from '../app.module';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { PrismaService } from '../prisma/prisma.service';

const ADMIN = 'af6a74f1-3253-439b-9841-7d9944018b84';
const COORDINADOR = '4af90e19-0762-43e6-b0dd-b3e3bb3e7fc2';
const PARTICIPANTE = '99999999-9999-4999-8999-999999999999';

const PROGRAMA_A = '1a864cbe-7cc6-4880-b67d-81b26b49a744';
const PROGRAMA_B = '2218c184-8e6b-4d68-b233-75d14bce8c56';
const PROGRAMA_SIN_DATOS = '33333333-3333-4333-8333-333333333333';

process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET ?? 'secreto_de_pruebas_con_al_menos_32_caracteres_01';
const firmador = new JwtService();

const ROL: Record<string, string> = {
  [ADMIN]: 'ADMINISTRATOR',
  [COORDINADOR]: 'COORDINATOR',
  [PARTICIPANTE]: 'PARTICIPANT',
};

/** Cookie de sesion real firmada con el secreto de pruebas. */
const sesion = (id: string): string =>
  'sigce_session=' +
  firmador.sign(
    { sub: id, email: 'prueba@sigce.test', fullName: 'Prueba', roles: [ROL[id]], mustChangePassword: false },
    { secret: process.env.JWT_ACCESS_SECRET, expiresIn: '15m' },
  );

interface Filtro {
  status?: string | { in?: string[] };
  programId?: string | { not?: null };
  issueDate?: { gte?: Date; lte?: Date };
}

function fila(programId: string, total: number) {
  return { programId, _count: { _all: total } };
}

const prismaFalso = {
  $transaction: jest.fn(async (operaciones: Array<Promise<unknown>>) => Promise.all(operaciones)),
  certificate: {
    count: jest.fn(async ({ where }: { where: Filtro }) => {
      if (where.programId === PROGRAMA_SIN_DATOS) return 0;
      if (where.status === 'REVOKED') return 1;
      if (typeof where.status === 'object' && where.status.in) {
        return where.status.in.includes('AVAILABLE') ? 5 : 9;
      }
      return 15;
    }),
    groupBy: jest.fn(async ({ by, where }: { by: string[]; where: Filtro }) => {
      if (by[0] === 'participantId') {
        return Array.from({ length: 6 }, (_, i) => ({ participantId: `participante-${i}` }));
      }
      if (where.programId === PROGRAMA_SIN_DATOS) return [];
      if (where.status === 'REVOKED') return [fila(PROGRAMA_A, 1)];
      if (typeof where.status === 'object' && where.status.in) {
        return [fila(PROGRAMA_A, 3), fila(PROGRAMA_B, 2)];
      }
      return [fila(PROGRAMA_A, 9), fila(PROGRAMA_B, 6)];
    }),
  },
  academicProgram: {
    findMany: jest.fn(async () => [
      { id: PROGRAMA_A, name: 'Curso A' },
      { id: PROGRAMA_B, name: 'Programa B' },
      { id: PROGRAMA_SIN_DATOS, name: 'Programa sin certificados' },
    ]),
  },
  userRole: {
    // De los roles de esta prueba, solo el participante no tiene reports.read.
    findFirst: jest.fn(async ({ where }: { where: { userId: string } }) =>
      ROL[where.userId] && ROL[where.userId] !== 'PARTICIPANT' ? { id: where.userId } : null,
    ),
  },
};

describe('Reports (HTTP)', () => {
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

  beforeEach(() => jest.clearAllMocks());

  afterAll(() => app.close());

  it('401 sin sesión y 403 con un rol sin acceso', async () => {
    // Sin cookie la respuesta es 401 (no autenticado), no 403.
    const sinActor = await request(app.getHttpServer()).get('/api/v1/reports/summary').expect(401);
    const sinRol = await request(app.getHttpServer())
      .get('/api/v1/reports/programs')
      .set('Cookie', sesion(PARTICIPANTE))
      .expect(403);

    expect(sinActor.body.code).toBe('UNAUTHORIZED');
    expect(sinRol.body.code).toBe('FORBIDDEN');
    expect(prismaFalso.certificate.count).not.toHaveBeenCalled();
  });

  it('el resumen respeta el rango de fechas y devuelve los indicadores', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/reports/summary?from=2026-11-01&to=2026-11-30')
      .set('Cookie', sesion(ADMIN))
      .expect(200);

    expect(res.body).toEqual({
      totalCertificates: 15,
      issued: 5,
      revoked: 1,
      pending: 9,
      participants: 6,
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(prismaFalso.certificate.count).toHaveBeenCalledWith({
      where: expect.objectContaining({
        issueDate: {
          gte: new Date('2026-11-01T00:00:00.000Z'),
          lte: new Date('2026-11-30T23:59:59.999Z'),
        },
      }),
    });
  });

  it('el filtro por programa llega a todas las consultas', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/reports/summary?programId=${PROGRAMA_A}`)
      .set('Cookie', sesion(COORDINADOR))
      .expect(200);

    expect(res.body.totalCertificates).toBe(15);
    for (const [args] of prismaFalso.certificate.count.mock.calls as Array<[{ where: Filtro }]>) {
      expect(args.where.programId).toBe(PROGRAMA_A);
    }
  });

  it('rechaza un rango invertido y una fecha inexistente', async () => {
    const invertido = await request(app.getHttpServer())
      .get('/api/v1/reports/summary?from=2026-12-01&to=2026-11-01')
      .set('Cookie', sesion(ADMIN))
      .expect(400);
    const inexistente = await request(app.getHttpServer())
      .get('/api/v1/reports/summary?from=2026-02-31')
      .set('Cookie', sesion(ADMIN))
      .expect(400);

    expect(invertido.body.code).toBe('INVALID_DATE_RANGE');
    expect(inexistente.body.code).toBe('INVALID_DATE');
  });

  it('agrupa por programa y omite los programas sin certificados', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/reports/programs')
      .set('Cookie', sesion(ADMIN))
      .expect(200);

    expect(res.body).toEqual([
      { programId: PROGRAMA_A, programName: 'Curso A', total: 9, issued: 3, revoked: 1 },
      { programId: PROGRAMA_B, programName: 'Programa B', total: 6, issued: 2, revoked: 0 },
    ]);
  });
});
