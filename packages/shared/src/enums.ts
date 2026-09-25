// Domain enums shared by API, mobile and web. Keep in sync with prisma/schema.prisma.
export const SPECIES = ['DOG', 'CAT', 'OTHER'] as const;
export type Species = (typeof SPECIES)[number];

export const SEX = ['MALE', 'FEMALE', 'UNKNOWN'] as const;
export type Sex = (typeof SEX)[number];

export const SIZE = ['SMALL', 'MEDIUM', 'LARGE'] as const;
export type Size = (typeof SIZE)[number];

export const COLORS = [
  'BLACK',
  'WHITE',
  'BROWN',
  'GREY',
  'GOLDEN',
  'CREAM',
  'ORANGE',
  'BRINDLE',
  'TRICOLOR',
  'SPOTTED',
] as const;
export type Color = (typeof COLORS)[number];

export const LOCALES = ['pt-PT', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'pt-PT';
