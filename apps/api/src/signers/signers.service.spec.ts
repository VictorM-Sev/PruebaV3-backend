import { HttpException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { ListSignersQueryDto, SignerInputDto } from './dto/signer.dto';
import { SignersService } from './signers.service';

const ACTOR = 'aaaaaaaa-1111-4111-8111-111111111111';
const USUARIO_LIBRE = 'bbbbbbbb-2222-4222-8222-222222222222';
const USUARIO_OCUPADO = 'cccccccc-3333-4333-8333-333333333333';
const MEDIA_FIRMA = 'dddddddd-4444-4444-8444-444444444444';
const MEDIA_SELLO = 'eeeeeeee-5555-4555-8555-555555555555';

type EstadoFirmante = 'ACTIVE' | 'INACTIVE';

interface FilaFirmante {
  id: string;
  fullName: string;
  position: string;
  institution: string | null;
  signatureMediaId: string | null;
  userId: string | null;
  allowedEmails: string[];
  status: EstadoFirmante;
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
  status?: EstadoFirmante;
}

interface CondicionBusqueda {
  fullName?: { contains: string };
  position?: { contains: string };
  institution?: { contains: string };
}

interface FiltroLista {
  status?: EstadoFirmante;
  OR?: CondicionBusqueda[];
}

/** Fila válida por defecto; cada prueba cambia solo lo que le importa. */
function prepararFila(overrides: Partial<FilaFirmante> = {}): FilaFirmante {
  const createdAt = new Date('2026-12-01T10:00:00.000Z');

  return {
    id: randomUUID(),
    fullName: 'Ana Pérez',
    position: 'Directora Académica',
    institution: 'CAP',
    signatureMediaId: null,
    userId: null,
    allowedEmails: [],
    status: 'ACTIVE',
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
}

/** Prisma falso en memoria, con auditoría y catálogos mínimos. */
function crearPrismaFalso(filas: FilaFirmante[] = []) {
  const firmantes = [...filas];
  const auditoria: Array<Record<string, unknown>> = [];
  const medios: Record<string, string> = { [MEDIA_FIRMA]: 'SIGNATURE', [MEDIA_SELLO]: 'SEAL' };
  const usuarios = new Set([ACTOR, USUARIO_LIBRE, USUARIO_OCUPADO]);

  const coincide = (fila: FilaFirmante, filtro: FiltroLista): boolean => {
    if (filtro.status && fila.status !== filtro.status) {
      return false;
    }

    if (!filtro.OR) {
      return true;
    }

    return filtro.OR.some((condicion) => {
      const campo = Object.keys(condicion)[0] as 'fullName' | 'position' | 'institution';
      const buscado = condicion[campo]?.contains.toLowerCase() ?? '';

      return (fila[campo] ?? '').toLowerCase().includes(buscado);
    });
  };

  const prisma = {
    signer: {
      create: jest.fn(async ({ data }: { data: DatosFirmante }) => {
        const ahora = new Date();
        const fila: FilaFirmante = {
          id: randomUUID(),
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
            where?: FiltroLista;
            take?: number;
            cursor?: { id: string };
            skip?: number;
          } = {},
        ) => {
          const filtrados = firmantes.filter((fila) => coincide(fila, args.where ?? {}));
          const desde = args.cursor
            ? Math.max(0, filtrados.findIndex((fila) => fila.id === args.cursor?.id) + (args.skip ?? 0))
            : 0;
          const hasta = desde + (args.take ?? filtrados.length);

          return filtrados.slice(desde, hasta);
        },
      ),
    },
    media: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        medios[where.id] ? { usage: medios[where.id] } : null,
      ),
    },
    user: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        usuarios.has(where.id) ? { id: where.id } : null,
      ),
    },
    auditLog: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        auditoria.push(data);
        return { ...data, id: randomUUID(), createdAt: new Date() };
      }),
    },
  };

  const transaccion = async (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma);

  return {
    prisma: { ...prisma, $transaction: jest.fn(transaccion) } as unknown as PrismaService,
    auditoria,
    firmantes,
  };
}

function crearDto(overrides: Partial<SignerInputDto> = {}): SignerInputDto {
  const dto = new SignerInputDto();
  dto.fullName = 'Ana Pérez';
  dto.position = 'Directora Académica';
  dto.status = 'ACTIVE';

  return Object.assign(dto, overrides);
}

