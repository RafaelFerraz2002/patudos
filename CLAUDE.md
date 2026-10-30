# CLAUDE.md — Patudos

Rede social para animais de estimação + Perdidos & Achados. Mercado: Portugal (pt-PT, RGPD).
O plano, o modelo de dados, os endpoints e o estado das fases estão em [PLAN.md](PLAN.md) — atualizá-lo no fim de cada fase.

## Stack

- Monorepo pnpm 10 workspaces (`node-linker=hoisted`, por causa do Metro) + Turborepo
- `apps/api` NestJS 12 (ESM) + Prisma 7 (`@prisma/adapter-pg`) + PostgreSQL 16 (PostGIS + pgvector), class-validator, Swagger em `/docs`
- `apps/mobile` Expo SDK 57 (dev build com FCM, não Expo Go) + Expo Router, TanStack Query, Zustand, react-native-maps
- `apps/web` Next.js 16 (App Router, `output: standalone`) + Leaflet/OSM, só páginas públicas `/a/[slug]`, `/q/[token]` e `/o/[slug]` (organização verificada; `/p/[slug]`, perfil público: planeado, não implementado)
- `packages/shared` schemas zod, enums, i18n (pt-PT/en), lógica pura de correspondência — compilado para `dist/` (turbo trata da ordem)
- `packages/config` eslint flat config (ESLint 9), tsconfig base
- TypeScript 6.0 em todo o repositório

## Comandos (na raiz)

| Comando                                | O que faz                                                                                        |
| -------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `corepack enable pnpm && pnpm install` | preparar o ambiente (Node ≥ 22)                                                                  |
| `docker compose up --build`            | db, minio (+ buckets), mailpit, api, web do zero; sem `.env` usa defaults de dev                 |
| `pnpm dev`                             | api + web em modo dev (turbo)                                                                    |
| `pnpm --filter mobile dev`             | Metro para o dev build (`pnpm --filter mobile android` compila e instala)                        |
| `pnpm test`                            | testes unitários (Vitest na api/shared, Jest no mobile)                                          |
| `pnpm test:e2e`                        | e2e da API (Supertest) contra `docker-compose.test.yml` (Postgres na porta 5433)                 |
| `pnpm --filter web test`               | testes do web (Vitest: route handlers, formatação, `usePublicForm`, `FoundGuidance`)             |
| `pnpm --filter web test:e2e`           | Playwright da página pública contra web + API a correr com o seed (docs/operacoes.md §6)         |
| `maestro test apps/mobile/.maestro`    | fluxos Maestro de emergência no dev build (emulador/telemóvel + Metro)                           |
| `k6 run apps/api/load/public-smoke.js` | smoke test de carga dos endpoints públicos (fora da CI; com `PROXY_SECRET`, ver operacoes.md §7) |
| `pnpm lint` · `pnpm typecheck`         | ESLint · `tsc --noEmit`                                                                          |
| `pnpm format` · `pnpm format:check`    | Prettier                                                                                         |
| `pnpm db:migrate`                      | `prisma migrate dev` (dev; precisa de `apps/api/.env`)                                           |
| `pnpm db:deploy`                       | `prisma migrate deploy`                                                                          |
| `pnpm db:reset`                        | apaga e recria a BD de dev (destrutivo; só o programador o corre)                                |
| `pnpm seed`                            | dados realistas no Porto, Lisboa e Amarante (compila com `tsc` para `dist-seed/`)                |
| `pnpm --filter api places:import`      | importa veterinários/abrigos do OSM (manual; `--dry-run` primeiro; operacoes.md §10)             |

Antes da primeira execução local: `cp apps/api/.env.example apps/api/.env` e `pnpm --filter api prisma:generate`.
Contas de seed: `ana.silva@patudos.dev` (ADMIN), `rui.costa@`, `joana.pereira@`, `miguel.santos@`, `carla.mendes@`, `pedro.alves@patudos.dev` — password `patudos123`. Organizações (fictícias, mesma password): `patas.exemplo@patudos.dev` (associação verificada no Porto, `/o/associacao-patas-de-exemplo`, com 2 encontrados), `clinica.exemplo@patudos.dev` (veterinário verificado em Lisboa, `/o/clinica-veterinaria-exemplo-lisboa`), `canil.exemplo@patudos.dev` (canil municipal `PENDING` em Amarante, na fila de Ana). Bolinhas e Mia (Ana) têm boletim de saúde: um em atraso, um amanhã, histórico de peso (e o Thor do Rui um registo que Ana nunca vê); `pnpm seed` refresca as datas. Locais fictícios da orientação (veterinários, abrigos, um CRO) no Porto, Gaia, Lisboa, Loures e Amarante, com `osmId` negativo (`prisma/data/seed-places.ts`; nunca dados OSM no seed).

