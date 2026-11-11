# Pacote de lançamento (páginas legais, Play Store, estatísticas de admin) — especificação

> Item 5 do backlog (`docs/superpowers/plans/2026-10-26-night-backlog.md`). Branch `feat/launch-pack`.
> Fonte de verdade para as decisões desta funcionalidade. Agentes: lê também `CLAUDE.md`, `PLAN.md` §2, §3, §6, §8
> (decisões 31 — IP do proxy —, 44 — "Perto de ti" —, 45 — apagar conta —, 54 — suspensão — e 182–203, desta
> especificação), `docs/operacoes.md` §3 (backups) e §8 (Sentry, logs).
> Implementação em quatro fatias, por esta ordem: **A — API + shared**, **B — Web**, **C — Mobile**,
> **D — `docs/lancamento.md`** (§13). Test-first em cada tarefa.

**Objetivo**: deixar a Patudos pronta para um teste fechado na Play Store sem inventar nada. Três peças:

1. **Páginas legais na web** — `/privacidade` e `/termos` (pt-PT, RGPD), com a faixa "Rascunho — rever com jurista
   antes de publicar", ligadas a partir da app (registo e Perfil) e de um rodapé em todas as páginas da web.
2. **`docs/lancamento.md`** — texto da ficha da Play Store (pt-PT e en), respostas do formulário "Segurança dos
   dados" (Data safety) tiradas do código, lista de capturas de ecrã e checklist do teste fechado.
3. **Estatísticas de admin** — `GET /admin/stats` + ecrã na app: alertas criados, avistamentos por alerta,
   % encontrados, mediana do tempo até "encontrado", zonas de alerta ativas. Só contagens, nunca linhas por
   utilizador, nenhum serviço de analítica de terceiros.

A peça central é o **inventário de dados** (§2): é a única fonte para o texto de `/privacidade` e para as respostas
do Data safety. Onde o código não decide (prazo de conservação, identidade do responsável, transferências para fora
da UE), o inventário diz isso e a decisão fica para o responsável (§2.4, §14) — nunca se inventa.

**Fora de âmbito** (não construir; ficam em `MORNING.md` se alguém os pedir): versão inglesa das páginas legais,
fluxo de reaceitação dos termos quando a versão muda, banner de cookies (não há cookies — §2.5), painel web de
admin, gráficos/séries temporais nas estatísticas, exportação CSV das estatísticas, cortes por região/espécie,
qualquer SDK de analítica (Firebase Analytics, Amplitude, …), jobs de retenção novos (as lacunas de §2.4 são decisões
do responsável), submissão à Play Store (o dono faz; nada sai do repositório).

---

## 1. Decisões (fixadas pelo responsável + refinamentos desta especificação)

Fixadas pelo responsável (não mudar):

- **L1** Páginas legais só na web (pt-PT), como server components estáticos: `/privacidade` e `/termos`, cada uma
  com a faixa visível no topo "Rascunho — rever com jurista antes de publicar", `noindex` enquanto forem rascunho
  (pelos `metadata.robots`), "Última atualização" e uma constante de versão. A identidade e os contactos do
  responsável que não estão no repositório (nome legal, NIF, morada, email de privacidade/EPD) ficam como marcadores
  bem visíveis, p. ex. `[NOME DO RESPONSÁVEL]` — nunca inventados; listados em §14. Autoridade de controlo: CNPD.
- **L2** A web ganha um rodapé (no layout) com ligações para `/privacidade` e `/termos`, sem nada que chame a API a
  partir do browser. A app liga para elas a partir do ecrã de registo ("Ao criar conta aceitas os Termos e a Política
  de privacidade") e do Perfil, com `Linking.openURL` (o `expo-web-browser` não está instalado e obrigava a
  recompilar a app nativa). Sem endereço da web configurado, as ligações escondem-se.
- **L3** Registar a aceitação dos termos no registo (R5).
- **L4** `GET /admin/stats?from=&to=` (só ADMIN; por omissão os últimos 30 dias, dias de calendário de Lisboa,
  intervalo máximo de 366 dias) só com contagens: alertas criados no intervalo, avistamentos no intervalo e
  avistamentos por alerta (média e mediana sobre os alertas criados no intervalo), % dos alertas criados no
  intervalo que estão `FOUND`, mediana do tempo da criação até `FOUND` (horas), alertas ativos agora, zonas de alerta
  ativas agora, e alguns extras baratos e justificados. SQL num `*.repository.ts`; sem PII, sem linhas por
  utilizador; e2e com dados fixos que verifica cada número e o 403 a quem não é admin. Nenhuma analítica de
  terceiros.
- **L5** Ecrã de estatísticas na app em `app/admin`, com entrada junto das filas de admin que já existem, seletor
  de intervalo (7 / 30 / 90 dias), estados `StateView` e números formatados em pt-PT.
- **L6** `docs/lancamento.md` (em português): ficha da Play Store (nome, descrição curta ≤ 80 caracteres, descrição
  completa ≤ 4000, em pt-PT **e** en), categoria, notas para a classificação de conteúdo, respostas do Data safety
  pergunta a pergunta derivadas do inventário, lista de capturas, checklist do teste fechado (regra atual dos
  12 testadores / 14 dias, citada) e TODOs do responsável.

Refinamentos desta especificação (registados em PLAN.md §8, decisões 182–203):

- **R1 Textos legais como dados estruturados, fora do `copy.ts`** (182) — o `copy.ts` é para frases de interface;
  duas políticas com tabelas ficavam com centenas de linhas lá dentro. Os textos vivem em
  `apps/web/src/lib/legal/{privacy,terms}.ts` como `LegalDocument` (`{ title, intro, sections: [{ id, heading,
blocks: (Paragraph | List | Table)[] }] }`, em pt-PT) e são desenhados por um único componente
  `components/LegalDocument.tsx`. Assim os testes conseguem verificar o conteúdo (cada subcontratante de §2.3
  aparece, a secção `apagar-conta` existe, todos os marcadores estão listados) sem procurar texto em JSX. As frases
  curtas (rodapé, faixa de rascunho, "Última atualização") ficam no `copy.ts`, como manda o `CLAUDE.md`. Exceção
  registada na secção Web do `CLAUDE.md`.
- **R2 Versão e estado de rascunho num só sítio** (183) — `packages/shared/src/legal.ts`: `LEGAL_VERSION =
'2026-10-30'` (a data do texto, `YYYY-MM-DD`) e `LEGAL_VERSIONS = ['2026-10-30'] as const` (só se acrescenta; nunca
  se remove — R5). `apps/web/src/lib/legal/status.ts`: `LEGAL_DRAFT = true`. Com `LEGAL_DRAFT` a página mostra a
  faixa e exporta `robots: { index: false, follow: false }`; mudar para `false` (depois do jurista, §14) tira as
  duas coisas de uma vez. "Última atualização" é `LEGAL_VERSION` formatada em pt-PT ("30 de outubro de 2026") com
  "Versão 2026-10-30" ao lado.
- **R3 Marcadores do responsável verificáveis** (184) — todo o dado que o código não conhece escreve-se
  `[EM MAIÚSCULAS]` e está na lista `LEGAL_PLACEHOLDERS` (`lib/legal/placeholders.ts`); um teste extrai todo o texto entre `[` e `]` que
  comece por maiúscula (`/\[[A-ZÀ-Ý][^\]]*\]/g`) dos dois documentos e exige que coincidam com a lista (nem a mais, nem a menos). A lista
  completa está em §14; é o que o responsável preenche antes de tirar o rascunho. Os marcadores aparecem na página
  destacados (`<mark>`), para ninguém os confundir com texto final.
