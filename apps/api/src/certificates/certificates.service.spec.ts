import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CertificatesService } from './certificates.service';
import { ChangeCertificateStatusDto, CreateCertificateDto } from './dto/certificate.dto';

const ACTOR = '11111111-1111-4111-8111-111111111111';
const PARTICIPANT = '22222222-2222-4222-8222-222222222222';
const PROGRAM = '33333333-3333-4333-8333-333333333333';
const CAMPUS = '44444444-4444-4444-8444-444444444444';
const CERT = '55555555-5555-4555-8555-555555555555';
const MISSING = '99999999-9999-4999-8999-999999999999';

function filaCertificado(extra: Record<string, unknown> = {}) {
  return {
    id: CERT, folio: 'UAPA-2026-CAP-00001', participantId: PARTICIPANT, participantNameSnapshot: 'Ana Pérez',
    programId: PROGRAM, programNameSnapshot: 'Curso CAP', campusId: CAMPUS, campusNameSnapshot: 'Campus Santiago',
    academicAreaId: null, certificateTypeId: null, templateId: null, type: 'CAP', status: 'DRAFT',
    issueDate: new Date('2026-12-01T00:00:00.000Z'), expirationDate: null, verificationToken: 'a'.repeat(48),
    pdfSha256: null, metadata: null, createdBy: ACTOR, createdAt: new Date(), updatedAt: new Date(), ...extra,
  };
}

function crearPrisma() {
  const prisma = {
    participant: { findUnique: jest.fn(async ({ where }: { where: { id: string } }) => where.id === PARTICIPANT ? { id: PARTICIPANT, firstName: 'Ana', lastName: 'Pérez', email: 'ana@uapa.edu.do', cedula: '001-0000000-1' } : null) },
    academicProgram: { findUnique: jest.fn(async ({ where }: { where: { id: string } }) => where.id === PROGRAM ? { id: PROGRAM, code: 'CAP-01', name: 'Curso CAP', kind: 'CAP', academicAreaId: null, isActive: true } : null) },
    campus: { findUnique: jest.fn(async ({ where }: { where: { id: string } }) => where.id === CAMPUS ? { id: CAMPUS, code: 'STG', name: 'Campus Santiago', isActive: true } : null) },
    academicArea: { findUnique: jest.fn(async () => null) },
    certificateType: { findUnique: jest.fn(async () => null) },
    certificateTemplate: { findUnique: jest.fn(async () => null) },
    certificate: {
      findFirst: jest.fn(async () => null),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => (where.id === CERT ? filaCertificado() : null)),
      findMany: jest.fn(async () => []),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => filaCertificado(data)),
      update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => filaCertificado(data)),
    },
    certificateEvent: { create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'evt-1', changedAt: new Date(), ...data })) },
    userRole: { findMany: jest.fn(async () => [{ role: { code: 'COORDINATOR' } }]) },
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation(async (cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma));
  return prisma;
}

const crearServicio = () => {
  const prisma = crearPrisma();
  return { prisma, service: new CertificatesService(prisma as never, { get: jest.fn(() => 'http://localhost:3000/verify') } as never) };
};