**Emulador Android**: `cp apps/mobile/.env.example apps/mobile/.env` (API em `http://10.0.2.2:3000`), e na raiz `.env` com `S3_PUBLIC_ENDPOINT=http://10.0.2.2:9000` antes de `docker compose up` (senão as fotos e os uploads apontam para `localhost`, que no emulador é o próprio telemóvel). Depois `pnpm --filter mobile android` (primeira compilação nativa demora vários minutos; precisa de JDK 17+ e do Android SDK). Sem `GOOGLE_MAPS_ANDROID_API_KEY` o build usa uma chave de marcador de posição e os mapas ficam em branco (sem ela o `MapView` rebentava com "API key not found").
Notas do emulador: nunca arrancar o Metro com `CI=1` (desliga o watch mode e as alterações não chegam à app); no AVD Pixel 9 Pro XL o Gboard mostra um cartão "Try out your stylus" que intercepta o `adb shell input text` — fechá-lo e correr `adb shell settings put secure stylus_handwriting_enabled 0`; a imagem de produção do AVD não permite mudar o locale do sistema por adb — muda-se a língua em "Editar perfil"; o fornecedor de localização da Google no emulador ignora `adb emu geo fix` e devolve Mountain View — para testar "Perto de ti" define a localização em Extended Controls → Location (Porto: 41.1579, -8.6291). O aviso "Can't perform a React state update on a component that hasn't mounted yet" no `ContextNavigator` só aparece quando a app é aberta pelo deep link do dev client (`useLinking.native.js`); abrir a partir da lista do dev launcher não o dispara.

**Telemóvel real** (Galaxy S24: depuração USB, API/MinIO pela rede local ou `adb reverse`, chaves, dev build local ou EAS, push, checklists das Fases 3 e 4): [docs/testar-no-telemovel.md](docs/testar-no-telemovel.md).

**e2e**: `pnpm test:e2e` recria o schema da BD de teste; para correr um só ficheiro sem apagar a BD: `cd apps/api && E2E_KEEP_DB=1 pnpm exec vitest run --config vitest.e2e.config.ts test/<ficheiro>.e2e-spec.ts`. O servidor de teste escuta em `127.0.0.1` (`test/create-app.ts`): com o `listen(0)` do Supertest em `::`, o macOS entregava pedidos a portas que o emulador Android ocupa só em `127.0.0.1` (52005/52019), o que dava `Parse Error: Expected HTTP/` ou timeouts.

**Dev build depois da Fase 3**: é obrigatório recompilar a app nativa (`pnpm --filter mobile android`) — entraram módulos nativos novos (react-native-maps, expo-notifications, netinfo, async-storage, datetimepicker, expo-device, expo-crypto e, depois, `@sentry/react-native`); um dev build anterior não tem esses módulos e falha ao abrir os ecrãs que os usam.
**Push**: precisa de `EXPO_PROJECT_ID` em `apps/mobile/.env` e de `apps/mobile/google-services.json` (fora do git); sem eles a push fica desligada em silêncio (um `console.warn`) e as notificações continuam a aparecer no inbox. Na API, `PUSH_ENABLED=false` guarda as notificações sem chamar a Expo.
**Rotas tipadas** (`typedRoutes`): o `pnpm --filter mobile typecheck` depende de `apps/mobile/.expo/types/router.d.ts` (gerado, fora do git); arrancar o Metro (`pnpm --filter mobile dev`) regenera-o — depois de criar ecrãs novos, arrancá-lo uma vez antes do typecheck.
**Web local**: com `S3_PUBLIC_ENDPOINT=http://10.0.2.2:9000` (emulador) as fotos da página `/a/[slug]` e a imagem OG ficam partidas no browser do desktop — para testar a web usar `localhost:9000`. As pré-visualizações OG no WhatsApp/Facebook precisam de um túnel (ngrok/cloudflared).

