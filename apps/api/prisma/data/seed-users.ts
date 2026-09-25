import { type Color, type Sex, type Size, type Species } from '@patudos/shared';

/**
 * Realistic development data. Coordinates are approximate town centres and are used from
 * Phase 3 onwards (alert zones, alerts). Every account's password is `patudos123`.
 */
export const SEED_PASSWORD = 'patudos123';

export interface SeedAnimal {
  name: string;
  species: Species;
  breed: string | null; // namePt, null = "Sem raça definida"
  sex: Sex;
  size: Size;
  colors: Color[];
  birthDate?: string;
  birthPrecision?: 'DAY' | 'MONTH' | 'YEAR';
  distinctiveMarks?: string;
  neutered?: boolean;
  microchip?: string;
  /** Dominant photo colours used to draw the placeholder pictures. */
  palette: [string, string];
  photos: number;
}

export interface SeedUser {
  email: string;
  displayName: string;
  phone?: string;
  role?: 'ADMIN';
  city: 'Porto' | 'Lisboa' | 'Amarante';
  lat: number;
  lng: number;
  animals: SeedAnimal[];
}

export const SEED_USERS: SeedUser[] = [
  {
    email: 'ana.silva@patudos.dev',
    displayName: 'Ana Silva',
    phone: '+351912000001',
    role: 'ADMIN',
    city: 'Porto',
    lat: 41.1579,
    lng: -8.6291,
    animals: [
      {
        name: 'Bolinhas',
        species: 'DOG',
        breed: 'Cão de Água Português',
        sex: 'MALE',
        size: 'MEDIUM',
        colors: ['BLACK', 'WHITE'],
        birthDate: '2021-05-01',
        birthPrecision: 'MONTH',
        distinctiveMarks: 'Mancha branca no peito em forma de coração',
        neutered: true,
        microchip: '620098100012345',
        palette: ['#1f1f1f', '#f4f4f4'],
        photos: 3,
      },
      {
        name: 'Mia',
        species: 'CAT',
        breed: 'Europeu Comum',
        sex: 'FEMALE',
        size: 'SMALL',
        colors: ['GREY', 'WHITE'],
        birthDate: '2019-01-01',
        birthPrecision: 'YEAR',
        neutered: true,
        palette: ['#8a8f98', '#e9ecef'],
        photos: 2,
      },
    ],
  },
  {
    email: 'rui.costa@patudos.dev',
    displayName: 'Rui Costa',
    phone: '+351912000002',
    city: 'Porto',
    lat: 41.1496,
    lng: -8.611,
    animals: [
      {
        name: 'Thor',
        species: 'DOG',
        breed: 'Pastor Alemão',
        sex: 'MALE',
        size: 'LARGE',
        colors: ['BLACK', 'BROWN'],
        birthDate: '2020-09-15',
        birthPrecision: 'DAY',
        distinctiveMarks: 'Orelha esquerda ligeiramente caída',
        neutered: false,
        microchip: '620098100022345',
        palette: ['#2b2118', '#a0522d'],
        photos: 2,
      },
    ],
  },
  {
    email: 'joana.pereira@patudos.dev',
    displayName: 'Joana Pereira',
    city: 'Lisboa',
    lat: 38.7223,
    lng: -9.1393,
    animals: [
      {
        name: 'Nina',
        species: 'DOG',
        breed: null,
        sex: 'FEMALE',
        size: 'SMALL',
        colors: ['CREAM'],
        birthDate: '2022-03-01',
        birthPrecision: 'MONTH',
        distinctiveMarks: 'Coleira vermelha com guizo',
        neutered: true,
        palette: ['#f1dcc3', '#c2410c'],
        photos: 3,
      },
      {
        name: 'Simba',
        species: 'CAT',
        breed: 'Maine Coon',
        sex: 'MALE',
        size: 'LARGE',
        colors: ['ORANGE', 'WHITE'],
        birthDate: '2018-01-01',
        birthPrecision: 'YEAR',
        neutered: true,
        microchip: '620098100032345',
        palette: ['#e07a2f', '#fff3e0'],
        photos: 2,
      },
    ],
  },
  {
    email: 'miguel.santos@patudos.dev',
    displayName: 'Miguel Santos',
    phone: '+351912000004',
    city: 'Lisboa',
    lat: 38.7369,
    lng: -9.1427,
    animals: [
      {
        name: 'Pipoca',
        species: 'DOG',
        breed: 'Podengo Português',
        sex: 'FEMALE',
        size: 'MEDIUM',
        colors: ['GOLDEN', 'WHITE'],
        birthDate: '2023-06-01',
        birthPrecision: 'MONTH',
        neutered: false,
        palette: ['#d4a017', '#fdf6e3'],
        photos: 2,
      },
      {
        name: 'Kiko',
        species: 'OTHER',
        breed: null,
        sex: 'UNKNOWN',
        size: 'SMALL',
        colors: ['GREY'],
        distinctiveMarks: 'Coelho anão, orelhas caídas',
        palette: ['#9aa0a6', '#dfe3e6'],
        photos: 1,
      },
    ],
  },
  {
    email: 'carla.mendes@patudos.dev',
    displayName: 'Carla Mendes',
    city: 'Amarante',
    lat: 41.2707,
    lng: -8.0827,
    animals: [
      {
        name: 'Faísca',
        species: 'DOG',
        breed: 'Cão da Serra da Estrela',
        sex: 'MALE',
        size: 'LARGE',
        colors: ['GOLDEN', 'BLACK'],
        birthDate: '2019-11-01',
        birthPrecision: 'MONTH',
        distinctiveMarks: 'Cicatriz pequena na pata dianteira direita',
        neutered: false,
        microchip: '620098100052345',
        palette: ['#b8860b', '#1f1f1f'],
        photos: 3,
      },
    ],
  },
  {
    email: 'pedro.alves@patudos.dev',
    displayName: 'Pedro Alves',
    phone: '+351912000006',
    city: 'Amarante',
    lat: 41.2745,
    lng: -8.0779,
    animals: [
      {
        name: 'Luna',
        species: 'CAT',
        breed: 'Siamês',
        sex: 'FEMALE',
        size: 'SMALL',
        colors: ['CREAM', 'BROWN'],
        birthDate: '2021-01-01',
        birthPrecision: 'YEAR',
        neutered: true,
        palette: ['#efe2d0', '#4b3621'],
        photos: 2,
      },
      {
        name: 'Rafeiro',
        species: 'DOG',
        breed: 'Rafeiro do Alentejo',
        sex: 'MALE',
        size: 'LARGE',
        colors: ['BRINDLE'],
        birthDate: '2017-01-01',
        birthPrecision: 'YEAR',
        neutered: true,
        palette: ['#6b4f3a', '#c9a27e'],
        photos: 2,
      },
    ],
  },
];