function consulta(overrides: Partial<ListSignersQueryDto> = {}): ListSignersQueryDto {
  const dto = new ListSignersQueryDto();
  dto.limit = 25;

  return Object.assign(dto, overrides);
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

describe('SignersService', () => {
  it('da de alta un firmante y deja el cambio auditado con autor y fecha', async () => {
    const { prisma, auditoria, firmantes } = crearPrismaFalso();
    const servicio = new SignersService(prisma, new AuditService(prisma));

    const firmante = await servicio.create(
      crearDto({ fullName: '  Ana Pérez  ', institution: 'CAP', signatureMediaId: MEDIA_FIRMA }),
      ACTOR,
    );

    expect(firmantes).toHaveLength(1);
    expect(firmantes[0]).toMatchObject({
      fullName: 'Ana Pérez',
      position: 'Directora Académica',
      institution: 'CAP',
      signatureMediaId: MEDIA_FIRMA,
      userId: null,
      allowedEmails: [],
      status: 'ACTIVE',
    });
    expect(Object.keys(firmante).sort()).toEqual([
      'createdAt',
      'fullName',
      'id',
      'institution',
      'position',
      'signatureMediaId',
      'status',
      'userId',
    ]);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]).toMatchObject({
      actorId: ACTOR,
      action: 'SIGNER_CREATED',
      entity: 'Signer',
      entityId: firmante.id,
      after: { fullName: 'Ana Pérez', status: 'ACTIVE', signatureMediaId: MEDIA_FIRMA },
    });
    expect(auditoria[0].createdAt).toBeUndefined(); // la fecha la pone la base, no el servicio
  });

  it('rechaza un archivo que no está marcado como firma', async () => {
    const { prisma, auditoria } = crearPrismaFalso();
    const servicio = new SignersService(prisma, new AuditService(prisma));

    const error = await capturarError(
      servicio.create(crearDto({ signatureMediaId: MEDIA_SELLO }), ACTOR),
    );

    expect(error.getStatus()).toBe(400);
    expect(cuerpoError(error).code).toBe('SIGNATURE_MEDIA_WRONG_USAGE');
    expect(cuerpoError(error).message).toContain('SEAL');
    expect(prisma.signer.create).not.toHaveBeenCalled();
    expect(auditoria).toHaveLength(0);
  });

  it('rechaza una firma escaneada que no existe en el módulo de archivos', async () => {
    const { prisma } = crearPrismaFalso();
    const servicio = new SignersService(prisma, new AuditService(prisma));

    const error = await capturarError(
      servicio.create(crearDto({ signatureMediaId: randomUUID() }), ACTOR),
    );

    expect(error.getStatus()).toBe(400);
    expect(cuerpoError(error).code).toBe('SIGNATURE_MEDIA_NOT_FOUND');
    expect(prisma.signer.create).not.toHaveBeenCalled();
  });

  it('rechaza vincular un usuario que ya pertenece a otro firmante', async () => {
    const ocupado = prepararFila({ userId: USUARIO_OCUPADO });
    const { prisma } = crearPrismaFalso([ocupado]);
    const servicio = new SignersService(prisma, new AuditService(prisma));

    const error = await capturarError(servicio.create(crearDto({ userId: USUARIO_OCUPADO }), ACTOR));

    expect(error.getStatus()).toBe(409);
    expect(cuerpoError(error).code).toBe('SIGNER_USER_TAKEN');
    expect(prisma.signer.create).not.toHaveBeenCalled();
  });

  it('exige autor para poder registrar el cambio', async () => {
    const { prisma, auditoria } = crearPrismaFalso();
    const servicio = new SignersService(prisma, new AuditService(prisma));

    const sinCabecera = await capturarError(servicio.create(crearDto(), null));
    expect(sinCabecera.getStatus()).toBe(400);
    expect(cuerpoError(sinCabecera).code).toBe('ACTOR_REQUIRED');

    const desconocido = await capturarError(servicio.create(crearDto(), randomUUID()));
    expect(desconocido.getStatus()).toBe(400);
    expect(cuerpoError(desconocido).code).toBe('ACTOR_INVALID');

    expect(prisma.signer.create).not.toHaveBeenCalled();
    expect(auditoria).toHaveLength(0);
  });

  it('no devuelve firmantes inactivos cuando la emisión pide solo activos', async () => {
    const activo = prepararFila({ fullName: 'Ana Activa' });
    const inactivo = prepararFila({ fullName: 'Iván Inactivo', status: 'INACTIVE' });
    const { prisma } = crearPrismaFalso([activo, inactivo]);
    const servicio = new SignersService(prisma, new AuditService(prisma));

    const pagina = await servicio.list(consulta({ status: 'ACTIVE' }));

    expect(pagina.items.map((firmante) => firmante.fullName)).toEqual(['Ana Activa']);
  });

  it('busca por nombre, cargo o institución y pagina con cursor', async () => {
    const primera = prepararFila({ fullName: 'Ana Pérez', position: 'Rectora' });
    const segunda = prepararFila({ fullName: 'Luis Gómez', position: 'Secretario General' });
    const { prisma } = crearPrismaFalso([primera, segunda]);
    const servicio = new SignersService(prisma, new AuditService(prisma));

    const porCargo = await servicio.list(consulta({ search: 'secretario' }));
    expect(porCargo.items.map((firmante) => firmante.id)).toEqual([segunda.id]);

    const pagina = await servicio.list(consulta({ limit: 1 }));
    expect(pagina.items).toHaveLength(1);
    expect(pagina.nextCursor).toBe(primera.id);

    const siguiente = await servicio.list(consulta({ limit: 1, cursor: primera.id as string }));
    expect(siguiente.items.map((firmante) => firmante.id)).toEqual([segunda.id]);
  });

  it('responde 404 cuando el cursor no corresponde a ningún firmante', async () => {
    const { prisma } = crearPrismaFalso([prepararFila()]);
    const servicio = new SignersService(prisma, new AuditService(prisma));

    const error = await capturarError(servicio.list(consulta({ cursor: randomUUID() })));

    expect(error.getStatus()).toBe(404);
    expect(cuerpoError(error).code).toBe('SIGNER_NOT_FOUND');
  });

  it('edita el firmante y audita el antes y el después', async () => {
    const fila = prepararFila({ signatureMediaId: MEDIA_FIRMA });
    const { prisma, auditoria } = crearPrismaFalso([fila]);
    const servicio = new SignersService(prisma, new AuditService(prisma));

    const actualizado = await servicio.update(
      fila.id,
      crearDto({ fullName: 'Ana María Pérez', institution: null, signatureMediaId: null }),
      ACTOR,
    );

    expect(actualizado.fullName).toBe('Ana María Pérez');
    expect(actualizado.institution).toBeNull();
    expect(actualizado.signatureMediaId).toBeNull();
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]).toMatchObject({
      action: 'SIGNER_UPDATED',
      entityId: fila.id,
      before: { fullName: 'Ana Pérez', signatureMediaId: MEDIA_FIRMA },
      after: { fullName: 'Ana María Pérez', signatureMediaId: null },
    });
  });

  it('responde 404 al editar un firmante que no existe', async () => {
    const { prisma, auditoria } = crearPrismaFalso();
    const servicio = new SignersService(prisma, new AuditService(prisma));

    const error = await capturarError(servicio.update(randomUUID(), crearDto(), ACTOR));

    expect(error.getStatus()).toBe(404);
    expect(cuerpoError(error).code).toBe('SIGNER_NOT_FOUND');
    expect(auditoria).toHaveLength(0);
  });

  it('audita el cambio de estado y no registra nada si el estado se repite', async () => {
    const fila = prepararFila({ status: 'ACTIVE' });
    const { prisma, auditoria } = crearPrismaFalso([fila]);
    const servicio = new SignersService(prisma, new AuditService(prisma));

    const inactivo = await servicio.changeStatus(fila.id, 'INACTIVE', ACTOR);

    expect(inactivo.status).toBe('INACTIVE');
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]).toMatchObject({
      action: 'SIGNER_STATUS_CHANGED',
      entityId: fila.id,
      before: { status: 'ACTIVE' },
      after: { status: 'INACTIVE' },
      actorId: ACTOR,
    });

    await servicio.changeStatus(fila.id, 'INACTIVE', ACTOR);
    expect(auditoria).toHaveLength(1);
    expect(prisma.signer.update).toHaveBeenCalledTimes(1);
  });

  it('un firmante inactivo no puede firmar', async () => {
    const inactivo = prepararFila({ status: 'INACTIVE' });
    const activo = prepararFila({ status: 'ACTIVE' });
    const { prisma } = crearPrismaFalso([inactivo, activo]);
    const servicio = new SignersService(prisma, new AuditService(prisma));

    const error = await capturarError(servicio.assertCanSign(inactivo.id));
    expect(error.getStatus()).toBe(409);
    expect(cuerpoError(error).code).toBe('SIGNER_INACTIVE');
    expect(cuerpoError(error).message).toContain('inactivo');

    const permitido = await servicio.assertCanSign(activo.id);
    expect(permitido.id).toBe(activo.id);

    const inexistente = await capturarError(servicio.assertCanSign(randomUUID()));
    expect(inexistente.getStatus()).toBe(404);
  });
});
