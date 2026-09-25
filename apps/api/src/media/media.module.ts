import { Module } from '@nestjs/common';
import { MediaService } from './media.service.js';
import { PhotosController } from './photos.controller.js';
import { UploadsController } from './uploads.controller.js';

/** Uploads + image processing (presigned PUT → sharp → public variants). */
@Module({
  controllers: [UploadsController, PhotosController],
  providers: [MediaService],
  exports: [MediaService],
})
export class MediaModule {}
