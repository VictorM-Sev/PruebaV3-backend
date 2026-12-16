import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, IsUrl, IsUUID, Length, MaxLength } from 'class-validator';

/** Quita espacios de los extremos; lo que no es texto lo deja para que lo rechace el validador. */
const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** En los campos opcionales, un texto vacío se guarda como `null`. */
const trimOrNull = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  const limpio = value.trim();
  return limpio.length > 0 ? limpio : null;
};

/** Cuerpo de PUT /settings/institution (InstitutionSettingsInput del contrato). */
export class InstitutionSettingsInputDto {
  @Transform(trim)
  @IsString({ message: 'name tiene que ser texto' })
  @Length(1, 160, { message: 'name es obligatorio y admite hasta 160 caracteres' })
  name!: string;

  @Transform(trim)
  @IsString({ message: 'shortName tiene que ser texto' })
  @Length(1, 20, { message: 'shortName es obligatorio y admite hasta 20 caracteres' })
  shortName!: string;

  @IsOptional()
  @Transform(trimOrNull)
  @IsString({ message: 'address tiene que ser texto' })
  @MaxLength(255, { message: 'address admite hasta 255 caracteres' })
  address?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @IsString({ message: 'phone tiene que ser texto' })
  @MaxLength(30, { message: 'phone admite hasta 30 caracteres' })
  phone?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @IsEmail({}, { message: 'email no es un correo válido' })
  @MaxLength(254, { message: 'email admite hasta 254 caracteres' })
  email?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true },
    { message: 'website tiene que ser una URL que empiece por http:// o https://' },
  )
  @MaxLength(255, { message: 'website admite hasta 255 caracteres' })
  website?: string | null;

  /** Logo subido por /media con uso LOGO. */
  @IsOptional()
  @IsUUID('all', { message: 'logoMediaId tiene que ser un uuid' })
  logoMediaId?: string | null;
}

/** Forma de InstitutionSettings en el contrato. */
export interface InstitutionSettingsResponse {
  name: string;
  shortName: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  logoMediaId: string | null;
  /** `null` mientras nadie haya guardado los datos. */
  updatedAt: string | null;
}
