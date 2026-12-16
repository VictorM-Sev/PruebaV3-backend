import { ArrayUnique, IsArray, IsIn, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';

import { PERMISSIONS, VIEWS, type Permission, type View } from '../../auth/permissions';
import { ROLE_CODE, type RoleSummaryResponse } from './user.dto';

export const ROLE_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type RoleStatusValue = (typeof ROLE_STATUSES)[number];

/** Campos comunes. La lista que no llega se conserva al editar. */
class RoleFieldsDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(VIEWS, { each: true })
  views?: View[];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(PERMISSIONS, { each: true })
  permissions?: Permission[];
}

/** Cuerpo de POST /roles. */
export class CreateRoleDto extends RoleFieldsDto {
  @Matches(ROLE_CODE)
  code!: string;

  @IsString()
  @Matches(/\S/)
  @Length(1, 80)
  label!: string;

  @IsOptional()
  @IsIn(ROLE_STATUSES)
  status?: RoleStatusValue;
}

/**
 * Cuerpo de PATCH /roles/:id. El código no cambia. Vistas y permisos van
 * aparte: guardar las vistas desde el Catálogo no quita los de acción.
 */
export class UpdateRoleDto extends RoleFieldsDto {
  @IsOptional()
  @IsString()
  @Matches(/\S/)
  @Length(1, 80)
  label?: string;
}

/** Cuerpo de PATCH /roles/:id/status. */
export class RoleStatusDto {
  @IsIn(ROLE_STATUSES)
  status!: RoleStatusValue;
}

/** Forma de Role en el contrato. */
export interface RoleResponse extends RoleSummaryResponse {
  id: string;
  description: string | null;
  status: RoleStatusValue;
  views: View[];
  permissions: Permission[];
}
