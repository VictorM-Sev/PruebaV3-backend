import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import {
  ListTemplatesQueryDto,
  TemplateElementDto,
  TemplateInputDto,
  TemplatePreviewResponse,
  TemplateResponse,
  TemplateStatusValue,
} from './dto/template.dto';
import { sampleValuesFor } from './preview-values';

/**
 * Columna `type` de la v0.1: NOT NULL y sin equivalente en el contrato v0.2.0.
 * Mientras no se retire, toda plantilla nueva se marca con este valor.
 */
const TEMPLATE_TYPE_LEGACY = 'CERTIFICATE';
const MAX_COPY_ATTEMPTS = 100;
const CONTRACT_NAME_MAX = 120;

const TEMPLATE_INCLUDE = {
  signers: { orderBy: { position: 'asc' } },
  _count: { select: { certificates: true } },
} satisfies Prisma.CertificateTemplateInclude;

type TemplateRecord = Prisma.CertificateTemplateGetPayload<{ include: typeof TEMPLATE_INCLUDE }>;

/** Qué campo exige y qué campos rechaza cada tipo de elemento del contrato. */
const ELEMENT_RULES: Record<
  TemplateElementDto['type'],
  { requires?: 'text' | 'mediaId' | 'signerId'; forbids: Array<'text' | 'mediaId' | 'signerId'> }
> = {
  TEXT: { requires: 'text', forbids: ['mediaId', 'signerId'] },
  IMAGE: { requires: 'mediaId', forbids: ['text', 'signerId'] },
  SIGNATURE: { requires: 'signerId', forbids: ['text', 'mediaId'] },
  QR: { forbids: ['text', 'mediaId', 'signerId'] },
};

export interface TemplateListResult {
  items: TemplateResponse[];
  nextCursor: string | null;
}

@Injectable()
export class TemplatesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: TemplateInputDto): Promise<TemplateResponse> {
    await this.validateInput(dto);

    const created = await this.prisma.certificateTemplate.create({
      data: {
        ...this.scalarFields(dto),
        type: TEMPLATE_TYPE_LEGACY,
        version: 1,
        elements: dto.elements as unknown as Prisma.InputJsonValue,
        signers: { create: this.signerRows(dto.signerIds ?? []) },
      },
      include: TEMPLATE_INCLUDE,
    });

