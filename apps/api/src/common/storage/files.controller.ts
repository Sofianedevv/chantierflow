import { Controller, Get, Put, Req, Res } from '@nestjs/common';
import { MAX_PHOTO_BYTES } from '@chantierflow/shared';
import { receiveSignedUpload, serveSignedUrl, StorageDisk } from '@nestjs/storage';
import type { Request, Response } from 'express';
import { Public } from '../../auth/auth.decorators.js';

/** URLs signées du disque local (dev). Avec S3/R2 les URLs pointent sur le bucket et ces routes répondent 404. */
@Controller('files')
@Public() // L'autorisation est la signature de l'URL, émise par une route authentifiée.
export class FilesController {
  constructor(private readonly disk: StorageDisk) {}

  @Get()
  download(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return serveSignedUrl(this.disk, { req, res });
  }

  @Put()
  async upload(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await receiveSignedUpload(this.disk, { req, res, maxSize: MAX_PHOTO_BYTES });
  }
}
