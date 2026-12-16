import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { AUDIT_ACTIONS, AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  InstitutionSettingsInputDto,
  InstitutionSettingsResponse,
} from './dto/institution-settings.dto';

/** Clave de la fila de `system_settings` que guarda los datos de la institución. */
export const INSTITUTION_KEY = 'institution';

const AUDIT_ENTITY = 'SystemSettings';

/** Los datos sin la fecha: es lo que se guarda en `value` y en la auditoría. */
type InstitutionData = Omit<InstitutionSettingsResponse, 'updatedAt'>;

const EMPTY: InstitutionData = {
  name: '',
  shortName: '',
  address: null,
  phone: null,
  email: null,
  website: null,
  logoMediaId: null,
};

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Si todavía no hay nada guardado devuelve los campos vacíos, no un 404. */
  async getInstitution(): Promise<InstitutionSettingsResponse> {
    const row = await this.prisma.systemSettings.findUnique({ where: { key: INSTITUTION_KEY } });

    if (!row) {
      return { ...EMPTY, updatedAt: null };
    }

    return { ...fromJson(row.value), updatedAt: row.updatedAt.toISOString() };
  }

  /**
   * Reemplaza los datos completos. El cambio y su auditoría (antes y después)
   * se guardan en la misma transacción; si no cambia nada, no se escribe.
   */
  async updateInstitution(
    dto: InstitutionSettingsInputDto,
    actorId: string | null,
  ): Promise<InstitutionSettingsResponse> {
    if (!actorId) {
      throw new BadRequestException({
        code: 'ACTOR_REQUIRED',
        message: 'No hay usuario en la sesión: no se puede registrar quién hace el cambio.',
      });
    }

    const data: InstitutionData = {
      name: dto.name,
      shortName: dto.shortName,
      address: dto.address ?? null,
      phone: dto.phone ?? null,
      email: dto.email ?? null,
      website: dto.website ?? null,
      logoMediaId: dto.logoMediaId ?? null,
    };

    await this.ensureLogoMedia(data.logoMediaId);

    const saved = await this.prisma.$transaction(async (tx) => {
      const current = await tx.systemSettings.findUnique({ where: { key: INSTITUTION_KEY } });
      const before = current ? fromJson(current.value) : null;

      if (current && before && sameData(before, data)) {
        return current;
      }

      const row = await tx.systemSettings.upsert({
        where: { key: INSTITUTION_KEY },
        create: { key: INSTITUTION_KEY, value: data as Prisma.InputJsonObject, updatedBy: actorId },
        update: { value: data as Prisma.InputJsonObject, updatedBy: actorId },
      });

      await this.audit.record(
        {
          actorId,
          action: AUDIT_ACTIONS.institutionSettingsUpdated,
          entity: AUDIT_ENTITY,
          entityId: INSTITUTION_KEY,
          before: before ?? undefined,
          after: data,
        },
        tx,
      );

      return row;
    });

    return { ...fromJson(saved.value), updatedAt: saved.updatedAt.toISOString() };
  }

  /** El logo sale del módulo de archivos y debe estar marcado como LOGO. */
  private async ensureLogoMedia(mediaId: string | null): Promise<void> {
    if (!mediaId) {
      return;
    }

    const media = await this.prisma.media.findUnique({
      where: { id: mediaId },
      select: { usage: true },
    });

    if (!media) {
      throw new BadRequestException({
        code: 'LOGO_MEDIA_NOT_FOUND',
        message: 'El logo no existe en el módulo de archivos.',
      });
    }

    if (media.usage !== 'LOGO') {
      throw new BadRequestException({
        code: 'LOGO_MEDIA_WRONG_USAGE',
        message: `El archivo está marcado como ${media.usage}: el logo tiene que estar marcado como LOGO.`,
      });
    }
  }
}

/** Lee el JSON guardado tomando solo los campos conocidos, para no devolver basura. */
function fromJson(value: Prisma.JsonValue): InstitutionData {
  const obj =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const text = (key: keyof InstitutionData): string | null =>
    typeof obj[key] === 'string' ? (obj[key] as string) : null;

  return {
    name: text('name') ?? '',
    shortName: text('shortName') ?? '',
    address: text('address'),
    phone: text('phone'),
    email: text('email'),
    website: text('website'),
    logoMediaId: text('logoMediaId'),
  };
}

function sameData(a: InstitutionData, b: InstitutionData): boolean {
  return (Object.keys(EMPTY) as Array<keyof InstitutionData>).every((key) => a[key] === b[key]);
}
