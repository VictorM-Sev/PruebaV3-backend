import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import type { Media } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';

import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import {
  ListMediaQueryDto,
  MediaResponse,
  MediaUsageValue,
  UploadedImage,
} from './dto/media.dto';

/** Tope del contrato: 5 MB por archivo. */
export const MAX_MEDIA_BYTES = 5 * 1024 * 1024;

interface ImageFormat {
  contentType: string;
  extension: string;
  matches: (buffer: Buffer) => boolean;
}

const isSvg = (buffer: Buffer): boolean =>
  buffer.toString('utf8', 0, Math.min(buffer.length, 512)).includes('<svg');

/** El tipo se decide por el contenido real, no por lo que declare el cliente. */
const IMAGE_FORMATS: ImageFormat[] = [
  {
    contentType: 'image/png',
    extension: 'png',
    matches: (buffer) => buffer.length > 8 && buffer.subarray(1, 4).toString('latin1') === 'PNG',
  },
  {
    contentType: 'image/jpeg',
    extension: 'jpg',
    matches: (buffer) =>
      buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff,
  },
  { contentType: 'image/svg+xml', extension: 'svg', matches: isSvg },
];

export interface MediaListResult {
  items: MediaResponse[];
  nextCursor: string | null;
}

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  /** Sube el archivo a S3 y devuelve la fila con un enlace temporal. */
  async upload(file: UploadedImage | undefined, usage: MediaUsageValue): Promise<MediaResponse> {
    if (!file?.buffer?.length) {
      throw new BadRequestException({
        code: 'MEDIA_FILE_REQUIRED',
        message: 'Falta el archivo: envía el formulario con el campo «file».',
      });
    }

    if (file.size > MAX_MEDIA_BYTES) {
      throw new PayloadTooLargeException({
        code: 'MEDIA_TOO_LARGE',
        message: `El archivo pesa ${megabytes(file.size)} MB y el máximo es 5 MB.`,
      });
    }

    const format = IMAGE_FORMATS.find((candidate) => candidate.matches(file.buffer));

    if (!format) {
      throw new UnsupportedMediaTypeException({
        code: 'MEDIA_TYPE_NOT_ALLOWED',
        message: 'Solo se aceptan imágenes PNG, JPG o SVG.',
      });
    }

    const storageKey = this.buildKey(format.extension);
    await this.storage.put(storageKey, file.buffer, format.contentType);

    try {
      const created = await this.prisma.media.create({
        data: {
          fileName: safeFileName(file.originalname),
          contentType: format.contentType,
          sizeBytes: file.size,
          sha256: createHash('sha256').update(file.buffer).digest('hex'),
          storageKey,
          usage,
        },
      });

      return this.toMedia(created);
    } catch (error) {
      // Sin fila no hay referencia: se retira el objeto para no dejar basura.
      await this.storage.delete(storageKey).catch(() => undefined);
      throw error;
    }
  }

  async list(query: ListMediaQueryDto): Promise<MediaListResult> {
    const limit = query.limit ?? 25;

    if (query.cursor) {
      await this.findOrFail(query.cursor);
    }

    const rows = await this.prisma.media.findMany({
      where: {
        ...(query.usage ? { usage: query.usage } : {}),
        ...(query.search ? { fileName: { contains: query.search, mode: 'insensitive' } } : {}),
      },
      take: limit,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });

    return {
      items: await Promise.all(rows.map((row) => this.toMedia(row))),
      nextCursor: rows.length === limit ? rows[rows.length - 1].id : null,
    };
  }

  async findOne(id: string): Promise<MediaResponse> {
    return this.toMedia(await this.findOrFail(id));
  }

  /** Borra el archivo solo si nada lo referencia; si está en uso responde 409. */
  async remove(id: string): Promise<void> {
    const media = await this.findOrFail(id);
    const usage = await this.describeUsage(id);

    if (usage) {
      throw new ConflictException({ code: 'MEDIA_IN_USE', message: usage });
    }

    await this.prisma.media.delete({ where: { id } });
    await this.storage.delete(media.storageKey).catch((error: unknown) => {
      this.logger.warn(
        `Fila ${id} borrada pero el objeto ${media.storageKey} sigue en S3: ${
          error instanceof Error ? error.message : error
        }`,
      );
    });
  }

  private async findOrFail(id: string): Promise<Media> {
    const media = await this.prisma.media.findUnique({ where: { id } });

    if (!media) {
      throw new NotFoundException({
        code: 'MEDIA_NOT_FOUND',
        message: 'El archivo no existe.',
      });
    }

    return media;
  }

  /** Resumen legible de dónde se usa el archivo; `null` si está libre. */
  private async describeUsage(id: string): Promise<string | null> {
    const [asBackground, asElement, asSignature] = await Promise.all([
      this.prisma.certificateTemplate.count({ where: { backgroundMediaId: id } }),
      // `elements` es JSONB: se compara por containment para no depender del
      // formato textual (Postgres añade espacios y reordena claves al castear).
      this.prisma.$queryRaw<Array<{ count: number }>>`
        SELECT count(*)::int AS count
          FROM certificate_templates
         WHERE elements @> jsonb_build_array(jsonb_build_object('mediaId', ${id}::text))
      `,
      this.prisma.signer.count({ where: { signatureMediaId: id } }),
    ]);

    const places: string[] = [];

    if (asBackground > 0) {
      places.push(`${asBackground} plantilla(s) como fondo`);
    }

    if (Number(asElement[0]?.count ?? 0) > 0) {
      places.push(`${asElement[0].count} plantilla(s) como imagen`);
    }

    if (asSignature > 0) {
      places.push(`${asSignature} firmante(s)`);
    }

    return places.length === 0
      ? null
      : `El archivo se usa en ${places.join(' y ')}: no se puede borrar mientras siga en uso.`;
  }

  private buildKey(extension: string): string {
    const month = new Date().toISOString().slice(0, 7).replace('-', '/');
    return `media/${month}/${randomUUID()}.${extension}`;
  }

  private async toMedia(media: Media): Promise<MediaResponse> {
    return {
      id: media.id,
      fileName: media.fileName,
      contentType: media.contentType,
      size: media.sizeBytes,
      usage: media.usage as MediaUsageValue,
      url: await this.storage.presignGet(media.storageKey),
      uploadedBy: media.uploadedBy,
      createdAt: media.createdAt,
    };
  }
}

function megabytes(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

/** Nombre para mostrar: sin rutas, sin caracteres de control y acotado a 255. */
function safeFileName(originalName: string): string {
  const leaf = originalName.split(/[\\/]/).pop() ?? 'archivo';
  const clean = leaf.replace(/[\u0000-\u001f\u007f]/g, '').trim();

  return clean.length === 0 ? 'archivo' : clean.slice(0, 255);
}
