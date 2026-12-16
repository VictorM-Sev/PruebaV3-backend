import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** UserStatus tal como lo publica el contrato (v0.2.0). */
export const USER_STATUSES = ['ACTIVE', 'INACTIVE', 'LOCKED'] as const;
export type UserStatusValue = (typeof USER_STATUSES)[number];

/** Formato de RoleCode en el contrato. Que el rol exista lo comprueba el servicio contra la base. */
export const ROLE_CODE = /^[A-Z][A-Z0-9_]{1,39}$/;

/** Query de GET /users. */
export class ListUsersQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  search?: string;

  @IsOptional()
  @Matches(ROLE_CODE)
  role?: string;

  @IsOptional()
  @IsIn(USER_STATUSES)
  status?: UserStatusValue;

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

/** Cuerpo de POST /users. */
export class CreateUserDto {
  @IsEmail()
  @MaxLength(320)
  email!: string;

  @IsString()
  @Length(1, 160)
  fullName!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ArrayUnique()
  @Matches(ROLE_CODE, { each: true })
  roles!: string[];
}

/** Cuerpo de PATCH /users/:id. Ambos campos son opcionales; roles, si viene, no puede ir vacío. */
export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @Length(1, 160)
  fullName?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ArrayUnique()
  @Matches(ROLE_CODE, { each: true })
  roles?: string[];
}

/** Cuerpo de PATCH /users/:id/status. */
export class UserStatusDto {
  @IsIn(USER_STATUSES)
  status!: UserStatusValue;
}

/** Forma de ManagedUser en el contrato. */
export interface ManagedUserResponse {
  id: string;
  email: string;
  fullName: string;
  roles: string[];
  mustChangePassword: boolean;
  status: UserStatusValue;
  lastLoginAt: Date | null;
  createdAt: Date;
}

/** Respuesta de POST /users: el alta devuelve la contraseña temporal una sola vez. */
export interface CreateUserResponse {
  user: ManagedUserResponse;
  temporaryPassword: string;
}

/** Página de GET /users. */
export interface UserListResult {
  items: ManagedUserResponse[];
  nextCursor: string | null;
}

/** Forma de RoleSummary en el contrato. */
export interface RoleSummaryResponse {
  code: string;
  label: string;
  userCount: number;
}
