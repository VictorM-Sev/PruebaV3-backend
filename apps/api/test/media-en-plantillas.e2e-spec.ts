import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';

import { AuditService } from '../src/audit/audit.service';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { MediaController } from '../src/media/media.controller';
import { MediaService } from '../src/media/media.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/storage/storage.service';
import { TemplatesController } from '../src/templates/templates.controller';
import { TemplatesService } from '../src/templates/templates.service';

/**
 * Flujo de FE-07 de punta a punta en HTTP: subir una imagen, usarla en una
 * plantilla, intentar borrarla mientras está en uso y borrarla cuando ya no.
 * La base es un doble en memoria que comparte las filas entre medios y plantillas.
 */

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(32),
]);

type Fila = Record<string, unknown> & { id: string };

const medios: Fila[] = [];
const plantillas: Fila[] = [];

const conRelaciones = (fila: Fila) => ({ ...fila, signers: [], _count: { certificates: 0 } });

const usaComoImagen = (plantilla: Fila, mediaId: string) =>
  (plantilla.elements as Array<{ mediaId?: string }>).some((elemento) => elemento.mediaId === mediaId);

const prismaFalso = {
  media: {
    create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
      const fila = { id: randomUUID(), uploadedBy: null, createdAt: new Date(), ...data };
      medios.push(fila);
      return fila;
    }),
    findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
      medios.find((medio) => medio.id === where.id) ?? null,
    ),
    findMany: jest.fn(async ({ where }: { where?: { id?: { in: string[] } } }) =>
      medios.filter((medio) => !where?.id || where.id.in.includes(medio.id)),
    ),
    delete: jest.fn(async ({ where }: { where: { id: string } }) => {
      const indice = medios.findIndex((medio) => medio.id === where.id);
      return medios.splice(indice, 1)[0];
    }),
  },
  certificateTemplate: {
    create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
      const { signers: _firmantes, ...resto } = data;
      const fila = { id: randomUUID(), description: null, createdAt: new Date(), updatedAt: new Date(), ...resto };
      plantillas.push(fila);
      return conRelaciones(fila);
    }),
    findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
      const fila = plantillas.find((plantilla) => plantilla.id === where.id);
      return fila ? conRelaciones(fila) : null;
    }),
    update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      const fila = plantillas.find((plantilla) => plantilla.id === where.id) as Fila;
      const { signers: _firmantes, ...resto } = data;
      Object.assign(fila, resto, { updatedAt: new Date() });
      return conRelaciones(fila);
    }),
    count: jest.fn(async ({ where }: { where: { backgroundMediaId: string } }) =>
      plantillas.filter((plantilla) => plantilla.backgroundMediaId === where.backgroundMediaId).length,
    ),
  },
  signer: {
    findMany: jest.fn(async () => []),
    count: jest.fn(async () => 0),
  },
  // Única consulta cruda: el uso del archivo dentro de `elements`.
  $queryRaw: jest.fn(async (_sql: TemplateStringsArray, mediaId: string) => [
    { count: plantillas.filter((plantilla) => usaComoImagen(plantilla, mediaId)).length },
  ]),
};

const storageFalso = {
  put: jest.fn(async () => undefined),
  delete: jest.fn(async () => undefined),
  presignGet: jest.fn(async (key: string) => `https://s3.local/${key}?firma`),
};

const plantillaCon = (elements: unknown[], backgroundMediaId?: string) => ({
  name: 'Diploma con logo',
  status: 'DRAFT',
  width: 1123,
  height: 794,
  signerIds: [],
  elements,
  ...(backgroundMediaId ? { backgroundMediaId } : {}),
});

describe('Medios usados en plantillas (HTTP)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [MediaController, TemplatesController],
      providers: [
        MediaService,
        TemplatesService,
        { provide: AuditService, useValue: { recordAccess: jest.fn() } },
        { provide: PrismaService, useValue: prismaFalso },
        { provide: StorageService, useValue: storageFalso },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('sube una imagen, la usa en una plantilla y solo deja borrarla cuando queda libre', async () => {
    const servidor = app.getHttpServer();

    const subida = await request(servidor)
      .post('/api/v1/media')
      .field('usage', 'LOGO')
      .attach('file', PNG, { filename: 'logo.png', contentType: 'image/png' })
      .expect(201);
    const mediaId: string = subida.body.id;

    const imagen = { type: 'IMAGE', x: 10, y: 10, width: 120, height: 120, mediaId };
    const creada = await request(servidor)
      .post('/api/v1/templates')
      .send(plantillaCon([imagen]))
      .expect(201);

    expect(creada.body.elements[0].mediaId).toBe(mediaId);

    const enUso = await request(servidor).delete(`/api/v1/media/${mediaId}`).expect(409);

    expect(enUso.body.code).toBe('MEDIA_IN_USE');
    expect(enUso.body.message).toBe(
      'El archivo se usa en 1 plantilla(s) como imagen: no se puede borrar mientras siga en uso.',
    );
    expect(storageFalso.delete).not.toHaveBeenCalled();

    await request(servidor)
      .patch(`/api/v1/templates/${creada.body.id}`)
      .send(plantillaCon([]))
      .expect(200);

    await request(servidor).delete(`/api/v1/media/${mediaId}`).expect(204);

    expect(storageFalso.delete).toHaveBeenCalledTimes(1);
    expect(medios.some((medio) => medio.id === mediaId)).toBe(false);
  });

  it('el fondo en uso también bloquea el borrado', async () => {
    const servidor = app.getHttpServer();

    const subida = await request(servidor)
      .post('/api/v1/media')
      .field('usage', 'BACKGROUND')
      .attach('file', PNG, { filename: 'fondo.png', contentType: 'image/png' })
      .expect(201);

    await request(servidor).post('/api/v1/templates').send(plantillaCon([], subida.body.id)).expect(201);

    const enUso = await request(servidor).delete(`/api/v1/media/${subida.body.id}`).expect(409);

    expect(enUso.body.code).toBe('MEDIA_IN_USE');
    expect(enUso.body.message).toContain('como fondo');
  });

  it('no deja guardar una plantilla con una imagen que no existe', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/templates')
      .send(plantillaCon([{ type: 'IMAGE', x: 10, y: 10, width: 120, height: 120, mediaId: randomUUID() }]))
      .expect(400);

    expect(res.body.code).toBe('MEDIA_NOT_FOUND');
    expect(res.body.message).toContain('elemento 1');
  });
});
