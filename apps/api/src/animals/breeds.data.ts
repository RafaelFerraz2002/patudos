import { type Species } from '../generated/prisma/enums.js';

export interface BreedSeed {
  species: Species;
  namePt: string;
  nameEn: string;
}

/** Every species has this entry; it is listed first in the API. */
export const MIXED_BREED_NAME_PT = 'Sem raça definida';
export const MIXED_BREED_NAME_EN = 'Mixed breed';

const dogs: [string, string][] = [
  // Portuguese breeds
  ['Cão de Água Português', 'Portuguese Water Dog'],
  ['Cão da Serra da Estrela', 'Estrela Mountain Dog'],
  ['Rafeiro do Alentejo', 'Rafeiro do Alentejo'],
  ['Podengo Português', 'Portuguese Podengo'],
  ['Cão de Castro Laboreiro', 'Castro Laboreiro Dog'],
  ['Cão de Gado Transmontano', 'Transmontano Mastiff'],
  ['Barbado da Terceira', 'Terceira Barbado'],
  ['Perdigueiro Português', 'Portuguese Pointer'],
  ['Cão Fila de São Miguel', 'Saint Miguel Cattle Dog'],
  ['Cão da Serra de Aires', 'Portuguese Sheepdog'],
  // Common in Portugal
  ['Labrador Retriever', 'Labrador Retriever'],
  ['Golden Retriever', 'Golden Retriever'],
  ['Pastor Alemão', 'German Shepherd'],
  ['Bulldog Francês', 'French Bulldog'],
  ['Bulldog Inglês', 'English Bulldog'],
  ['Yorkshire Terrier', 'Yorkshire Terrier'],
  ['Caniche', 'Poodle'],
  ['Beagle', 'Beagle'],
  ['Boxer', 'Boxer'],
  ['Chihuahua', 'Chihuahua'],
  ['Cocker Spaniel', 'Cocker Spaniel'],
  ['Dachshund (Teckel)', 'Dachshund'],
  ['Husky Siberiano', 'Siberian Husky'],
  ['Jack Russell Terrier', 'Jack Russell Terrier'],
  ['Pinscher', 'Miniature Pinscher'],
  ['Pitbull', 'American Pit Bull Terrier'],
  ['Pug (Carlino)', 'Pug'],
  ['Rottweiler', 'Rottweiler'],
  ['Shih Tzu', 'Shih Tzu'],
  ['Border Collie', 'Border Collie'],
  ['Pastor Belga', 'Belgian Shepherd'],
  ['Cavalier King Charles Spaniel', 'Cavalier King Charles Spaniel'],
  ['Maltês', 'Maltese'],
  ['Bichon Frisé', 'Bichon Frise'],
  ['Doberman', 'Dobermann'],
  ['Dogue Alemão', 'Great Dane'],
  ['São Bernardo', 'Saint Bernard'],
  ['Galgo', 'Greyhound'],
  ['Whippet', 'Whippet'],
  ['Weimaraner', 'Weimaraner'],
  ['Setter Irlandês', 'Irish Setter'],
  ['Pointer', 'English Pointer'],
  ['Braco Alemão', 'German Shorthaired Pointer'],
  ['Bull Terrier', 'Bull Terrier'],
  ['Staffordshire Bull Terrier', 'Staffordshire Bull Terrier'],
  ['American Bully', 'American Bully'],
  ['Pastor Australiano', 'Australian Shepherd'],
  ['Samoiedo', 'Samoyed'],
  ['Akita', 'Akita'],
  ['Shiba Inu', 'Shiba Inu'],
  ['Spitz Alemão', 'German Spitz'],
  ['Pomerânia', 'Pomeranian'],
  ['Schnauzer', 'Schnauzer'],
  ['West Highland White Terrier', 'West Highland White Terrier'],
  ['Basset Hound', 'Basset Hound'],
  ['Bloodhound', 'Bloodhound'],
  ['Chow Chow', 'Chow Chow'],
  ['Dálmata', 'Dalmatian'],
  ['Terra Nova', 'Newfoundland'],
  ['Leão da Rodésia', 'Rhodesian Ridgeback'],
  ['Boiadeiro de Berna', 'Bernese Mountain Dog'],
  ['Cane Corso', 'Cane Corso'],
  ['Pastor de Shetland', 'Shetland Sheepdog'],
  ['Fox Terrier', 'Fox Terrier'],
  ['Basenji', 'Basenji'],
];

const cats: [string, string][] = [
  ['Europeu Comum', 'European Shorthair'],
  ['Persa', 'Persian'],
  ['Siamês', 'Siamese'],
  ['Maine Coon', 'Maine Coon'],
  ['Ragdoll', 'Ragdoll'],
  ['British Shorthair', 'British Shorthair'],
  ['Bengal', 'Bengal'],
  ['Sphynx', 'Sphynx'],
  ['Abissínio', 'Abyssinian'],
  ['Azul da Rússia', 'Russian Blue'],
  ['Norueguês da Floresta', 'Norwegian Forest Cat'],
  ['Siberiano', 'Siberian'],
  ['Birmanês', 'Burmese'],
  ['Sagrado da Birmânia', 'Birman'],
  ['Scottish Fold', 'Scottish Fold'],
  ['Devon Rex', 'Devon Rex'],
  ['Cornish Rex', 'Cornish Rex'],
  ['Exótico', 'Exotic Shorthair'],
  ['Chartreux', 'Chartreux'],
  ['Oriental', 'Oriental Shorthair'],
  ['Balinês', 'Balinese'],
  ['Burmilla', 'Burmilla'],
  ['Bombaim', 'Bombay'],
  ['Savannah', 'Savannah'],
  ['Angorá Turco', 'Turkish Angora'],
  ['Somali', 'Somali'],
  ['Manx', 'Manx'],
  ['Tonquinês', 'Tonkinese'],
  ['Himalaio', 'Himalayan'],
  ['American Shorthair', 'American Shorthair'],
  ['Munchkin', 'Munchkin'],
  ['Van Turco', 'Turkish Van'],
];

function withMixed(species: Species, list: [string, string][]): BreedSeed[] {
  return [
    { species, namePt: MIXED_BREED_NAME_PT, nameEn: MIXED_BREED_NAME_EN },
    ...list.map(([namePt, nameEn]) => ({ species, namePt, nameEn })),
  ];
}

/** Reference data; inserted idempotently (`skipDuplicates`) on API start and by the seed. */
export const BREEDS: BreedSeed[] = [
  ...withMixed('DOG', dogs),
  ...withMixed('CAT', cats),
  ...withMixed('OTHER', []),
];