- **R4 Pedido de apagamento = âncora `/privacidade#apagar-conta`, não uma página nova** (185) — a Play exige um
  endereço web onde se possa pedir o apagamento da conta e dos dados, que refira o nome da app e diga o que é
  apagado e o que fica; aceita uma secção destacada de uma política existente, com âncora
  ([Google Play, "Understanding Google Play's app account deletion requirements"](https://support.google.com/googleplay/android-developer/answer/13327111)).
  A secção `apagar-conta` (a segunda da página, logo depois de "Quem somos") explica: na app, Perfil → Apagar conta
  (com a password; apaga tudo na hora — `DELETE /me`); sem acesso à app, pedido por email para
  `[EMAIL DE PRIVACIDADE]` a partir do email da conta (prazo de resposta: um mês, art. 12.º, n.º 3 RGPD); o que é
  apagado (tudo o que §2 diz "apagado com a conta"), o que fica anonimizado (avistamentos, "Tenho este animal" e
  leituras da coleira deixados nos alertas/animais de outros — decisão 45) e as cópias de segurança (até
  `BACKUP_RETENTION_DAYS` = 14 dias, §2.4 G9). O mesmo endereço serve a pergunta "apagar dados sem apagar a conta".
- **R5 Aceitação dos termos registada: `User.termsAcceptedAt` + `User.termsVersion`** (186) — barato (duas colunas
  anuláveis, uma migração, três linhas no registo) e é a única prova de **qual** texto cada conta aceitou quando os
  termos mudarem. `RegisterDto.termsVersion` é **obrigatório** e tem de estar em `LEGAL_VERSIONS` (422
  `VALIDATION_ERROR`, `details[].field = 'termsVersion'`, constraint `isIn`); a API guarda o valor enviado e
  `termsAcceptedAt = now()`. Aceitar qualquer versão conhecida (não só a atual) evita partir o registo numa app
  antiga quando o texto mudar; reaceitar fica fora de âmbito (§14). Contas anteriores (seed, testes) ficam com
  `null` = "antes do registo da aceitação". Entra no export (`user.termsAcceptedAt`, `user.termsVersion`); não entra
  no `GET /me` (ninguém o usa). Sem caixa de verificação: o texto junto ao botão "Criar conta" é o que o
  responsável fixou (L2); se o jurista pedir caixa, é uma mudança só da app (§14).
- **R6 Endereço da web na app: `EXPO_PUBLIC_WEB_URL`, não `WEB_HOST`** (187) — `WEB_HOST` só existe no
  `app.config.ts` durante o build (App Link da coleira) e não chega ao JavaScript; os outros links da web que a app
  mostra (`shareUrl` de alertas e organizações) vêm prontos da API. Para o ecrã de registo (sem sessão e antes de
  qualquer pedido) a app precisa de saber a origem sozinha: `EXPO_PUBLIC_WEB_URL` (origem completa, p. ex.
  `https://patudos.pt`; no emulador `http://10.0.2.2:3001`), lida em runtime como `EXPO_PUBLIC_API_URL` (muda com
  um reinício do Metro, sem recompilar). `src/lib/legal-links.ts`: `legalUrl('privacy' | 'terms' | 'deleteAccount')`
  devolve `null` quando a variável falta ou não é `http(s)` — e então as ligações escondem-se (L2). Para não chegar
  à loja uma app sem política: o `app.config.ts` **falha** um build EAS com `EAS_BUILD_PROFILE=production` sem
  `EXPO_PUBLIC_WEB_URL` (mensagem clara), e avisa (`console.warn`, como a chave dos mapas) nos outros perfis.
- **R7 Registo: sai "Os teus dados ficam na UE"** (188) — a frase atual (`auth.register.privacyNote`) não é
  verdadeira para tudo: as pushes passam pela Expo (EUA) e pelo FCM da Google, o SDK do Google Maps fala com a
  Google e o Sentry só fica na UE se a organização for criada lá (§2.3). Passa a: "Ao criar conta aceitas os
  Termos de utilização e confirmas que leste a Política de privacidade. Podes apagar a conta a qualquer momento."
  (decisão 227) seguida de duas
  `TextLink` (alvos ≥ 44 pt; não ligações dentro do parágrafo, que ficavam com alvos de 18 pt). Sem
  `EXPO_PUBLIC_WEB_URL`: a frase fica, as duas ligações não.
- **R8 Perfil: "Política de privacidade" e "Termos de utilização"** (189) — duas `ActionRow` (ícones
  `shield-outline` e `document-text-outline`, com o ícone de abrir fora `open-outline` à direita em vez do chevron)
  depois de "Bloqueados" e antes das entradas de admin; no Perfil sem sessão, as mesmas duas como `TextLink` por
  baixo de "Iniciar sessão"/"Criar conta" (o revisor da Play abre a app sem conta). Escondidas sem
  `EXPO_PUBLIC_WEB_URL`. `Linking.openURL(url).catch(() => undefined)`, o padrão da app.
- **R9 Rodapé da web: `SiteFooter` no layout raiz** (190) — server component sem estado nem `fetch`, depois de
  `{children}` no `app/layout.tsx`, logo aparece em `/`, `/a/*`, `/q/*`, `/o/*`, `/privacidade`, `/termos` e no 404.
  Conteúdo: "Política de privacidade" · "Termos de utilização" · "Apagar conta" (`/privacidade#apagar-conta`) ·
  "© Patudos". `<footer>` com `<nav aria-label="Informação legal">`; ligações com `next/link`. As imagens OG
  (`opengraph-image.tsx`) e o cartaz PDF são rotas próprias e não levam rodapé.
- **R10 Páginas legais estáticas por construção** (191) — `export const dynamic = 'force-static'` nas duas páginas:
  o build falha se alguém lhes acrescentar `headers()`/`fetch` à API, e o Playwright confirma que o browser não faz
  nenhum pedido à API ao abri-las.
- **R11 Módulo `admin-stats`** (192) — `apps/api/src/admin-stats/` (`admin-stats.module.ts`,
  `admin-stats.controller.ts` com `@Roles('ADMIN')` + `@Controller('admin/stats')`, `admin-stats.service.ts`,
  `admin-stats.repository.ts`, `dto/admin-stats.dto.ts`). Controller fino; o serviço resolve o intervalo e
  arredonda; o repositório faz **um** `$queryRaw` parametrizado. Não é SQL geográfico, por isso não é
  `*.geo.repository.ts` (como `health-booklet.repository.ts`).
- **R12 Intervalo: dias de Lisboa inclusivos, regras puras no shared** (193) — `resolveStatsRange({ from, to },
todayIso)` (`packages/shared/src/api/admin-stats.ts`, pura) devolve `{ from, to, days }` ou `issues: { field,
constraint }[]`:
  - sem nada: `to = hoje` (Lisboa, `lisbonTodayIso`), `from = to − 29` (30 dias, hoje incluído);
  - só `from`: `to = hoje`; só `to`: `from = to − 29`;
  - `YYYY-MM-DD` válidas (`format`); `from ≥ 2020-01-01` (`min`); `to ≤ hoje + 1` (`max`, a tolerância do boletim
    para um admin fora de Portugal perto da meia-noite); `from ≤ to` (`order`); `to − from + 1 ≤ 366` (`maxRange`).
    Erros → 422 `VALIDATION_ERROR` com `details: [{ field, constraints: { <code>: … } }]`. O SQL converte os limites:
    `[from 00:00 de Lisboa, to + 1 00:00 de Lisboa)` com `AT TIME ZONE 'Europe/Lisbon'` (as colunas são
    `TIMESTAMP(3)` em UTC), por isso a mudança de hora não desloca nada.
- **R13 Definições das métricas** (194) — "coorte" = alertas com `createdAt` no intervalo. Todas sobre o estado
  **atual** da BD (§5.2 tem o SQL):
  - `alerts.created` (coorte), `alerts.found` / `alerts.cancelled` / `alerts.stillActive` (estado atual da coorte);
  - `alerts.foundRate` = `found / created` (0–1, 3 casas; `null` com `created = 0`). O denominador são **todos** os
    alertas da coorte — também os cancelados e os ainda ativos: é a pergunta "de cada 100 alertas, quantos acabam
    em reencontro marcado na app". A app mostra os três estados indentados por baixo de "Alertas criados", a taxa como "8% (1 de 13)" e diz que os ainda ativos contam como não encontrados (decisão 228);
  - `alerts.medianHoursToFound` = mediana de `resolvedAt − createdAt` em horas (1 casa) sobre os `FOUND` da coorte;
    `null` sem nenhum;
  - `alerts.foundInRange` (extra) = alertas `FOUND` com `resolvedAt` no intervalo, criados quando quer que seja — os
    reencontros do período, que a coorte de um intervalo curto subestima;
  - `alerts.notifiedMedian` (extra) = mediana de `LostAlert.notifiedCount` na coorte (pessoas cuja zona cobria o
    local; ignora `null` = envio ainda não corrido); mede o alcance da rede, que é o que faz um alerta funcionar;
  - `sightings.created` = avistamentos (`SEEN` e `HAVE_IT`, com ou sem conta) com `createdAt` no intervalo;
  - `sightings.perAlertMean` (1 casa) e `sightings.perAlertMedian` = avistamentos de cada alerta da coorte (todos,
    até agora), **zeros incluídos**; `null` com coorte vazia;
  - `now.activeAlerts` = `LostAlert.status = 'ACTIVE'` agora (a suspensão já cancela os alertas — decisão 54);
  - `now.activeAlertZones` = `AlertZone.enabled AND location IS NOT NULL` agora (a suspensão já desliga a zona);
  - extras: `users.created` (contas novas no intervalo), `foundReports.created`, `qrScans.created`.
    Não entram: nada por utilizador, região, espécie ou organização; nenhum id. Contas de admin e de teste contam como
    as outras (não há forma honesta de as distinguir).
- **R14 Um só `$queryRaw` com CTE; arredondar no serviço** (195) — limites e coorte calculados uma vez; contagens
  como `int`, medianas com `percentile_cont(0.5) WITHIN GROUP`, médias `avg(...)::float8`. O serviço arredonda e
  troca `NaN`/`null` por `null` (nunca 0 quando "não há dados": 0 h de mediana é uma mentira). Sem cache: é uma
  consulta de admin, poucas vezes por dia; com o volume esperado no lançamento (centenas de alertas) os índices
  `LostAlert(status, createdAt DESC, id DESC)` e `Sighting(alertId, createdAt DESC, id DESC)` chegam. Se ficar
  lento, primeiro um índice em `LostAlert("createdAt")`, nunca uma tabela de agregados.
- **R15 Estatísticas = o que existe agora na BD** (196) — apagar uma conta apaga os seus alertas (cascata) e eles
  saem das estatísticas passadas. É o comportamento certo para o RGPD (nada fica guardado "para estatística" depois
  do apagamento) e fica escrito na legenda do ecrã ("Contagens dos dados atuais: o que foi apagado (contas, animais) deixa de contar" — decisão 228).
- **R16 Sem limite próprio, sem dados pessoais na resposta** (197) — `@Roles('ADMIN')` → 403 `FORBIDDEN` (o
  `RolesGuard` de sempre), anónimo → 401; o limite global por utilizador chega. O DTO tem só números, datas do
  intervalo e `generatedAt`; o e2e verifica o conjunto exato de chaves e que nenhum UUID aparece no corpo.
- **R17 e2e isolado por um intervalo histórico + deltas** (198) — a BD de teste é partilhada por todos os ficheiros
  (que correm em série). As métricas de coorte usam um intervalo onde nenhum outro teste escreve: **julho de 2024**
  (`from=2024-07-01&to=2024-07-31`), com os `createdAt`/`resolvedAt` dos dados recuados por `prisma.update`. Julho
  tem Lisboa em UTC+1, o que testa os limites (um alerta a `2024-06-30T23:30Z` = 1 de julho 00:30 em Lisboa
  **entra**; um a `2024-07-31T23:30Z` = 1 de agosto **fica de fora**). As métricas "agora" verificam-se por
  diferença (ler, criar N, ler: `+N`).
- **R18 Ecrã `app/admin/stats.tsx`** (199) — entrada "Estatísticas" (`stats-chart-outline`) no bloco de admin do
  Perfil, antes de "Denúncias". `AdminGate` como as outras filas. `SegmentedControl` 7 / 30 / 90 dias (por omissão
  30); `to` = o mais tarde entre `localTodayIso` (decisão 152) e `lisbonTodayIso` (quando o motor o souber; decisão
  228 — um telemóvel atrás de Lisboa não perde as primeiras horas do dia), `from = to − (n − 1)`; a tolerância de
  +1 dia de R12 absorve um telemóvel adiantado). Chave `['admin', 'stats', days]`; puxar para atualizar. Cartões de números
  (sem gráficos): "Alertas criados no período" (coorte, com uma dica), "Atividade no período" (avistamentos e
  alertas fechados como encontrados, de qualquer data), "Agora", "Outros" (decisão 228). Mudar de chip mantém os
  cartões esbatidos (`keepPreviousData`); uma atualização falhada mantém-nos com um aviso. Formatação em `features/admin/stats-format.ts`:
  inteiros com `Intl.NumberFormat(locale)`, percentagem com `style: 'percent'` sem casas, horas com 1 casa até
  48 h e depois dias ("18,5 h", "3,2 dias"), `null` → "—" com `accessibilityLabel` "sem dados".
- **R19 Sentry da app: migalhas sem query strings nem texto do ecrã** (200) — o inventário encontrou uma fuga:
  o `@sentry/react-native` (`app/_layout.tsx:28`) junta por omissão migalhas `http`/`fetch` com o URL completo
  (`/v1/feed/nearby?lat=…&lng=…`, `/v1/map?bbox=…` — a posição do utilizador), migalhas `console` e `touch` (os
  rótulos acessíveis têm nomes de pessoas e animais). A política vai dizer que o Sentry não recebe localização, por
  isso: `beforeBreadcrumb` (`src/lib/sentry-scrub.ts`, puro, testado) mantém só `navigation`, `http`, `fetch` e
  `xhr`, tira a query string e o fragmento dos URLs, e larga tudo o resto. A API e a web já não enviam query strings
  (`instrument.ts:20`, `instrumentation*.ts`).
- **R20 Lacunas de conservação ficam como decisões do responsável** (201) — o código só apaga `HealthReminderLog`
  (30 dias) e tokens de push mortos; tudo o resto fica "enquanto a conta existir" ou para sempre (§2.4). A política
  descreve **o que o código faz hoje**, e cada lacuna tem uma proposta em §2.4; nenhum job de retenção é escrito
  neste item (cada um mexe em dados reais e merece a sua revisão).
- **R21 Idade mínima: proposta de 16 anos, a confirmar** (202) — os fundamentos são sobretudo contrato (art. 6.º,
  n.º 1, b)); a idade de consentimento digital em Portugal é 13 anos (Lei 58/2019, art. 16.º), mas um contrato com
  um menor e o chat com desconhecidos pedem cautela. Os termos dizem `[IDADE MÍNIMA]` com a nota "proposta: 16"
  e o Data safety/público-alvo da Play fica "16 e mais" — a confirmar pelo jurista (§14).
