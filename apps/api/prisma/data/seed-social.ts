/** Phase 2 seed: who follows whom, and posts (with approximate city locations) + likes + comments. */

export interface SeedPost {
  /** owner email + animal name(s) tagged */
  author: string;
  animals: string[];
  caption: string;
  visibility?: 'PUBLIC' | 'FOLLOWERS';
  /** approximate spot (already "public"); null = no location */
  at: { lat: number; lng: number } | null;
  /** hours ago */
  ago: number;
  likes: string[]; // emails
  comments: { by: string; body: string }[];
}

export const SEED_FOLLOWS: {
  follower: string;
  owner: string;
  animal: string;
}[] = [
  {
    follower: 'rui.costa@patudos.dev',
    owner: 'ana.silva@patudos.dev',
    animal: 'Bolinhas',
  },
  {
    follower: 'rui.costa@patudos.dev',
    owner: 'ana.silva@patudos.dev',
    animal: 'Mia',
  },
  {
    follower: 'ana.silva@patudos.dev',
    owner: 'rui.costa@patudos.dev',
    animal: 'Thor',
  },
  {
    follower: 'joana.pereira@patudos.dev',
    owner: 'ana.silva@patudos.dev',
    animal: 'Bolinhas',
  },
  {
    follower: 'miguel.santos@patudos.dev',
    owner: 'joana.pereira@patudos.dev',
    animal: 'Nina',
  },
  {
    follower: 'miguel.santos@patudos.dev',
    owner: 'joana.pereira@patudos.dev',
    animal: 'Simba',
  },
  {
    follower: 'joana.pereira@patudos.dev',
    owner: 'miguel.santos@patudos.dev',
    animal: 'Pipoca',
  },
  {
    follower: 'pedro.alves@patudos.dev',
    owner: 'carla.mendes@patudos.dev',
    animal: 'Faísca',
  },
  {
    follower: 'carla.mendes@patudos.dev',
    owner: 'pedro.alves@patudos.dev',
    animal: 'Luna',
  },
  {
    follower: 'ana.silva@patudos.dev',
    owner: 'carla.mendes@patudos.dev',
    animal: 'Faísca',
  },
];

const PORTO = { lat: 41.1579, lng: -8.6291 };
const LISBOA = { lat: 38.7223, lng: -9.1393 };
const AMARANTE = { lat: 41.2707, lng: -8.0827 };

export const SEED_POSTS: SeedPost[] = [
  {
    author: 'ana.silva@patudos.dev',
    animals: ['Bolinhas'],
    caption:
      'Primeiro banho de mar do ano em Matosinhos. Não queria sair da água! 🌊',
    at: { lat: 41.1717, lng: -8.6907 },
    ago: 3,
    likes: ['rui.costa@patudos.dev', 'joana.pereira@patudos.dev'],
    comments: [
      {
        by: 'rui.costa@patudos.dev',
        body: 'O Thor também adora a praia, temos de combinar!',
      },
      { by: 'joana.pereira@patudos.dev', body: 'Que fofo 😍' },
    ],
  },
  {
    author: 'ana.silva@patudos.dev',
    animals: ['Mia', 'Bolinhas'],
    caption: 'Os dois a fazer as pazes depois de uma manhã complicada.',
    at: PORTO,
    ago: 30,
    likes: ['rui.costa@patudos.dev'],
    comments: [],
  },
  {
    author: 'rui.costa@patudos.dev',
    animals: ['Thor'],
    caption: 'Passeio ao fim da tarde no Parque da Cidade.',
    at: { lat: 41.1686, lng: -8.6772 },
    ago: 8,
    likes: ['ana.silva@patudos.dev'],
    comments: [
      { by: 'ana.silva@patudos.dev', body: 'Que porte! Quantos anos tem?' },
    ],
  },
  {
    author: 'rui.costa@patudos.dev',
    animals: ['Thor'],
    caption: 'Só para quem nos segue: o Thor vai fazer 6 anos no sábado 🎂',
    visibility: 'FOLLOWERS',
    at: null,
    ago: 12,
    likes: [],
    comments: [],
  },
  {
    author: 'joana.pereira@patudos.dev',
    animals: ['Nina'],
    caption:
      'A Nina descobriu o miradouro da Senhora do Monte e agora quer ir todos os dias.',
    at: { lat: 38.7189, lng: -9.1326 },
    ago: 5,
    likes: ['miguel.santos@patudos.dev', 'ana.silva@patudos.dev'],
    comments: [
      { by: 'miguel.santos@patudos.dev', body: 'A Pipoca manda beijinhos!' },
    ],
  },
  {
    author: 'joana.pereira@patudos.dev',
    animals: ['Simba'],
    caption: 'Sesta de domingo. Não incomodar.',
    at: LISBOA,
    ago: 50,
    likes: ['miguel.santos@patudos.dev'],
    comments: [],
  },
  {
    author: 'miguel.santos@patudos.dev',
    animals: ['Pipoca'],
    caption:
      'Primeira aula de obediência em Alvalade. Passou com distinção (e muitas bolachas).',
    at: { lat: 38.7536, lng: -9.1447 },
    ago: 20,
    likes: ['joana.pereira@patudos.dev'],
    comments: [{ by: 'joana.pereira@patudos.dev', body: 'Campeã! 🏆' }],
  },
  {
    author: 'carla.mendes@patudos.dev',
    animals: ['Faísca'],
    caption: 'Manhã de nevoeiro na serra. O Faísca no seu elemento.',
    at: AMARANTE,
    ago: 6,
    likes: ['pedro.alves@patudos.dev', 'ana.silva@patudos.dev'],
    comments: [
      {
        by: 'pedro.alves@patudos.dev',
        body: 'Cão da Serra da Estrela é outra coisa.',
      },
    ],
  },
  {
    author: 'pedro.alves@patudos.dev',
    animals: ['Luna', 'Rafeiro'],
    caption: 'Ela manda, ele obedece. A ordem natural das coisas cá em casa.',
    at: { lat: 41.2745, lng: -8.0779 },
    ago: 15,
    likes: ['carla.mendes@patudos.dev'],
    comments: [],
  },
];
