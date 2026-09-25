import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { type Species } from '@patudos/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { toBreedDto } from './animal.mapper.js';
import { BREEDS, MIXED_BREED_NAME_PT } from './breeds.data.js';
import { type BreedDto } from './dto/animal.dto.js';

@Injectable()
export class BreedsService implements OnModuleInit {
  private readonly logger = new Logger(BreedsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    await this.ensureSeeded();
  }

  /** Reference data: idempotent insert so dev, test and prod databases all have it. */
  async ensureSeeded(): Promise<void> {
    const { count } = await this.prisma.breed.createMany({
      data: BREEDS,
      skipDuplicates: true,
    });
    if (count > 0) this.logger.log(`inserted ${count} breeds`);
  }

  /** "Sem raça definida" first, then alphabetical (pt) by namePt. */
  async list(species?: Species): Promise<BreedDto[]> {
    const rows = await this.prisma.breed.findMany({
      where: species ? { species } : undefined,
    });
    const collator = new Intl.Collator('pt');
    rows.sort((a, b) => {
      const aMixed = a.namePt === MIXED_BREED_NAME_PT;
      const bMixed = b.namePt === MIXED_BREED_NAME_PT;
      if (aMixed !== bMixed) return aMixed ? -1 : 1;
      return (
        collator.compare(a.namePt, b.namePt) ||
        a.species.localeCompare(b.species)
      );
    });
    return rows.map(toBreedDto);
  }
}