    return this.toTemplate(created, 0);
  }

  async list(query: ListTemplatesQueryDto): Promise<TemplateListResult> {
    const limit = query.limit ?? 25;

    if (query.cursor) {
      // Un cursor inexistente revienta dentro de Prisma con 500; aquí se responde 404.
      await this.findRecordOrFail(query.cursor);
    }

    const items = await this.prisma.certificateTemplate.findMany({
      where: {
        ...(query.status ? { status: query.status } : {}),
        ...(query.search ? { name: { contains: query.search, mode: 'insensitive' } } : {}),
      },
      take: limit,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      include: TEMPLATE_INCLUDE,
    });

    return {
      items: items.map((template) => this.toTemplate(template)),
      nextCursor: items.length === limit ? items[items.length - 1].id : null,
    };
  }

  async findOne(id: string): Promise<TemplateResponse> {
    return this.toTemplate(await this.findRecordOrFail(id));
  }

  /**
   * Vista previa: la plantilla tal cual y un valor de ejemplo por marcador.
   * Solo lee de la base: no genera archivos ni ocupa almacenamiento.
   */
  async preview(id: string): Promise<TemplatePreviewResponse> {
    const template = this.toTemplate(await this.findRecordOrFail(id));

    return { template, values: sampleValuesFor(template.elements) };
  }

  /** Reemplaza la plantilla; si está en uso, solo acepta cambios que no toquen el diseño. */
  async update(id: string, dto: TemplateInputDto): Promise<TemplateResponse> {
    const existing = await this.findRecordOrFail(id);
    const usageCount = existing._count.certificates;

    if (usageCount > 0 && this.changesDesign(existing, dto)) {
      throw new ConflictException({
        code: 'TEMPLATE_IN_USE',
        message: `La plantilla ya tiene ${usageCount} certificado(s) emitido(s): duplícala para cambiar el diseño`,
      });
    }

    await this.validateInput(dto);

    const updated = await this.prisma.certificateTemplate.update({
      where: { id },
      data: {
        ...this.scalarFields(dto),
        elements: dto.elements as unknown as Prisma.InputJsonValue,
        signers: { deleteMany: {}, create: this.signerRows(dto.signerIds ?? []) },
      },
      include: TEMPLATE_INCLUDE,
    });

    return this.toTemplate(updated);
  }

  /** Borra una plantilla sin certificados; si está en uso, solo se puede archivar. */
  async remove(id: string): Promise<void> {
    const existing = await this.findRecordOrFail(id);
    const usageCount = existing._count.certificates;

    if (usageCount > 0) {
      throw new ConflictException({
        code: 'TEMPLATE_IN_USE',
        message: `La plantilla tiene ${usageCount} certificado(s) emitido(s): no se puede borrar, solo archivar`,
      });
    }

    await this.prisma.certificateTemplate.delete({ where: { id } });
  }

  async changeStatus(id: string, status: TemplateStatusValue): Promise<TemplateResponse> {
    await this.findRecordOrFail(id);

    const updated = await this.prisma.certificateTemplate.update({
      where: { id },
      data: { status },
      include: TEMPLATE_INCLUDE,
    });

    return this.toTemplate(updated);
  }

  /** Copia la plantilla como borrador, con nombre libre y versión 1. */
  async duplicate(id: string): Promise<TemplateResponse> {
    const source = await this.findRecordOrFail(id);

    const created = await this.prisma.certificateTemplate.create({
      data: {
        name: await this.freeCopyName(source.name),
        description: source.description,
        type: source.type,
        version: 1,
        status: 'DRAFT',
        width: source.width,
        height: source.height,
        backgroundMediaId: source.backgroundMediaId,
        elements: (source.elements ?? []) as Prisma.InputJsonValue,
        signers: { create: this.signerRows(source.signers.map((signer) => signer.signerId)) },
      },
      include: TEMPLATE_INCLUDE,
    });

    return this.toTemplate(created, 0);
  }

  private async findRecordOrFail(id: string): Promise<TemplateRecord> {
    const template = await this.prisma.certificateTemplate.findUnique({
      where: { id },
      include: TEMPLATE_INCLUDE,
    });

    if (!template) {
      throw new NotFoundException({
        code: 'TEMPLATE_NOT_FOUND',
        message: 'La plantilla no existe',
      });
    }

    return template;
  }

  /** Campos escalares comunes a alta y edición. */
  private scalarFields(dto: TemplateInputDto): {
    name: string;
    description: string | null;
    status: TemplateStatusValue;
    width: number;
    height: number;
    backgroundMediaId: string | null;
  } {
    return {
      name: dto.name.trim(),
      description: dto.description ?? null,
      status: dto.status,
      width: dto.width,
      height: dto.height,
      backgroundMediaId: dto.backgroundMediaId ?? null,
    };
  }

  private signerRows(signerIds: string[]): Array<{ signerId: string; position: number }> {
    return signerIds.map((signerId, position) => ({ signerId, position }));
  }

  /** Reglas que no dependen de la base: lienzo, contenido por tipo y referencias. */
  private async validateInput(dto: TemplateInputDto): Promise<void> {
    this.validateCanvas(dto.width, dto.height, dto.elements);
    this.validateElementContent(dto.elements);
    await this.ensureSigners(dto.signerIds ?? []);
    await this.ensureMedia(dto.backgroundMediaId, dto.elements);
  }

  /** Todo elemento tiene que caber entero dentro del lienzo. */
  private validateCanvas(width: number, height: number, elements: TemplateElementDto[]): void {
    elements.forEach((element, index) => {
      const label = `El elemento ${index + 1} (${element.type})`;
      const right = element.x + element.width;
      const bottom = element.y + element.height;

      if (element.x < 0 || element.y < 0) {
        throw this.canvasError(
          `${label} tiene posición negativa (x=${round(element.x)}, y=${round(element.y)}); el lienzo empieza en 0,0.`,
        );
      }

      if (element.width <= 0 || element.height <= 0) {
        throw this.canvasError(
          `${label} tiene tamaño no válido (ancho=${round(element.width)}, alto=${round(element.height)}).`,
        );
      }

      if (right > width) {
        throw this.canvasError(
          `${label} se sale del lienzo por la derecha: termina en x=${round(right)} px y el lienzo mide ${round(width)} px de ancho.`,
        );
      }

      if (bottom > height) {
        throw this.canvasError(
          `${label} se sale del lienzo por abajo: termina en y=${round(bottom)} px y el lienzo mide ${round(height)} px de alto.`,
        );
      }
    });
  }

  private validateElementContent(elements: TemplateElementDto[]): void {
    elements.forEach((element, index) => {
      const label = `El elemento ${index + 1} (${element.type})`;
      const rules = ELEMENT_RULES[element.type];

      if (!rules) {
        throw this.elementError(`${label} tiene un tipo no permitido.`);
      }

      if (rules.requires && this.isBlank(element[rules.requires])) {
        throw this.elementError(`${label} requiere «${rules.requires}».`);
      }

      rules.forbids.forEach((field) => {
        if (element[field] !== undefined) {
          throw this.elementError(`${label} no admite «${field}».`);
        }
      });
    });
  }

  private isBlank(value: unknown): boolean {
    return typeof value !== 'string' || value.trim().length === 0;
  }

  private canvasError(message: string): BadRequestException {
    return new BadRequestException({ code: 'ELEMENT_OUT_OF_CANVAS', message });
  }

  private elementError(message: string): BadRequestException {
    return new BadRequestException({ code: 'ELEMENT_INVALID', message });
  }

  private async ensureSigners(signerIds: string[]): Promise<void> {
    if (signerIds.length === 0) {
      return;
    }

    const found = await this.prisma.signer.findMany({
      where: { id: { in: signerIds } },
      select: { id: true },
    });
    const existing = new Set(found.map((signer) => signer.id));
    const missing = signerIds.filter((signerId) => !existing.has(signerId));

    if (missing.length > 0) {
      throw new BadRequestException({
        code: 'SIGNER_NOT_FOUND',
        message: `No existe el firmante: ${missing.join(', ')}`,
      });
    }
  }

  /**
   * El fondo y cada elemento IMAGE tienen que apuntar a un archivo que exista.
   * `elements` es JSONB y no tiene FK: sin esta comprobación la plantilla se
   * guardaría con una imagen rota.
   */
  private async ensureMedia(
    backgroundMediaId: string | undefined,
    elements: TemplateElementDto[],
  ): Promise<void> {
    const ids = new Set<string>();

    if (backgroundMediaId) {
      ids.add(backgroundMediaId);
    }

    elements.forEach((element) => {
      if (element.mediaId) {
        ids.add(element.mediaId);
      }
    });

    if (ids.size === 0) {
      return;
    }

    const found = await this.prisma.media.findMany({
      where: { id: { in: [...ids] } },
      select: { id: true },
    });
    const existing = new Set(found.map((media) => media.id));

    if (backgroundMediaId && !existing.has(backgroundMediaId)) {
      throw new BadRequestException({
        code: 'MEDIA_NOT_FOUND',
        message: 'El medio de fondo no existe',
      });
    }

    const missing = elements.findIndex(
      (element) => element.mediaId !== undefined && !existing.has(element.mediaId),
    );

    if (missing >= 0) {
      throw new BadRequestException({
        code: 'MEDIA_NOT_FOUND',
        message: `El elemento ${missing + 1} (${elements[missing].type}) usa un archivo que no existe.`,
      });
    }
  }

  private changesDesign(existing: TemplateRecord, dto: TemplateInputDto): boolean {
    return (
      existing.width !== dto.width ||
      existing.height !== dto.height ||
      (existing.backgroundMediaId ?? null) !== (dto.backgroundMediaId ?? null) ||
      JSON.stringify(this.normalize(existing.elements ?? [])) !==
        JSON.stringify(this.normalize(dto.elements))
    );
  }

  /** Compara JSON por contenido, sin depender del orden de las propiedades. */
  private normalize(value: unknown): unknown {
    if (Array.isArray(value)) {
      return value.map((item) => this.normalize(item));
    }

    if (value !== null && typeof value === 'object') {
      return Object.keys(value as Record<string, unknown>)
        .sort()
        .reduce<Record<string, unknown>>((result, key) => {
          const item = (value as Record<string, unknown>)[key];
          if (item !== undefined) {
            result[key] = this.normalize(item);
          }
          return result;
        }, {});
    }

    return value;
  }

  /** `<nombre> (copia)`, `(copia 2)`, ... sin pasarse del máximo del contrato. */
  private async freeCopyName(baseName: string): Promise<string> {
    for (let attempt = 1; attempt <= MAX_COPY_ATTEMPTS; attempt += 1) {
      const suffix = attempt === 1 ? ' (copia)' : ` (copia ${attempt})`;
      const name = `${baseName.slice(0, CONTRACT_NAME_MAX - suffix.length)}${suffix}`;
      const taken = await this.prisma.certificateTemplate.findFirst({
        where: { name },
        select: { id: true },
      });

      if (!taken) {
        return name;
      }
    }

    throw new ConflictException({
      code: 'TEMPLATE_NAME_CONFLICT',
      message: `No se pudo generar un nombre libre para la copia de «${baseName}»`,
    });
  }

  private toTemplate(template: TemplateRecord, usageCount?: number): TemplateResponse {
    return {
      id: template.id,
      name: template.name,
      description: template.description,
      status: template.status as TemplateStatusValue,
      width: template.width,
      height: template.height,
      backgroundMediaId: template.backgroundMediaId,
      signerIds: template.signers.map((signer) => signer.signerId),
      elements: Array.isArray(template.elements)
        ? (template.elements as unknown as TemplateElementDto[])
        : [],
      createdAt: template.createdAt,
      updatedAt: template.updatedAt,
      usageCount: usageCount ?? template._count.certificates,
    };
  }
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
