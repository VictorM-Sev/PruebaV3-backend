import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** Valores de SignerStatus en el contrato v0.2.0. */
export const SIGNER_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type SignerStatusValue = (typeof SIGNER_STATUSES)[number];

/** Cuerpo de POST /signers y PATCH /signers/{id} (SignerInput del contrato). */
export class SignerInputDto {
  @IsString()
  @Length(1, 160)
  fullName!: string;

  @IsString()
  @Length(1, 160)
  position!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  institution?: string | null;

  @IsIn(SIGNER_STATUSES)
  status!: SignerStatusValue;

  /** Firma escaneada del módulo de archivos (Media con uso SIGNATURE). */
  @IsOptional()
  @IsUUID()
  signatureMediaId?: string | null;

  /** Usuario que además inicia sesión; a lo sumo un firmante por usuario. */
  @IsOptional()
  @IsUUID()
  userId?: string | null;
}

/** Cuerpo de PATCH /signers/{id}/status. */
export class SignerStatusDto {
  @IsIn(SIGNER_STATUSES)
  status!: SignerStatusValue;
}

/** Query de GET /signers. */
export class ListSignersQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  search?: string;

  @IsOptional()
  @IsIn(SIGNER_STATUSES)
  status?: SignerStatusValue;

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

/** Forma de Signer en el contrato v0.2.0. */
export interface SignerResponse {
  id: string;
  fullName: string;
  position: string;
  institution: string | null;
  status: SignerStatusValue;
  signatureMediaId: string | null;
  userId: string | null;
  createdAt: Date;
}
