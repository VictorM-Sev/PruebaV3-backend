import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AuditService } from '../audit/audit.service';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { MediaController } from './media.controller';
import { MediaService } from './media.service';

const LIBRE = '11111111-1111-4111-8111-111111111111';
const EN_USO = '22222222-2222-4222-8222-222222222222';

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(32),
]);

function fila(id: string, storageKey: string) {
  return {
    id,
    fileName: 'fondo.png',
    contentType: 'image/png',
    sizeBytes: PNG.length,
    sha256: null,
    storageKey,
    usage: 'BACKGROUND',
    uploadedBy: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
  };
}

const enUso = fila(EN_USO, 'media/2026/01/en-uso.png');
const libre = fila(LIBRE, 'media/2026/01/libre.png');

const prismaFalso = {
  media: {
    create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ ...libre, ...data })),
    findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
      where.id === EN_USO ? enUso : where.id === LIBRE ? libre : null,
    ),
    findMany: jest.fn(async () => [libre]),
    delete: jest.fn(async ({ where }: { where: { id: string } }) => ({ ...libre, id: where.id })),
  },
  certificateTemplate: {
    count: jest.fn(async ({ where }: { where: { backgroundMediaId: string } }) =>
      where.backgroundMediaId === EN_USO ? 1 : 0,
    ),
  },
  signer: {
    count: jest.fn(async ({ where }: { where: { signatureMediaId: string } }) =>
      where.signatureMediaId === EN_USO ? 1 : 0,
    ),
  },
  $queryRaw: jest.fn(async (_strings: TemplateStringsArray, ..._values: unknown[]) => [{ count: 0 }]),
};

let firma = 0;
const storageFalso = {
  put: jest.fn(async () => undefined),
  delete: jest.fn(async () => undefined),
  presignGet: jest.fn(async (key: string) => {
    firma += 1;
    return `https://s3.local/${key}?X-Amz-Signature=firma-${firma}`;
  }),
};

describe('Media (HTTP)', () => {
  let app: INestApplication;
  let media: MediaService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [MediaController],
      providers: [
        { provide: AuditService, useValue: { recordAccess: jest.fn() } },
        MediaService,
        { provide: PrismaService, useValue: prismaFalso },
        { provide: StorageService, useValue: storageFalso },
      ],
    }).compile();

    media = moduleRef.get(MediaService);
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('POST /media sube a S3 y en la base guarda solo la clave', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/media')
      .field('usage', 'BACKGROUND')
      .attach('file', PNG, { filename: 'fondo.png', contentType: 'image/png' })
      .expect(201);

    const clave = storageFalso.put.mock.calls[0] as unknown as [string, Buffer, string];
    expect(clave[0]).toMatch(/^media\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.png$/);
    expect(clave[1].equals(PNG)).toBe(true);
    expect(clave[2]).toBe('image/png');
    expect(res.body.size).toBe(PNG.length);
    expect(res.body.contentType).toBe('image/png');
    expect(res.body.url).toContain('X-Amz-Signature');
    expect(JSON.stringify(res.body)).not.toContain('storageKey');
    expect(prismaFalso.media.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ storageKey: clave[0], usage: 'BACKGROUND' }),
      }),
    );
    expect(prismaFalso.media.create.mock.calls[0][0].data).not.toHaveProperty('buffer');
  });

  it('POST /media corta en 5 MB', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/media')
      .field('usage', 'SEAL')
      .attach('file', Buffer.alloc(5 * 1024 * 1024 + 1), { filename: 'grande.png', contentType: 'image/png' })
      .expect(413);

    await expect(
      media.upload({ originalname: 'grande.png', size: 5 * 1024 * 1024 + 1, buffer: PNG }, 'SEAL'),
    ).rejects.toMatchObject({ response: { code: 'MEDIA_TOO_LARGE' } });
  });

  it('POST /media rechaza lo que no es imagen aunque declare image/png', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/media')
      .field('usage', 'LOGO')
      .attach('file', Buffer.from('esto no es una imagen'), { filename: 'falso.png', contentType: 'image/png' })
      .expect(415);

    expect(res.body.code).toBe('MEDIA_TYPE_NOT_ALLOWED');
    expect(storageFalso.put).toHaveBeenCalledTimes(1);
  });

  it('GET /media devuelve la página del contrato con enlace firmado', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/media?usage=BACKGROUND').expect(200);

    expect(res.body.nextCursor).toBeNull();
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].url).toContain('X-Amz-Signature');
  });

  it('GET /media/:id regenera el enlace temporal en cada llamada', async () => {
    const primera = await request(app.getHttpServer()).get(`/api/v1/media/${LIBRE}`).expect(200);
    const segunda = await request(app.getHttpServer()).get(`/api/v1/media/${LIBRE}`).expect(200);

    expect(primera.body.url).not.toBe(segunda.body.url);
    expect(storageFalso.presignGet).toHaveBeenLastCalledWith('media/2026/01/libre.png');
  });

  it('DELETE de un archivo en uso responde 409 y explica dónde se usa', async () => {
    const res = await request(app.getHttpServer()).delete(`/api/v1/media/${EN_USO}`).expect(409);

    expect(res.body.code).toBe('MEDIA_IN_USE');
    expect(res.body.message).toContain('plantilla');
    expect(res.body.message).toContain('firmante');
    expect(prismaFalso.media.delete).not.toHaveBeenCalled();
    expect(storageFalso.delete).not.toHaveBeenCalled();
  });

  it('la comprobación de uso como imagen compara JSONB, no su texto formateado', async () => {
    await request(app.getHttpServer()).delete(`/api/v1/media/${LIBRE}`).expect(204);

    const [strings, ...valores] = prismaFalso.$queryRaw.mock.calls.at(-1) as [
      TemplateStringsArray,
      ...unknown[],
    ];
    const sql = strings.join('?');

    expect(sql).toContain('elements @>');
    expect(sql).not.toContain('LIKE');
    expect(valores).toEqual([LIBRE]);
  });

  it('DELETE de un archivo libre borra la fila y el objeto', async () => {
    await request(app.getHttpServer()).delete(`/api/v1/media/${LIBRE}`).expect(204);

    expect(prismaFalso.media.delete).toHaveBeenCalledWith({ where: { id: LIBRE } });
    expect(storageFalso.delete).toHaveBeenCalledWith('media/2026/01/libre.png');
  });

  it('GET y DELETE de un archivo inexistente responden 404 MEDIA_NOT_FOUND', async () => {
    const otro = '33333333-3333-4333-8333-333333333333';
    const detalle = await request(app.getHttpServer()).get(`/api/v1/media/${otro}`).expect(404);

    expect(detalle.body.code).toBe('MEDIA_NOT_FOUND');
    await request(app.getHttpServer()).delete(`/api/v1/media/${otro}`).expect(404);
  });
});
