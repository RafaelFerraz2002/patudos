/**
 * pt-PT strings used only by the public web pages (the app never shows them). Everything the
 * app already translates comes from the shared dictionary via `t()`; fill placeholders here
 * with `interpolate()`.
 */
export const copy = {
  brand: 'Patudos',
  home: {
    intro:
      'A rede social dos animais de estimação em Portugal. Quando um animal desaparece, a comunidade local já está por perto para ajudar.',
    scope:
      'Esta página web serve apenas para partilhar alertas de desaparecidos, páginas de coleiras com QR e páginas de organizações verificadas. Tudo o resto acontece na app.',
  },
  notFound: {
    title: 'Página não encontrada',
    body: 'A ligação pode estar errada ou já não ser válida: o alerta pode ter sido removido, o código QR da coleira pode ter sido substituído por um novo, ou a organização pode já não estar disponível.',
    home: 'Ir para o início',
  },
  og: {
    alertAlt: 'Alerta de animal desaparecido no Patudos',
    qrAlt: 'Coleira Patudos: encontraste este animal?',
  },
  meta: {
    siteDescription: 'A rede social dos animais de estimação, com Perdidos & Achados.',
    titleActive: '{{name}} desapareceu — Patudos',
    titleFound: '{{name}} foi encontrado — Patudos',
    descriptionActive:
      'Visto pela última vez a {{when}}. Se o vires, avisa o dono pela página do alerta.',
    descriptionFound: 'Já voltou para casa. Obrigado a todos os que ajudaram a procurar.',
  },
  alert: {
    photoAlt: 'Foto {{index}} de {{name}}',
    mapTitle: 'Onde foi visto',
    mapLabel: 'Mapa com o último local conhecido e os avistamentos aproximados',
    mapLoading: 'A carregar o mapa…',
    legendLastSeen: 'Último local conhecido',
    legendSightings: 'Avistamentos (local aproximado, raio de 300 m)',
    alreadyFound: 'Já foi encontrado 🎉',
    helpTitle: 'Viste-o ou está contigo?',
    shareTitle: 'Partilha para chegar a mais pessoas',
    guidanceTitle: 'Se não conseguires falar com o dono',
  },
  form: {
    honeypot: 'Não preenchas este campo',
    pickerLabel: 'Mapa para marcar o local: clica para pôr o marcador',
    pickerHint: 'Clica no mapa para marcar o local.',
    pinSet: 'Local marcado ({{lat}}, {{lng}}).',
    locating: 'A obter a tua localização…',
    pickOnMap: 'Escolher no mapa',
    locationUnavailable: 'Não foi possível obter a tua localização. Marca o local no mapa.',
    locationPrivacy:
      'A tua localização só é usada para pôr o marcador no mapa. O dono vê o local que marcares; os outros visitantes veem um local aproximado.',
    sightingThanks: 'Obrigado! Enviámos o teu aviso ao dono.',
    haveItTitle: 'Tenho este animal',
    haveItIntro:
      'Está contigo ou sabes onde está? Deixa uma mensagem ao dono. O teu contacto só é mostrado ao dono.',
    haveItNote: 'Mensagem para o dono',
    haveItNotePlaceholder: 'Onde está o animal, como está, como te podem contactar…',
    haveItPhone: 'O teu telefone',
    haveItPhoneHint:
      'Só o dono vê o teu número. Sem telefone, escreve na mensagem (10 caracteres no mínimo) como te pode encontrar.',
    haveItWhere: 'Onde está (opcional)',
    haveItSubmit: 'Avisar o dono',
    haveItSubmitting: 'A avisar o dono…',
    haveItThanks:
      'Obrigado! Enviámos o teu aviso ao dono, que te pode ligar para o número que deixaste.',
    haveItThanksNoPhone:
      'Obrigado! Enviámos o teu aviso ao dono. Sem telefone, ele só sabe o que escreveste na mensagem — se puderes, envia outro aviso com o teu número.',
    noteTooShort: 'Escreve pelo menos 3 caracteres.',
    phoneInvalid: 'Indica um número de telefone válido (9 a 20 dígitos).',
    fixErrors: 'Corrige os campos assinalados.',
  },
  qr: {
    title: '{{name}} — Coleira Patudos',
    description:
      'Encontraste {{name}}? Avisa o dono por esta página, sem precisares da app. O teu contacto só é mostrado ao dono.',
    descriptionMissing:
      '{{name}} está dado/a como desaparecido/a. Se o encontraste, avisa o dono por esta página.',
    owner: 'Dono/a: {{name}}',
    ownerLabel: 'Dono/a:',
    viewAlert: 'Ver o alerta',
    submitting: 'A avisar o dono…',
    failed: 'Não foi possível avisar o dono. Tenta outra vez.',
    locationPrivacy:
      'A tua localização só é usada para pôr o marcador no mapa. Só o dono vê o local que marcares.',
    messageTooLong: 'A mensagem pode ter no máximo {{max}} caracteres.',
    phone: 'O teu telefone',
    thanks:
      'Obrigado! Enviámos o teu aviso ao dono de {{name}}, que te pode ligar para o número que deixaste.',
    thanksNoPhone:
      'Obrigado! Enviámos o teu aviso ao dono de {{name}}. Sem telefone, ele só sabe o que escreveste na mensagem.',
    appTitle: 'Tens a app Patudos?',
    ogBody: 'Avisa o meu dono por esta página.',
    shareTitle: 'Partilha para ajudar {{name}} a voltar para casa',
    guidanceTitle: 'Se não conseguires falar com o dono',
  },
  orgPage: {
    title: '{{name}} — Patudos',
    phone: 'Telefone',
    contactTitle: 'Contactos',
    mapTitle: 'Onde fica',
    foundReportsIntro:
      'Animais encontrados que a organização publicou. Se um deles é teu, contacta a organização.',
    foundAt: 'Encontrado a {{when}}',
    noPhoto: 'Sem foto',
    photoAlt: 'Foto do animal recolhido: {{attributes}}',
    appTitle: 'Tens a app Patudos?',
    openInApp: 'Abrir na app',
    ogAlt: 'Organização verificada no Patudos',
    verifiedSince: 'Verificada pela equipa Patudos a {{date}}',
  },
  share: {
    whatsapp: 'Partilhar no WhatsApp',
    facebook: 'Partilhar no Facebook',
    copyLink: 'Copiar ligação',
    copyFailed: 'Não foi possível copiar. A ligação é: {{url}}',
    newWindow: '(abre numa nova janela)',
  },
  footer: {
    label: 'Informação legal',
    privacy: 'Política de privacidade',
    terms: 'Termos de utilização',
    deleteAccount: 'Apagar conta',
    copyright: '© Patudos',
  },
  legal: {
    draftBanner: 'Rascunho — rever com jurista antes de publicar',
    updated: 'Última atualização: {{date}}',
    version: 'Versão {{version}}',
    contents: 'Nesta página',
  },
} as const;
