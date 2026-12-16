import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';

import { RequirePermission, SessionOnly } from '../auth/require-permission.decorator';
import { ActorId } from '../common/decorators/actor-id.decorator';
import {
  CertificatesService,
  type CertificateListResult,
  type CertificateResponse,
} from './certificates.service';
import {
  ChangeCertificateStatusDto,
  CreateCertificateDto,
  QueryCertificateDto,
  UpdateCertificateDto,
} from './dto/certificate.dto';

@Controller('certificates')
export class CertificatesController {
  constructor(private readonly certificates: CertificatesService) {}

  @Post()
  @RequirePermission('certificates.write')
  create(@Body() dto: CreateCertificateDto, @ActorId() actorId: string | null): Promise<CertificateResponse> {
    return this.certificates.create(dto, actorId);
  }

  @Get()
  @RequirePermission('certificates.read')
  list(@Query() query: QueryCertificateDto): Promise<CertificateListResult> {
    return this.certificates.list(query);
  }

  @Get(':id')
  @RequirePermission('certificates.read')
  findOne(@Param('id', new ParseUUIDPipe()) id: string): Promise<CertificateResponse> {
    return this.certificates.findOne(id);
  }

  /** El servicio decide por transición (permiso o, de momento, rol: ver CER-02). */
  @Patch(':id/status')
  @SessionOnly()
  changeStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ChangeCertificateStatusDto,
    @ActorId() actorId: string | null,
    @Req() req: { user?: { permissions?: unknown } },
  ): Promise<CertificateResponse> {
    const raw = req.user?.permissions;
    const permissions = Array.isArray(raw) ? raw.filter((p): p is string => typeof p === 'string') : undefined;
    return this.certificates.changeStatus(id, dto, actorId, permissions);
  }

  @Patch(':id')
  @RequirePermission('certificates.write')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateCertificateDto,
    @ActorId() actorId: string | null,
  ): Promise<CertificateResponse> {
    return this.certificates.update(id, dto, actorId);
  }
}
