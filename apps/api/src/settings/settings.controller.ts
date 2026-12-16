import { Body, Controller, Get, Put } from '@nestjs/common';

import { RequirePermission } from '../auth/require-permission.decorator';
import { ActorId } from '../common/decorators/actor-id.decorator';
import {
  InstitutionSettingsInputDto,
  InstitutionSettingsResponse,
} from './dto/institution-settings.dto';
import { SettingsService } from './settings.service';

/**
 * Leer: `institution.read`, que también da la vista `view.institution`.
 * Editar: `institution.write`. Los dos nacen solo en el Administrador.
 */
@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  /** GET /settings/institution */
  @Get('institution')
  @RequirePermission('institution.read')
  getInstitution(): Promise<InstitutionSettingsResponse> {
    return this.settings.getInstitution();
  }

  /** PUT /settings/institution */
  @Put('institution')
  @RequirePermission('institution.write')
  updateInstitution(
    @Body() dto: InstitutionSettingsInputDto,
    @ActorId() actorId: string | null,
  ): Promise<InstitutionSettingsResponse> {
    return this.settings.updateInstitution(dto, actorId);
  }
}