- **R22 Permissões de fotos da Play verificadas no AAB** (203) — a política "Photo and Video Permissions" da Play
  só aceita `READ_MEDIA_IMAGES`/`READ_MEDIA_VIDEO` a apps cujo núcleo é a galeria; a Patudos escolhe fotos com o
  seletor do sistema (`use-photo-uploads.ts:77`) mas também pede a permissão (`:106`, `:122`). Na fatia C,
  verificar o manifesto final (`aapt2 dump permissions` no APK de `preview`); se trouxer essas permissões,
  acrescentar `android.blockedPermissions` no `app.config.ts`, tirar o pedido explícito em Android ≥ 13 e testar a
  escolha de fotos no emulador (API 35+). Se não for possível sem partir a escolha, fica bloqueado em `MORNING.md`
  com a declaração da Play como alternativa.

---

## 2. Inventário de dados (fonte única de `/privacidade` e do Data safety)

### 2.1 Como ler

Uma linha por tipo de dado. **Onde** = `Modelo.campo` em `apps/api/prisma/schema.prisma` (ou armazenamento do
dispositivo). **Fundamento** = art. 6.º, n.º 1 RGPD: (b) contrato — é preciso para o serviço que a pessoa pediu;
(f) interesse legítimo; (a) consentimento; (c) obrigação legal. **Conservação** = o que o código faz hoje, com
evidência; "enquanto a conta existir" = apagado em cascata pelo `DELETE /me` (`UsersService.deleteAccount`), que
também apaga as fotos do S3. Os números de linha (`ficheiro:linha`) são do commit do pacote de lançamento (`d98c38b`)
e envelhecem: procurar pelo `Modelo.campo` ou pelo símbolo (o `docs/lancamento.md` §5 já só usa símbolos). **Gx** remete para as lacunas de §2.4. Os fundamentos são a proposta desta
especificação para o jurista rever; não são parecer jurídico.

Subcontratantes e terceiros (pormenor em §2.3): **Alojamento** = servidor VPS + Postgres
(`docs/operacoes.md` §3, fornecedor `[FORNECEDOR DE ALOJAMENTO]`); **S3** = MinIO no mesmo servidor ou fornecedor
externo (`[FORNECEDOR DE ARMAZENAMENTO]`); **SMTP** = `[FORNECEDOR DE EMAIL]`; **Expo** = Expo Push Service
(650 Industries, EUA); **FCM** = Firebase Cloud Messaging (Google); **Sentry** = só com DSN configurado.

### 2.2 Tabelas

**Conta**

| Dado e onde                                                                                                                 | Quem vê                                                                                                                                          | Finalidade · fundamento                                                                      | Conservação                                                                                           | Terceiros                                                 | Evidência                                                                                                                       |
| --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Email — `User.email` (citext, único); escrito pela pessoa ou vindo do Google ao criar a conta com o Google                  | o próprio; admins (fila de organizações); outra pessoa no chat **só** se o próprio ligar a partilha nessa conversa (`Conversation.*SharesEmail`) | iniciar sessão, recuperar password, aviso de ligação ao Google (decisão 265), contacto · (b) | enquanto a conta existir                                                                              | Alojamento; SMTP (emails de recuperação e de ligação)     | `schema.prisma:37`; `auth.service.ts:50`; `mail.service.ts:36`; `schema.prisma:668-671`; `auth.service.ts` (`signInWithGoogle`) |
| Nome a mostrar — `User.displayName`; pode vir do Google ao criar a conta com o Google (editável)                            | público (autor de publicações, comentários, alertas, chat, página da coleira)                                                                    | identificar o autor · (b)                                                                    | enquanto a conta existir                                                                              | Alojamento; Expo/FCM (no texto das pushes de chat)        | `schema.prisma:39`; `users.service.ts:73`; `displayNameFromGoogle` (shared)                                                     |
| Hash da password — `User.passwordHash` (argon2id); nulo em contas só-Google (decisão 242) e apagado ao ligar o Google (265) | ninguém                                                                                                                                          | autenticação · (b)                                                                           | enquanto a conta existir                                                                              | Alojamento                                                | `schema.prisma:38`; `password.service.ts:7`                                                                                     |
| Telefone (perfil) — `User.phone` (opcional)                                                                                 | o próprio; no chat só com partilha ligada                                                                                                        | contacto entre dono e quem encontra · (b)                                                    | enquanto a conta existir                                                                              | Alojamento                                                | `schema.prisma:41`; PLAN §2                                                                                                     |
| Idioma — `User.locale`                                                                                                      | o próprio                                                                                                                                        | língua da app, das pushes e do email · (b)                                                   | enquanto a conta existir                                                                              | —                                                         | `schema.prisma:42`                                                                                                              |
| Papel, estado, tipo — `User.role`, `status`, `accountType`                                                                  | o próprio; admins                                                                                                                                | permissões, moderação · (b)/(f)                                                              | enquanto a conta existir; contas `SUSPENDED` ficam indefinidamente (G7)                               | —                                                         | `schema.prisma:43-45`                                                                                                           |
| Preferência de lembretes — `User.healthReminders`                                                                           | o próprio                                                                                                                                        | lembretes do boletim · (b)                                                                   | enquanto a conta existir                                                                              | —                                                         | `schema.prisma:47`                                                                                                              |
| **Novo**: aceitação dos termos — `User.termsAcceptedAt`, `termsVersion` (R5)                                                | o próprio (export)                                                                                                                               | provar que versão foi aceite · (f)                                                           | enquanto a conta existir                                                                              | —                                                         | §3                                                                                                                              |
| Tokens de sessão — `RefreshToken.tokenHash`, `familyId`, `expiresAt`, `revokedAt`                                           | ninguém                                                                                                                                          | manter a sessão, detetar reutilização · (b)/(f)                                              | válidos 30 dias (`REFRESH_TOKEN_TTL_DAYS`); as linhas expiradas/revogadas **nunca são apagadas** (G1) | Alojamento                                                | `schema.prisma:145-158`; `token.service.ts:143`; `config/env.ts:76`                                                             |
| Códigos de recuperação — `PasswordResetCode.codeHash`                                                                       | ninguém                                                                                                                                          | repor a password · (b)                                                                       | válidos 15 min, 5 tentativas; as linhas **nunca são apagadas** (G1)                                   | Alojamento; SMTP (o código em claro vai no email)         | `schema.prisma:160-171`; `config/env.ts:83`; `auth.service.ts:111-133`                                                          |
| Conta Google ligada — `AuthIdentity.provider`, `subject` (o `sub` do Google), `createdAt`; sem tokens do Google             | o próprio (export)                                                                                                                               | entrar com o Google · (b)                                                                    | enquanto a conta existir (cascata ao apagar a conta)                                                  | Google (responsável independente pela autenticação, §2.3) | `schema.prisma` (`AuthIdentity`); `apps/api/src/auth/google/`                                                                   |

**Animais, perfil e rede social**

