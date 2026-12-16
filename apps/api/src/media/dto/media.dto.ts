import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

/** Valores de MediaUsage en el contrato v0.2.0. */
export const MEDIA_USAGES = ['BACKGROUND', 'SIGNATURE', 'SEAL', 'LOGO', 'OTHER'] as const;
export type MediaUsageValue = (typeof MEDIA_USAGES)[number];

/** Query de GET /media. */
export class ListMediaQueryDto {
  @IsOptional()
  @IsIn(MEDIA_USAGES)
  usage?: MediaUsageValue;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  search?: string;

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

/** Campos del formulario multipart de POST /media (el archivo va aparte). */
export class UploadMediaDto {
  @IsIn(MEDIA_USAGES)
  usage!: MediaUsageValue;
}

/** Forma de Media en el contrato. */
export interface MediaResponse {
  id: string;
  fileName: string;
  contentType: string;
  size: number;
  usage: MediaUsageValue;
  url: string;
  uploadedBy: string | null;
  createdAt: Date;
}

/** Archivo que multer deja en memoria; nunca toca el disco. */
export interface UploadedImage {
  originalname: string;
  size: number;
  buffer: Buffer;
}