**Operações** (CI, deploy, produção, backups, segredos do GitHub, Renovate/CodeRabbit, testes e2e/contrato/carga, Sentry e uptime): [docs/operacoes.md](docs/operacoes.md). Hooks locais (Husky): gitleaks + lint-staged no pre-commit, commitlint no commit-msg; `pnpm ci` corre lint + typecheck + testes.

**Lançamento na Play Store** (ficha pt-PT/en, Data safety com evidência, capturas, teste fechado, TODOs do responsável): [docs/lancamento.md](docs/lancamento.md). Textos da política e dos termos em `apps/web/src/lib/legal/{privacy,terms}.ts` (dados, não JSX; exceção ao `copy.ts`); marcadores `[MAIÚSCULAS]` listados em `LEGAL_PLACEHOLDERS`. Cada dado pessoal novo atualiza primeiro o inventário (`docs/superpowers/plans/2026-10-30-launch-pack.md` §2) e depois a política e o Data safety.

URLs locais: API `http://localhost:3000` (emulador Android: `http://10.0.2.2:3000`), Swagger `/docs`,
web `http://localhost:3001`, MinIO consola `http://localhost:9001` (patudos / patudos-dev), Mailpit `http://localhost:8025`.

## Convenções

- **Idioma**: UI em pt-PT via i18n (`packages/shared/src/i18n`; nunca strings soltas nos componentes). Código, identificadores e commits em inglês; docs em português.
- **Commits**: Conventional Commits (`feat(api): …`, `fix(mobile): …`, `docs: …`). No fim de cada fase: lint + typecheck + testes + e2e verdes e `docker compose up` do zero a funcionar.
- **Trabalho**: fase a fase, em fatias verticais (API + mobile/web + testes da mesma funcionalidade).
- **API**
  - Um módulo Nest por domínio; controllers finos, lógica nos services. Imports ESM com extensão `.js`.
  - Classes injetadas importam-se como valor (`import { X }`), nunca `import type` — o DI do Nest depende dos metadados dos decorators.
  - Autorização sempre no backend (guards/policies, `assertOwner`); cada recurso com teste e2e de acesso alheio (403/404).
  - DTOs de saída explícitos — nunca devolver entidades Prisma. `microchip`, `email`, `phone` e localizações exatas só em DTOs do próprio dono.
  - SQL geográfico em `*.geo.repository.ts` com `$queryRaw` parametrizado (nunca `$queryRawUnsafe` com input).
  - Erros: lançar `AppError(code, status, message, details?)`; o filtro global devolve `{ statusCode, code, message, details? }`. Validação → 422 `VALIDATION_ERROR` com `details: [{ field, constraints }]`.
  - Todas as listas com paginação por cursor `(createdAt DESC, id DESC)` — usar `common/pagination/cursor.ts` (`CursorQueryDto`, `cursorWhere`, `toPage`); tabelas com chave composta (Follow, Block) escrevem o keyset à mão com a segunda coluna.
  - Regras de visibilidade de publicações só em `posts/post-visibility.ts`; utilizadores bloqueados via `BlocksService.hiddenUserIds(viewerId)`.
  - Rate limits por rota: helpers `AuthThrottle()`, `RefreshThrottle()`, `AccountDeleteThrottle()`, `PostsThrottle()`, … leem `THROTTLE_*_LIMIT` do ambiente na definição da classe; nos e2e estão a 100000 (`test/e2e-env.ts`). O `AppThrottlerGuard` (`common/app-throttler.guard.ts`, registado depois do `JwtAuthGuard`) conta por utilizador (autenticado) ou por IP (anónimo).
  - Fase 5: `organizations` (pedido `/me/organization`, fila `/admin/organizations`, perfil, `nearby` por distância com `org-cursor.ts`, `/public/organizations/:slug`). O que é público decide-se só em `organizations/org-visibility.ts` (`publicOrgWhere`/`publicOrgSql`/`toOrgRef`: `VERIFIED` e utilizador `ACTIVE`); o selo (`PublicUserDto.org`, nome e logótipo da organização) vem sempre de `UsersService.publicSelect`/`toPublicDto` — nunca `select` ad hoc de autores. Estados em `org-state.ts` (puro). `OrgThrottle()` no `POST`/`PATCH`; `FoundThrottle()` tem `limit` resolvível (`THROTTLE_ORG_FOUND_LIMIT` quando `req.user.verifiedOrg`).
  - Locais (item 3, orientação "Leva-o a um veterinário"): `places` — `Place` só guarda importações OSM (sem `source`); `GET /places/nearby` junta-lhes as organizações públicas num só `$queryRaw` (`places.geo.repository.ts`, `publicOrgSql`, tipo mapeado por `ORG_KIND_TO_PLACE_KIND`), por `(distância, source, id)` com `place-cursor.ts`, omitindo locais OSM a < 100 m de uma organização listada que os representa (`ORG_KINDS_HIDING_OSM`: uma associação nunca esconde o canil municipal; PLAN §8, 134); abrigos só de fauna/aves/cavalos não são importados; organizações nunca são copiadas para `Place`. Escritas em `place-writes.ts` (sem Nest). Importação em `places/import/` (parser puro), nunca em runtime nem no seed. `PlacesThrottle()`.
  - Boletim de saúde (item 4): `health-booklet` (o módulo `health` é a sonda) — só o dono (`AnimalsService.assertOwned`, 404 a todos os outros), nunca em DTOs públicos; datas de calendário `YYYY-MM-DD` (`common/calendar.ts`: `isoDateToDb`/`dbDateToIso`; `lisbonTodayIso` do shared); histórico por `(date DESC, createdAt DESC, id DESC)` com `health-cursor.ts` (decisão 177); "pendente" = mais recente da série (`seriesKey`, só em `health-booklet.repository.ts`); regras de validação só em `healthEntryIssues` (shared; os DTOs só verificam tipos JSON). Lembretes: `HealthRemindersCron` 09:00 Lisboa → `HealthRemindersService.runForDay(day)` (marcos D−7 e D, hoje ou ontem; marcas por registo + `HealthReminderLog(animalId, day)` único; `User.healthReminders`; `NotificationsService.store` na transação + `pushStored` depois do commit). `HealthThrottle()`.
  - Jobs `@Cron` com efeitos para utilizadores levam `timeZone: 'Europe/Lisbon'`, relógio `CLOCK` injetado (`common/clock.ts`) e um interruptor `*_CRON_ENABLED` desligado nos e2e (`HEALTH_REMINDERS_CRON_ENABLED=false` em `test/e2e-env.ts`); o e2e chama o método do serviço com um dia fixo.
  - Módulos da Fase 3: `notifications` (dispositivos, zona de alerta, inbox, push por proximidade; `@Global`), `alerts` (alertas + avistamentos), `found`, `matching`, `chat`, `map`, `public` (endpoints anónimos da web), `pdf` (cartaz). Fase 4: `qr` (token/PNG/PDF da chapa, página pública `/public/qr/:token`, inbox de leituras do dono).
  - Chat a partir de uma leitura do QR: `contextId` do `QR_SCAN` é o id do próprio `QrScan` de quem inicia (não o id do animal), para um utilizador autenticado não conseguir abrir conversa com qualquer dono só por saber o id de um animal. O dono do animal pode abrir a mesma conversa a partir de uma leitura com `scannerId` (`QR_SCAN` + id da leitura) e o dono do alerta a partir de um avistamento com `reporterId` (`SIGHTING` + id do avistamento → conversa `ALERT`); mesma chave nos dois sentidos (PLAN §8, 47).
  - Criações dos fluxos de emergência aceitam `Idempotency-Key`: `@IdempotencyKey()` + `@ApiIdempotencyKey()` (`common/idempotency.ts`) → `clientRequestId`; um replay devolve o recurso original (200).
  - Trabalho depois da resposta (push, correspondências): `afterResponse(label, fn)` (`common/after-response.ts`, `setImmediate` + log de erros). Nos e2e, `await flushBackgroundJobs()` antes de verificar os efeitos.
  - Pontos públicos: `fuzzDeterministic` para a zona de alerta, `fuzzLatLng` na escrita de avistamentos/encontrados (`location` + `publicLocation`); nunca aplicar desvio na leitura.
  - IP do cliente: `clientIp(req, secret)` / `resolveClientIp` (`common/proxy-ip.ts`) + `hashIp`. O `X-Forwarded-For` só é aceite quando o pedido traz `X-Patudos-Proxy-Secret` igual a `PROXY_SHARED_SECRET` (a web); sem isso conta o endereço do socket, por isso o cabeçalho não é falsificável por quem chega diretamente à porta da API.
  - Segredos obrigatórios com `NODE_ENV=production`: `GEO_FUZZ_SECRET` e `IP_HASH_SECRET` (fora de produção caem para `JWT_ACCESS_SECRET`); o compose passa defaults de dev.
  - `admin-stats` (pacote de lançamento): `GET /admin/stats` só ADMIN, contagens do estado atual da BD, um `$queryRaw` em `admin-stats.repository.ts`, intervalo por `resolveStatsRange` (shared, dias de Lisboa inclusivos, códigos no 422); nunca linhas por utilizador nem SDK de analítica. `POST /auth/register` exige `termsVersion` ∈ `LEGAL_VERSIONS` (`packages/shared/src/legal.ts`; só se acrescentam versões) e grava `termsAcceptedAt`/`termsVersion`. O inventário de dados (`docs/superpowers/plans/2026-10-30-launch-pack.md` §2) atualiza-se com cada dado pessoal novo, e com ele a política e o Data safety.
  - Prefixo global `/v1` (exceto `/health` e `/docs`). Testes e2e arrancam a app com `configureApp()` (`src/app.setup.ts`), igual ao `main.ts`.
