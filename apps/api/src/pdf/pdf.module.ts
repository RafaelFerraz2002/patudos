import { Module } from '@nestjs/common';
import { PosterService } from './poster.service.js';

/** PDF rendering (lost-animal poster; the collar tag PDF joins it in phase 4). */
@Module({
  providers: [PosterService],
  exports: [PosterService],
})
export class PdfModule {}
