// Owned by the notifications feature (in-app list, push and alert zone).
export const notifications = {
  title: 'Notificações',
  empty: 'Sem notificações',
  emptyBody: 'Avisamos-te aqui de alertas perto de ti, avistamentos, correspondências e mensagens.',
  markAllRead: 'Marcar todas como lidas',
  unread_one: '{{count}} por ler',
  unread_other: '{{count}} por ler',
  types: {
    ALERT_NEARBY: '{{animalName}} desapareceu a {{distanceKm}} km de ti',
    FOUND_NEARBY: 'Um {{species}} foi encontrado a {{distanceKm}} km de ti',
    SIGHTING: 'Alguém viu {{animalName}}',
    HAVE_IT: 'Alguém diz ter {{animalName}}',
    MATCH: 'Possível correspondência para {{animalName}} ({{score}}%)',
    MESSAGE: '{{fromName}}: {{preview}}',
  },
  pushTitle: {
    ALERT_NEARBY: 'Animal desaparecido perto de ti',
    FOUND_NEARBY: 'Animal encontrado perto de ti',
    SIGHTING: 'Novo avistamento',
    HAVE_IT: 'Alguém tem o teu animal',
    MATCH: 'Possível correspondência',
    MESSAGE: 'Nova mensagem',
  },
} as const;

export const zone = {
  title: 'Zona de alertas',
  body: 'Recebe um aviso quando um animal desaparecer ou for encontrado perto de ti.',
  enable: 'Ativar alertas',
  disable: 'Desativar alertas',
  radius: 'Raio',
  radiusValue: '{{km}} km',
  locate: 'Usar a minha localização',
  save: 'Guardar zona',
  saved: 'Zona guardada.',
  pushExplain:
    'Para te avisarmos mesmo com a app fechada, o Patudos precisa de autorização para enviar notificações.',
  pushAllow: 'Permitir notificações',
  pushDenied: 'Sem notificações, só vês os alertas quando abrires a app.',
  pushBlocked: 'As notificações estão desativadas. Podes ativá-las nas definições do telemóvel.',
  openSettings: 'Abrir definições',
  notSet: 'Ainda não definiste a tua zona.',
  setHint: 'Escolhe um ponto perto de casa e o raio em que queres ser avisado.',
  privacyNote: 'Guardamos um ponto deslocado ~200 m, nunca a tua morada exata.',
} as const;
