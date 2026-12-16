import { randomUUID } from 'node:crypto';
import { HttpException } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { ListTemplatesQueryDto, TemplateInputDto } from './dto/template.dto';
import { TemplatesService } from './templates.service';

const FIRMANTE_A = '11111111-1111-4111-8111-111111111111';
const FIRMANTE_B = '22222222-2222-4222-8222-222222222222';
const MEDIO_FONDO = '33333333-3333-4333-8333-333333333333';

interface FilaPlantilla {
  id: string;
  name: string;
  description: string | null;
  type: string;
  version: number;
  status: string;
  width: number;
  height: number;
  backgroundMediaId: string | null;
  elements: unknown;
  signers: Array<{ signerId: string; position: number }>;
  certificates: Array<{ id: string }>;
  createdAt: Date;
  updatedAt: Date;
}

interface DatosCreacion {
  name: string;
  description?: string | null;
  type: string;
  version?: number;
  status?: string;
  width?: number;
  height?: number;
  backgroundMediaId?: string | null;
  elements?: unknown;
  signers?: { create?: Array<{ signerId: string; position: number }> };
}

interface DatosActualizacion {
  name?: string;
  description?: string | null;
  status?: string;
  width?: number;
  height?: number;
  backgroundMediaId?: string | null;
  elements?: unknown;
  signers?: {
    deleteMany?: Record<string, never>;
    create?: Array<{ signerId: string; position: number }>;
  };
}

