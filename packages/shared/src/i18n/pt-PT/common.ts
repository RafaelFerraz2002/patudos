export const common = {
  app: { name: 'Patudos' },
  tabs: {
    feed: 'Início',
    map: 'Mapa',
    lostFound: 'Perdidos & Achados',
    /** Short label for the tab bar (the long one truncates). */
    lostFoundTab: 'Perdidos',
    profile: 'Perfil',
  },
  common: {
    retry: 'Tentar novamente',
    loading: 'A carregar…',
    back: 'Voltar',
    cancel: 'Cancelar',
    save: 'Guardar',
  },
  feed: {
    emptyTitle: 'Ainda não há publicações',
    emptyBody: 'Segue animais para veres as publicações deles aqui.',
  },
  map: {
    emptyTitle: 'Mapa em construção',
    emptyBody: 'Aqui vais ver alertas de desaparecidos, animais encontrados e avistamentos.',
  },
  lostFound: {
    title: 'Perdidos & Achados',
    lostCta: 'Desapareceu o meu animal',
    foundCta: 'Encontrei um animal',
    emptyTitle: 'Sem alertas por perto',
    emptyBody: 'Quando alguém der um animal como desaparecido na tua zona, aparece aqui.',
  },
  profile: {
    emptyTitle: 'Ainda não tens conta',
    emptyBody: 'Cria uma conta para adicionares os teus animais.',
  },
  status: {
    apiOk: 'Ligado ao servidor',
    apiDown: 'Sem ligação ao servidor',
    checking: 'A verificar ligação…',
  },
  errors: {
    VALIDATION_ERROR: 'Alguns campos não estão corretos.',
    UNAUTHORIZED: 'Precisas de iniciar sessão.',
    FORBIDDEN: 'Não tens permissão para fazer isso.',
    NOT_FOUND: 'Não encontrámos o que procuravas.',
    RATE_LIMITED: 'Demasiados pedidos. Tenta outra vez daqui a pouco.',
    INTERNAL_ERROR: 'Algo correu mal do nosso lado. Tenta outra vez.',
    NETWORK_ERROR: 'Sem ligação à internet.',
    notFoundScreen: 'Este ecrã não existe.',
    goHome: 'Ir para o início',
  },
} as const;
