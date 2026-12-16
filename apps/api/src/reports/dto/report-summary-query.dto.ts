import { IsOptional, IsUUID, Matches } from 'class-validator';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Query de GET /reports/summary (contrato v0.2.0).
 * Las fechas viajan como `date` (AAAA-MM-DD), no como `date-time`.
 */
export class ReportSummaryQueryDto {
  /** Primer día incluido. Si falta, se cuenta desde el inicio del registro. */
  @IsOptional()
  @Matches(ISO_DATE, { message: 'from debe tener el formato AAAA-MM-DD' })
  from?: string;

  /** Último día incluido (se cuenta el día completo). Si falta, hasta hoy (UTC). */
  @IsOptional()
  @Matches(ISO_DATE, { message: 'to debe tener el formato AAAA-MM-DD' })
  to?: string;

  /** Limita el resumen a un programa académico. */
  @IsOptional()
  @IsUUID()
  programId?: string;
}
