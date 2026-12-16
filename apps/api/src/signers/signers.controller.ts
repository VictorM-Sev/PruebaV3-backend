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
  ListSignersQueryDto,
  SignerInputDto,
  SignerResponse,
  SignerStatusDto,
} from './dto/signer.dto';
import { SignerListResult, SignersService } from './signers.service';

@Controller('signers')
export class SignersController {
  constructor(private readonly signers: SignersService) {}

  /** GET /signers — con `status=ACTIVE` es la lista que usa la emisión. */
  @Get()
  @RequirePermission('signers.read')
  list(@Query() query: ListSignersQueryDto): Promise<SignerListResult> {
    return this.signers.list(query);
  }

  /** POST /signers */
  @Post()
  @RequirePermission('signers.write')
  create(
    @Body() dto: SignerInputDto,
    @ActorId() actorId: string | null,
  ): Promise<SignerResponse> {
    return this.signers.create(dto, actorId);
  }

  /** GET /signers/:id */
  @Get(':id')
  @RequirePermission('signers.read')
  findOne(@Param('id', new ParseUUIDPipe()) id: string): Promise<SignerResponse> {
    return this.signers.findOne(id);
  }

  /** PATCH /signers/:id */
  @Patch(':id')
  @RequirePermission('signers.write')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SignerInputDto,
    @ActorId() actorId: string | null,
  ): Promise<SignerResponse> {
    return this.signers.update(id, dto, actorId);
  }

  /** PATCH /signers/:id/status */
  @Patch(':id/status')
  @RequirePermission('signers.write')
  changeStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SignerStatusDto,
    @ActorId() actorId: string | null,
  ): Promise<SignerResponse> {
    return this.signers.changeStatus(id, dto.status, actorId);
  }
}
