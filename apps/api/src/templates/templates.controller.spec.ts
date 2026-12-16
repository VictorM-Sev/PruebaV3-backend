import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AuditService } from '../audit/audit.service';
import { TemplatesController } from './templates.controller';
import { TemplatesService } from './templates.service';

const PLANTILLA = '44444444-4444-4444-8444-444444444444';

/**
 * Prueba de la ruta tal como la llama el cliente: `GET /templates/{id}/preview`
 * no debe confundirse con `GET /templates/{id}` ni crear nada.
 */
describe('TemplatesController · vista previa', () => {
  let app: INestApplication;

  const preview = jest.fn();
  const findOne = jest.fn();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [TemplatesController],
      providers: [
        { provide: AuditService, useValue: { recordAccess: jest.fn() } },
        {
          provide: TemplatesService,
          useValue: {
            preview,
            findOne,
            list: jest.fn(),
            create: jest.fn(),
            update: jest.fn(),
            remove: jest.fn(),
            changeStatus: jest.fn(),
            duplicate: jest.fn(),
          },
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('devuelve la plantilla y los valores de ejemplo', async () => {
    const respuesta = {
      template: { id: PLANTILLA, name: 'Diploma' },
      values: { participantName: 'Ana Pérez' },
    };
    preview.mockResolvedValue(respuesta);

    const res = await request(app.getHttpServer())
      .get(`/templates/${PLANTILLA}/preview`)
      .expect(200);

    expect(res.body).toEqual(respuesta);
    expect(preview).toHaveBeenCalledWith(PLANTILLA);
    expect(findOne).not.toHaveBeenCalled();
  });

  it('mantiene el detalle en GET /templates/{id}', async () => {
    findOne.mockResolvedValue({ id: PLANTILLA });

    await request(app.getHttpServer()).get(`/templates/${PLANTILLA}`).expect(200);

    expect(findOne).toHaveBeenCalledWith(PLANTILLA);
    expect(preview).not.toHaveBeenCalled();
  });

  it('rechaza un id que no es UUID sin llamar al servicio', async () => {
    await request(app.getHttpServer()).get('/templates/no-es-uuid/preview').expect(400);

    expect(preview).not.toHaveBeenCalled();
  });
});
