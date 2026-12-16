import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PrismaService } from '../src/prisma/prisma.service';

const ACTOR = 'aaaaaaaa-1111-4111-8111-111111111111';
const ACTIVO = '11111111-1111-4111-8111-111111111111';
const INACTIVO = '22222222-2222-4222-8222-222222222222';
const MEDIA_FIRMA = 'dddddddd-4444-4444-8444-444444444444';
const MEDIA_SELLO = 'eeeeeeee-5555-4555-8555-555555555555';

interface FilaFirmante {
  id: string;
  fullName: string;
  position: string;
  institution: string | null;
  signatureMediaId: string | null;
  userId: string | null;
  allowedEmails: string[];
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: Date;
  updatedAt: Date;
}

interface DatosFirmante {
  fullName?: string;
  position?: string;
  institution?: string | null;
  signatureMediaId?: string | null;
  userId?: string | null;
  allowedEmails?: string[];
  status?: 'ACTIVE' | 'INACTIVE';
}

const semilla: FilaFirmante[] = [
  {
    id: ACTIVO,
    fullName: 'Ana Activa',
    position: 'Rectora',
    institution: 'UAPA',
    signatureMediaId: MEDIA_FIRMA,
    userId: null,
    allowedEmails: [],
    status: 'ACTIVE',
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    updatedAt: new Date('2026-12-01T10:00:00.000Z'),
  },
  {
    id: INACTIVO,
    fullName: 'Iván Inactivo',
    position: 'Secretario',
    institution: 'UAPA',
    signatureMediaId: null,
    userId: null,
    allowedEmails: [],
    status: 'INACTIVE',
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    updatedAt: new Date('2026-12-01T10:00:00.000Z'),
  },
];

const firmantes: FilaFirmante[] = [];
const auditoria: Array<Record<string, unknown>> = [];

interface PrismaFalso {
  signer: {
    create: jest.Mock;
    update: jest.Mock;
    findUnique: jest.Mock;
    findMany: jest.Mock;
  };
  media: { findUnique: jest.Mock };
  user: { findUnique: jest.Mock };
  auditLog: { create: jest.Mock };
  $transaction: (fn: (tx: PrismaFalso) => Promise<unknown>) => Promise<unknown>;
  $connect: () => Promise<void>;
  $disconnect: () => Promise<void>;
  $queryRaw: () => Promise<unknown[]>;
  isHealthy: () => Promise<boolean>;
}

const prismaFalso: PrismaFalso = {
  signer: {
    create: jest.fn(async ({ data }: { data: DatosFirmante }) => {
      const ahora = new Date();
      const fila: FilaFirmante = {
        id: '33333333-3333-4333-8333-333333333333',
        fullName: data.fullName ?? '',
        position: data.position ?? '',
        institution: data.institution ?? null,
        signatureMediaId: data.signatureMediaId ?? null,
        userId: data.userId ?? null,
        allowedEmails: data.allowedEmails ?? [],
        status: data.status ?? 'ACTIVE',
        createdAt: ahora,
        updatedAt: ahora,
      };
      firmantes.push(fila);
      return fila;
    }),
    update: jest.fn(async ({ where, data }: { where: { id: string }; data: DatosFirmante }) => {
      const fila = firmantes.find((firmante) => firmante.id === where.id);
      if (!fila) throw new Error('Firmante no encontrado');

      Object.assign(fila, data, { updatedAt: new Date() });
      return fila;
    }),
    findUnique: jest.fn(async ({ where }: { where: { id?: string; userId?: string } }) => {
      if (where.id !== undefined) {
        return firmantes.find((firmante) => firmante.id === where.id) ?? null;
      }

      if (where.userId !== undefined) {
        return firmantes.find((firmante) => firmante.userId === where.userId) ?? null;
      }

      return null;
    }),
    findMany: jest.fn(
      async (
        args: {
          where?: { status?: 'ACTIVE' | 'INACTIVE' };
          take?: number;
          cursor?: { id: string };
          skip?: number;
        } = {},
      ) => {
        const filtrados = firmantes.filter(
          (fila) => !args.where?.status || fila.status === args.where.status,
        );
        const desde = args.cursor
          ? Math.max(0, filtrados.findIndex((fila) => fila.id === args.cursor?.id) + (args.skip ?? 0))
          : 0;

        return filtrados.slice(desde, desde + (args.take ?? filtrados.length));
      },
    ),
  },
  media: {
    findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
      if (where.id === MEDIA_FIRMA) return { usage: 'SIGNATURE' };
      if (where.id === MEDIA_SELLO) return { usage: 'SEAL' };
      return null;
    }),
  },
  user: {
    findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
      where.id === ACTOR ? { id: ACTOR } : null,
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
  $queryRaw: async () => [],
  isHealthy: async () => true,
  $transaction: async (fn: (tx: typeof prismaFalso) => Promise<unknown>) => fn(prismaFalso),
};

