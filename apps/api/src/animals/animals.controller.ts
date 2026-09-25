import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  type AuthUser,
  CurrentUser,
  OptionalUser,
  Public,
} from '../common/auth/index.js';
import { AnimalsService } from './animals.service.js';
import {
  CreateAnimalDto,
  OwnerAnimalDto,
  PublicAnimalDto,
  SetAnimalPhotosDto,
  UpdateAnimalDto,
} from './dto/animal.dto.js';

@ApiTags('animals')
@ApiBearerAuth()
@Controller('animals')
export class AnimalsController {
  constructor(private readonly animals: AnimalsService) {}

  @Post()
  @ApiCreatedResponse({ type: OwnerAnimalDto })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateAnimalDto) {
    return this.animals.create(user.id, dto);
  }

  @Get(':id')
  @Public()
  @ApiOkResponse({
    type: PublicAnimalDto,
    description:
      'The owner receives the OwnerAnimal shape (microchip, qrToken); everyone else the public one',
  })
  get(@Param('id') id: string, @OptionalUser() viewer: AuthUser | null) {
    return this.animals.getForViewer(id, viewer?.id ?? null);
  }

  @Patch(':id')
  @ApiOkResponse({ type: OwnerAnimalDto })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateAnimalDto,
  ) {
    return this.animals.update(user.id, id, dto);
  }

  @Put(':id/photos')
  @ApiOkResponse({ type: OwnerAnimalDto })
  setPhotos(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: SetAnimalPhotosDto,
  ) {
    return this.animals.setPhotos(user.id, id, dto.photoIds);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.animals.remove(user.id, id);
  }
}