describe('CertificatesService (CER-01)', () => {
  it('crea un certificado válido en DRAFT, reserva folio y registra auditoría en certificate_events', async () => {
    const { prisma, service } = crearServicio();
    const res = await service.create({ participantId: PARTICIPANT, programId: PROGRAM, campusId: CAMPUS, issueDate: '2026-12-02', reason: 'Solicitud inicial' }, ACTOR);

    expect(res.folio).toBe('UAPA-2026-CAP-00001');
    expect(res.status).toBe('DRAFT');
    expect(res.participantName).toBe('Ana Pérez');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.certificateEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ certificateId: CERT, fromStatus: null, toStatus: 'DRAFT', changedBy: ACTOR, comment: 'Solicitud inicial' }),
    });
  });

  it('actualiza un certificado editable y agrega evento append-only en transacción', async () => {
    const { prisma, service } = crearServicio();
    await service.update(CERT, { campusId: CAMPUS, reason: 'Corrección de recinto' }, ACTOR);
    expect(prisma.certificate.update).toHaveBeenCalledTimes(1);
    expect(prisma.certificateEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ certificateId: CERT, fromStatus: 'DRAFT', toStatus: 'DRAFT', changedBy: ACTOR }),
    });
  });

  it('rechaza con 404 si el participante, programa o recinto no existe', async () => {
    const { prisma, service } = crearServicio();
    await expect(service.create({ participantId: MISSING, programId: PROGRAM, campusId: CAMPUS }, ACTOR)).rejects.toThrow(NotFoundException);
    await expect(service.create({ participantId: PARTICIPANT, programId: MISSING, campusId: CAMPUS }, ACTOR)).rejects.toThrow(NotFoundException);
    await expect(service.create({ participantId: PARTICIPANT, programId: PROGRAM, campusId: MISSING }, ACTOR)).rejects.toThrow(NotFoundException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rechaza DTO incompleto o con UUID inválido mediante class-validator', async () => {
    const errors = await validate(plainToInstance(CreateCertificateDto, { participantId: 'no-uuid', programId: PROGRAM }));
    expect(errors.map((e) => e.property)).toEqual(expect.arrayContaining(['participantId', 'campusId']));
  });

  it('rechaza edición con 409 si el certificado ya fue emitido', async () => {
    const { prisma, service } = crearServicio();
    prisma.certificate.findUnique.mockResolvedValueOnce(filaCertificado({ status: 'ISSUED' }) as never);
    await expect(service.update(CERT, { type: 'CAP' }, ACTOR)).rejects.toThrow(ConflictException);
  });
});

describe('CertificatesService · máquina de estados (CER-02)', () => {
  it('transiciona DRAFT -> PENDING_REVIEW con rol COORDINATOR y registra auditoría en certificate_events', async () => {
    const { prisma, service } = crearServicio();
    const res = await service.changeStatus(CERT, { targetState: 'PENDING_REVIEW', reason: 'Listo para revisión' }, ACTOR);

    expect(res.status).toBe('PENDING_REVIEW');
    expect(prisma.certificate.update).toHaveBeenCalledWith({
      where: { id: CERT },
      data: { status: 'PENDING_REVIEW' },
    });
    expect(prisma.certificateEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        certificateId: CERT,
        fromStatus: 'DRAFT',
        toStatus: 'PENDING_REVIEW',
        changedBy: ACTOR,
        comment: 'Listo para revisión',
      }),
    });
  });

  it('fija issuedAt e issuedBy al transicionar SIGNED -> ISSUED', async () => {
    const { prisma, service } = crearServicio();
    prisma.certificate.findUnique.mockResolvedValueOnce(filaCertificado({ status: 'SIGNED' }) as never);
    prisma.userRole.findMany.mockResolvedValueOnce([{ role: { code: 'COORDINATOR' } }]);

    await service.changeStatus(CERT, { targetState: 'ISSUED' }, ACTOR);
    expect(prisma.certificate.update).toHaveBeenCalledWith({
      where: { id: CERT },
      data: expect.objectContaining({ status: 'ISSUED', issuedAt: expect.any(Date), issuedBy: ACTOR }),
    });
  });

  it('rechaza con 409 una transición inválida (DRAFT -> AVAILABLE) sin modificar ni auditar', async () => {
    const { prisma, service } = crearServicio();
    await expect(service.changeStatus(CERT, { targetState: 'AVAILABLE' }, ACTOR)).rejects.toMatchObject({
      status: 409,
      message: 'Transición de estado no permitida desde DRAFT hacia AVAILABLE',
    });
    expect(prisma.certificate.update).not.toHaveBeenCalled();
    expect(prisma.certificateEvent.create).not.toHaveBeenCalled();
  });

  it('rechaza con 403 si el rol no está autorizado para la transición (PARTICIPANT o VERIFIER a SIGNED)', async () => {
    const { prisma, service } = crearServicio();
    prisma.userRole.findMany.mockResolvedValueOnce([{ role: { code: 'PARTICIPANT' } }]);
    await expect(service.changeStatus(CERT, { targetState: 'PENDING_REVIEW' }, ACTOR)).rejects.toMatchObject({
      status: 403,
      message: 'No tienes permisos para ejecutar la transición a PENDING_REVIEW',
    });

    prisma.certificate.findUnique.mockResolvedValueOnce(filaCertificado({ status: 'PENDING_SIGNATURE' }) as never);
    prisma.userRole.findMany.mockResolvedValueOnce([{ role: { code: 'VERIFIER' } }]);
    await expect(service.changeStatus(CERT, { targetState: 'SIGNED' }, ACTOR)).rejects.toMatchObject({
      status: 403,
      message: 'No tienes permisos para ejecutar la transición a SIGNED',
    });
  });

  it('rechaza con 404 si el certificado no existe y valida targetState en el DTO', async () => {
    const { service } = crearServicio();
    await expect(service.changeStatus(MISSING, { targetState: 'PENDING_REVIEW' }, ACTOR)).rejects.toThrow(NotFoundException);

    const errors = await validate(plainToInstance(ChangeCertificateStatusDto, { targetState: 'IN_REVIEW' }));
    expect(errors.map((e) => e.property)).toContain('targetState');
  });

  it('valida por permisos (certificates.sign) aunque el rol sea personalizado y rechaza 403 sin permiso', async () => {
    const { prisma, service } = crearServicio();
    prisma.certificate.findUnique.mockResolvedValueOnce(filaCertificado({ status: 'PENDING_SIGNATURE' }) as never);
    prisma.userRole.findMany.mockResolvedValueOnce([{ role: { code: 'CUSTOM_SIGNER' } as never }]);

    const signed = await service.changeStatus(CERT, { targetState: 'SIGNED' }, ACTOR, ['certificates.sign']);
    expect(signed.status).toBe('SIGNED');

    prisma.certificate.findUnique.mockResolvedValueOnce(filaCertificado({ status: 'PENDING_SIGNATURE' }) as never);
    prisma.userRole.findMany.mockResolvedValueOnce([{ role: { code: 'SIGNER' } }]);
    await expect(service.changeStatus(CERT, { targetState: 'SIGNED' }, ACTOR, [])).rejects.toThrow(ForbiddenException);
  });
});

