import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../common/auth/index.js';
import { UploadsThrottle } from '../common/throttle.js';
import { CreateUploadDto, CreateUploadResponseDto } from './dto/upload.dto.js';
import { MediaService, photoNotFound } from './media.service.js';
import { PhotoDto } from './photo.mapper.js';

@ApiTags('media')
@ApiBearerAuth()
@Controller('uploads')
export class UploadsController {
  constructor(private readonly media: MediaService) {}

  @Post()
  @UploadsThrottle()
  @ApiCreatedResponse({
    type: CreateUploadResponseDto,
    description:
      'Presigned PUT URL (5 min) for the private incoming bucket; call complete afterwards',
  })
  createUpload(@CurrentUser() user: AuthUser, @Body() dto: CreateUploadDto) {
    return this.media.createUpload(user.id, dto.contentType);
  }

  @Post(':photoId/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({
    type: PhotoDto,
    description:
      'Processes the uploaded original (EXIF/GPS stripped, WebP variants). Idempotent.',
  })
  complete(
    @CurrentUser() user: AuthUser,
    @Param('photoId', new ParseUUIDPipe({ exceptionFactory: photoNotFound }))
    photoId: string,
  ) {
    return this.media.completeUpload(user.id, photoId);
  }
}
