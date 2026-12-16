import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

/** Valores de TemplateStatus en el contrato. */
export const TEMPLATE_STATUSES = ['DRAFT', 'ACTIVE', 'ARCHIVED'] as const;
export type TemplateStatusValue = (typeof TEMPLATE_STATUSES)[number];

/** Tipos de elemento permitidos por el contrato. */
export const TEMPLATE_ELEMENT_TYPES = ['TEXT', 'IMAGE', 'QR', 'SIGNATURE'] as const;
export type TemplateElementType = (typeof TEMPLATE_ELEMENT_TYPES)[number];

/** Estilo opcional de un elemento. */
export class TemplateElementStyleDto {
  @IsOptional()
  @IsString()
  fontFamily?: string;

  @IsOptional()
  @IsNumber()
  fontSize?: number;

  @IsOptional()
  @IsBoolean()
  bold?: boolean;

  @IsOptional()
  @IsIn(['left', 'center', 'right'])
  align?: 'left' | 'center' | 'right';

  @IsOptional()
  @IsString()
  color?: string;
}

/** Elemento posicionado dentro del lienzo de la plantilla. */
export class TemplateElementDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  id?: string;

  @IsIn(TEMPLATE_ELEMENT_TYPES)
  type!: TemplateElementType;

  @IsNumber()
  x!: number;

  @IsNumber()
  y!: number;

  @IsNumber()
  width!: number;

  @IsNumber()
  height!: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  text?: string;

  @IsOptional()
  @IsUUID()
  mediaId?: string;

  @IsOptional()
  @IsUUID()
  signerId?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => TemplateElementStyleDto)
  style?: TemplateElementStyleDto;
}

/** Cuerpo para crear o reemplazar una plantilla. */
export class TemplateInputDto {
  @IsString()
  @Length(1, 120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsIn(TEMPLATE_STATUSES)
  status!: TemplateStatusValue;

  @IsNumber()
  @Min(1)
  @Max(10000)
  width!: number;

  @IsNumber()
  @Min(1)
  @Max(10000)
  height!: number;

  @IsOptional()
  @IsUUID()
  backgroundMediaId?: string;

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  @ArrayUnique()
  signerIds?: string[];

  @IsArray()
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => TemplateElementDto)
  elements!: TemplateElementDto[];
}

/** Cuerpo de PATCH /templates/:id/status. */
export class TemplateStatusDto {
  @IsIn(TEMPLATE_STATUSES)
  status!: TemplateStatusValue;
}

/** Query de GET /templates. */
export class ListTemplatesQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsIn(TEMPLATE_STATUSES)
  status?: TemplateStatusValue;

  @IsOptional()
  @IsUUID()
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 25;
}

/** Forma de GET /templates/:id/preview en el contrato. */
export interface TemplatePreviewResponse {
  template: TemplateResponse;
  /** Un valor de ejemplo por cada marcador usado en los elementos TEXT. */
  values: Record<string, string>;
}

/** Forma de Template en el contrato. */
export interface TemplateResponse {
  id: string;
  name: string;
  description: string | null;
  status: TemplateStatusValue;
  width: number;
  height: number;
  backgroundMediaId: string | null;
  signerIds: string[];
  elements: TemplateElementDto[];
  createdAt: Date;
  updatedAt: Date;
  usageCount: number;
}