describe('CertificatesService · auditoría transaccional (CER-03)', () => {
  it('audita before/after en audit_logs dentro de tx y normaliza reason vacío', async () => {
    const prisma = crearPrisma();
    const audit = { record: jest.fn(async () => undefined) };
    const service = new CertificatesService(prisma as never, { get: jest.fn(() => 'http://localhost:3000/verify') } as never, audit as never);

    await service.changeStatus(CERT, { targetState: 'PENDING_REVIEW', reason: '   ' }, ACTOR);

    expect(prisma.certificateEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ comment: 'Cambio de estado de certificado' }),
    });
    expect(audit.record).toHaveBeenCalledWith(
      {
        action: 'CERTIFICATE_STATUS_CHANGED',
        entity: 'Certificate',
        entityId: CERT,
        actorId: ACTOR,
        before: { status: 'DRAFT' },
        after: { status: 'PENDING_REVIEW', comment: 'Cambio de estado de certificado' },
      },
      prisma,
    );
  });

  it('propaga el error si falla el registro en certificate_events o audit_logs y ordena el historial en findOne', async () => {
    const prisma = crearPrisma();
    const audit = { record: jest.fn(async () => undefined) };
    const service = new CertificatesService(prisma as never, { get: jest.fn(() => 'http://localhost:3000/verify') } as never, audit as never);

    prisma.certificateEvent.create.mockRejectedValueOnce(new Error('fallo en certificate_events'));
    await expect(service.changeStatus(CERT, { targetState: 'PENDING_REVIEW' }, ACTOR)).rejects.toThrow('fallo en certificate_events');

    audit.record.mockRejectedValueOnce(new Error('fallo en audit_logs'));
    await expect(service.changeStatus(CERT, { targetState: 'PENDING_REVIEW' }, ACTOR)).rejects.toThrow('fallo en audit_logs');

    await service.findOne(CERT);
    expect(prisma.certificate.findUnique).toHaveBeenCalledWith({
      where: { id: CERT },
      include: { events: { orderBy: [{ changedAt: 'asc' }, { id: 'asc' }] } },
    });
  });
});
