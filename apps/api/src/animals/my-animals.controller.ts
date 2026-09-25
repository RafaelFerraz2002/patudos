import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type AuthUser, CurrentUser } from '../common/auth/index.js';
import { AnimalsService } from './animals.service.js';
import { OwnerAnimalDto } from './dto/animal.dto.js';

@ApiTags('animals')
@ApiBearerAuth()
@Controller('me/animals')
export class MyAnimalsController {
  constructor(private readonly animals: AnimalsService) {}

  @Get()
  @ApiOkResponse({ type: [OwnerAnimalDto], description: 'Newest first' })
  list(@CurrentUser() user: AuthUser) {
    return this.animals.listMine(user.id);
  }
}