- **Mobile**
  - Server state só em TanStack Query; Zustand só para sessão, outbox offline e preferências.
  - `apiFetch` (`src/api/client.ts`) é o único ponto de acesso à API; erros chegam como `ApiClientError` com `code`.
  - Alvos de toque ≥ 44 pt (`MIN_TOUCH`), contraste AA (tokens em `src/theme`), `accessibilityLabel` em todos os ícones.
  - Todos os ecrãs com estados vazio, de carregamento e de erro (`StateView`).
  - Localização pedida só quando é precisa, com explicação em pt-PT antes do pedido do sistema.
  - Dependências Expo adicionam-se com `pnpm --filter mobile exec expo install <pkg>` (versões alinhadas com o SDK).
  - Outbox offline (`src/offline`): criações de emergência passam por `submitOrQueue` — sem rede a entrada vai para a fila (Zustand persistido em AsyncStorage, fotos copiadas para `Paths.document/outbox`) e o `OutboxBootstrap` envia-a quando volta a rede ou a app, com o id da entrada como `Idempotency-Key`. Ao terminar sessão usar `clearOutbox()` (apaga também as fotos).
  - Push em `src/notifications` (`PushBootstrap`, `routeForNotification` para os toques — o `MATCH` usa `side` para abrir as correspondências do alerta ou do encontrado); nunca pedir a permissão sem explicação prévia (ecrã da zona de alerta). O token registado vive em `push-token.ts` e o `signOut` da sessão envia-o no `POST /auth/logout` (também na saída forçada quando o refresh é rejeitado).
  - `focusManager` do TanStack Query ligado ao `AppState` (`src/api/focus-manager.ts`): os `refetchInterval` (chat 4 s/8 s, inbox 60 s) param em segundo plano.
  - Coleira QR (Fase 4): `app/animals/[id]/qr.tsx` (dono: PNG, partilhar/imprimir o PDF, regenerar com confirmação, inbox de leituras) e `app/q/[token].tsx` (o deep link `patudos://q/<token>` — App Link Android opcional para `https://<WEB_HOST>/q/*` com `WEB_HOST` em `app.config.ts`); autenticado mostra "Contactar dono" (usa o id da própria leitura, não o do animal — ver CLAUDE.md API), anónimo só o formulário "Encontrei este animal".
  - Organizações (Fase 5): o nome de qualquer `PublicUser` passa por `components/ui/UserName.tsx` (selo `VerifiedBadge` + ligação ao perfil quando `user.org`; `linkToOrg={false}` dentro de outro botão) — nunca `displayName` solto em autores. Hooks em `features/organizations/queries.ts` (`GET /me/organization` 404 → `null`, só pedido para contas `ORGANIZATION`); ecrãs `app/profile/organization/{index,edit}.tsx`, `app/organizations/[slug].tsx` (deep link `patudos://organizations/<slug>`) e `app/admin/organizations/{index,[id]}.tsx`. Token de cor `verified` (selo, pino e chip `ORG`).
  - Saúde (item 4): separador `Perfil | Saúde` no ecrã do animal (só dono, `?tab=health` via `router.setParams`, destino do `HEALTH_REMINDER`); `features/health` (`queries.ts` sob a chave `['health']` — criar/editar/apagar e apagar o animal invalidam tudo; `form-mapping.ts` puro; `HealthTab`, `HealthEntryForm`, `UpcomingRow`, `UpcomingCareCard` no Perfil); datas de calendário como strings `YYYY-MM-DD` — nunca `new Date('YYYY-MM-DD')`, usar `isoToLocalDate`/`localDateToIso`/`formatCalendarDate` (`lib/format.ts`) e `DateField` para escolher (o Jest corre com `TZ=America/Sao_Paulo` para o apanhar); "Próximos cuidados" em `app/health/upcoming.tsx` com o interruptor dos lembretes (`useSetHealthReminders`, `PATCH /me`). Sem fila offline (R15).
  - Orientação "Leva-o a um veterinário" (item 3): `FoundGuidanceCard` (`features/places`, `useNearbyPlaces` com o ponto arredondado a 3 casas; sem pedidos de localização novos) no detalhe do encontrado do dono (`OPEN`, sem `heldAt`; com `fresh` logo abaixo das correspondências imediatas) e no ecrã do envio em fila ("sem rede" pelo NetInfo, `useIsOnline` em `src/offline/use-online.ts` — o `onlineManager` do TanStack não está ligado no RN; PLAN §8, 139); 3 locais e "Ver mais locais"; itens `ORG` com `VerifiedBadge` e ligação ao perfil, atribuição OSM sempre que há itens `OSM`.
