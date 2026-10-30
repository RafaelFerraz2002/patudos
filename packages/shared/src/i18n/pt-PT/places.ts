// Owned by the found-animal guidance ("Leva-o a um veterinário"): app card and web pages.
export const places = {
  kind: {
    VET: 'Veterinário',
    SHELTER: 'Abrigo',
    KENNEL: 'Canil municipal',
  },
  guidance: {
    title: 'Leva-o a um veterinário para ler o microchip',
    why: 'Cães, gatos e furões têm microchip obrigatório em Portugal. Um veterinário ou o canil municipal lê-o em poucos segundos e contacta o dono através do SIAC.',
    whySeenOnStreet:
      'Se o conseguires recolher em segurança, um veterinário ou o canil municipal lê-lhe o microchip em poucos segundos e contacta o dono através do SIAC. Cães, gatos e furões têm microchip obrigatório em Portugal.',
    callFirst: 'Liga antes de ires para confirmar que estão abertos e que leem o microchip.',
    listTitle: 'Locais mais próximos',
    listTitleLastSeen: 'Mais perto do último local onde foi visto',
    listTitleNearYou: 'Mais perto de ti',
    listTitleSentPoint: 'Mais perto do local que indicaste',
    showMore: 'Ver mais locais ({{count}})',
    loading: 'A procurar locais por perto…',
    offline: 'Sem rede. A lista de locais aparece quando voltares a ter ligação.',
    error: 'Não foi possível carregar os locais.',
    retry: 'Tentar outra vez',
    empty:
      'Não encontrámos veterinários nem abrigos até {{km}} km. O centro de recolha oficial (canil municipal) da câmara ou a junta de freguesia também te podem ajudar.',
    findNearMe: 'Ver veterinários perto de mim',
    locating: 'A obter a tua localização…',
    locationDenied:
      'Não conseguimos saber onde estás. Verifica a permissão de localização do browser.',
    call: 'Ligar',
    callA11y: 'Ligar para {{name}}',
    directions: 'Direções',
    directionsA11y: 'Direções para {{name}}',
    openOrgA11y: 'Abrir o perfil de {{name}}',
    openOrgHint: 'Abre o perfil da organização',
    distance: '{{km}} km',
  },
  hours: {
    days: {
      Mo: 'Seg',
      Tu: 'Ter',
      We: 'Qua',
      Th: 'Qui',
      Fr: 'Sex',
      Sa: 'Sáb',
      Su: 'Dom',
      PH: 'Feriados',
    },
    open24h: 'Aberto 24 horas',
    allDay: '24 horas',
    closed: 'fechado',
  },
  attribution: '© contribuidores do OpenStreetMap',
} as const;
