import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const CERTIFICATE_STATUSES = [
  'DRAFT', 'PENDING_REVIEW', 'VERIFIED', 'PENDING_SIGNATURE', 'SIGNED',
  'ISSUED', 'AVAILABLE', 'CANCELLED', 'REVOKED', 'EXPIRED',
] as const;
export type CertificateStatusValue = (typeof CERTIFICATE_STATUSES)[number];

/** Payload de POST /certificates. */
export class CreateCertificateDto {
  @IsNotEmpty({ message: 'El participante es obligatorio' })
  @IsUUID(undefined, { message: 'El participantId debe ser un UUID válido' })
  participantId!: string;

  @IsNotEmpty({ message: 'El programa académico es obligatorio' })
  @IsUUID(undefined, { message: 'El programId debe ser un UUID válido' })
  programId!: string;

  @IsNotEmpty({ message: 'El recinto es obligatorio' })
  @IsUUID(undefined, { message: 'El campusId debe ser un UUID válido' })
  campusId!: string;

  @IsOptional() @IsUUID(undefined, { message: 'El academicAreaId debe ser un UUID válido' }) academicAreaId?: string;
  @IsOptional() @IsUUID(undefined, { message: 'El certificateTypeId debe ser un UUID válido' }) certificateTypeId?: string;
  @IsOptional() @IsUUID(undefined, { message: 'El templateId debe ser un UUID válido' }) templateId?: string;
  @IsOptional() @IsString() @MaxLength(32) type?: string;
  @IsOptional() @Matches(ISO_DATE, { message: 'issueDate debe tener formato AAAA-MM-DD' }) issueDate?: string;
  @IsOptional() @Matches(ISO_DATE, { message: 'expirationDate debe tener formato AAAA-MM-DD' }) expirationDate?: string;
  @IsOptional() @IsObject({ message: 'metadata debe ser un objeto JSON válido' }) metadata?: Record<string, unknown>;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

/** Payload de PATCH /certificates/:id. */
export class UpdateCertificateDto {
  @IsOptional() @IsUUID(undefined, { message: 'El participantId debe ser un UUID válido' }) participantId?: string;
  @IsOptional() @IsUUID(undefined, { message: 'El programId debe ser un UUID válido' }) programId?: string;
  @IsOptional() @IsUUID(undefined, { message: 'El campusId debe ser un UUID válido' }) campusId?: string;
  @IsOptional() @IsUUID(undefined, { message: 'El academicAreaId debe ser un UUID válido' }) academicAreaId?: string;
  @IsOptional() @IsUUID(undefined, { message: 'El certificateTypeId debe ser un UUID válido' }) certificateTypeId?: string;
  @IsOptional() @IsUUID(undefined, { message: 'El templateId debe ser un UUID válido' }) templateId?: string;
  @IsOptional() @IsString() @MaxLength(32) type?: string;
  @IsOptional() @Matches(ISO_DATE, { message: 'issueDate debe tener formato AAAA-MM-DD' }) issueDate?: string;
  @IsOptional() @Matches(ISO_DATE, { message: 'expirationDate debe tener formato AAAA-MM-DD' }) expirationDate?: string | null;
  @IsOptional() @IsObject({ message: 'metadata debe ser un objeto JSON válido' }) metadata?: Record<string, unknown>;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

/** Payload de PATCH /certificates/:id/status. */
export class ChangeCertificateStatusDto {
  @IsNotEmpty({ message: 'El estado destino es obligatorio' })
  @IsIn(CERTIFICATE_STATUSES, { message: 'Estado de certificado inválido' })
  targetState!: CertificateStatusValue;

  @IsOptional() @IsString({ message: 'El motivo debe ser texto' }) @MaxLength(500) reason?: string;
}

/** Query de GET /certificates. */
export class QueryCertificateDto {
  @IsOptional() @IsIn(CERTIFICATE_STATUSES, { message: 'Estado de certificado inválido' }) status?: CertificateStatusValue;
  @IsOptional() @IsString() @MaxLength(160) q?: string;
  @IsOptional() @IsUUID(undefined, { message: 'El cursor debe ser un UUID válido' }) cursor?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit: number = 25;
}
