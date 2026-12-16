import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PrismaService } from '../src/prisma/prisma.service';

const EN_USO = '44444444-4444-4444-8444-444444444444';
const LIBRE = '55555555-5555-4555-8555-555555555555';

function fila(id: string, name: string, usados: number, mixta = false) {
  return {
    id,
    name,
    description: null,
    type: 'CERTIFICATE',
    certificateTypeId: null,
    programId: null,
    version: 1,
    status: 'ACTIVE',
    width: 1123,
    height: 794,
    backgroundMediaId: null,
    elements: JSON.parse(
      mixta ? '[{"type":"TEXT","x":10,"y":10,"width":100,"height":40,"text":"Hola"}]' : '[]',
    ),
    htmlContent: null,
    cssStyles: null,
    layout: null,
    placeholders: null,
    fontProfile: null,
    createdBy: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    signers: [{ signerId: LIBRE, position: 0 }],
    _count: { certificates: usados },
  };
}

const enUso = fila(EN_USO, 'Diploma', 2, true);

const prismaFalso = {
  certificateTemplate: {
    create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
      ...fila(LIBRE, String(data.name), 0),
      status: data.status,
      width: data.width,
      height: data.height,
      elements: data.elements,
      signers: ((data.signers as { create: Array<{ signerId: string; position: number }> }).create ?? []).map(
        (s) => ({ ...s }),
      ),
    })),
    findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
      where.id === EN_USO ? enUso : null,
    ),
    findFirst: jest.fn(async () => null),
    findMany: jest.fn(async () => []),
    update: jest.fn(async () => enUso),
    delete: jest.fn(async () => enUso),
  },
  signer: { findMany: jest.fn(async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.map((id) => ({ id }))) },
  media: { findMany: jest.fn(async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.map((id) => ({ id }))) },
};

const CUERPO_VALIDO = {
  name: 'Diploma nuevo',
  status: 'DRAFT',
  width: 1123,
  height: 794,
  signerIds: [LIBRE],
  elements: [{ type: 'TEXT', x: 10, y: 10, width: 200, height: 40, text: 'Hola' }],
};

describe('Templates (HTTP)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({ ...prismaFalso, $connect: async () => undefined, $disconnect: async () => undefined, isHealthy: async () => true })
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/templates responde la página del contrato', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/templates').expect(200);
    expect(res.body).toEqual({ items: [], nextCursor: null });
  });

  it('POST /api/v1/templates crea la plantilla', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/templates')
      .send(CUERPO_VALIDO)
      .expect(201);

    expect(res.body.status).toBe('DRAFT');
    expect(res.body.usageCount).toBe(0);
    expect(res.body.signerIds).toEqual([LIBRE]);
  });

  it('POST /api/v1/templates rechaza el elemento que se sale del lienzo', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/templates')
      .send({
        ...CUERPO_VALIDO,
        elements: [
          { type: 'TEXT', x: 10, y: 10, width: 100, height: 40, text: 'Correcto' },
          { type: 'IMAGE', x: 1100, y: 10, width: 100, height: 40, mediaId: LIBRE },
        ],
      })
      .expect(400);

    expect(res.body.code).toBe('ELEMENT_OUT_OF_CANVAS');
    expect(res.body.message).toContain('elemento 2');
    expect(res.body.message).toContain('1123');
  });

  it('DELETE de una plantilla en uso responde 409 y manda a archivar', async () => {
    const res = await request(app.getHttpServer())
      .delete(`/api/v1/templates/${EN_USO}`)
      .expect(409);

    expect(res.body.code).toBe('TEMPLATE_IN_USE');
    expect(res.body.message).toContain('archivar');
    expect(prismaFalso.certificateTemplate.delete).not.toHaveBeenCalled();
  });

  it('POST /duplicate devuelve la copia en borrador con nombre nuevo', async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/templates/${EN_USO}/duplicate`)
      .expect(201);

    expect(res.body.status).toBe('DRAFT');
    expect(res.body.name).toBe('Diploma (copia)');
  });

  it('PATCH /status cambia el estado', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/templates/${EN_USO}/status`)
      .send({ status: 'ARCHIVED' })
      .expect(200);

    expect(res.body.id).toBe(EN_USO);
    expect(prismaFalso.certificateTemplate.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'ARCHIVED' } }),
    );
  });
});