- **Web**
  - O browser nunca fala com a API: server components + route handlers com `API_URL`. A página de organização `/o/[slug]` (`src/lib/organizations.ts`: `getPublicOrganization`, `safeWebsite`) só existe para organizações públicas (404 caso contrário). Os formulários anónimos (`/api/alerts/[slug]/{sightings,have-it}`, `/api/qr/[token]/found`) validam com zod e reencaminham para `/v1/public/*`. Todas as chamadas à API (página, metadados, imagem OG, cartaz, formulários) levam o IP do visitante em `X-Forwarded-For` + `X-Patudos-Proxy-Secret` (`apiGet`/`apiPost`/`proxyHeaders` em `src/lib/api.ts`), com `PROXY_SHARED_SECRET` igual ao da API; `IP_FORWARD_ENABLED=false` deixa de ler o IP dos cabeçalhos de entrada quando não há proxy à frente da web.
  - Orientação "Leva-o a um veterinário" (item 3): `FoundGuidance` em `/a` (servidor, ponto público do alerta, só `ACTIVE`; uma falha mostra "Tentar outra vez", nunca parte a página) (depois de "Partilha", espera no máximo 2 s) e `/q` (`QrFinder`: "Ver veterinários perto de mim" ou o local enviado pelo `onSent` do `HaveItForm`); o título da lista diz de onde são as distâncias; coordenadas do visitante só por `POST /api/places/nearby`, arredondadas a 3 casas, nunca guardadas nem registadas. Funções puras (seguras no cliente) em `src/lib/place-format.ts`; arredondamento do ponto, horário (o `opening_hours` do OSM traduzido ou escondido) e atribuição em `packages/shared/src/api/place-format.ts`, iguais na app; atribuição OSM sempre que há itens `OSM`.
  - Textos só da web em `src/lib/copy.ts` (pt-PT); o resto vem do i18n partilhado (`t('errors.X')`, não `common.errors.X` — o dicionário espalha `common`).
  - `agentRules: false` no `next.config.ts` impede o `next dev` de escrever `AGENTS.md`/`CLAUDE.md` em `apps/web`.
