import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';

import { RequirePermission } from '../auth/require-permission.decorator';
import { ActorId } from '../common/decorators/actor-id.decorator';
import {
  CreateUserDto,
  ListUsersQueryDto,
  UpdateUserDto,
  UserStatusDto,
  type CreateUserResponse,
  type ManagedUserResponse,
  type UserListResult,
} from './dto/user.dto';
import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  /** GET /users — búsqueda por nombre o correo, filtro por rol y estado, cursor. */
  @Get()
  @RequirePermission('users.read')
  list(@Query() query: ListUsersQueryDto): Promise<UserListResult> {
    return this.users.list(query);
  }

  /** POST /users — el alta devuelve la contraseña temporal una sola vez. */
  @Post()
  @RequirePermission('users.write')
  create(
    @Body() dto: CreateUserDto,
    @ActorId() actorId: string | null,
  ): Promise<CreateUserResponse> {
    return this.users.create(dto, actorId);
  }

  /** GET /users/:id */
  @Get(':id')
  @RequirePermission('users.read')
  findOne(@Param('id', new ParseUUIDPipe()) id: string): Promise<ManagedUserResponse> {
    return this.users.findOne(id);
  }

  /** PATCH /users/:id — nombre y roles. */
  @Patch(':id')
  @RequirePermission('users.write')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateUserDto,
    @ActorId() actorId: string | null,
  ): Promise<ManagedUserResponse> {
    return this.users.update(id, dto, actorId);
  }

  /** PATCH /users/:id/status — activar o desactivar la cuenta. */
  @Patch(':id/status')
  @RequirePermission('users.write')
  changeStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UserStatusDto,
    @ActorId() actorId: string | null,
  ): Promise<ManagedUserResponse> {
    return this.users.changeStatus(id, dto.status, actorId);
  }
}
