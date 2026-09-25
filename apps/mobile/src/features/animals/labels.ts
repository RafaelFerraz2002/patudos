import { type Breed } from '@patudos/shared';

/** Breed name in the UI language (pt-PT → namePt, anything else → nameEn). */
export function breedName(breed: Breed, language: string): string {
  return language.toLowerCase().startsWith('pt') ? breed.namePt : breed.nameEn;
}
