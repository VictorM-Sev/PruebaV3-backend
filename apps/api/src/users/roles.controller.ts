import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';

import { RequirePermission } from '../auth/require-permission.decorator';
import { ActorId } from '../common/decorators/actor-id.decorator';
import { CreateRoleDto, RoleStatusDto, UpdateRoleDto, type RoleResponse } from './dto/role.dto';
import { RolesService } from './roles.service';

@Controller('roles')
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  /** GET /roles — catálogo con vistas, permisos y cuántos usuarios activos tiene cada rol. */
  @Get()
  @RequirePermission('roles.read')
  list(): Promise<RoleResponse[]> {
    return this.roles.list();
  }

  @Get(':id')
  @RequirePermission('roles.read')
  findOne(@Param('id', new ParseUUIDPipe()) id: string): Promise<RoleResponse> {
    return this.roles.findOne(id);
  }

  @Post()
  @RequirePermission('roles.write')
  create(@Body() dto: CreateRoleDto, @ActorId() actorId: string | null): Promise<RoleResponse> {
    return this.roles.create(dto, actorId);
  }

  @Patch(':id')
  @RequirePermission('roles.write')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateRoleDto,
    @ActorId() actorId: string | null,
  ): Promise<RoleResponse> {
    return this.roles.update(id, dto, actorId);
  }

  @Patch(':id/status')
  @RequirePermission('roles.write')
  changeStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RoleStatusDto,
    @ActorId() actorId: string | null,
  ): Promise<RoleResponse> {
    return this.roles.changeStatus(id, dto.status, actorId);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermission('roles.write')
  remove(@Param('id', new ParseUUIDPipe()) id: string, @ActorId() actorId: string | null): Promise<void> {
    return this.roles.remove(id, actorId);
  }
}
