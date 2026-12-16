import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';

import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { MediaService } from './media.service';

/**
 * Prueba contra PostgreSQL real del uso de un archivo como elemento IMAGE.
 *
 * `elements` es JSONB y no tiene FK: si esta comprobación falla, `DELETE /media/:id`
 * borra el archivo y deja la plantilla apuntando a un medio inexistente.
 *
 * El CI levanta postgres:16-alpine y aplica el esquema antes de `pnpm test`, así que
 * corre allí. Sin `DATABASE_URL` (suite unitaria suelta, en local) se salta; en CI no:
 * saltarse allí dejaría la comprobación sin guardia y el defecto pasaría inadvertido.
 */
const hayBase = Boolean(process.env.DATABASE_URL);

if (!hayBase && process.env.CI) {
  throw new Error(
    'media-usage.pg.spec.ts: DATABASE_URL es obligatoria en CI. No se salta: sin base real ' +
      'esta prueba no comprueba que el 409 MEDIA_IN_USE detecte el uso como elemento IMAGE.',
  );
}

const describir = hayBase ? describe : describe.skip;

describir('Media · uso real como imagen en PostgreSQL (elements JSONB)', () => {
  let prisma: PrismaService;
  let media: MediaService;
  const storage = {
    put: jest.fn(async () => undefined),
    delete: jest.fn(async () => undefined),
    presignGet: jest.fn(async (key: string) => `https://s3.local/${key}?firma`),
  };

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    media = new MediaService(prisma, storage as unknown as StorageService);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('bloquea el borrado cuando el archivo solo se usa dentro de elements', async () => {
    const mediaId = randomUUID();
    const plantillaId = randomUUID();

    await prisma.media.create({
      data: {
        id: mediaId,
        fileName: 'imagen-elemento.png',
        contentType: 'image/png',
        sizeBytes: 64,
        storageKey: `media/integracion/${mediaId}.png`,
        usage: 'OTHER',
      },
    });

    await prisma.certificateTemplate.create({
      data: {
        id: plantillaId,
        name: `Integración ${mediaId}`,
        type: 'GENERAL',
        elements: [
          {
            id: randomUUID(),
            type: 'IMAGE',
            x: 10,
            y: 20,
            width: 100,
            height: 50,
            mediaId,
          },
        ] as unknown as Prisma.InputJsonValue,
      },
    });

    try {
      let error: unknown;
      try {
        await media.remove(mediaId);
      } catch (caught) {
        error = caught;
      }

      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).message).toContain('imagen');
      expect(storage.delete).not.toHaveBeenCalled();

      // La fila sigue ahí: no se borró nada a medias.
      await expect(prisma.media.findUnique({ where: { id: mediaId } })).resolves.not.toBeNull();
    } finally {
      await prisma.certificateTemplate.delete({ where: { id: plantillaId } }).catch(() => undefined);

      // Una vez libre la plantilla, el borrado debe funcionar.
      await media.remove(mediaId).catch((error: unknown) => {
        if (!(error instanceof NotFoundException)) throw error;
      });
    }
  });
});