- **Imagens**: nunca servir originais. Upload para bucket privado `incoming` → sharp remove EXIF/GPS e gera variantes WebP no bucket `public` → original apagado.
- **Segredos**: nunca no repositório. Cada app tem `.env.example` com placeholders e um comentário por variável. `google-services.json` e chaves Google Maps ficam fora do git.

## Decisões tomadas (resumo; detalhe e porquê em PLAN.md §1, §2 e §8)

- Monólito modular, sem filas/microserviços; push e correspondências correm em-processo depois da resposta.
- Refresh tokens opacos rotativos com deteção de reutilização (revoga a família).
- Zona de alerta com desvio determinístico ~200 m + grelha (um desvio aleatório por gravação pode ser anulado pela média).
- Local do “encontrei” aproximado em público; exato só para o dono de um alerta ATIVO com correspondência, depois de quem encontrou responder no chat.
- Chat por REST + polling + push (sem WebSockets no MVP).
- Recuperação de password com código de 6 dígitos por email (Mailpit em local).
- PDFs (cartaz, chapa QR) com pdfkit + qrcode na API, sem browser headless.
- Correspondência atrás da interface `MatchStrategy`; v1 por regras; `PhotoEmbedding(vector)` já criada para a v2.
- Web permite avistamentos e “Encontrei este animal” anónimos, com rate limit por IP e honeypot.
- Vitest (não Jest) na API e no shared: é o que o Nest 12 gera para projetos ESM; Jest mantém-se no mobile (`jest-expo`).
- Imagem Postgres própria (`docker/postgres`): `pgvector/pgvector:pg16` + PostGIS via apt (a imagem `postgis/postgis` não tem arm64).
- MinIO via `bitnamilegacy/minio` (a MinIO deixou de publicar imagens); buckets criados por `MINIO_DEFAULT_BUCKETS`.
- BD de teste: `DROP SCHEMA` + `migrate deploy` no `globalSetup` do Vitest (o `prisma migrate reset` recusa correr a partir de agentes de IA).
- Seed compilado com `tsc` (não `tsx`): o esbuild não emite metadados de decorators, o Nest DI falha.
- Fotos: `Photo.variants` guarda chaves relativas ao bucket público; os URLs são construídos com `S3_PUBLIC_ENDPOINT` no momento da resposta (`media/photo.mapper.ts`).
- i18n dividido por domínio (`packages/shared/src/i18n/<locale>/{common,auth,animals,social,moderation,lost-found,chat,notifications}.ts`); um teste garante que `en` tem exatamente as chaves de `pt-PT`.
- Mobile: `expo-file-system`/`expo-image-manipulator` usam a API nova do SDK 57 (`File`, `ImageManipulator.manipulate`); RNTL 14 tem `render`/`renderHook` assíncronos.
- Feeds no mobile: `useInfiniteQuery` com `nextCursor`; todas as listas de posts vivem sob a chave `['feed', …]` para os updates otimistas (`features/feed/like-cache.ts`) chegarem a todas as páginas.
- Fase 3 (detalhe em PLAN.md §8, 20–33): zona de alerta com desvio determinístico + grelha 100 m; avistamentos e encontrados guardam o par exato/público (desvio na escrita); `Idempotency-Key` → `clientRequestId` único por utilizador, replay devolve o original; correspondência com vários fornecedores (`MATCH_STRATEGIES`), `runForFound` síncrono e `runForAlert` depois da resposta; “Tenho este animal” (`HAVE_IT`) privado ao dono do alerta; partilha de contactos no chat simétrica e por conversa; mapa limitado a 2°×2° e 500 itens (alertas ATIVOS sempre, `since` só para encontrados e avistamentos); um só alerta ativo por animal (índice único parcial); `X-Forwarded-For` só com `PROXY_SHARED_SECRET` (decisão 31).
- Língua da app: o `locale` guardado no servidor manda; é persistido em SecureStore e lido de forma síncrona no `initI18n` para o primeiro render já sair certo. Mudanças em runtime (`i18n.changeLanguage`) só acontecem no efeito do `app/_layout.tsx`, adiadas com `InteractionManager` — chamá-lo a meio de uma navegação provoca um aviso de state update no `ContextNavigator` do expo-router.
