/**
 * Breed reference data for the seed. The canonical list lives inside `src` so the
 * Nest build (rootDir = src) can bundle it; the API inserts it on start as well.
 */
export {
  BREEDS,
  type BreedSeed,
  MIXED_BREED_NAME_EN,
  MIXED_BREED_NAME_PT,
} from '../../src/animals/breeds.data.js';
