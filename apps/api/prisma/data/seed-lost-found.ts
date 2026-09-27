import {
  type Color,
  type Custody,
  type Sex,
  type Size,
  type Species,
} from '@patudos/shared';
import { SEED_USERS } from './seed-users.js';

/**
 * Phase 3 seed: alert zones, lost alerts, sightings, found reports and a chat conversation.
 * Coordinates are derived from the three town centres with metre-precise offsets so
 * distances (the ~1 km sighting trail, Miguel's found report vs. Bolinhas) are exact rather
 * than approximated by eyeballing degrees.
 */
export const PORTO = { lat: 41.1579, lng: -8.6291 };
export const LISBOA = { lat: 38.7223, lng: -9.1393 };
export const AMARANTE = { lat: 41.2707, lng: -8.0827 };

const EARTH_RADIUS_M = 6_371_000;

/** `base` shifted `dNorthM` metres north and `dEastM` metres east. */
export function offsetMeters(
  base: { lat: number; lng: number },
  dNorthM: number,
  dEastM: number,
): { lat: number; lng: number } {
  const dLat = (dNorthM / EARTH_RADIUS_M) * (180 / Math.PI);
  const dLng =
    (dEastM / (EARTH_RADIUS_M * Math.cos((base.lat * Math.PI) / 180))) *
    (180 / Math.PI);
  return { lat: base.lat + dLat, lng: base.lng + dLng };
}

// ---------- alert zones ----------

export const ALERT_ZONE_RADIUS_M = 5000;

export interface SeedZone {
  email: string;
  lat: number;
  lng: number;
  radiusM: number;
  enabled: boolean;
}

/** Every seed user gets a zone centred on their own city, so proximity pushes have someone
 * to reach in every town. */
export const SEED_ZONES: SeedZone[] = SEED_USERS.map((u) => ({
  email: u.email,
  lat: u.lat,
  lng: u.lng,
  radiusM: ALERT_ZONE_RADIUS_M,
  enabled: true,
}));

// ---------- lost alerts ----------

/** Ana's home is a bit south-west of the Bolinhas last-seen spot: a walk away, not on top of it. */
export const BOLINHAS_LAST_SEEN = offsetMeters(PORTO, 250, 400);

export interface SeedAlert {
  ownerEmail: string;
  animalName: string;
  lastSeenHoursAgo: number;
  lastSeenLocation: { lat: number; lng: number };
  description: string;
  rewardCents?: number;
  /** Set only for the one alert that is already resolved by the time the seed finishes. */
  foundDaysAgo?: number;
  reunionCaption?: string;
}

export const SEED_ALERTS: SeedAlert[] = [
  {
    ownerEmail: 'ana.silva@patudos.dev',
    animalName: 'Bolinhas',
    lastSeenHoursAgo: 6,
    lastSeenLocation: BOLINHAS_LAST_SEEN,
    description:
      'Fugiu do quintal durante a trovoada. Tem uma trela azul partida presa à coleira e é muito medroso com estranhos.',
    rewardCents: 5000,
  },
  {
    ownerEmail: 'joana.pereira@patudos.dev',
    animalName: 'Nina',
    lastSeenHoursAgo: 4 * 24,
    lastSeenLocation: offsetMeters(LISBOA, 300, -200),
    description: 'Fugiu perto do miradouro da Senhora do Monte, em Alfama.',
    foundDaysAgo: 3,
    reunionCaption:
      'Reencontrámo-la a dormir no jardim do vizinho! Obrigada a todos pela ajuda. 🐾',
  },
  {
    ownerEmail: 'carla.mendes@patudos.dev',
    animalName: 'Faísca',
    lastSeenHoursAgo: 30,
    lastSeenLocation: offsetMeters(AMARANTE, -300, 250),
    description: 'Visto pela última vez perto da ponte de São Gonçalo.',
  },
];

// ---------- sightings ----------

export interface SeedSighting {
  ownerEmail: string;
  animalName: string;
  /** null = anonymous (web). */
  reporterEmail: string | null;
  hoursAgo: number;
  location: { lat: number; lng: number };
  note: string;
}

