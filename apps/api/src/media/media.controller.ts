import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';

import { AUDIT_ACTIONS } from '../audit/audit.service';
import { RequirePermission } from '../auth/require-permission.decorator';
import { Audited } from '../audit/audited.interceptor';
import {
  ListMediaQueryDto,
  MediaResponse,
  UploadMediaDto,
  UploadedImage,
} from './dto/media.dto';
import { MAX_MEDIA_BYTES, MediaListResult, MediaService } from './media.service';

@Controller('media')
export class MediaController {
  constructor(private readonly media: MediaService) {}

  /** GET /media */
  @Get()
  @RequirePermission('media.read')
  list(@Query() query: ListMediaQueryDto): Promise<MediaListResult> {
    return this.media.list(query);
  }

  /**
   * POST /media — multipart con «file» y «usage».
   * Multer guarda el archivo en memoria y corta en 5 MB, así que nunca pasa
   * por el disco de la aplicación.
   */
  @Post()
  @RequirePermission('media.write')
  @Audited(AUDIT_ACTIONS.mediaUploaded, 'Media')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_MEDIA_BYTES, files: 1 } }))
  upload(
    @UploadedFile() file: UploadedImage | undefined,
    @Body() dto: UploadMediaDto,
  ): Promise<MediaResponse> {
    return this.media.upload(file, dto.usage);
  }

  /** GET /media/:id — incluye un enlace de descarga firmado y temporal. */
  @Get(':id')
  @RequirePermission('media.read')
  findOne(@Param('id', new ParseUUIDPipe()) id: string): Promise<MediaResponse> {
    return this.media.findOne(id);
  }

  /** DELETE /media/:id — 409 MEDIA_IN_USE si alguna plantilla o firmante lo usa. */
  @Delete(':id')
  @RequirePermission('media.write')
  @Audited(AUDIT_ACTIONS.mediaDeleted, 'Media')
  @HttpCode(204)
  remove(@Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    return this.media.remove(id);
  }
}
