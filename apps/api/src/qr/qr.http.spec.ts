import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';

import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { maskName } from './public-verification.service';
import { QrService } from './qr.service';

process.env.JWT_ACCESS_SECRET ??= 'secreto_de_prueba_de_al_menos_32_caracteres_1';
process.env.JWT_REFRESH_SECRET ??= 'secreto_de_prueba_de_al_menos_32_caracteres_2';
process.env.PUBLIC_VERIFY_URL = 'https://sigce.test/verify/';

const tok = (c: string): string => c.repeat(64);

const base = {
  id: '99999999-9999-4999-8999-999999999999',
  folio: 'CAP-2026-000123',
  participantId: '88888888-8888-4888-8888-888888888888',
  participantNameSnapshot: 'María José Pérez García',
  participantEmailSnapshot: 'maria@correo.test',
  cedulaSnapshot: '001-1234567-8',
  type: 'CAP',
  status: 'ISSUED',
  programNameSnapshot: 'Diplomado en Datos',
  academicProgramLegacy: null,
  campusNameSnapshot: 'Santiago',
  areaNameSnapshot: 'Ingeniería',
  issueDate: new Date('2026-12-01T00:00:00.000Z'),
  expirationDate: null as Date | null,
  pdfSha256: 'f'.repeat(64),
  metadata: { interno: true },
  restriction: null,
  issuedBy: '11111111-1111-4111-8111-111111111111',
  issuedAt: new Date('2026-12-01T12:00:00.000Z') as Date | null,
  revokedAt: null as Date | null,
  revokeReason: 'motivo interno',
  supersededBy: [] as Array<{ id: string }>,
};

const certificados: Record<string, typeof base> = {
  [tok('a')]: base,
  [tok('b')]: { ...base, status: 'DRAFT', issuedAt: null },
  [tok('c')]: { ...base, status: 'REVOKED', revokedAt: new Date('2026-12-03T10:00:00.000Z') },
  [tok('d')]: { ...base, expirationDate: new Date('2026-01-01T00:00:00.000Z') },
  [tok('e')]: { ...base, supersededBy: [{ id: 'nuevo' }] },
  [tok('1')]: { ...base, status: 'CANCELLED', issuedAt: null },
};

describe('Verificación pública (QR-01)', () => {
  let app: INestApplication;

  const prismaFalso = {
    certificate: {
      findUnique: jest.fn(async ({ where }: { where: { verificationToken: string } }) => certificados[where.verificationToken] ?? null),
    },
    auditLog: { create: jest.fn(async ({ data }: { data: unknown }) => data) },
    $connect: async () => undefined,
    $disconnect: async () => undefined,
    isHealthy: async () => true,
  };

  const get = (path: string) => request(app.getHttpServer()).get(`/api/v1/public/verify/${path}`);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaFalso)
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('verifica sin sesión y no expone datos personales', async () => {
    const res = await get(tok('a')).expect(200);

    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toMatchObject({
      folio: 'CAP-2026-000123',
      status: 'VALID',
      holder: 'María J. P. G.',
      programName: 'Diplomado en Datos',
      issueDate: '2026-12-01',
      pdfSha256: 'f'.repeat(64),
    });
    const texto = JSON.stringify(res.body);
    for (const prohibido of ['001-1234567-8', 'maria@correo.test', 'Pérez', base.id, base.participantId, base.issuedBy, 'motivo interno', 'interno']) {
      expect(texto).not.toContain(prohibido);
    }
  });

  it('token inexistente, mal formado o de un borrador dan el mismo 404', async () => {
    const inexistente = await get(tok('0')).expect(404);
    const malFormado = await get('no-es-un-token').expect(404);
    const borrador = await get(tok('b')).expect(404);
    const cancelado = await get(tok('1')).expect(404);

    // path, requestId y timestamp cambian por petición; lo que identifica el caso no debe cambiar.
    const visible = ({ body }: { body: Record<string, unknown> }) => ({ code: body.code, message: body.message, statusCode: body.statusCode });
    expect(visible(inexistente)).toEqual({ code: 'CERTIFICATE_NOT_FOUND', message: expect.any(String), statusCode: 404 });
    for (const otro of [malFormado, borrador, cancelado]) expect(visible(otro)).toEqual(visible(inexistente));
    expect(prismaFalso.certificate.findUnique).not.toHaveBeenCalledWith(expect.objectContaining({ where: { verificationToken: 'no-es-un-token' } }));
  });

  it('informa revocado, vencido y reemplazado', async () => {
    const revocado = await get(tok('c')).expect(200);
    expect(revocado.body).toMatchObject({ status: 'REVOKED', revokedAt: '2026-12-03T10:00:00.000Z' });
    expect((await get(tok('d')).expect(200)).body.status).toBe('EXPIRED');
    expect((await get(tok('e')).expect(200)).body.status).toBe('SUPERSEDED');
  });

  it('sirve el QR en PNG y SVG solo para certificados publicables', async () => {
    const png = await get(`${tok('a')}/qr`).buffer(true).expect(200);
    expect(png.headers['content-type']).toMatch(/^image\/png/);
    expect((png.body as Buffer).subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

    const svg = await get(`${tok('a')}/qr?format=svg`).expect(200);
    expect(svg.headers['content-type']).toMatch(/^image\/svg\+xml/);

    await get(`${tok('b')}/qr`).expect(404);
  });

  it('limita los intentos por IP', async () => {
    let estado = 0;
    for (let i = 0; i < 40 && estado !== 429; i++) estado = (await get(tok('0'))).status;
    expect(estado).toBe(429);
  });
});

describe('QrService', () => {
  const qr = new QrService({ get: () => 'https://sigce.test/verify/' } as never);

  it('genera tokens opacos de 64 caracteres hex y distintos', () => {
    const a = QrService.newToken();
    expect(a).toMatch(/^[a-f0-9]{64}$/);
    expect(QrService.newToken()).not.toBe(a);
  });

  it('acepta los tokens heredados de 48 caracteres y rechaza los demás', () => {
    expect(QrService.isWellFormed('a'.repeat(48))).toBe(true);
    expect(QrService.isWellFormed('a'.repeat(31))).toBe(false);
    expect(QrService.isWellFormed('A'.repeat(64))).toBe(false);
    expect(QrService.isWellFormed('a'.repeat(65))).toBe(false);
  });

  it('la URL del QR lleva el token, no el id', () => {
    expect(qr.verificationUrl(tok('a'))).toBe(`https://sigce.test/verify/${tok('a')}`);
  });
});

describe('maskName', () => {
  it('deja el primer nombre y las iniciales del resto', () => {
    expect(maskName('  María José  Pérez García ')).toBe('María J. P. G.');
    expect(maskName('Ana')).toBe('Ana');
    expect(maskName('')).toBe('');
  });
});
