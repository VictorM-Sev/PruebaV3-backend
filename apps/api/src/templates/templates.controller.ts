import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';

import { AUDIT_ACTIONS } from '../audit/audit.service';
import { RequirePermission } from '../auth/require-permission.decorator';
import { Audited } from '../audit/audited.interceptor';
import {
  ListTemplatesQueryDto,
  TemplateInputDto,
  TemplatePreviewResponse,
  TemplateResponse,
  TemplateStatusDto,
} from './dto/template.dto';
import { TemplateListResult, TemplatesService } from './templates.service';

@Controller('templates')
export class TemplatesController {
  constructor(private readonly templates: TemplatesService) {}

  /** GET /templates */
  @Get()
  @RequirePermission('templates.read')
  list(@Query() query: ListTemplatesQueryDto): Promise<TemplateListResult> {
    return this.templates.list(query);
  }

  /** POST /templates */
  @Post()
  @RequirePermission('templates.write')
  @Audited(AUDIT_ACTIONS.templateCreated, 'CertificateTemplate')
  create(@Body() dto: TemplateInputDto): Promise<TemplateResponse> {
    return this.templates.create(dto);
  }

  /** GET /templates/:id/preview */
  @Get(':id/preview')
  @RequirePermission('templates.read')
  preview(@Param('id', new ParseUUIDPipe()) id: string): Promise<TemplatePreviewResponse> {
    return this.templates.preview(id);
  }

  /** GET /templates/:id */
  @Get(':id')
  @RequirePermission('templates.read')
  findOne(@Param('id', new ParseUUIDPipe()) id: string): Promise<TemplateResponse> {
    return this.templates.findOne(id);
  }

  /** PATCH /templates/:id */
  @Patch(':id')
  @RequirePermission('templates.write')
  @Audited(AUDIT_ACTIONS.templateUpdated, 'CertificateTemplate')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: TemplateInputDto,
  ): Promise<TemplateResponse> {
    return this.templates.update(id, dto);
  }

  /** DELETE /templates/:id */
  @Delete(':id')
  @RequirePermission('templates.write')
  @Audited(AUDIT_ACTIONS.templateDeleted, 'CertificateTemplate')
  @HttpCode(204)
  remove(@Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    return this.templates.remove(id);
  }

  /** PATCH /templates/:id/status */
  @Patch(':id/status')
  @RequirePermission('templates.write')
  @Audited(AUDIT_ACTIONS.templateStatusChanged, 'CertificateTemplate')
  changeStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: TemplateStatusDto,
  ): Promise<TemplateResponse> {
    return this.templates.changeStatus(id, dto.status);
  }

  /** POST /templates/:id/duplicate */
  @Post(':id/duplicate')
  @RequirePermission('templates.write')
  @Audited(AUDIT_ACTIONS.templateDuplicated, 'CertificateTemplate')
  duplicate(@Param('id', new ParseUUIDPipe()) id: string): Promise<TemplateResponse> {
    return this.templates.duplicate(id);
  }
}
