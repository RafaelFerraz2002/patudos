import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../common/auth/index.js';
import { MediaService, photoNotFound } from './media.service.js';
import { PhotoDto } from './photo.mapper.js';

const PhotoId = () =>
  Param('id', new ParseUUIDPipe({ exceptionFactory: photoNotFound }));

@ApiTags('media')
@ApiBearerAuth()
@Controller('photos')
export class PhotosController {
  constructor(private readonly media: MediaService) {}

  @Get(':id')
  @ApiOkResponse({ type: PhotoDto, description: 'Owner only; 422 until READY' })
  get(@CurrentUser() user: AuthUser, @PhotoId() id: string) {
    return this.media.getPhoto(user.id, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({
    description: 'Owner only; removes the objects and every link to the photo',
  })
  async remove(@CurrentUser() user: AuthUser, @PhotoId() id: string) {
    await this.media.deletePhoto(user.id, id);
  }
}
