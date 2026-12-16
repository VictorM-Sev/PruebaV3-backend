import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';

import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { CertificatesService } from './certificates.service';

const hayBase = Boolean(process.env.DATABASE_URL);
if (!hayBase && process.env.CI) {
  throw new Error('certificate-audit.pg.spec.ts: DATABASE_URL es obligatoria en CI para probar rollback real.');
}

const describir = hayBase ? describe : describe.skip;

describir('Certificates · auditoría transaccional real en PostgreSQL (CER-03)', () => {
  let prisma: PrismaService;
  let audit: AuditService;
  let service: CertificatesService;

  const ids = {
    user: randomUUID(),
    campus: randomUUID(),
    program: randomUUID(),
    participant: randomUUID(),
    cert: '',
  };

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    audit = new AuditService(prisma);
    service = new CertificatesService(prisma, new ConfigService(), audit);

    const roleAdmin = await prisma.role.upsert({
      where: { code: 'ADMINISTRATOR' },
      update: {},
      create: { code: 'ADMINISTRATOR', name: 'Administrador' },
    });
    await prisma.user.create({
      data: {
        id: ids.user,
        email: `cer03-${ids.user}@sigce.test`,
        fullName: 'Prueba CER-03',
        status: 'ACTIVE',
        roles: { create: { roleId: roleAdmin.id } },
      },
    });
    await prisma.campus.create({ data: { id: ids.campus, code: `C${ids.campus.slice(0, 6)}`, name: 'Campus CER-03' } });
    await prisma.academicProgram.create({ data: { id: ids.program, code: `P${ids.program.slice(0, 6)}`, name: 'Programa CER-03', kind: 'CAP' } });
    await prisma.participant.create({ data: { id: ids.participant, firstName: 'Carlos', lastName: 'Pérez' } });
  });

  afterAll(async () => {
    if (ids.cert) {
      await prisma.auditLog.deleteMany({ where: { entity: 'Certificate', entityId: ids.cert } });
      await prisma.certificate.deleteMany({ where: { id: ids.cert } });
    }
    await prisma.participant.deleteMany({ where: { id: ids.participant } });
    await prisma.academicProgram.deleteMany({ where: { id: ids.program } });
    await prisma.campus.deleteMany({ where: { id: ids.campus } });
    await prisma.user.deleteMany({ where: { id: ids.user } });
    await prisma.$disconnect();
  });

  it('revierte el cambio de estado si falla la auditoría y reconstruye el historial completo', async () => {
    const created = await service.create(
      { participantId: ids.participant, programId: ids.program, campusId: ids.campus, reason: 'Alta CER-03' },
      ids.user,
    );
    ids.cert = created.id;

    await service.changeStatus(ids.cert, { targetState: 'PENDING_REVIEW', reason: 'A revisión' }, ids.user);
    await service.changeStatus(ids.cert, { targetState: 'VERIFIED', reason: 'Verificado' }, ids.user);

    const spy = jest.spyOn(audit, 'record').mockRejectedValueOnce(new Error('fallo simulado de auditoría'));
    await expect(
      service.changeStatus(ids.cert, { targetState: 'PENDING_SIGNATURE', reason: 'No debe persistir' }, ids.user),
    ).rejects.toThrow('fallo simulado de auditoría');
    spy.mockRestore();

    const detail = await service.findOne(ids.cert);
    expect(detail.status).toBe('VERIFIED');
    expect(detail.events?.map((e) => [e.fromStatus, e.toStatus, e.changedBy, e.comment])).toEqual([
      [null, 'DRAFT', ids.user, 'Alta CER-03'],
      ['DRAFT', 'PENDING_REVIEW', ids.user, 'A revisión'],
      ['PENDING_REVIEW', 'VERIFIED', ids.user, 'Verificado'],
    ]);
  });
});