/** Crea una fila de plantilla con valores válidos por defecto. */
function prepararFila(overrides: Partial<FilaPlantilla> = {}): FilaPlantilla {
  const createdAt = new Date('2026-01-01T00:00:00.000Z');

  return {
    id: randomUUID(),
    name: 'Plantilla base',
    description: null,
    type: 'CERTIFICATE',
    version: 1,
    status: 'ACTIVE',
    width: 1123,
    height: 794,
    backgroundMediaId: null,
    elements: [],
    signers: [],
    certificates: [],
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
}

/** Prisma falso en memoria, suficiente para el servicio y sus pruebas. */
function crearPrismaFalso(filas: FilaPlantilla[] = [], firmantes: string[] = [FIRMANTE_A, FIRMANTE_B]) {
  const plantillas = [...filas];

  const aRegistro = (fila: FilaPlantilla) => ({
    ...fila,
    signers: [...fila.signers].sort((a, b) => a.position - b.position),
    _count: { certificates: fila.certificates.length },
  });

  const crearFila = (data: DatosCreacion): FilaPlantilla => {
    const now = new Date();

    return {
      id: randomUUID(),
      name: data.name,
      description: data.description ?? null,
      type: data.type,
      version: data.version ?? 1,
      status: data.status ?? 'DRAFT',
      width: data.width ?? 1123,
      height: data.height ?? 794,
      backgroundMediaId: data.backgroundMediaId ?? null,
      elements: data.elements ?? null,
      signers: (data.signers?.create ?? []).map((signer) => ({
        signerId: signer.signerId,
        position: signer.position,
      })),
      certificates: [],
      createdAt: now,
      updatedAt: now,
    };
  };

  const aplicarActualizacion = (fila: FilaPlantilla, data: DatosActualizacion): void => {
    if (data.name !== undefined) fila.name = data.name;
    if (data.description !== undefined) fila.description = data.description;
    if (data.status !== undefined) fila.status = data.status;
    if (data.width !== undefined) fila.width = data.width;
    if (data.height !== undefined) fila.height = data.height;
    if (data.backgroundMediaId !== undefined) fila.backgroundMediaId = data.backgroundMediaId;
    if (data.elements !== undefined) fila.elements = data.elements;
    if (data.signers?.create !== undefined) {
      fila.signers = data.signers.create.map((signer) => ({
        signerId: signer.signerId,
        position: signer.position,
      }));
    }
    fila.updatedAt = new Date();
  };

  return {
    certificateTemplate: {
      create: jest.fn(async (args: { data: DatosCreacion }) => {
        const fila = crearFila(args.data);
        plantillas.push(fila);
        return aRegistro(fila);
      }),
      findUnique: jest.fn(async (args: { where: { id: string } }) => {
        const fila = plantillas.find((plantilla) => plantilla.id === args.where.id);
        return fila ? aRegistro(fila) : null;
      }),
      findFirst: jest.fn(async (args: { where: { name?: string; id?: string } }) => {
        const fila = plantillas.find(
          (plantilla) =>
            (args.where.name === undefined || plantilla.name === args.where.name) &&
            (args.where.id === undefined || plantilla.id === args.where.id),
        );
        return fila ? { id: fila.id } : null;
      }),
      findMany: jest.fn(async () => plantillas.map(aRegistro)),
      update: jest.fn(async (args: { where: { id: string }; data: DatosActualizacion }) => {
        const fila = plantillas.find((plantilla) => plantilla.id === args.where.id);
        if (!fila) throw new Error('Plantilla no encontrada');

        aplicarActualizacion(fila, args.data);
        return aRegistro(fila);
      }),
      delete: jest.fn(async (args: { where: { id: string } }) => {
        const indice = plantillas.findIndex((plantilla) => plantilla.id === args.where.id);
        if (indice < 0) throw new Error('Plantilla no encontrada');

        const [fila] = plantillas.splice(indice, 1);
        return aRegistro(fila);
      }),
    },
    signer: {
      findMany: jest.fn(async (args: { where: { id: { in: string[] } } }) =>
        args.where.id.in
          .filter((id) => firmantes.includes(id))
          .map((id) => ({ id })),
      ),
    },
    media: {
      findMany: jest.fn(async (args: { where: { id: { in: string[] } } }) =>
        args.where.id.in.filter((id) => id === MEDIO_FONDO).map((id) => ({ id })),
      ),
    },
  };
}

function dtoBase(overrides: Partial<TemplateInputDto> = {}): TemplateInputDto {
  const dto = new TemplateInputDto();
  dto.name = 'Plantilla de prueba';
  dto.status = 'ACTIVE';
  dto.width = 1123;
  dto.height = 794;
  dto.signerIds = [];
  dto.elements = [];

  Object.assign(dto, overrides);
  return dto;
}

async function capturarError(promesa: Promise<unknown>): Promise<HttpException> {
  try {
    await promesa;
  } catch (error) {
    if (error instanceof HttpException) {
      return error;
    }
    throw error;
  }

  throw new Error('Se esperaba una excepción y la operación terminó sin error');
}

function cuerpoError(error: HttpException): { code?: string; message?: string } {
  return error.getResponse() as { code?: string; message?: string };
}

describe('TemplatesService', () => {
  it('crea una plantilla con estado, uso cero y firmantes en el orden enviado', async () => {
    const prisma = crearPrismaFalso();
    const servicio = new TemplatesService(prisma as unknown as PrismaService);

    const plantilla = await servicio.create(
      dtoBase({
        name: 'Diploma',
        status: 'ACTIVE',
        signerIds: [FIRMANTE_B, FIRMANTE_A],
        elements: [{ type: 'TEXT', x: 10, y: 10, width: 200, height: 50, text: 'Hola' }],
      }),
    );

    expect(plantilla.status).toBe('ACTIVE');
    expect(plantilla.usageCount).toBe(0);
    expect(plantilla.signerIds).toEqual([FIRMANTE_B, FIRMANTE_A]);
    expect(prisma.certificateTemplate.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ type: 'CERTIFICATE', version: 1 }),
      }),
    );
  });

  it('rechaza un elemento que se sale del lienzo por la derecha', async () => {
    const prisma = crearPrismaFalso();
    const servicio = new TemplatesService(prisma as unknown as PrismaService);

    const error = await capturarError(
      servicio.create(
        dtoBase({
          elements: [
            { type: 'TEXT', x: 10, y: 10, width: 100, height: 50, text: 'Correcto' },
            { type: 'IMAGE', x: 1100, y: 10, width: 100, height: 50, mediaId: MEDIO_FONDO },
          ],
        }),
      ),
    );

    const cuerpo = cuerpoError(error);
    expect(error.getStatus()).toBe(400);
    expect(cuerpo.code).toBe('ELEMENT_OUT_OF_CANVAS');
    expect(cuerpo.message).toContain('elemento 2');
    expect(cuerpo.message).toContain('1123');
    expect(prisma.certificateTemplate.create).not.toHaveBeenCalled();
  });

  it('rechaza un elemento con posición negativa', async () => {
    const prisma = crearPrismaFalso();
    const servicio = new TemplatesService(prisma as unknown as PrismaService);

    const error = await capturarError(
      servicio.create(
        dtoBase({
          elements: [{ type: 'QR', x: -10, y: 20, width: 100, height: 100 }],
        }),
      ),
    );

    const cuerpo = cuerpoError(error);
    expect(error.getStatus()).toBe(400);
    expect(cuerpo.code).toBe('ELEMENT_OUT_OF_CANVAS');
    expect(cuerpo.message).toContain('negativa');
    expect(cuerpo.message).toContain('x=-10');
  });

  it('rechaza un elemento que se sale del lienzo por abajo', async () => {
    const prisma = crearPrismaFalso();
    const servicio = new TemplatesService(prisma as unknown as PrismaService);

    const error = await capturarError(
      servicio.create(
        dtoBase({
          elements: [{ type: 'QR', x: 10, y: 790, width: 100, height: 50 }],
        }),
      ),
    );

    const cuerpo = cuerpoError(error);
    expect(error.getStatus()).toBe(400);
    expect(cuerpo.code).toBe('ELEMENT_OUT_OF_CANVAS');
    expect(cuerpo.message).toContain('abajo');
    expect(cuerpo.message).toContain('794');
  });

  it('acepta un archivo subido como fondo y como imagen', async () => {
    const prisma = crearPrismaFalso();
    const servicio = new TemplatesService(prisma as unknown as PrismaService);

    const plantilla = await servicio.create(
      dtoBase({
        backgroundMediaId: MEDIO_FONDO,
        elements: [{ type: 'IMAGE', x: 10, y: 10, width: 100, height: 100, mediaId: MEDIO_FONDO }],
      }),
    );

    expect(plantilla.backgroundMediaId).toBe(MEDIO_FONDO);
    expect(plantilla.elements[0].mediaId).toBe(MEDIO_FONDO);
    // Una sola consulta para el fondo y todas las imágenes.
    expect(prisma.media.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.media.findMany).toHaveBeenCalledWith({
      where: { id: { in: [MEDIO_FONDO] } },
      select: { id: true },
    });
  });

  it('rechaza un fondo que no existe', async () => {
    const prisma = crearPrismaFalso();
    const servicio = new TemplatesService(prisma as unknown as PrismaService);

    const error = await capturarError(
      servicio.create(dtoBase({ backgroundMediaId: randomUUID() })),
    );

    expect(error.getStatus()).toBe(400);
    expect(cuerpoError(error).code).toBe('MEDIA_NOT_FOUND');
    expect(prisma.certificateTemplate.create).not.toHaveBeenCalled();
  });

  it('rechaza una imagen que apunta a un archivo que no existe', async () => {
    const prisma = crearPrismaFalso();
    const servicio = new TemplatesService(prisma as unknown as PrismaService);

    const error = await capturarError(
      servicio.create(
        dtoBase({
          backgroundMediaId: MEDIO_FONDO,
          elements: [
            { type: 'TEXT', x: 10, y: 10, width: 100, height: 50, text: 'Título' },
            { type: 'IMAGE', x: 10, y: 100, width: 100, height: 100, mediaId: randomUUID() },
          ],
        }),
      ),
    );

    const cuerpo = cuerpoError(error);
    expect(error.getStatus()).toBe(400);
    expect(cuerpo.code).toBe('MEDIA_NOT_FOUND');
    expect(cuerpo.message).toContain('elemento 2');
    expect(prisma.certificateTemplate.create).not.toHaveBeenCalled();
  });

  it('no borra una plantilla con certificados emitidos', async () => {
    const fila = prepararFila({ certificates: [{ id: 'certificado-1' }] });
    const prisma = crearPrismaFalso([fila]);
    const servicio = new TemplatesService(prisma as unknown as PrismaService);

    const error = await capturarError(servicio.remove(fila.id));

    const cuerpo = cuerpoError(error);
    expect(error.getStatus()).toBe(409);
    expect(cuerpo.code).toBe('TEMPLATE_IN_USE');
    expect(cuerpo.message).toContain('archivar');
    expect(prisma.certificateTemplate.delete).not.toHaveBeenCalled();
  });

  it('borra una plantilla sin certificados', async () => {
    const fila = prepararFila();
    const prisma = crearPrismaFalso([fila]);
    const servicio = new TemplatesService(prisma as unknown as PrismaService);

    await servicio.remove(fila.id);

    expect(prisma.certificateTemplate.delete).toHaveBeenCalledWith({ where: { id: fila.id } });
  });

  it('duplica una plantilla como borrador conservando diseño y firmantes', async () => {
    const elements = [{ type: 'TEXT', x: 10, y: 10, width: 200, height: 50, text: 'Hola' }];
    const original = prepararFila({
      name: 'Diploma',
      elements,
      signers: [
        { signerId: FIRMANTE_B, position: 0 },
        { signerId: FIRMANTE_A, position: 1 },
      ],
    });
    const prisma = crearPrismaFalso([original]);
    const servicio = new TemplatesService(prisma as unknown as PrismaService);

    const copia = await servicio.duplicate(original.id);

    expect(copia.status).toBe('DRAFT');
    expect(copia.name).toBe('Diploma (copia)');
    expect(copia.elements).toEqual(elements);
    expect(copia.signerIds).toEqual([FIRMANTE_B, FIRMANTE_A]);
    expect(prisma.certificateTemplate.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ version: 1, status: 'DRAFT' }),
      }),
    );
  });

  it('numera la copia cuando el nombre ya existe', async () => {
    const original = prepararFila({ name: 'Diploma' });
    const copiaExistente = prepararFila({ name: 'Diploma (copia)' });
    const prisma = crearPrismaFalso([original, copiaExistente]);
    const servicio = new TemplatesService(prisma as unknown as PrismaService);

    const copia = await servicio.duplicate(original.id);

    expect(copia.name).toBe('Diploma (copia 2)');
  });

  it('no permite cambiar el diseño de una plantilla en uso', async () => {
    const fila = prepararFila({ certificates: [{ id: 'certificado-1' }] });
    const prisma = crearPrismaFalso([fila]);
    const servicio = new TemplatesService(prisma as unknown as PrismaService);

    const error = await capturarError(servicio.update(fila.id, dtoBase({ width: 1200 })));

    const cuerpo = cuerpoError(error);
    expect(error.getStatus()).toBe(409);
    expect(cuerpo.code).toBe('TEMPLATE_IN_USE');
    expect(cuerpo.message).toContain('1');
    expect(prisma.certificateTemplate.update).not.toHaveBeenCalled();
  });

  it('permite renombrar una plantilla en uso', async () => {
    const fila = prepararFila({
      name: 'Nombre viejo',
      certificates: [{ id: 'certificado-1' }],
    });
    const prisma = crearPrismaFalso([fila]);
    const servicio = new TemplatesService(prisma as unknown as PrismaService);

    const actualizada = await servicio.update(fila.id, dtoBase({ name: 'Nombre nuevo' }));

    expect(actualizada.name).toBe('Nombre nuevo');
    expect(prisma.certificateTemplate.update).toHaveBeenCalled();
  });

  it('lista con los filtros del contrato y marca la página siguiente', async () => {
    const primera = prepararFila({ name: 'Diploma 2026' });
    const segunda = prepararFila({ name: 'Diploma 2027' });
    const prisma = crearPrismaFalso([primera, segunda]);
    const servicio = new TemplatesService(prisma as unknown as PrismaService);

    const query = Object.assign(new ListTemplatesQueryDto(), {
      status: 'ACTIVE',
      search: 'diploma',
      limit: 2,
    });
    const pagina = await servicio.list(query);

    expect(prisma.certificateTemplate.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: 'ACTIVE',
          name: { contains: 'diploma', mode: 'insensitive' },
        },
        take: 2,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      }),
    );
    expect(pagina.items).toHaveLength(2);
    expect(pagina.nextCursor).toBe(segunda.id);
  });

  it('pide la página siguiente con el cursor recibido', async () => {
    const primera = prepararFila({ name: 'Diploma 2026' });
    const segunda = prepararFila({ name: 'Diploma 2027' });
    const prisma = crearPrismaFalso([primera, segunda]);
    const servicio = new TemplatesService(prisma as unknown as PrismaService);

    await servicio.list(
      Object.assign(new ListTemplatesQueryDto(), { cursor: primera.id, limit: 25 }),
    );

    expect(prisma.certificateTemplate.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ cursor: { id: primera.id }, skip: 1 }),
    );
  });

  it('responde 404 si el cursor no corresponde a ninguna plantilla', async () => {
    const prisma = crearPrismaFalso();
    const servicio = new TemplatesService(prisma as unknown as PrismaService);

    const error = await capturarError(
      servicio.list(
        Object.assign(new ListTemplatesQueryDto(), {
          cursor: '99999999-9999-4999-8999-999999999999',
        }),
      ),
    );

    expect(error.getStatus()).toBe(404);
    expect(cuerpoError(error).code).toBe('TEMPLATE_NOT_FOUND');
  });

  describe('preview', () => {
    /** Sustituye marcadores igual que hará el cliente con los valores de la vista previa. */
    function sustituir(texto: string, valores: Record<string, string>): string {
      return texto.replace(
        /\{\{\s*([A-Za-z0-9_.]+)\s*\}\}/g,
        (marcador, nombre: string) => valores[nombre] ?? marcador,
      );
    }

    function textosConValores(vista: {
      template: { elements: Array<{ text?: string }> };
      values: Record<string, string>;
    }): string {
      return vista.template.elements
        .flatMap((elemento) => (elemento.text ? [sustituir(elemento.text, vista.values)] : []))
        .join(' ');
    }

    function servicioCon(elementos: unknown): {
      servicio: TemplatesService;
      prisma: ReturnType<typeof crearPrismaFalso>;
      id: string;
    } {
      const fila = prepararFila({ elements: elementos });
      const prisma = crearPrismaFalso([fila]);
      return { servicio: new TemplatesService(prisma as unknown as PrismaService), prisma, id: fila.id };
    }

    it('devuelve la plantilla y reemplaza todos los marcadores con valores de ejemplo', async () => {
      const { servicio, id } = servicioCon([
        { type: 'TEXT', x: 10, y: 10, width: 400, height: 50, text: 'Se otorga a: {{participantName}}' },
        {
          type: 'TEXT',
          x: 10,
          y: 80,
          width: 400,
          height: 50,
          text: 'Programa: {{ programName }} · Folio: {{folio}}',
        },
        { type: 'TEXT', x: 10, y: 150, width: 400, height: 50, text: 'Otra vez: {{participantName}}' },
        { type: 'IMAGE', x: 500, y: 10, width: 100, height: 100, mediaId: MEDIO_FONDO },
      ]);

      const vista = await servicio.preview(id);

      expect(vista.template.id).toBe(id);
      expect(vista.values).toEqual({
        participantName: 'Ana Pérez',
        programName: 'Técnico en Enfermería',
        folio: 'CAP-2026-000123',
      });
      // La plantilla se devuelve tal cual: la sustitución es solo para mirar, no se guarda.
      expect(vista.template.elements[0].text).toBe('Se otorga a: {{participantName}}');

      const texto = textosConValores(vista);
      expect(texto).not.toContain('{{');
      expect(texto).toContain('Ana Pérez');
      expect(texto).toContain('Técnico en Enfermería');
      expect(texto).toContain('CAP-2026-000123');
    });

    it('da un valor de reserva a los marcadores que no están en el catálogo', async () => {
      const { servicio, id } = servicioCon([
        { type: 'TEXT', x: 10, y: 10, width: 400, height: 50, text: 'Campus: {{campusNuevo}}' },
      ]);

      const vista = await servicio.preview(id);

      expect(vista.values).toEqual({ campusNuevo: 'Ejemplo de campusNuevo' });
      expect(textosConValores(vista)).toBe('Campus: Ejemplo de campusNuevo');
      expect(textosConValores(vista)).not.toContain('{{');
    });

    it('no inventa valores para marcadores que la plantilla no usa', async () => {
      const { servicio, id } = servicioCon([
        { type: 'TEXT', x: 10, y: 10, width: 400, height: 50, text: 'Hola {{participantName}}' },
      ]);

      const vista = await servicio.preview(id);

      expect(Object.keys(vista.values)).toEqual(['participantName']);
    });

    it('no escribe nada: la vista previa no crea archivos ni almacenamiento', async () => {
      const { servicio, prisma, id } = servicioCon([
        { type: 'TEXT', x: 10, y: 10, width: 400, height: 50, text: 'Hola {{participantName}}' },
      ]);

      await servicio.preview(id);

      expect(prisma.certificateTemplate.create).not.toHaveBeenCalled();
      expect(prisma.certificateTemplate.update).not.toHaveBeenCalled();
      expect(prisma.certificateTemplate.delete).not.toHaveBeenCalled();
      expect(prisma.certificateTemplate.findMany).not.toHaveBeenCalled();
      expect(prisma.certificateTemplate.findUnique).toHaveBeenCalledTimes(1);
    });

    it('responde 404 si la plantilla no existe', async () => {
      const prisma = crearPrismaFalso();
      const servicio = new TemplatesService(prisma as unknown as PrismaService);

      const error = await capturarError(
        servicio.preview('99999999-9999-4999-8999-999999999999'),
      );

      expect(error.getStatus()).toBe(404);
      expect(cuerpoError(error).code).toBe('TEMPLATE_NOT_FOUND');
    });
  });
});
