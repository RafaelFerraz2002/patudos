import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/auth/index.js';
import { BreedsService } from './breeds.service.js';
import { BreedDto, ListBreedsQueryDto } from './dto/animal.dto.js';

@ApiTags('animals')
@Public()
@Controller('breeds')
export class BreedsController {
  constructor(private readonly breeds: BreedsService) {}

  @Get()
  @ApiOkResponse({
    type: [BreedDto],
    description: '"Sem raça definida" first, then alphabetical by namePt',
  })
  list(@Query() query: ListBreedsQueryDto) {
    return this.breeds.list(query.species);
  }
}