| Dado e onde                                                                                                                               | Quem vê                                                                  | Finalidade · fundamento                   | Conservação                                                                                                                                                                                                                                        | Terceiros  | Evidência                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------ |
| Fotos — `Photo` (variantes WebP no bucket `public`; original no `incoming` até ser processado)                                            | público (as variantes têm URL público com chave impossível de adivinhar) | perfis, publicações, alertas · (b)        | até apagar o conteúdo a que pertence (ou a conta); não usadas, 7 dias (#55, G14); EXIF/GPS removidos no processamento; uploads nunca concluídos (original no `incoming` **com EXIF**, linha `PENDING`/`FAILED`) são apagados ao fim de 7 dias (G3) | S3         | `schema.prisma:182-205`; `media.service.ts:50-63`, `:153`, `:212-217`; PLAN §1 |
| Avatar — `User.avatarPhotoId`                                                                                                             | público                                                                  | · (b)                                     | idem                                                                                                                                                                                                                                               | S3         | `schema.prisma:48`                                                             |
| Ficha do animal — `Animal.name`, `species`, `breedId`, `sex`, `birthDate`, `size`, `colors`, `distinctiveMarks`, `neutered`               | público                                                                  | perfil, correspondência de perdidos · (b) | até apagar o animal ou a conta                                                                                                                                                                                                                     | Alojamento | `schema.prisma:265-300`                                                        |
| Microchip — `Animal.microchip`                                                                                                            | **só o dono** (e o export)                                               | identificar o animal · (b)                | idem                                                                                                                                                                                                                                               | Alojamento | `schema.prisma:281`; PLAN §2                                                   |
| Token da coleira — `Animal.qrToken`                                                                                                       | quem tem a chapa                                                         | página `/q/<token>` · (b)                 | regenerável; com o animal                                                                                                                                                                                                                          | —          | `schema.prisma:285`                                                            |
| Publicações e comentários — `Post.caption`, `Comment.body`, `PostPhoto`                                                                   | público ou seguidores (`visibility`)                                     | rede social · (b)                         | até o autor apagar ou apagar a conta; os escondidos pela moderação ficam (`hiddenAt`)                                                                                                                                                              | Alojamento | `schema.prisma:326-397`                                                        |
| Local da publicação — `Post.location` (já com desvio, decisão 44: quadrícula de 500 m + 550–750 m → ~200 m a 1,1 km do real; decisão 223) | só a distância arredondada ao km                                         | feed "Perto de ti" · (b)                  | com a publicação                                                                                                                                                                                                                                   | Alojamento | `schema.prisma:334`; `posts.service.ts:151`                                    |
| Gostos, seguir, bloqueios — `Like`, `Follow`, `Block`                                                                                     | o próprio (contagens públicas)                                           | rede social, segurança · (b)              | enquanto a conta existir                                                                                                                                                                                                                           | —          | `schema.prisma:375-422`                                                        |
| Denúncias — `Report.details`, `reason`, `targetId`                                                                                        | o denunciante; admins                                                    | moderação · (f)                           | indefinidamente; apagadas com a conta de quem denunciou (G8)                                                                                                                                                                                       | Alojamento | `schema.prisma:449-468`                                                        |

**Localização**

| Dado e onde                                                                                                                                     | Quem vê                                                                                                           | Finalidade · fundamento                                                                                                                     | Conservação                                                                                                                                        | Terceiros                                                                      | Evidência                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Zona de alerta — `AlertZone.location` (desvio determinístico 150–250 m + grelha 100 m → ~80 a 320 m do real; decisão 223), `radiusM`, `enabled` | **ninguém** (nem o próprio vê o ponto guardado)                                                                   | avisar de animais perdidos perto · (b)                                                                                                      | enquanto a conta existir; a suspensão desliga-a                                                                                                    | Alojamento                                                                     | `schema.prisma:697-704`; `alert-zone.service.ts:62`; PLAN §2                                             |
| Último local visto do alerta — `LostAlert.lastSeenLocation` (exato)                                                                             | **público** enquanto `ACTIVE` (o formulário avisa); depois de `FOUND` a página fica pública **sem** o ponto exato | encontrar o animal · (b)                                                                                                                    | com o alerta, até apagar o animal ou a conta (G4)                                                                                                  | Alojamento; tiles do mapa na web (§2.3)                                        | `schema.prisma:531`; `alerts.service.ts:230-240`                                                         |
| Avistamento — `Sighting.location` (exato) + `publicLocation` (desvio aleatório na escrita)                                                      | exato só o dono do alerta; público aproximado                                                                     | ajudar o dono · (b) com conta; (f) anónimo na web                                                                                           | com o alerta; quem apaga a conta fica anonimizado (ponto exato → público)                                                                          | Alojamento                                                                     | `schema.prisma:568-595`; `sightings.service.ts:147`; `erasure.geo.repository.ts:19-27`                   |
| "Encontrei" — `FoundReport.location` (exato) + `publicLocation`                                                                                 | exato: quem registou e, em certas condições, o dono com correspondência; público aproximado                       | reencontrar · (b)                                                                                                                           | até apagar a conta, mesmo depois de resolvido (G4)                                                                                                 | Alojamento                                                                     | `schema.prisma:598-626`; `found.service.ts:291`; PLAN §2                                                 |
| Leitura da coleira — `QrScan.location` (exato, opcional)                                                                                        | só o dono do animal                                                                                               | avisar o dono · (b) com conta; (f) anónimo                                                                                                  | com o animal; quem apaga a conta fica sem local                                                                                                    | Alojamento                                                                     | `schema.prisma:736-755`; `qr.service.ts:224-235`                                                         |
| Organização — `Organization.location`, `addressText`                                                                                            | **público** quando verificada (é um negócio)                                                                      | ser encontrada · (b)                                                                                                                        | até retirar o pedido ou apagar a conta                                                                                                             | Alojamento; tiles                                                              | `schema.prisma:104-106`                                                                                  |
| Localização do telemóvel (GPS, só em primeiro plano)                                                                                            | —                                                                                                                 | feed/mapa "perto de ti", pré-preencher formulários · (b) (pedida no momento, com explicação)                                                | **não é guardada** no feed, mapa e locais: vai na query (`lat`/`lng`/`bbox`), que os logs da API cortam; nos formulários vira um dos pontos acima  | Google (o mapa nativo recebe a área visível, não o GPS — §2.3); Sentry até R19 | `app.config.ts:62-68`; `use-location.ts:84`; `docs/operacoes.md:300-305`                                 |
| Localização do navegador no site (só com autorização do navegador, num botão)                                                                   | —                                                                                                                 | formulários anónimos `/a` e `/q` (põe o marcador; guarda-se o ponto confirmado, como acima) e "Ver veterinários perto de mim" em `/q` · (f) | **não é guardada**: nos veterinários vai por `POST /api/places/nearby`, arredondada a 3 casas antes de sair da web, e a API corta a query dos logs | —                                                                              | `components/LocationPicker.tsx:60`; `components/FoundGuidance.tsx:122`; `app/api/places/nearby/route.ts` |

**Mensagens, contactos e notificações**

| Dado e onde                                                                                | Quem vê                               | Finalidade · fundamento                 | Conservação                                                                                                                                                                                                    | Terceiros                                                       | Evidência                                                                                                      |
| ------------------------------------------------------------------------------------------ | ------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Mensagens — `Message.body`                                                                 | os dois participantes                 | combinar a entrega do animal · (b)      | as minhas: até eu apagar a conta (apagadas); a conversa: até o dono do contexto apagar a conta (G6)                                                                                                            | Alojamento; Expo/FCM (primeiros 80 caracteres no texto da push) | `schema.prisma:683-694`; `messages.service.ts:87-90`; `users.service.ts:170-174`                               |
| Partilha de contactos — `Conversation.ownerSharesPhone/Email`, `otherSharesPhone/Email`    | o outro participante                  | · (b) (escolha do próprio por conversa) | com a conversa                                                                                                                                                                                                 | —                                                               | `schema.prisma:668-671`                                                                                        |
| Telefone de "Tenho este animal" / coleira — `Sighting.contactPhone`, `QrScan.contactPhone` | só o dono do alerta/animal            | o dono ligar a quem encontrou · (b)/(f) | com o alerta/animal; apagado se quem o deixou apagar a conta                                                                                                                                                   | Alojamento                                                      | `schema.prisma:587`, `:747`; `erasure.geo.repository.ts:23-27`                                                 |
| Notas e mensagens anónimas — `Sighting.note`, `QrScan.message`                             | o dono (nota de avistamento: pública) | · (f)                                   | idem                                                                                                                                                                                                           | Alojamento                                                      | `schema.prisma:583`, `:745`                                                                                    |
| Inbox — `Notification.payload` (nomes, títulos, pré-visualizações)                         | o próprio                             | avisos dentro da app · (b)              | **nunca é apagado** enquanto a conta existir (G2); `MESSAGE` de quem apaga a conta é apagado; `HEALTH_REMINDER` sai com o animal                                                                               | Alojamento                                                      | `schema.prisma:719-731`; `users.service.ts:172-174`; `animals.service.ts:198-203`                              |
| Token de push — `Device.expoPushToken`, `platform`, `lastSeenAt`                           | ninguém                               | enviar pushes · (b)                     | até terminar sessão com rede (o `POST /auth/logout` sem rede não se repete), repor a palavra-passe, ligar o Google, a Expo dizer `DeviceNotRegistered`, suspensão ou apagar a conta; tokens parados ficam (G5) | **Expo**, **FCM**                                               | `schema.prisma:707-717`; `push.service.ts:81-115`, `:133`; `auth.service.ts:102-107`; `reports.service.ts:313` |
| Conteúdo das pushes (título, corpo e `data` = payload completo da notificação)             | o próprio telemóvel                   | · (b)                                   | a Expo guarda recibos 24 h                                                                                                                                                                                     | **Expo**, **FCM**                                               | `notifications.service.ts:270-283`; `push.service.ts:25`                                                       |
| Email de recuperação (código de 6 dígitos) e aviso de ligação ao Google (decisão 265)      | o próprio                             | · (b)                                   | o que o fornecedor de SMTP guardar (G10)                                                                                                                                                                       | **SMTP**                                                        | `mail.service.ts:36`                                                                                           |

**Boletim de saúde**

| Dado e onde                                                           | Quem vê                                                 | Finalidade · fundamento     | Conservação                                      | Terceiros                                                   | Evidência                                                        |
| --------------------------------------------------------------------- | ------------------------------------------------------- | --------------------------- | ------------------------------------------------ | ----------------------------------------------------------- | ---------------------------------------------------------------- |
| `HealthEntry.type`, `date`, `title`, `weightKg`, `notes`, `nextDueAt` | **só o dono** (404 a todos os outros, admins incluídos) | boletim e lembretes · (b)   | até apagar o registo, o animal ou a conta        | Alojamento; Expo/FCM (nome do animal + títulos no lembrete) | `schema.prisma:813-838`; PLAN §2                                 |
| `HealthReminderLog` (animal + dia)                                    | ninguém                                                 | não repetir lembretes · (b) | **30 dias** (o único prazo automático do código) | —                                                           | `schema.prisma:841-852`; `health-reminders.service.ts:14`, `:99` |

Dados de saúde de **animais** não são categoria especial (art. 9.º) e não são "Saúde e fitness" no Data safety.

**Organizações**

| Dado e onde                                                                                                                         | Quem vê                                                         | Finalidade · fundamento                                 | Conservação                                                        | Terceiros                 | Evidência                                                 |
| ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------- | --------------------------------------------------------- |
| `Organization.name`, `kind`, `description`, `addressText`, `location`, `phone`, `website`, `contactEmail`, `openingHours`, logótipo | **público** quando `VERIFIED` e a conta `ACTIVE`; admins sempre | página e selo da organização · (b)                      | até retirar o pedido (`DELETE /me/organization`) ou apagar a conta | Alojamento; S3 (logótipo) | `schema.prisma:95-130`; `organizations/org-visibility.ts` |
| NIF — `Organization.nif` (opcional)                                                                                                 | a própria, admins, export                                       | verificar a organização · (b)/(f) (prevenção de fraude) | idem                                                               | Alojamento                | `schema.prisma:117-118`                                   |
| Estado da verificação, motivo de rejeição, `verifiedById`                                                                           | a própria (sem o admin), admins                                 | · (f)                                                   | idem; `verifiedById` fica `null` se o admin apagar a conta         | —                         | `schema.prisma:119-125`; `users.service.ts:485`           |

**Endereço IP, segurança e diagnóstico**

| Dado e onde                                                                                                       | Quem vê                                       | Finalidade · fundamento                    | Conservação                                                                                                            | Terceiros                                   | Evidência                                                                 |
| ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------- |
| IP em claro                                                                                                       | ninguém (memória do processo)                 | limites por IP (`@nestjs/throttler`) · (f) | só a janela do limite, em memória                                                                                      | —                                           | PLAN §1 (rate limiting)                                                   |
| Hash do IP — `Sighting.ipHash`, `QrScan.ipHash` (sha256 com `IP_HASH_SECRET`, 32 hex)                             | ninguém (escrito, **nunca lido** pelo código) | abuso de formulários anónimos · (f)        | indefinidamente (G4); apagado se quem o deixou tiver conta e a apagar                                                  | Alojamento                                  | `client-ip.ts:4-9`; `public.service.ts:71`, `:119`; `qr.service.ts:224`   |
| Logs HTTP da API (método, caminho **sem** query, estado, id do pedido, `ipHash`)                                  | operador                                      | operação e segurança · (f)                 | **14 dias** se o servidor for configurado como diz a documentação — o código não o garante (G9)                        | Alojamento                                  | `common/logging.ts:60`; `docs/operacoes.md:300-309`                       |
| Cópias de segurança da BD (`pg_dump` diário)                                                                      | operador                                      | disponibilidade (art. 32.º) · (f)          | `BACKUP_RETENTION_DAYS` = 14; a cópia fora do servidor (`BACKUP_S3_URI`) não tem prazo definido (G9); fotos não entram | Alojamento; `[FORNECEDOR DA CÓPIA EXTERNA]` | `.env.prod.example:102-110`; `docs/operacoes.md:98-118`                   |
| Erros da API (Sentry) — só 5xx, stack trace, caminho; sem utilizador, cabeçalhos, corpos, query, parâmetros SQL   | operador                                      | corrigir falhas · (f)                      | prazo do plano Sentry (G11)                                                                                            | **Sentry** (opcional)                       | `instrument.ts:11-28`; `docs/operacoes.md:272-275`                        |
| Erros da web (Sentry, servidor e browser) — sem IP, cabeçalhos, cookies, corpos, query                            | operador                                      | · (f)                                      | idem                                                                                                                   | **Sentry** (opcional)                       | `apps/web/src/instrumentation.ts:9-24`; `instrumentation-client.ts:12-27` |
| Erros da app (Sentry RN) — stack trace, modelo/SO/versão da app, migalhas (R19: só navegação e pedidos sem query) | operador                                      | · (f)                                      | idem                                                                                                                   | **Sentry** (opcional)                       | `apps/mobile/app/_layout.tsx:26-35`                                       |
| **Novo**: estatísticas de admin                                                                                   | admins                                        | acompanhar se a app reúne animais · (f)    | não guardadas (calculadas a cada pedido, R15)                                                                          | —                                           | §5                                                                        |

### 2.3 Subcontratantes e terceiros (tudo o que sai do servidor)

| Destino                                                                                                                        | O que recebe                                                                                                                                                                                                                                                                                                                           | Quando                                                                                    | Papel provável                                                        | Evidência / nota                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `[FORNECEDOR DE ALOJAMENTO]` (VPS; BD gerida opcional)                                                                         | tudo o que está na BD                                                                                                                                                                                                                                                                                                                  | sempre                                                                                    | subcontratante                                                        | `docs/operacoes.md` §3                                                                                                                 |
| `[FORNECEDOR DE ARMAZENAMENTO]` (MinIO próprio ou S3 externo)                                                                  | fotos (originais por instantes, variantes)                                                                                                                                                                                                                                                                                             | uploads                                                                                   | subcontratante (ou nenhum, com MinIO no mesmo VPS)                    | `docs/operacoes.md:73`                                                                                                                 |
| `[FORNECEDOR DE EMAIL]` (SMTP)                                                                                                 | email + código de recuperação; email + aviso de ligação ao Google (decisão 265)                                                                                                                                                                                                                                                        | "Esqueci-me da password"; ligar a conta ao Google                                         | subcontratante                                                        | `mail.service.ts:36`; `.env.prod.example:69-74`                                                                                        |
| Expo (650 Industries, EUA) — Expo Push Service                                                                                 | token de push, título/corpo/`data` das pushes                                                                                                                                                                                                                                                                                          | cada push                                                                                 | subcontratante; **transferência para os EUA** (G12)                   | `push.service.ts:81-94`                                                                                                                |
| Google — Firebase Cloud Messaging                                                                                              | idem (a Expo entrega via FCM)                                                                                                                                                                                                                                                                                                          | cada push                                                                                 | subcontratante; transferência (G12)                                   | `apps/mobile/google-services.json` (fora do git)                                                                                       |
| Google — Maps SDK for Android (`react-native-maps`)                                                                            | IP do telemóvel, metadados do pedido, identificador pseudónimo do SDK, falhas do SDK, área do mapa pedida                                                                                                                                                                                                                              | cada ecrã com mapa                                                                        | responsável independente para os fins da Google (G12)                 | `app.config.ts:9`, `:51`; [divulgação da Google](https://developers.google.com/maps/documentation/android-sdk/play-data-disclosure)    |
| Google — Iniciar sessão com o Google (SDK Google Sign-In na app, `@react-native-google-signin/google-signin`; Google Identity) | o que a pessoa faz no ecrã de contas do Google, a identificação do Patudos (cliente OAuth) e os dados do telemóvel que o SDK dos Google Play Services usa. O Patudos recebe do Google: `sub`, email, se está verificado, `hd` (não guardado), nome e, no token, `picture`/`given_name`/`family_name` (nem usados nem guardados) (§2.2) | só quando a pessoa toca em "Continuar com o Google" ou confirma o apagamento com o Google | responsável independente (G12)                                        | o servidor do Patudos só descarrega os certificados públicos do Google (`www.googleapis.com`); nunca lhe envia dados. Decisões 233–254 |
| Servidor de tiles OSM (por omissão `tile.openstreetmap.org`, OSMF, Reino Unido)                                                | IP e user-agent de **quem visita** a web, área do mapa                                                                                                                                                                                                                                                                                 | páginas `/a`, `/q`, `/o` com mapa                                                         | terceiro independente (G13)                                           | `apps/web/src/components/leaflet-icon.ts:25-26`                                                                                        |
| Sentry (Functional Software, região escolhida na criação)                                                                      | §2.2, linhas Sentry                                                                                                                                                                                                                                                                                                                    | só com DSN                                                                                | subcontratante; região UE recomendada (`docs/operacoes.md:269`) (G11) | —                                                                                                                                      |
| Google Maps / OSM (ligação "Direções")                                                                                         | o destino; abre na app/site da Google                                                                                                                                                                                                                                                                                                  | só quando a pessoa toca                                                                   | ação do utilizador, fora da app                                       | decisão 136                                                                                                                            |
| Overpass API                                                                                                                   | nada pessoal (consulta de veterinários de Portugal, manual)                                                                                                                                                                                                                                                                            | importação manual                                                                         | —                                                                     | `docs/operacoes.md` §10                                                                                                                |

Não há SDK de analítica, publicidade ou atribuição em nenhuma app (`apps/mobile/package.json`,
`apps/web/package.json`) — dizê-lo na política e no Data safety.

### 2.4 Lacunas (decisões do responsável; nada disto é implementado neste item)

| #   | Lacuna                                                                                                                                         | Hoje                                                                                        | Proposta (para o responsável aprovar)                                                                                                                                                                                     |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1  | `RefreshToken` e `PasswordResetCode` antigos                                                                                                   | nunca apagados                                                                              | cron diário: apagar refresh expirados/revogados há > 30 dias e códigos com > 24 h                                                                                                                                         |
| G2  | Inbox (`Notification`)                                                                                                                         | nunca apagado                                                                               | apagar lidas com > 90 dias e todas com > 1 ano (o limite diário de push só olha 24 h)                                                                                                                                     |
| G3  | Uploads nunca concluídos no bucket `incoming` (originais **com EXIF/GPS**) e `Photo` `PENDING`/`FAILED`                                        | apagados ao fim de 7 dias (#55)                                                             | **resolvida no #55** (decisão 276): o `PhotoCleanupCron` apaga a linha `Photo` e os objetos (também o original no `incoming`) das fotos sem ligação há mais de 7 dias                                                     |
| G4  | Locais exatos e `ipHash` depois de resolvido (alertas `FOUND`/`CANCELLED`, encontrados `REUNITED`/`CLOSED`, avistamentos, leituras da coleira) | ficam enquanto a conta/animal existir; a página `/a` de um `FOUND` fica pública para sempre | `ipHash` a `NULL` ao fim de 30 dias; 6 meses depois de resolvido, ponto exato → ponto público e telefones/notas anónimas apagados; página `/a` de um `FOUND` fora do ar ao fim de 90 dias                                 |
| G5  | Tokens de push de telemóveis abandonados                                                                                                       | ficam até a Expo os rejeitar                                                                | apagar `Device` com `lastSeenAt` > 180 dias                                                                                                                                                                               |
| G6  | Conversa de um dono de contexto que apaga a conta                                                                                              | apagada (cascata `ownerId`) — o outro perde o histórico                                     | aceitar (é o RGPD do dono) e dizê-lo nos termos                                                                                                                                                                           |
| G7  | Contas suspensas e contas inativas                                                                                                             | ficam indefinidamente                                                                       | avisar e apagar contas sem sessão há 2 anos; suspensas: apagar ao fim de 1 ano salvo processo em curso                                                                                                                    |
| G8  | Denúncias resolvidas                                                                                                                           | ficam                                                                                       | anonimizar `details` 1 ano depois de resolvidas                                                                                                                                                                           |
| G9  | Logs (14 dias) e cópia externa dos backups                                                                                                     | dependem da configuração do servidor; a cópia externa não tem prazo                         | logs no `journald` com retenção por idade (`MaxRetentionSec`) como em `docs/operacoes.md` §8 — rotação só por tamanho não cumpre os 14 dias (decisão 224) e uma regra de expiração (14 dias) no bucket de `BACKUP_S3_URI` |
| G10 | Retenção no fornecedor de SMTP                                                                                                                 | desconhecida                                                                                | escolher fornecedor com retenção curta e DPA                                                                                                                                                                              |
| G11 | Sentry: região, prazo, IP                                                                                                                      | depende da conta                                                                            | organização na **região UE**, "Prevent Storing of IP Addresses" ligado nos três projetos, prazo do plano escrito na política                                                                                              |
| G12 | Transferências para os EUA (Expo, Google)                                                                                                      | sem base documentada                                                                        | confirmar o mecanismo (Quadro de Privacidade de Dados UE-EUA ou cláusulas contratuais-tipo) nos termos de cada fornecedor e preencher `[MECANISMO DE TRANSFERÊNCIA]`                                                      |
| G13 | IP dos visitantes da web no servidor de tiles da OSMF                                                                                          | sai para o Reino Unido (adequação)                                                          | aceitar e dizer, ou usar um fornecedor de tiles próprio/contratado (`NEXT_PUBLIC_OSM_TILES`); a política de uso da OSMF também desaconselha tráfego de produção pesado                                                    |
| G14 | Fotografias de conteúdo apagado (publicações, animais, avatar, logótipo, avistamentos)                                                         | ficavam                                                                                     | **resolvida no #55**: apagadas com o conteúdo; as não usadas, ao fim de 7 dias (decisão 276)                                                                                                                              |

### 2.5 No dispositivo e no browser

- **App**: `expo-secure-store` — tokens de sessão (`src/auth/token-storage.ts`), perfil (`user-storage.ts`), idioma
  (`i18n/locale-storage.ts`); AsyncStorage — fila offline com cópias das fotos em `Paths.document/outbox`
  (`src/offline/outbox-store.ts`, apagada com `clearOutbox()` ao terminar sessão pelo utilizador; a saída forçada mantém-na para o mesmo utilizador), preferências do mapa
  (`features/map/map-prefs.ts`), leituras enviadas (`features/qr/sent-scans-store.ts`), "Tenho este animal" já
  tratados (`features/alerts/handled-have-it-store.ts`), estado do pedido de push (`notifications/push-prompt.ts`).
  Permissões: localização só em primeiro plano, notificações, fotos pelo seletor (R22). Sem câmara.
- **Web**: sem cookies nem `localStorage` (nenhum uso em `apps/web/src`); por isso **sem banner de cookies**. O
  Sentry do browser, se ligado, não usa cookies.

---

## 3. Modelo de dados

```prisma
model User {
  // …
  /// When the account accepted the terms (registration). Null = account created before decision 186.
  termsAcceptedAt DateTime?
  /// LEGAL_VERSION (YYYY-MM-DD) shown at registration; one of LEGAL_VERSIONS.
  termsVersion    String?
}
```

Migração `…_terms_acceptance` (só `ALTER TABLE "User" ADD COLUMN` ×2; sem índices). Correr
`scripts/check-migration-drift.sh` (não há índices manuais novos). Seed: os utilizadores do seed ficam com `null`
(o seed não passa pelo registo).

---

## 4. Contratos partilhados (`packages/shared`)

- `src/legal.ts` (exportado no `index.ts`): `LEGAL_VERSION`, `LEGAL_VERSIONS`, `LEGAL_PATHS = { privacy:
'/privacidade', terms: '/termos', deleteAccount: '/privacidade#apagar-conta' } as const`.
- `src/api/auth.ts`: `registerBodySchema` += `termsVersion: z.enum(LEGAL_VERSIONS)` (obrigatório). O
  `registerFormSchema` da app acrescenta-o sozinho a partir de `LEGAL_VERSION` (não é um campo do formulário).
- `src/api/admin-stats.ts`:
  - `STATS_PRESETS = [7, 30, 90] as const`, `STATS_MAX_DAYS = 366`, `STATS_MIN_DATE = '2020-01-01'`;
  - `resolveStatsRange(input, todayIso)` (R12), pura, reutiliza `addDaysIso`/`daysBetweenIso`/`isIsoDate` do
    `health-booklet-rules.ts`;
  - `adminStatsSchema`:

```ts
export const adminStatsSchema = z.object({
  range: z.object({
    from: isoDate,
    to: isoDate,
    days: z.number().int(),
    timeZone: z.literal('Europe/Lisbon'),
  }),
  generatedAt: z.iso.datetime(),
  alerts: z.object({
    created: z.number().int(),
    found: z.number().int(),
    cancelled: z.number().int(),
    stillActive: z.number().int(),
    foundRate: z.number().nullable(), // 0–1, 3 decimals
    medianHoursToFound: z.number().nullable(), // 1 decimal
    foundInRange: z.number().int(),
    notifiedMedian: z.number().nullable(),
  }),
  sightings: z.object({
    created: z.number().int(),
    perAlertMean: z.number().nullable(), // 1 decimal
    perAlertMedian: z.number().nullable(),
  }),
  now: z.object({ activeAlerts: z.number().int(), activeAlertZones: z.number().int() }),
  users: z.object({ created: z.number().int() }),
  foundReports: z.object({ created: z.number().int() }),
  qrScans: z.object({ created: z.number().int() }),
});
```

---

## 5. API — estatísticas (`GET /v1/admin/stats`)

### 5.1 Rota

`GET /admin/stats?from=YYYY-MM-DD&to=YYYY-MM-DD` · `@ApiTags('admin')` · `@ApiBearerAuth()` · `@Roles('ADMIN')` ·
`@ApiOkResponse({ type: AdminStatsDto })`. `AdminStatsQueryDto` só tem `@IsOptional() @IsString()` em `from`/`to`
(as regras ficam no `resolveStatsRange`, como a decisão 162 fez no boletim, para os códigos estáveis chegarem a
`details[].constraints`). Respostas: 200, 401, 403 `FORBIDDEN`, 422 `VALIDATION_ERROR`. O serviço usa o `CLOCK`
(`common/clock.ts`) para o "hoje" de Lisboa — o e2e não depende dele porque passa sempre `from`/`to` (exceto o caso
"por omissão", que verifica só `days = 30` e `to = lisbonTodayIso(now)`).

### 5.2 SQL (`admin-stats.repository.ts`, um `$queryRaw`)

```sql
WITH b AS (
  SELECT ((${from}::date)::timestamp     AT TIME ZONE 'Europe/Lisbon') AT TIME ZONE 'UTC' AS lo,
         ((${to}::date + 1)::timestamp   AT TIME ZONE 'Europe/Lisbon') AT TIME ZONE 'UTC' AS hi
),
a AS (
  SELECT la.id, la.status, la."createdAt", la."resolvedAt", la."notifiedCount"
  FROM "LostAlert" la, b WHERE la."createdAt" >= b.lo AND la."createdAt" < b.hi
),
s AS (
  SELECT a.id, count(si.id)::int AS n FROM a LEFT JOIN "Sighting" si ON si."alertId" = a.id GROUP BY a.id
)
SELECT
  (SELECT count(*)::int FROM a)                                 AS "alertsCreated",
  (SELECT count(*)::int FROM a WHERE status = 'FOUND')          AS "alertsFound",
  (SELECT count(*)::int FROM a WHERE status = 'CANCELLED')      AS "alertsCancelled",
  (SELECT count(*)::int FROM a WHERE status = 'ACTIVE')         AS "alertsStillActive",
  (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM "resolvedAt" - "createdAt") / 3600)
     FROM a WHERE status = 'FOUND' AND "resolvedAt" IS NOT NULL) AS "medianHoursToFound",
  (SELECT count(*)::int FROM "LostAlert" la, b
     WHERE la.status = 'FOUND' AND la."resolvedAt" >= b.lo AND la."resolvedAt" < b.hi) AS "alertsFoundInRange",
  (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY "notifiedCount")
     FROM a WHERE "notifiedCount" IS NOT NULL)                  AS "notifiedMedian",
  (SELECT count(*)::int FROM "Sighting" si, b WHERE si."createdAt" >= b.lo AND si."createdAt" < b.hi) AS "sightingsCreated",
  (SELECT avg(n)::float8 FROM s)                                AS "sightingsPerAlertMean",
  (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY n) FROM s) AS "sightingsPerAlertMedian",
  (SELECT count(*)::int FROM "LostAlert" WHERE status = 'ACTIVE') AS "activeAlertsNow",
  (SELECT count(*)::int FROM "AlertZone" WHERE enabled AND location IS NOT NULL) AS "activeAlertZonesNow",
  (SELECT count(*)::int FROM "User" u, b WHERE u."createdAt" >= b.lo AND u."createdAt" < b.hi) AS "usersCreated",
  (SELECT count(*)::int FROM "FoundReport" f, b WHERE f."createdAt" >= b.lo AND f."createdAt" < b.hi) AS "foundReportsCreated",
  (SELECT count(*)::int FROM "QrScan" q, b WHERE q."createdAt" >= b.lo AND q."createdAt" < b.hi) AS "qrScansCreated"
```

Parâmetros só pelo template do `$queryRaw` (nunca `$queryRawUnsafe`). O serviço converte e arredonda (R14):
`foundRate = created ? round3(found / created) : null`, `round1` nas horas e na média.

---

## 6. API — aceitação dos termos

- `RegisterDto.termsVersion`: `@ApiProperty({ enum: LEGAL_VERSIONS })` + `@IsIn(LEGAL_VERSIONS)`.
- `AuthService.register` (`auth.service.ts:50`): `termsAcceptedAt: new Date()`, `termsVersion: dto.termsVersion`.
- `UsersService.exportData`: `user.termsAcceptedAt`, `user.termsVersion`.
- Testes e scripts que registam: `test/helpers.ts` (`registerUser`), `auth.e2e-spec.ts`,
  `auth-rate-limit.e2e-spec.ts`, `contract.e2e-spec.ts` passam `termsVersion: LEGAL_VERSION`.

---

## 7. Web — páginas legais e rodapé

### 7.1 Ficheiros

- `src/lib/legal/status.ts` (`LEGAL_DRAFT`), `placeholders.ts` (`LEGAL_PLACEHOLDERS`), `types.ts`
  (`LegalDocument`, blocos), `privacy.ts`, `terms.ts`, `format.ts` (`formatLegalDate('2026-10-30')` →
  "30 de outubro de 2026", sem `Date` com fuso: parse manual do `YYYY-MM-DD`).
- `src/components/LegalDocument.tsx` (server component: `<article>` com `<h1>`, faixa de rascunho
  `role="note"` quando `LEGAL_DRAFT`, linha "Última atualização: … · Versão …", índice de secções com âncoras,
  `<section id>` com `<h2>`, tabelas com `<caption>` e `<th scope="col">`, `<mark>` nos marcadores),
  `src/components/SiteFooter.tsx`.
- `src/app/privacidade/page.tsx`, `src/app/termos/page.tsx`: `dynamic = 'force-static'`, `metadata` com `title`,
  `description`, `alternates.canonical` e `robots` (R2).
- `copy.ts` += `footer: { label, privacy, terms, deleteAccount, copyright }`, `legal: { draftBanner: 'Rascunho —
rever com jurista antes de publicar', updated: 'Última atualização: {{date}}', version: 'Versão {{version}}',
contents: 'Nesta página' }`.
- `globals.css`: estilos do rodapé, da faixa (contraste AA), das tabelas (rolagem horizontal **dentro** da tabela em
  ecrãs estreitos, nunca da página), de `<mark>`.

### 7.2 Conteúdo de `/privacidade` (secções e âncoras; o texto sai de §2)

1. `quem-somos` — responsável `[NOME DO RESPONSÁVEL]`, `[NIF DO RESPONSÁVEL]`, `[MORADA DO RESPONSÁVEL]`; contacto
   `[EMAIL DE PRIVACIDADE]`; EPD `[EPD OU NÃO APLICÁVEL]`. Âmbito: app Patudos, a web e quem usa os formulários
   anónimos da web.
2. `apagar-conta` — R4 (em destaque, com o nome "Patudos" como na ficha da Play).
3. `dados` — uma tabela por grupo de §2.2 (dado · para quê · fundamento · prazo), em linguagem simples.
4. `publico` — o que é público e o que nunca é (tabela de PLAN §2 reescrita: zona nunca; último local exato
   enquanto o alerta está ativo; encontrados/avistamentos aproximados; microchip, email, telefone e boletim nunca).
5. `localizacao` — quando a app pede a localização, que fica só em primeiro plano, o desvio aplicado.
6. `partilha` — §2.3 inteiro (subcontratantes e terceiros), com `[FORNECEDOR …]`.
7. `transferencias` — EUA (Expo, Google) com `[MECANISMO DE TRANSFERÊNCIA]`; Reino Unido (OSMF, decisão de
   adequação).
8. `conservacao` — o que o código faz hoje (§2.2) + cópias de segurança 14 dias + logs 14 dias; os prazos ainda não
   decididos (§2.4) escrevem-se como "enquanto a conta existir" — **nunca** um prazo que o código não cumpre.
9. `direitos` — acesso e portabilidade (Perfil → Exportar os meus dados), retificação (Editar perfil), apagamento
   (`#apagar-conta`), limitação, oposição (ao que é interesse legítimo), retirar consentimento (permissões do
   telemóvel, notificações, zona de alerta), reclamação à **CNPD** (`https://www.cnpd.pt`); resposta em um mês.
10. `menores` — `[IDADE MÍNIMA]` (R21).
11. `seguranca` — HTTPS, argon2id, fotos sem EXIF, desvio de localizações, IP só em hash, sem analítica/publicidade.
12. `cookies` — a web não usa cookies nem armazenamento local; a app guarda no telemóvel o que §2.5 diz.
13. `alteracoes` — versão, data, como se avisa (app/email) `[COMO SE AVISAM ALTERAÇÕES]`.

### 7.3 Conteúdo de `/termos` (esboço; o jurista revê tudo)

`objeto` (o serviço; gratuito; sem publicidade) · `conta` (dados verdadeiros, uma pessoa por conta, password,
`[IDADE MÍNIMA]`) · `organizacoes` (verificação manual, o selo não é aval nem parceria, retirada a qualquer
momento) · `conduta` (proibido: alertas falsos, burlas, pedir dinheiro adiantado, vender animais, conteúdo ilegal,
dados de terceiros sem autorização; o aviso de burlas do chat) · `conteudo` (o utilizador mantém os direitos e dá à
Patudos licença para o mostrar no serviço; fotos de terceiros só com autorização) · `perdidos-achados` (a Patudos
não garante reencontros nem verifica avistamentos; recompensas são entre utilizadores; nunca pagar antes de ver o
animal; em caso de dúvida, SIAC e autoridades) · `saude` (o boletim é um registo pessoal, não aconselhamento
veterinário; lembretes por melhor esforço) · `moderacao` (denúncias, ocultação, suspensão, recurso para
`[EMAIL DE CONTACTO]`) · `fim` (apagar a conta a qualquer momento; o que acontece às conversas — G6) ·
`responsabilidade` (`[LIMITAÇÃO DE RESPONSABILIDADE — JURISTA]`) · `lei` (lei portuguesa; foro
`[FORO]`; resolução alternativa de litígios de consumo `[ENTIDADE RAL]`, Lei 144/2015) · `contacto`.

---

## 8. Mobile

- `src/lib/legal-links.ts`: `webOrigin()` (lê `process.env.EXPO_PUBLIC_WEB_URL`, tira a `/` final, aceita só
  `http(s)`), `legalUrl(kind)`; `openLegal(kind)` = `Linking.openURL(...).catch(() => undefined)`.
- `components/ui/LegalLinks.tsx`: as duas `TextLink` (`testID` `legal-privacy`, `legal-terms`), `null` sem origem.
- `app/(auth)/register.tsx`: R7 — texto `auth.register.termsNote` + `<LegalLinks />`; o `mutate` envia
  `termsVersion: LEGAL_VERSION` (pelo `registerFormSchema`).
- `app/(tabs)/profile.tsx`: R8 — `ActionRow`s `profile-privacy`/`profile-terms` (com sessão) e `<LegalLinks />`
  no `SignedOutProfile`; entrada `admin-stats` (R18) no bloco `isAdmin`. `ActionRow` ganha `trailingIcon?` para o
  `open-outline`.
- `app/admin/stats.tsx` + `features/admin/stats-queries.ts` (`useAdminStats(days)`), `features/admin/stats-format.ts`,
  `api/admin.ts` += `stats({ from, to })` com `adminStatsSchema`. Estados: a carregar (`StateView loading`), erro
  com "Tentar outra vez", sem permissão (`AdminGate`); "vazio" não existe (zeros são dados) — com `alerts.created
= 0` os campos derivados mostram "—". Legenda R15 e "De {{from}} a {{to}} (dias de Lisboa)". `testID`s:
  `stats-range`, `stats-alerts-created`, `stats-found-rate`, `stats-median-hours`, `stats-sightings-mean`,
  `stats-active-alerts`, `stats-active-zones`.
- `app/_layout.tsx`: `Sentry.init({ …, beforeBreadcrumb: scrubBreadcrumb })` (R19).
- `app.config.ts`: R6 (falha `production` sem `EXPO_PUBLIC_WEB_URL`; aviso nos outros); R22 se for preciso.
- `apps/mobile/.env.example`: `EXPO_PUBLIC_WEB_URL=` com comentário (emulador `http://10.0.2.2:3001`, produção
  `https://<WEB_HOST>`, vazio = ligações legais escondidas, obrigatório no build `production`).

---

## 9. i18n (`packages/shared/src/i18n/{pt-PT,en}`; paridade testada)

- `auth.ts`: `register.termsNote` ("Ao criar conta aceitas os Termos de utilização e confirmas que leste a Política
  de privacidade. Podes apagar a conta a qualquer momento." / "By creating an account you accept the Terms of use
  and confirm you have read the Privacy policy. You can delete your account at any time." — a política informa, não
  se aceita: decisão 227); **remove** `register.privacyNote`.
- `common.ts`: `legal.privacy` ("Política de privacidade"), `legal.terms` ("Termos de utilização"),
  `legal.opensBrowser` (dica acessível "Abre no navegador").
- `moderation.ts`: `stats.*` — `title` ("Estatísticas"), `entry`, `range.{7,30,90}` ("7 dias"…), `rangeLabel`,
  `caption` (R15), `sections.{alerts,sightings,now,other}`, `alerts.{created,found,cancelled,stillActive,foundRate,
medianToFound,foundInRange,notifiedMedian}`, `sightings.{created,perAlertMean,perAlertMedian}`,
  `now.{activeAlerts,activeZones}`, `other.{users,foundReports,qrScans}`, `units.{hours,days}`, `noData` ("sem
  dados"), `loadError`.

---

## 10. `docs/lancamento.md` (fatia D; em português)

Secções, por esta ordem:

1. **Antes de começar** — o que tem de existir: conta de programador Google Play (pessoal ou organização; a
   pessoal tem a regra de §10.7), domínio e web em produção com `/privacidade` sem rascunho, API em produção, build
   `production` (AAB) com `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_WEB_URL`, `EXPO_PUBLIC_SENTRY_DSN` (opcional),
   `GOOGLE_MAPS_ANDROID_API_KEY` (restrita ao pacote `pt.patudos.app` **e** ao SHA-1 da chave de assinatura da Play,
   não só ao da chave de upload), `google-services.json`, `EXPO_PROJECT_ID`, `WEB_HOST`.
2. **Ficha da loja** (pt-PT e en; contagens verificadas com um `node -e` no momento de escrever):
   - Nome (≤ 30): "Patudos: Perdidos e Achados" (27) · "Patudos: Lost & Found pets" (26).
   - Descrição curta (≤ 80): "Alertas de animais perdidos perto de ti, coleira QR e a rede dos teus patudos." (78)
     · "Lost pet alerts near you, QR collar tags and a social network for your pets." (76).
   - Descrição completa (≤ 4000), estrutura: perdeu-se um animal (alerta em ≤ 30 s com a ficha pré-preenchida,
     push a quem tem zona de alerta perto, página partilhável onde se diz "Vi este animal" sem app, avistamentos no
     mapa, chat sem expor o número, cartaz A4 com QR) · encontraste um animal (registo com correspondências
     imediatas, veterinários/abrigos/canis mais próximos para ler o microchip) · coleira QR · o dia a dia (perfil,
     feed "Perto de ti", boletim de saúde com lembretes) · organizações verificadas · privacidade (zona nunca
     pública, locais aproximados, microchip/email/telefone nunca mostrados, fotos sem EXIF, exportar e apagar a
     conta na app) · "Sem anúncios." Só afirmações que o código cumpre (§2); nada de "dados na UE" (R7).
   - Categoria: **Estilo de vida** (proposta; "Social" é a alternativa) · etiquetas: animais de estimação.
   - Contactos: `[EMAIL DE SUPORTE]`, site `https://<WEB_HOST>`, política `https://<WEB_HOST>/privacidade`.
   - Ícone 512×512, gráfico de destaque 1024×500 (a fazer: `[GRÁFICO DE DESTAQUE]`).
3. **Classificação de conteúdo (IARC)** — tipo: rede social/comunicação; os utilizadores interagem (chat,
   comentários): sim; partilha a localização com outros utilizadores: **sim** (último local visto público);
   compras digitais: não; conteúdo gerado moderado: denúncias + bloqueios + suspensão; sem violência, jogo,
   drogas. Esperado: classificação baixa com os descritores "Os utilizadores interagem" e "Partilha a localização".
4. **Público-alvo e conteúdo** — 16 e mais (R21); não se dirige a crianças; sem anúncios; app de notícias: não;
   app governamental: não; funcionalidades financeiras: nenhuma; **declaração de apps de saúde**: sem funcionalidades
   de saúde humana (o boletim é veterinário) — confirmar no formulário; acesso à app: login necessário → criar uma
   **conta de revisão** em produção (`[CONTA DE REVISÃO]`) e pô-la em "Acesso à app" com instruções.
5. **Segurança dos dados (Data safety)**, pergunta a pergunta, a partir de §2
   ([ajuda da Play](https://support.google.com/googleplay/android-developer/answer/10787469)):
   - Recolhe ou partilha dados dos tipos obrigatórios? **Sim.** Encriptados em trânsito? **Sim** (HTTPS pelo Caddy;
     confirmar que `EXPO_PUBLIC_API_URL`/`S3_PUBLIC_ENDPOINT` de produção são `https`). Criação de conta: **nome de
     utilizador e palavra-passe** (email) — acrescentar Google quando o item 6 entrar. URL de apagamento:
     `https://<WEB_HOST>/privacidade#apagar-conta`. Apagar dados sem apagar a conta: **sim** (publicações, animais,
     boletim, alertas, fotos — na app; o mesmo URL).
   - Tabela por tipo (Recolhido · Partilhado · Efémero · Obrigatório/opcional · Finalidades):
     Localização aproximada (zona de alerta, local das publicações) — sim · não · não · opcional · Funcionalidade
     da app · Localização precisa (alerta, avistamentos, encontrados, coleira, GPS para "perto de ti") — sim · não ·
     não · opcional · Funcionalidade · Nome — sim · não · não · obrigatório · Gestão da conta, Funcionalidade ·
     Endereço de email — sim · não · não · obrigatório · Gestão da conta · Número de telefone — sim · não · não ·
     opcional · Funcionalidade · Morada (organizações) — sim · não · não · opcional · Funcionalidade · Outras
     informações (NIF de organizações) — sim · não · não · opcional · Prevenção de fraude, segurança e conformidade
     · Fotos — sim · não · não · opcional · Funcionalidade · Outras mensagens na app (chat) — sim · não · não ·
     opcional · Funcionalidade · Outro conteúdo gerado pelo utilizador (publicações, comentários, alertas, notas,
     boletim, denúncias) — sim · não · não · opcional · Funcionalidade · Outras ações (gostos, seguir, bloquear) —
     sim · não · não · opcional · Funcionalidade · Registos de falhas e Diagnóstico (Sentry, SDK do Google Maps) —
     sim · não · não · obrigatório · Análise · IDs do dispositivo ou outros (token de push; identificador do SDK do
     Google Maps) — sim · não · não · obrigatório · Funcionalidade, Análise.
     Não recolhidos: informações financeiras (a recompensa é um valor do alerta, não dados financeiros), saúde e
     fitness (o boletim é do animal), contactos, calendário, áudio, ficheiros, histórico de navegação/pesquisa,
     apps instaladas.
   - "Partilhado" = não em todos: os subcontratantes (§2.3) e o que o próprio publica não contam como partilha para
     a Play; o SDK do Google Maps conta como **recolha** (confirmar na divulgação da Google — §14).
   - Revisão de segurança independente: não. Política de famílias: não aplicável.
6. **Capturas de ecrã** — telemóvel (2–8; para destaque, ≥ 4 com ≥ 1080 px), build `preview` com a API de
   produção ou o seed, barra de estado limpa (modo demo do Android), fotos de animais **reais com direitos** (o
   seed só tem patas geradas — `[FOTOS PARA AS CAPTURAS]`):
   1. Mapa do Porto com alertas, encontrados e organizações (Rui).
   2. Alerta do Bolinhas com o trilho de avistamentos (Ana).
   3. "Dar como desaparecido" pré-preenchido (Ana).
   4. "Encontrei um animal" → correspondências imediatas + veterinários perto (Rui).
   5. Feed "Perto de ti" (Joana).
   6. Ficha do Bolinhas com o separador Saúde e "Próximos cuidados" (Ana).
   7. Coleira QR (Ana).
   8. Chat com o aviso de burlas (Ana ↔ Rui).
      Tablet de 7"/10": opcional (a app não tem layout de tablet; não pedir destaque em tablets).
7. **Teste fechado** — contas pessoais criadas depois de 13/11/2023: pelo menos **12 testadores** inscritos no teste
   fechado **sem interrupção durante 14 dias** antes de pedir acesso à produção; quem sai antes dos 14 dias não
   conta e uma reinscrição recomeça a contagem
   ([Google Play, "App testing requirements for new personal developer accounts"](https://support.google.com/googleplay/android-developer/answer/14151465),
   consultado a 30-10-2026). Checklist: lista de emails (Grupo Google) com ≥ 15 pessoas (margem); faixa "Teste
   fechado"; AAB `production` com `targetSdkVersion` ≥ 36 (obrigatório para apps novas desde 31-08-2026 —
   [requisitos de API alvo](https://developer.android.com/google/play/requirements/target-sdk)); verificar no AAB
   as permissões (R22) e que não há `ACCESS_BACKGROUND_LOCATION`; ficha, classificação, público-alvo, Data safety
   e acesso à app preenchidos; enviar o link de inscrição; guião para os testadores (os fluxos de
   `docs/testar-no-telemovel.md`); recolher feedback; registar o dia de início e o 15.º dia; ao fim, o pedido de
   produção pede respostas sobre o teste — guardar notas do que mudou.
8. **TODOs do responsável** — §14 inteiro, como checklist.

`docs/operacoes.md` ganha uma linha no topo a apontar para `docs/lancamento.md`, e em §8 os dois pontos do Sentry de
G11.

---

## 11. Testes (test-first)

**Shared (Vitest)** — `admin-stats.test.ts`: por omissão (30 dias até hoje), só `from`, só `to`, `from = to`
(1 dia), 366 dias passa e 367 falha, `from > to`, `to = hoje + 2`, `from < 2020-01-01`, datas inválidas
(`2024-02-30`, `2024-13-01`, texto), 29/02/2024. `legal.test.ts`: `LEGAL_VERSION` está em `LEGAL_VERSIONS`,
formato `YYYY-MM-DD`. Paridade i18n (o teste existente).

**API unitários (Vitest)** — `admin-stats.service.spec.ts` (repositório falso): arredondamentos, `foundRate` com
`created = 0` → `null`, medianas `null`/`NaN` → `null`, 422 com `details` vindos do `resolveStatsRange`.

**API e2e** — `test/admin-stats.e2e-spec.ts`:

1. Anónimo → 401; utilizador `USER` → 403 `FORBIDDEN`; conta de organização **verificada** → 403.
2. 422 `VALIDATION_ERROR` com `details[].field`/`constraints` para cada regra de R12.
3. Por omissão: `range.days = 30`, `range.to` = hoje de Lisboa.
4. Coorte de julho de 2024 (R17), com dados criados por helpers e recuados por Prisma: 5 alertas — A (`FOUND`,
   resolvido 12 h depois, 3 avistamentos), B (`FOUND`, 36 h, 0), C (`CANCELLED`, 1), D (`ACTIVE`, 2), E criado a
   `2024-06-30T23:30Z` (`FOUND`, 6 h, 0, entra pela hora de Lisboa); fora: F a `2024-07-31T23:30Z` e G a
   `2024-06-30T22:30Z`. `notifiedCount` 4, 10, `null`, 2, 7. Um alerta antigo (março 2024) resolvido a 15/07/2024.
   Avistamentos com `createdAt` em julho e um fora. Esperado, **cada número**: `created 5`, `found 3`,
   `cancelled 1`, `stillActive 1`, `foundRate 0.6`, `medianHoursToFound 12`, `foundInRange 4`,
   `notifiedMedian 5.5`, `sightings.created` (contado), `perAlertMean 1.2`, `perAlertMedian 1`, e utilizadores,
   encontrados e leituras da coleira recuados para julho.
5. "Agora" por diferença: +1 alerta `ACTIVE`, +1 zona ligada com local, +0 por uma zona desligada e +0 por uma
   zona sem local; suspender um utilizador com alerta ativo e zona → os dois descem.
6. Sem PII: conjunto exato de chaves; nenhum UUID no corpo; apagar a conta dona do alerta A e repetir → `created 4`
   (R15).

`auth.e2e-spec.ts`: registo sem `termsVersion` → 422 (`field: 'termsVersion'`); versão desconhecida → 422; versão
válida grava `termsAcceptedAt` (≈ agora) e `termsVersion`. `me.e2e-spec.ts`: export com os dois campos.
`contract.e2e-spec.ts`: `GET /admin/stats` ↔ `adminStatsSchema`.

**Web (Vitest)** — `lib/legal/legal.test.ts`: os dois documentos têm `id`s únicos e em minúsculas sem acentos;
existem `apagar-conta`, `direitos`, `partilha`, `conservacao`; a secção `partilha` nomeia Expo, Firebase Cloud
Messaging, Google Maps, OpenStreetMap, Sentry, `[FORNECEDOR DE EMAIL]`, `[FORNECEDOR DE ALOJAMENTO]`; os marcadores
coincidem com `LEGAL_PLACEHOLDERS` (R3); a CNPD aparece; nada de "ficam na UE". `formatLegalDate`.
`components/legal-document.test.ts` (jsdom): faixa presente com `LEGAL_DRAFT`, `<mark>` nos marcadores, tabelas com
cabeçalhos. `components/site-footer.test.ts`: três ligações com os `href` de `LEGAL_PATHS`.

**Web (Playwright)** — `e2e/legal.spec.ts`: `/privacidade` e `/termos` → 200, `h1`, faixa "Rascunho — rever com
jurista antes de publicar", `meta[name=robots]` com `noindex`, "Última atualização" e "Versão 2026-10-30";
`/privacidade#apagar-conta` visível; nenhum pedido do browser à API (`page.on('request')`). Rodapé com as três
ligações em `/`, `/a/<slug do seed>`, `/q/<token do Bolinhas>`, `/o/associacao-patas-de-exemplo` e numa página 404;
clicar "Política de privacidade" no rodapé de `/a` abre a página. Largura de 360 px sem rolagem horizontal da
página.

**Mobile (Jest/RNTL)** — `lib/legal-links.test.ts` (sem variável → `null`; `ftp:` → `null`; `/` final; âncora
de apagar conta); `features/auth/RegisterScreen.test.tsx` (frase e duas ligações com a variável; sem ela só a frase;
tocar chama `Linking.openURL` com o URL certo; o registo envia `termsVersion`); `features/profile/ProfileLegal.test.tsx`
(linhas com sessão, ligações sem sessão, entrada "Estatísticas" só para ADMIN); `features/admin/AdminStats.test.tsx`
(a carregar, erro + tentar outra vez, sem permissão, números formatados em pt-PT, "—" com rótulo acessível, mudar
para 7 dias muda `from`/`to` do pedido); `stats-format.test.ts` (milhares, 0,6 → "60 %", 12 h, 50 h → "2,1 dias",
`null`); `lib/sentry-scrub.test.ts` (query e fragmento cortados em `http`/`fetch`/`xhr`/`navigation`; `console`,
`touch` e outros largados).

**Maestro** — `apps/mobile/.maestro/admin-stats.yaml` (novo): login da Ana → Perfil → `admin-stats` →
`stats-alerts-created` visível → `stats-range` 7 dias → `stats-found-rate` visível. Os 7 fluxos no emulador;
capturas do registo (com `EXPO_PUBLIC_WEB_URL=http://10.0.2.2:3001`), do Perfil e das estatísticas no relatório
da fatia C.

---

## 12. Documentação a atualizar no fim de cada fatia

- **PLAN.md**: §2 — linhas "Aceitação dos termos | `User.termsAcceptedAt`/`termsVersion` | nunca (só export)" e
  "Estatísticas de admin | não guardadas, só contagens | só admins"; parágrafo a remeter o inventário para esta
  especificação §2; §3 — `User` += `termsAcceptedAt?`, `termsVersion?`; §6 — Admin: `GET /admin/stats?from&to`;
  Web: `/privacidade`, `/termos`, rodapé; Auth: `POST /auth/register` exige `termsVersion`; §7 — nova entrada
  "Fase 5 — Pacote de lançamento (especificação: `docs/superpowers/plans/2026-10-30-launch-pack.md`)" com as
  fatias A–D; §8 — decisões 182–203 (já redigidas em §1) e as que surgirem a partir de 204; §9 — risco "páginas
  legais em rascunho até revisão jurídica".
- **CLAUDE.md**: API — "`admin-stats` (item 5): `GET /admin/stats` só ADMIN, contagens do estado atual da BD, um
  `$queryRaw` em `admin-stats.repository.ts`, intervalo por `resolveStatsRange` (shared, dias de Lisboa
  inclusivos); nunca linhas por utilizador nem SDK de analítica"; "`POST /auth/register` exige `termsVersion` ∈
  `LEGAL_VERSIONS`". Web — "Páginas legais `/privacidade` e `/termos` (estáticas, `force-static`); textos em
  `src/lib/legal/*.ts` (exceção ao `copy.ts`), marcadores `[MAIÚSCULAS]` listados em `LEGAL_PLACEHOLDERS`;
  `LEGAL_DRAFT` controla a faixa e o `noindex`; `SiteFooter` no layout"; "o inventário de dados
  (`docs/superpowers/plans/2026-10-30-launch-pack.md` §2) atualiza-se com cada dado pessoal novo, e com ele a
  política e o Data safety". Mobile — "`EXPO_PUBLIC_WEB_URL` + `lib/legal-links.ts` para as páginas legais (escondidas
  sem a variável; o build `production` falha sem ela); Sentry só com migalhas limpas (`sentry-scrub.ts`)".
  Comandos/URLs: `docs/lancamento.md`.
- `apps/mobile/.env.example` (§8), `docs/operacoes.md` (§10, último parágrafo), `docs/testar-no-telemovel.md`
  (tocar nas ligações legais do registo e do Perfil, com `EXPO_PUBLIC_WEB_URL` pela rede local).

---

## 13. Ordem de implementação

### Fatia A — API + shared

1. Shared: `legal.ts`, `registerBodySchema.termsVersion`, `api/admin-stats.ts` (+ testes), i18n de todas as
   fatias. Commit `feat(shared): legal version and admin stats contracts`.
2. Schema + migração dos termos + drift; registo, export, helpers de teste; e2e `auth`/`me`/contrato.
   Commit `feat(api): record terms acceptance at registration`.
3. Módulo `admin-stats` (repositório, serviço, controller, DTOs); unitários e `admin-stats.e2e-spec.ts`; contrato.
   Commit `feat(api): admin stats endpoint`. Verde: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`,
   drift; reconstruir `api` no compose + `pnpm db:deploy`.

### Fatia B — Web

4. `lib/legal/*` (com o inventário de §2 passado a texto), `LegalDocument`, páginas, Vitest.
   Commit `feat(web): privacy policy and terms pages (draft)`.
5. `SiteFooter`, CSS, Playwright `legal.spec.ts`. Commit `feat(web): site footer with legal links`. Verde:
   `pnpm --filter web test`, Playwright com `web` reconstruída.

### Fatia C — Mobile

6. `legal-links`, `LegalLinks`, registo, Perfil, `.env.example`, `app.config.ts` (R6); Jest.
   Commit `feat(mobile): legal links on register and profile`.
7. Ecrã de estatísticas + formatação + entrada; Jest; `admin-stats.yaml`.
   Commit `feat(mobile): admin stats screen`.
8. `sentry-scrub` (R19) e verificação das permissões do AAB/APK (R22); Jest.
   Commit `fix(mobile): scrub sentry breadcrumbs`. Verde: `pnpm --filter mobile test`, `typecheck` (Metro uma vez
   para as rotas tipadas), Maestro 7/7.

### Fatia D — Documentação

9. `docs/lancamento.md` (§10), `docs/operacoes.md`, PLAN.md, CLAUDE.md. Commit `docs: launch pack guide`.

---

## 14. TODOs do responsável (antes de tirar o rascunho e submeter)

Marcadores nas páginas (`LEGAL_PLACEHOLDERS`):

1. `[NOME DO RESPONSÁVEL]` — pessoa ou empresa responsável pelo tratamento.
2. `[NIF DO RESPONSÁVEL]`.
3. `[MORADA DO RESPONSÁVEL]`.
4. `[EMAIL DE PRIVACIDADE]` — também o endereço do pedido de apagamento (R4).
5. `[EMAIL DE CONTACTO]` (geral/moderação) e `[EMAIL DE SUPORTE]` (ficha da Play) — podem ser o mesmo.
6. `[EPD OU NÃO APLICÁVEL]` — encarregado de proteção de dados.
7. `[FORNECEDOR DE ALOJAMENTO]`, `[FORNECEDOR DE ARMAZENAMENTO]`, `[FORNECEDOR DE EMAIL]`,
   `[FORNECEDOR DA CÓPIA EXTERNA]` — com os DPA assinados.
8. `[MECANISMO DE TRANSFERÊNCIA]` — Expo e Google (G12).
9. `[IDADE MÍNIMA]` — proposta 16 (R21).
10. `[COMO SE AVISAM ALTERAÇÕES]`, `[LIMITAÇÃO DE RESPONSABILIDADE — JURISTA]`, `[FORO]`, `[ENTIDADE RAL]`.

Fora das páginas:

11. Revisão jurídica das duas páginas (fundamentos de §2 incluídos, caixa de aceitação sim/não — R5) e depois
    `LEGAL_DRAFT = false`; a URL tem de estar pública e sem rascunho **antes** de submeter.
12. Decidir as lacunas G1–G13 (§2.4) e atualizar a secção `conservacao` com o que for implementado.
13. Sentry: criar a organização na região UE, ligar "Prevent Storing of IP Addresses", DSNs
    (`SENTRY_DSN`, `WEB_SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `EXPO_PUBLIC_SENTRY_DSN`) — ou deixar desligado e
    tirar o Sentry da política e do Data safety.
14. Chave Google Maps de produção restrita ao pacote e ao SHA-1 da assinatura da Play; `google-services.json` e
    `EXPO_PROJECT_ID` de produção; `EXPO_PUBLIC_WEB_URL` e `WEB_HOST` no ambiente EAS `production`.
15. Conta de programador Google Play, conta de revisão em produção, 12+ testadores durante 14 dias seguidos.
16. Fotos reais (com direitos) para as capturas, gráfico de destaque 1024×500, rever os textos da ficha.
17. Confirmar as respostas do Data safety ligadas ao SDK do Google Maps contra a divulgação atual da Google.
18. Fluxo de reaceitação quando `LEGAL_VERSION` mudar (fora de âmbito aqui).