/** 3 sightings by Rui + 1 anonymous, walking ~1 km away from the last-seen point over 6 h. */
const sighting1 = offsetMeters(BOLINHAS_LAST_SEEN, 200, 150);
const sighting2 = offsetMeters(sighting1, 250, 200);
const sighting3 = offsetMeters(sighting2, 250, 200);
const sightingAnon = offsetMeters(sighting2, 50, 80);

export const SEED_SIGHTINGS: SeedSighting[] = [
  {
    ownerEmail: 'ana.silva@patudos.dev',
    animalName: 'Bolinhas',
    reporterEmail: 'rui.costa@patudos.dev',
    hoursAgo: 5,
    location: sighting1,
    note: 'Vi um cão parecido a atravessar a Rua de Cedofeita, parecia assustado.',
  },
  {
    ownerEmail: 'ana.silva@patudos.dev',
    animalName: 'Bolinhas',
    reporterEmail: null,
    hoursAgo: 4,
    location: sightingAnon,
    note: 'Animal com coleira azul junto ao mercado.',
  },
  {
    ownerEmail: 'ana.silva@patudos.dev',
    animalName: 'Bolinhas',
    reporterEmail: 'rui.costa@patudos.dev',
    hoursAgo: 3,
    location: sighting2,
    note: 'Voltei a vê-lo, agora perto do jardim.',
  },
  {
    ownerEmail: 'ana.silva@patudos.dev',
    animalName: 'Bolinhas',
    reporterEmail: 'rui.costa@patudos.dev',
    hoursAgo: 1,
    location: sighting3,
    note: 'Já mais calmo. Deixei água e comida perto do parque.',
  },
];

// ---------- found reports ----------

export interface SeedFound {
  reporterEmail: string;
  species: Species;
  size: Size;
  colors: Color[];
  sex: Sex;
  custody: Custody;
  hoursAgo: number;
  location: { lat: number; lng: number };
  note: string;
}

export const SEED_FOUND: SeedFound[] = [
  {
    // Same species/size/colors/sex as Bolinhas, ~1 km from its last-seen point and well
    // inside the matching time window: this is the pair MatchingService must score above
    // MATCH_THRESHOLD.
    reporterEmail: 'miguel.santos@patudos.dev',
    species: 'DOG',
    size: 'MEDIUM',
    colors: ['BLACK', 'WHITE'],
    sex: 'MALE',
    custody: 'WITH_ME',
    hoursAgo: 1,
    location: offsetMeters(BOLINHAS_LAST_SEEN, 700, 700),
    note: 'Apareceu-me à porta de casa. Parece treinado e não tem coleira.',
  },
  {
    reporterEmail: 'pedro.alves@patudos.dev',
    species: 'CAT',
    size: 'SMALL',
    colors: ['GREY', 'WHITE'],
    sex: 'FEMALE',
    custody: 'SEEN_ON_STREET',
    hoursAgo: 5,
    location: offsetMeters(AMARANTE, 300, -200),
    note: 'Gata muito sociável perto do mercado municipal, deixou-se pegar ao colo.',
  },
];

// ---------- chat ----------

export interface SeedConversation {
  /** Not the alert owner: the one who opens the chat about someone else's alert. */
  starterEmail: string;
  ownerEmail: string;
  animalName: string;
  /** Minutes ago, oldest first. */
  messages: { by: string; minutesAgo: number; body: string }[];
}

export const SEED_CONVERSATIONS: SeedConversation[] = [
  {
    starterEmail: 'rui.costa@patudos.dev',
    ownerEmail: 'ana.silva@patudos.dev',
    animalName: 'Bolinhas',
    messages: [
      {
        by: 'rui.costa@patudos.dev',
        minutesAgo: 50,
        body: 'Olá Ana, acho que vi o Bolinhas perto do Parque da Cidade esta tarde.',
      },
      {
        by: 'ana.silva@patudos.dev',
        minutesAgo: 40,
        body: 'A sério?! Consegues dizer-me mais ou menos onde e a que horas?',
      },
      {
        by: 'rui.costa@patudos.dev',
        minutesAgo: 30,
        body: 'Foi há cerca de uma hora, perto da entrada pela Avenida da Boavista. Vou lá voltar para confirmar.',
      },
    ],
  },
];