const CUERPO_VALIDO = {
  fullName: 'Luis Gómez',
  position: 'Secretario General',
  institution: 'UAPA',
  status: 'ACTIVE',
  signatureMediaId: MEDIA_FIRMA,
};

describe('Signers (HTTP)', () => {
  let app: INestApplication;

  beforeAll(async () => {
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

  beforeEach(() => {
    firmantes.length = 0;
    firmantes.push(...semilla.map((fila) => ({ ...fila })));
    auditoria.length = 0;
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /signers?status=ACTIVE no incluye firmantes inactivos', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/signers?status=ACTIVE')
      .expect(200);

    expect(res.body.items.map((firmante: FilaFirmante) => firmante.id)).toEqual([ACTIVO]);
    expect(res.body.nextCursor).toBeNull();
  });

  it('POST /signers exige la cabecera x-actor-id', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/signers')
      .send(CUERPO_VALIDO)
      .expect(400);

    expect(res.body.code).toBe('ACTOR_REQUIRED');
    expect(prismaFalso.signer.create).not.toHaveBeenCalled();
  });

  it('POST /signers crea el firmante y registra autor y fecha', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/signers')
      .set('x-actor-id', ACTOR)
      .send(CUERPO_VALIDO)
      .expect(201);

    expect(Object.keys(res.body).sort()).toEqual([
      'createdAt',
      'fullName',
      'id',
      'institution',
      'position',
      'signatureMediaId',
      'status',
      'userId',
    ]);
    expect(res.body.fullName).toBe('Luis Gómez');
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]).toMatchObject({
      actorId: ACTOR,
      action: 'SIGNER_CREATED',
      entity: 'Signer',
      entityId: res.body.id,
    });
  });

  it('POST /signers rechaza una firma que no está marcada como SIGNATURE', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/signers')
      .set('x-actor-id', ACTOR)
      .send({ ...CUERPO_VALIDO, signatureMediaId: MEDIA_SELLO })
      .expect(400);

    expect(res.body.code).toBe('SIGNATURE_MEDIA_WRONG_USAGE');
  });

  it('POST /signers rechaza campos que no están en el contrato', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/signers')
      .set('x-actor-id', ACTOR)
      .send({ ...CUERPO_VALIDO, isActive: true })
      .expect(400);

    expect(res.body.code).toBe('ERROR');
    expect(res.body.message).toContain('isActive');
  });

  it('GET /signers/{id} devuelve 404 con un id válido que no existe', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/signers/99999999-9999-4999-8999-999999999999')
      .expect(404);

    expect(res.body.code).toBe('SIGNER_NOT_FOUND');
  });

  it('GET /signers/{id} devuelve el firmante con la forma del contrato', async () => {
    const res = await request(app.getHttpServer()).get(`/api/v1/signers/${ACTIVO}`).expect(200);

    expect(res.body).toMatchObject({
      id: ACTIVO,
      fullName: 'Ana Activa',
      position: 'Rectora',
      status: 'ACTIVE',
      signatureMediaId: MEDIA_FIRMA,
    });
  });

  it('PATCH /signers/{id} edita y audita el antes y el después', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/signers/${ACTIVO}`)
      .set('x-actor-id', ACTOR)
      .send({ ...CUERPO_VALIDO, fullName: 'Ana María Activa', signatureMediaId: null })
      .expect(200);

    expect(res.body.fullName).toBe('Ana María Activa');
    expect(res.body.signatureMediaId).toBeNull();
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]).toMatchObject({
      action: 'SIGNER_UPDATED',
      entityId: ACTIVO,
      before: { fullName: 'Ana Activa', signatureMediaId: MEDIA_FIRMA },
      after: { fullName: 'Ana María Activa', signatureMediaId: null },
    });
  });

  it('PATCH /signers/{id} exige autor', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/signers/${ACTIVO}`)
      .send(CUERPO_VALIDO)
      .expect(400);

    expect(res.body.code).toBe('ACTOR_REQUIRED');
    expect(auditoria).toHaveLength(0);
  });

  it('PATCH /signers/{id}/status inactiva, audita y deja de estar en la emisión', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/signers/${ACTIVO}/status`)
      .set('x-actor-id', ACTOR)
      .send({ status: 'INACTIVE' })
      .expect(200);

    expect(res.body.status).toBe('INACTIVE');
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]).toMatchObject({
      actorId: ACTOR,
      action: 'SIGNER_STATUS_CHANGED',
      entityId: ACTIVO,
      before: { status: 'ACTIVE' },
      after: { status: 'INACTIVE' },
    });

    const emision = await request(app.getHttpServer())
      .get('/api/v1/signers?status=ACTIVE')
      .expect(200);

    expect(emision.body.items).toHaveLength(0);
  });

  it('PATCH /signers/{id}/status también exige autor', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/signers/${ACTIVO}/status`)
      .send({ status: 'INACTIVE' })
      .expect(400);

    expect(res.body.code).toBe('ACTOR_REQUIRED');
    expect(auditoria).toHaveLength(0);
  });
});
