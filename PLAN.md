# Patudos — PLAN

> Rede social para animais de estimação com Perdidos & Achados. Mercado inicial: Portugal (pt-PT, RGPD).

## 1. Arquitetura

```
patudos/
├─ apps/
│  ├─ api/        NestJS + Prisma + PostGIS (monólito modular)
│  ├─ mobile/     Expo + Expo Router (dev build com FCM, não Expo Go — ver §8)
│  └─ web/        Next.js (App Router) — só páginas públicas + OG
├─ packages/
│  ├─ shared/     zod schemas, enums, tipos DTO, i18n (pt-PT/en), regras de correspondência puras
│  └─ config/     eslint flat config, tsconfig base, prettier
├─ docker/        Dockerfile do Postgres (postgis + pgvector), scripts init
├─ docker-compose.yml     db, minio, minio-init, mailpit, api, web
└─ docker-compose.test.yml  db-test (tmpfs, porta 5433)
```

- **Operações** (CI, imagens no GHCR, deploy com `docker-compose.prod.yml` + Caddy, backups): ver [docs/operacoes.md](docs/operacoes.md).
- **API = monólito modular NestJS**: módulos `auth`, `users`, `media`, `animals`, `social`, `moderation`,
  `alerts`, `found`, `matching`, `map`, `chat`, `notifications`, `public`, `pdf`, `qr` (Fase 4). Uma instância, um processo.
- **Sem filas.** Tarefas “depois da resposta” (push, cálculo de correspondências) correm em-processo
  (`setImmediate` + try/catch + log). Aceita-se perder uma push se o processo cair nesse instante; fica
  registado como risco e é o primeiro sítio onde entra uma fila (pg-boss) se for preciso.
- **Web → API** só por endpoints `/v1/public/*` (sem auth), chamados server-side pelo Next.
- **Contratos**: DTOs NestJS com class-validator (exigido) + Swagger em `/docs`. Os schemas zod em
  `packages/shared` são a fonte para o mobile/web (validação de formulários e tipos de resposta).
  Para não divergirem, um teste de contrato compara o OpenAPI gerado com os schemas zod das respostas principais.
- **Ficheiros (MinIO/S3)** — dois buckets:
  1. `incoming` (privado): o mobile pede `POST /v1/uploads` → URL pré-assinado PUT (5 min, content-type e tamanho máx. 15 MB).
  2. `POST /v1/uploads/:id/complete` → a API lê o original, `sharp().rotate()` (aplica orientação) e
     re-encoda **sem metadados** para 3 variantes WebP (thumb 320, medium 1080, large 2048) no bucket
     `public`, e apaga o original. Só variantes processadas são alguma vez públicas.
- **Auth**: argon2id; access JWT 15 min; refresh token opaco (32 bytes, guardado com hash) rotativo com
  `familyId` → reutilização de um refresh já usado revoga a família toda. Mobile guarda em `expo-secure-store`.
  Google/Apple: tabela `AuthIdentity(provider, subject)` já criada, endpoints não implementados.
- **Rate limiting**: `@nestjs/throttler` (memória, chega para 1 instância) com perfis por rota
  (`common/throttle.ts`, limites em `THROTTLE_*_LIMIT`). Cada balde é **por utilizador (autenticado) ou por IP
  (anónimo)** — `AppThrottlerGuard`, registado depois do `JwtAuthGuard`. Perfis: auth (login, registo, recuperação: 10/min/IP), refresh/logout (`RefreshThrottle`, 60/min/IP), apagar conta (`AccountDeleteThrottle`, 5/h/utilizador), posts (20/min),
  comentários (30/min), denúncias (10/min), alertas (`AlertsThrottle`, 10/h/utilizador), encontrados
  (`FoundThrottle`, 10/h), avistamentos (`SightingsThrottle`, 20/h), mensagens de chat (`MessagesThrottle`,
  30/min), registo de dispositivos (`DevicesThrottle`, 10/min) e públicos anónimos da web (`PublicThrottle`,
  5/h/IP). O IP é o do socket, exceto quando a web o reencaminha com o segredo partilhado (§8, decisão 31).
- **Chat**: REST + polling (TanStack Query `refetchInterval` 4 s com o ecrã aberto) + push para mensagens
  novas. Sem WebSockets no MVP.
- **Offline (fluxos de emergência)**: “outbox” em Zustand persistido (AsyncStorage); fotos copiadas para
  `FileSystem.documentDirectory`; `NetInfo` dispara o envio quando volta a rede. Cada pedido leva
  `Idempotency-Key` (UUID do cliente) guardado em `clientRequestId UNIQUE` → retries não duplicam.
  Os URLs pré-assinados pedem-se só no momento do envio (expiram).
- **i18n**: `i18next` + `expo-localization` no mobile, dicionário simples no web; chaves em `packages/shared/i18n`.
  Mensagens de erro da API devolvem `code` estável; o texto é traduzido no cliente.
- **Emails** (recuperar password): SMTP via nodemailer; **Mailpit** no compose para ver os emails localmente.
  Recuperação por código de 6 dígitos (15 min, 5 tentativas) — mais simples que deep links no mobile.

## 2. Privacidade (decisões concretas)

| Dado                      | Guardado                                                                                                     | Público                                                                                                                                                                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Zona de alerta            | ponto com desvio **determinístico** ~200 m (seed = hash(userId + segredo)) + arredondado a grelha de 100 m   | nunca                                                                                                                                                                                                               |
| Última vez visto (alerta) | exato                                                                                                        | exato (pedido explícito) + aviso no formulário “se foi em casa, marca a rua próxima”                                                                                                                                |
| Local de “encontrei”      | exato                                                                                                        | **aproximado ~300 m** no mapa/listas; exato só para o dono de um alerta ATIVO com correspondência, depois de quem encontrou lhe responder no chat; a nota é pública (o formulário avisa: sem moradas nem telefones) |
| Avistamento               | exato                                                                                                        | exato só para o dono do alerta; público aproximado                                                                                                                                                                  |
| “Tenho este animal”       | exato + telefone de contacto                                                                                 | nunca (só o dono do alerta vê o registo, a nota e o telefone)                                                                                                                                                       |
| “Perto de ti” (posts)     | ponto com desvio **determinístico** por (autor, célula de 500 m), 550–750 m do centro da célula (decisão 44) | só a distância arredondada ao km (mínimo 1 km); raio só em km inteiros                                                                                                                                              |
| Microchip                 | coluna própria                                                                                               | nunca serializado fora de `GET /animals/:id` do dono e do export                                                                                                                                                    |
| Telefone/email            | `User`                                                                                                       | só no chat e só se o próprio ativar a partilha nessa conversa                                                                                                                                                       |

Serialização por DTO de saída explícito (nunca devolver entidades Prisma diretamente) + teste e2e que
procura `microchip`, `email`, `phone` nas respostas públicas.

**Apagar conta**: `DELETE /v1/me` (com password) → transação que apaga utilizador e tudo em cascata
(animais, posts, alertas, mensagens, dispositivos, tokens) + remove objetos S3 do utilizador. Mensagens
que enviou em conversas de outros são apagadas (a conversa fica com “utilizador eliminado”).
Avistamentos (incluindo “Tenho este animal”) e “encontrei” da coleira QR que deixou nos registos de outros ficam,
mas anonimizados: sem nota/mensagem, telefone de contacto nem hash do IP; o avistamento passa a ter como ponto
exato o ponto público (aproximado) e a leitura do QR fica sem localização (decisão 45).
**Export**: `GET /v1/me/export` → JSON com todos os dados pessoais + URLs das fotos.

## 3. Modelo de dados (Prisma; colunas geo como `Unsupported("geography(Point,4326)")` + índice GiST por migração SQL)

**Contas**

- `User` id(uuid), email (citext, unique), passwordHash, displayName, avatarPhotoId?, phone?, role(USER|ADMIN), locale, status(ACTIVE|SUSPENDED), createdAt
- `AuthIdentity` userId, provider(GOOGLE|APPLE), subject — preparado, não usado
- `RefreshToken` id, userId, familyId, tokenHash, expiresAt, revokedAt?, replacedById?
- `PasswordResetCode` userId, codeHash, expiresAt, attempts, usedAt?
- `Device` userId, expoPushToken(unique), platform, lastSeenAt
- `AlertZone` userId(unique), location geography (fuzzed), radiusM (1000–20000, default 5000), enabled
- `Notification` id, userId, type, payload jsonb, createdAt, readAt?, pushedAt? — inbox in-app + base do limite diário

**Media**

- `Photo` id, ownerId, status(PENDING|READY|FAILED), incomingKey?, variants jsonb {thumb,medium,large}, width, height, blurhash, createdAt
- `PhotoEmbedding` photoId, model, embedding `vector(512)`, createdAt — **tabela criada, vazia (v2)**

**Animais e social**

- `Breed` id, species, namePt, nameEn (seed ~150 raças + “Sem raça definida”)
- `Animal` id, ownerId, name, species(DOG|CAT|OTHER), breedId?, sex(MALE|FEMALE|UNKNOWN), birthDateApprox(date) + birthPrecision(YEAR|MONTH), size(SMALL|MEDIUM|LARGE), colors Color[], distinctiveMarks, neutered?, microchip?, publicSlug(unique), qrToken(unique, regenerável), followersCount, postsCount, createdAt
- `AnimalPhoto` animalId, photoId, position (máx. 10)
- `Follow` userId, animalId (PK composta)
- `Post` id, authorId, type(REGULAR|REUNION), caption, visibility(PUBLIC|FOLLOWERS), approxLocation?, alertId? (publicação de reencontro → alerta, SetNull), likesCount, commentsCount, hiddenAt?, createdAt
- `PostAnimal`, `PostPhoto`(position, 1–10), `Like`(userId, postId), `Comment` id, postId, authorId, body, hiddenAt?, createdAt
- `Block` blockerId, blockedId
- `Report` id, reporterId, targetType(POST|COMMENT|USER|ALERT|SIGHTING|FOUND_REPORT), targetId, reason, details, status(OPEN|ACTIONED|DISMISSED), reviewedById?, reviewedAt?

**Perdidos & Achados**

- `LostAlert` id, animalId, ownerId, publicSlug, status(ACTIVE|FOUND|CANCELLED), lastSeenAt, lastSeenLocation (exato), description, rewardCents?, snapshot (species, size, colors, sex, name — congelado para correspondência), clientRequestId? (unique com ownerId), resolvedAt?, createdAt — índice único parcial `LostAlert_one_active_per_animal` (`animalId WHERE status = 'ACTIVE'`, migração SQL: um só alerta ativo por animal)
- `AlertPhoto` alertId, photoId, position (copiadas do animal na criação)
- `Sighting` id, alertId, reporterId? (null = anónimo via web), kind(SEEN|HAVE_IT), seenAt, location (exato), publicLocation (fuzzed), note, photoId?, contactPhone? (só HAVE_IT, só para o dono), ipHash? (anónimos), clientRequestId? (unique com reporterId), createdAt
- `FoundReport` id, reporterId, species, size, colors[], sex, note, custody(WITH_ME|SEEN_ON_STREET), location (exato), publicLocation (fuzzed), foundAt, status(OPEN|REUNITED|CLOSED), clientRequestId? (unique com reporterId), resolvedAt?, createdAt + `FoundReportPhoto`
- `Match` id, alertId, foundReportId, strategy ('rules-v1' | futuro 'image-v2'), score (0–100), reasons jsonb [{code, params}], dismissedAt?, createdAt — unique(alertId, foundReportId, strategy)
- `Conversation` id, ownerId, otherUserId?, contextType(ALERT|FOUND_REPORT|QR_SCAN), contextId, ownerSharesPhone, ownerSharesEmail, otherSharesPhone, otherSharesEmail, lastMessageAt? — unique(contextType, contextId, otherUserId) — `contextId` = id do alerta (ALERT), do encontrado (FOUND_REPORT) ou da própria leitura `QrScan` de quem inicia (QR_SCAN)
- `Message` id, conversationId, senderId? (as mensagens de quem apaga a conta são apagadas), body, createdAt, readAt?
- `QrScan` id, animalId, scannerId? (leitor autenticado; null = anónimo), location? (exato, só para o dono), message?, contactPhone? (só para o dono), ipHash? (anónimos), sightingId? (avistamento HAVE_IT criado quando havia alerta ATIVO; sem FK), createdAt

Índices: GiST em todas as colunas geography; `(status, species)` em LostAlert/FoundReport; cursor `(createdAt DESC, id DESC)` em listas.

## 4. Correspondência v1

Interface em `apps/api/src/matching/match-strategy.ts`:

```ts
interface MatchStrategy {
  id: string;
  candidates(input): Promise<Candidate[]>;
  score(lost, found): MatchResult | null;
}
```

`RulesV1Strategy` (lógica pura em `packages/shared/matching` para testar sem BD):

- filtro duro: mesma espécie; `ST_DWithin` 30 km; `foundAt` entre `lastSeenAt − 1 dia` e `+ 60 dias`; alerta ACTIVE
- pontos: distância 35 (decai linearmente até 30 km) · tempo 20 · porte 15 (igual 15, adjacente 5) · cores 20 (Jaccard) · sexo 10 (igual 10, desconhecido 5, diferente → exclui)
- limiar 40; `reasons` = códigos i18n → “mesma espécie, 1,2 km, cores parecidas”
- corre ao criar alerta ou encontrado (em-processo), guarda em `Match`; o encontrado mostra logo o resultado síncrono.
  A v2 regista outra `MatchStrategy` e escreve `Match` com `strategy='image-v2'`; `PhotoEmbedding` já existe.

## 5. Alertas por proximidade

Ao criar alerta/encontrado: `SELECT userId FROM alert_zone WHERE enabled AND ST_DWithin(location, $p, radius_m)`
excluindo o autor e quem o bloqueou → filtra quem já recebeu ≥ `PROXIMITY_PUSH_DAILY_MAX` (default 5) nas
últimas 24 h (contagem em `Notification`) → Expo Push SDK em chunks → `Notification.pushedAt`. Receipts do Expo
verificados num cron simples (`@nestjs/schedule`) para limpar tokens inválidos.

## 6. Endpoints (prefixo `/v1`, cursor = `?cursor=&limit=`)

- **Auth**: `POST /auth/register` · `/auth/login` · `/auth/refresh` · `/auth/logout` · `/auth/password/forgot` · `/auth/password/reset`
- **Me**: `GET|PATCH|DELETE /me` · `GET /me/export` · `GET|PUT /me/alert-zone` · `POST /me/devices` · `DELETE /me/devices/:token` · `GET /me/notifications` · `GET /me/notifications/unread-count` · `POST /me/notifications/read` · `GET /me/animals` · `GET /me/alerts?status=` · `GET /me/found-reports?status=` · `GET /me/blocks`
- **Media**: `POST /uploads` · `POST /uploads/:id/complete`
- **Animais**: `GET /breeds?species=` · `POST /animals` · `GET|PATCH|DELETE /animals/:id` · `PUT /animals/:id/photos` · `GET /animals/:id/posts` · `POST|DELETE /animals/:id/follow` · `GET /animals/:id/followers` · _(Fase 4)_ `GET /animals/:id/qr` · `GET /animals/:id/qr.png|qr.pdf` · `POST /animals/:id/qr/regenerate` · `GET /animals/:id/qr/scans`
- **Social**: `POST /posts` · `GET|DELETE /posts/:id` · `GET /feed/following` · `GET /feed/nearby?lat&lng&radiusKm` · `POST|DELETE /posts/:id/like` · `GET|POST /posts/:id/comments` · `DELETE /comments/:id`
- **Moderação**: `POST /reports` · `POST|DELETE /users/:id/block` · `GET /admin/reports` · `PATCH /admin/reports/:id` (dismiss | hide | suspend)
- **Alertas**: `POST /alerts` (Idempotency-Key) · `GET /alerts/nearby?lat&lng&radiusKm` · `GET|PATCH /alerts/:id` · `POST /alerts/:id/found` · `POST /alerts/:id/cancel` · `GET|POST /alerts/:id/sightings` (POST com Idempotency-Key; GET `?order=createdAt|seenAt`) · `GET /alerts/:id/matches` · `GET /alerts/:id/poster.pdf`
- **Encontrados**: `POST /found-reports` (Idempotency-Key; devolve logo as correspondências) · `GET /found-reports/nearby?lat&lng&radiusKm` · `GET|PATCH /found-reports/:id` · `GET /found-reports/:id/matches`
- **Correspondências**: `POST /matches/:id/dismiss` · `POST /matches/:id/restore` (`?includeDismissed=true` nas listas)
- **Mapa**: `GET /map?bbox=&species=&types=&since=` (bbox ≤ 2°×2°, máx. 500 itens + `truncated`; clustering no cliente com supercluster)
- **Chat**: `POST /conversations` · `GET /conversations` · `GET /conversations/:id` · `GET|POST /conversations/:id/messages` · `PATCH /conversations/:id/sharing`
- **Público (web)**: `GET /public/alerts/:slug` · `POST /public/alerts/:slug/sightings` · `POST /public/alerts/:slug/have-it` · `GET /public/alerts/:slug/poster.pdf` · _(Fase 4)_ `GET /public/qr/:token` · `POST /public/qr/:token/found`
- **Infra**: `GET /health` · `/docs` (Swagger)

Web: `/a/[slug]` (alerta), `/q/[token]` (página do QR → perfil + “Encontrei este animal” + alerta ativo em destaque). OG com `generateMetadata` + imagem OG via `next/og`. `/p/[slug]` (perfil público): planeado, não implementado (dá 404; a página inicial da web não o menciona).
PDF (cartaz A4 e chapa QR): `pdfkit` + `qrcode` na API — sem Chromium headless.

## 7. Fases (fatias verticais: API + mobile + web + testes)

### Fase 0 — Fundações ✅ (25-09-2026)

- [x] pnpm workspaces + Turborepo, `packages/config` (eslint flat, prettier, tsconfig)
- [x] `docker-compose.yml` (db postgis+pgvector, minio com buckets automáticos, mailpit, api, web) com healthchecks
- [x] API: Nest base, Prisma 7, config validada com zod, `/health`, Swagger, filtro de erros com `code`, logger pino, throttler global
- [x] Testes: Vitest unit + e2e Supertest contra `db-test` (schema recriado + `migrate deploy` por execução)
- [x] Mobile: Expo Router com tabs (Início, Mapa, **Perdidos & Achados** com ícone de alerta, Perfil), tema com contraste AA, i18n, cliente API + TanStack Query, estados vazio/erro/carregamento
- [x] Web: Next.js base com layout, página inicial e 404
- [x] `.env.example` por app com todas as variáveis documentadas

### Fase 1 — Contas e perfis de animais ✅ (25-09-2026)

- [x] Registo, login, refresh rotativo, logout, recuperar password (Mailpit), editar perfil
- [x] Apagar conta (cascata real + S3) e export JSON
- [x] Uploads pré-assinados + processamento sharp + remoção EXIF (teste que verifica ausência de EXIF/GPS)
- [x] CRUD de animais com raças, cores, até 10 fotos, microchip privado
- [x] Mobile: ecrãs auth, perfil, lista/criar/editar animal, image picker + compressão
- [x] e2e: ninguém edita/apaga animal alheio; microchip nunca aparece em respostas de terceiros
- [x] Seed: utilizadores + animais no Porto, Lisboa, Amarante

### Fase 2 — Rede social ✅ (26-09-2026)

- [x] Posts (1–10 fotos, vários animais meus), likes, comentários, seguir animais
- [x] Feeds “A seguir” e “Perto de ti” (raio configurável), paginação por cursor
- [x] Perfil do animal: grelha, seguidores, nº publicações
- [x] Denúncias, bloqueios (filtram feeds, comentários e chat), painel admin no mobile (role ADMIN)
- [x] e2e: autorização, bloqueios, cursor estável

### Fase 3 — Perdidos & Achados ✅ (26-09-2026)

- [x] “Dar como desaparecido” ≤ 30 s (pré-preenchido; só pin/data/descrição/recompensa)
- [x] Estados ATIVO → ENCONTRADO | CANCELADO; sugestão de “Reencontro” no feed
- [x] Zona de alerta (UI + pedido de localização contextualizado) e push por proximidade com limite diário
- [x] Fluxo “Encontrei um animal” + correspondências imediatas
- [x] Avistamentos + trilho cronológico no mapa do dono
- [x] Ecrã de mapa com filtros e clustering
- [x] Correspondência v1 (interface abstrata, testes unitários exaustivos do scoring)
- [x] Chat seguro com aviso fixo sobre burlas; partilha opcional de telefone/email
- [x] Outbox offline + Idempotency-Key
- [x] Web `/a/[slug]` com mapa (Leaflet + OSM), fotos, “Vi este animal” / “Tenho este animal”, partilha WhatsApp/Facebook, OG
- [x] Cartaz PDF A4 com QR
- [x] e2e: autorização de alertas/avistamentos/chat, rate limits, limite diário de push, fuzz de localizações

### Fase 4 — Coleira QR

- [x] QR único por animal (token regenerável), PNG + PDF para chapa
- [x] Web `/q/[token]`: foto, nome, alerta em destaque, “Encontrei este animal” com localização opcional → push ao dono
- [x] Mobile: ecrã “Coleira QR” + inbox de leituras do QR
- [ ] Verificação completa da definição de “concluído” num emulador Android (pendente — ver Task 5 do plano)

### Fora do MVP (espaço reservado)

Correspondência por imagem v2 (`PhotoEmbedding` + pgvector + nova `MatchStrategy`), Google/Apple Sign-In
(`AuthIdentity`), adoções/associações, stories, vídeo, marketplace, integração SIAC, fila de jobs (pg-boss),
WebSockets para chat, cache/CDN de imagens.

---

## 8. Decisões que alteram o documento original

1. **Desvio aleatório de ~200 m na zona** — se for aleatório a cada gravação, gravar várias vezes e fazer a média revela a morada. → desvio determinístico por utilizador + grelha.
2. **Local do “encontrei” apanhado automaticamente** — com “está comigo” é muitas vezes a casa de quem encontrou. → exato guardado, público aproximado, exato só para o dono de um alerta ativo com correspondência depois de quem encontrou responder no chat (decisão 21); a nota do encontrado é pública e o formulário avisa para não incluir moradas nem telefones.
3. **“Última vez visto” exato e com a posição atual por defeito** — muitas vezes é a casa do dono. Mantém-se exato (requisito explícito), com aviso no formulário.
4. **Upload pré-assinado direto** — se o bucket fosse público, o original com EXIF ficava acessível. → bucket `incoming` privado + processamento + apagar original.
5. **Push num emulador Android** — desde o SDK 53 o Expo Go não suporta push no Android; é preciso development build com FCM (resolvido: dev build + FCM).
6. **Chat** — sem WebSockets: polling + push chega para o MVP e é mais simples.

7. **Vitest em vez de Jest na API e no `shared`** — o `nest new` (Nest 12) gera projetos ESM com Vitest; Jest + ESM + decorators exige `ts-jest` com configuração frágil. A API de testes (`describe/it/expect`) e o Supertest são os mesmos. No mobile mantém-se Jest (`jest-expo`), que é o caminho suportado pelo Expo.
8. **Imagem MinIO** — a MinIO deixou de publicar imagens no Docker Hub/quay.io. Usa-se `bitnamilegacy/minio:2025.7.23` (congelada, multi-arch, cria buckets via `MINIO_DEFAULT_BUCKETS`). Em produção usa-se S3 real; se a imagem deixar de existir, a alternativa é `rustfs/rustfs`.
9. **Reset da BD de teste** — o `prisma migrate reset` é bloqueado quando corre a partir de um agente de IA; o harness e2e faz `DROP SCHEMA public CASCADE` (só se a URL for `patudos_test`) + `prisma migrate deploy`.
10. **ESLint 9 em todo o repositório** — `eslint-config-expo` e `eslint-config-next` ainda não suportam ESLint 10.

11. **Seed compilado com `tsc`** (`tsconfig.seed.json` → `dist-seed/`) em vez de `tsx`: o esbuild não emite metadados de decorators e a injeção de dependências do Nest falha. O seed arranca um `ApplicationContext` do Nest e reutiliza `MediaService`/`processImage`, por isso as fotos de seed passam pelo mesmo pipeline sem EXIF.
12. **`S3_PUBLIC_ENDPOINT`** — os URLs pré-assinados e os URLs públicos das fotos são assinados/gerados com o endpoint que o telemóvel consegue alcançar (emulador Android: `http://10.0.2.2:9000`), separado do endpoint interno (`http://minio:9000`). O content-type não faz parte da assinatura; o tamanho e o formato reais são verificados no `complete` (sharp), não na assinatura.
13. **Uploads de emergência (Fase 3)** — o tamanho do ficheiro só é verificado depois do PUT (HEAD no `complete`); com rate limit de 30 uploads/min por utilizador aceita-se o risco de uploads grandes descartados.

14. **Língua** — o `locale` do utilizador (servidor) prevalece sobre a língua do dispositivo; é persistido localmente para o arranque e as trocas em runtime são adiadas para fora das transições de navegação (ver CLAUDE.md).

15. **Localização das publicações** — o ponto exato nunca chega à BD (o desvio e o arredondamento são os da decisão 44, que substitui o desvio aleatório e os 0,1 km originais). O feed "Perto de ti" usa `ST_DWithin` numa query `$queryRaw` com keyset `(createdAt, id)` e hidrata com o Prisma.
16. **Visibilidade num só sítio** — `posts/post-visibility.ts#visibleWhere(viewerId, hiddenUserIds)`: autor bloqueado (nos dois sentidos) → invisível; `hiddenAt` só visível ao autor; `FOLLOWERS` visível ao autor e a quem segue um dos animais marcados. Todas as leituras (post, likes, comentários, grelha, feeds) usam a mesma regra.
17. **Bloquear é simétrico** para visibilidade e remove os follows entre os dois utilizadores nos dois sentidos.
18. **Moderação** — uma decisão do moderador fecha todas as denúncias abertas sobre o mesmo alvo. `HIDE_CONTENT` oculta POST/COMMENT (`hiddenAt`), cancela um ALERT (`CANCELLED` + `resolvedAt`), fecha um FOUND_REPORT (`CLOSED` + `resolvedAt`) e apaga um SIGHTING; não se aplica a USER/ANIMAL. `SUSPEND_USER` revoga os refresh tokens e, na mesma transação, cancela os alertas ATIVOS e fecha os encontrados ABERTOS do utilizador; não se suspendem admins. Utilizadores suspensos recebem 403 `ACCOUNT_SUSPENDED` em todos os pedidos.
19. **Rate limits por rota** (`THROTTLE_*_LIMIT`) são lidos do ambiente no momento da definição da classe (o decorator não tem acesso ao `ConfigService`); as variáveis continuam validadas em `config/env.ts`. Nota: o `ThrottlerGuard` conta também pedidos rejeitados (4xx).

20. **Zona de alerta determinística** — `fuzzDeterministic` (`common/geo.ts`): direção e distância (150–250 m) vêm de `sha256(userId + GEO_FUZZ_SECRET)` e o ponto é arredondado a uma grelha de 100 m; gravar várias vezes o mesmo ponto dá sempre o mesmo resultado, por isso a média não revela a morada.
21. **Avistamentos e encontrados guardam `location` + `publicLocation`** — o desvio (100–300 m, `fuzzLatLng`) é aplicado na escrita, nunca na leitura; cada registo é escrito uma vez, logo não há nada para fazer a média. O exato só sai em DTOs do dono do alerta (avistamentos) ou, nos encontrados, de quem reportou e do dono de um alerta que cumpra **tudo**: correspondência não descartada, alerta `ACTIVE` e uma conversa entre os dois sobre esse encontrado ou esse alerta em que quem encontrou já enviou pelo menos uma mensagem (`found-visibility.ts#exactLocationReportIds`, usado pelo `FoundService` e, por ele, pelas listas de correspondências). Criar um alerta falso para provocar uma correspondência não revela nada; cancelar o alerta volta a esconder o ponto. A app explica ao dono que o local exato aparece depois da resposta no chat.
22. **`Idempotency-Key`** (UUID, `common/idempotency.ts`) → `clientRequestId` único por utilizador (`@@unique([ownerId|reporterId, clientRequestId])`); um replay devolve o recurso original (200) em vez de criar outro, mesmo depois de o alerta ter sido resolvido. Avistamentos anónimos da web não levam chave (o limite por IP chega).
23. **Correspondências** — `MatchStrategy` com vários fornecedores (`MATCH_STRATEGIES`, hoje só `RulesV1Strategy`; a v2 por imagem junta-se à lista). `runForFound` corre de forma síncrona (o encontrado mostra logo as correspondências); `runForAlert` corre depois da resposta (`afterResponse`). Uma correspondência cuja contraparte deixou de estar visível (resolvida, bloqueada) sai das listas mas fica na BD.
24. **Push** — `PUSH_ENABLED=false` guarda as notificações no inbox sem chamar a Expo (e2e e ambientes sem FCM). Os recibos da Expo ficam em memória e um cron (`@nestjs/schedule`, 30 min) limpa os tokens `DeviceNotRegistered`. O limite diário por proximidade (`PROXIMITY_PUSH_DAILY_MAX`) conta as linhas `ALERT_NEARBY`/`FOUND_NEARBY` em `Notification` nas últimas 24 h. O `MATCH` leva `side` (`ALERT` para o dono, `FOUND` para quem encontrou) para o toque abrir um ecrã que cada um pode ver; o `MESSAGE` leva `fromUserId`, e apagar a conta apaga essas notificações (nome e pré-visualização) dos inboxes dos outros. Terminar sessão envia o `expoPushToken` no `POST /auth/logout`: a API apaga esse dispositivo se for do utilizador do refresh token (mesmo revogado ou expirado, para cobrir a saída forçada), sem depender de um access token válido.
25. **Web anónima** — os formulários da página `/a/[slug]` falam só com route handlers do Next, que validam com zod e reencaminham para `/v1/public/*`. Todas as chamadas da web à API (página, `generateMetadata`, imagem OG, cartaz e formulários) levam o IP do visitante (decisão 31), para uma partilha viral não esgotar um balde único da web. `GET /public/alerts/:slug` e o cartaz respondem com `Cache-Control: public, max-age=60`. O IP guarda-se como hash (`IP_HASH_SECRET`, obrigatório em produção, tal como `GEO_FUZZ_SECRET`).
26. **“Tenho este animal”** é um `Sighting` com `kind = HAVE_IT` e `contactPhone`, **privado ao dono do alerta**: fica fora das listas de terceiros, da página pública, do mapa e de `sightingsCount` para os outros (quem encontra escreve moradas e telefones na nota).
27. **Chat** — a partilha de telefone/email é simétrica e por conversa: cada lado liga os seus próprios `…SharesPhone/Email`; os contactos do outro só aparecem se ele os tiver ligado. Quem está bloqueado (nos dois sentidos) recebe 404.
28. **Mapa** — `GET /map` aceita no máximo 2°×2° de bbox (senão 422) e devolve até 500 itens (`truncated: true` quando há mais); o mobile arredonda a bbox para fora e pede para aproximar quando é grande demais.
29. **Zona de alerta regravada** — voltar a gravar o ponto já deslocado (a app só conhece o ponto devolvido) deslocava-o outra vez ~200 m. → `location` é opcional no `PUT /me/alert-zone`: sem ele mantém-se o ponto guardado (422 `VALIDATION_ERROR` em `location` se ainda não houver zona). O ecrã só envia o ponto quando o marcador foi movido (ou localizado) nesta sessão, ou na primeira gravação.
30. **Web: mapa e imagem OG** — Leaflet + tiles OSM (`NEXT_PUBLIC_OSM_TILES`), sem chave; a imagem OG (`next/og`/satori) não lê WebP, por isso a foto é convertida para JPEG com `sharp`. `agentRules: false` no `next.config.ts`, porque o `next dev` escreve `AGENTS.md`/`CLAUDE.md` em `apps/web` quando deteta um agente de IA.
31. **IP do cliente com segredo partilhado** (substitui `TRUST_PROXY`) — com `trust proxy` e a porta da API publicada, qualquer um escolhia o seu balde de rate limit com um `X-Forwarded-For` rodado. → a API só aceita o primeiro valor de `X-Forwarded-For` quando o pedido traz `X-Patudos-Proxy-Secret` igual a `PROXY_SHARED_SECRET` (`common/proxy-ip.ts`, comparação em tempo constante); caso contrário usa o endereço do socket. A web envia o segredo e o IP do visitante em todas as chamadas; o compose usa o mesmo valor de dev nos dois serviços.
32. **Correspondência ao editar o alerta** — mudar `lastSeenLocation` ou `lastSeenAt` num `PATCH /alerts/:id` volta a correr `runForAlert` depois da resposta (as correspondências existentes mantêm o `dismissedAt`; as que deixaram de fazer sentido não são apagadas).
33. **Mapa e trilho** — o `since` do `GET /map` só filtra encontrados e avistamentos: um alerta ATIVO aparece sempre, por muito tempo que tenha passado. O trilho (`order=seenAt`) devolve os 500 avistamentos mais recentes, por ordem crescente.
34. **Testes e observabilidade (baseline DevOps)** — teste de contrato OpenAPI ↔ zod no e2e da API (`test/contract.e2e-spec.ts`), Playwright na página pública da web (job `web-e2e` na CI), fluxos Maestro dos caminhos de emergência (fora da CI), smoke test k6 dos endpoints públicos (à mão). Sentry opcional nas três apps (sem DSN não inicializa); só 5xx na API, sem dados de utilizadores, cabeçalhos, corpos nem query strings. Detalhe em [docs/operacoes.md](docs/operacoes.md) §6–8.

35. **Coleira QR — "encontrei" e alerta ativo** (Fase 4) — ler o QR e submeter "Encontrei este animal" grava sempre um `QrScan` (mensagem, telefone de contacto, localização exata — tudo só para o dono); se o animal tiver um alerta ATIVO, o mesmo pedido cria também um avistamento `HAVE_IT` nesse alerta (sem notificação própria) e liga-o ao `QrScan` (`sightingId`); o dono recebe sempre **uma só** notificação `QR_SCAN`, nunca duas. O próprio dono a ler a sua coleira fica registado mas não gera avistamento nem notificação.
36. **Chat a partir de uma leitura do QR** — `POST /conversations` com `contextType=QR_SCAN` usa como `contextId` o id do **próprio `QrScan`** de quem inicia a conversa (nunca o id do animal): a API confirma que quem pede é o dono desse `QrScan` (404 `CONTEXT_NOT_FOUND` caso contrário), o que impede qualquer utilizador autenticado de abrir conversas com o dono de um animal só por conhecer o seu id (anti-spam).
37. **Token do QR regenerável** — `POST /animals/:id/qr/regenerate` troca o token na hora; o URL antigo (e todas as chapas já impressas) passam a devolver 404 de imediato — a página pública e o PNG/PDF nunca ficam em cache (`Cache-Control: no-store` / `private, no-store`).
38. **"Encontrei" anónimo sem idempotência** — ao contrário dos avistamentos/alertas com `Idempotency-Key`, o formulário anónimo do QR não tem `clientRequestId`: um duplo toque cria dois `QrScan`. Mitiga-se com o `PublicThrottle` (5/hora/IP) e o honeypot `website`, tal como os outros formulários públicos anónimos.
39. **Página `/q/[token]`** — `noindex, nofollow` (é um URL privado partilhado por QR/chapa, não para motores de busca) e imagem OG em `force-dynamic` (nunca em cache), para um token regenerado deixar de resolver na pré-visualização de imediato.
40. **Deep link da coleira** — o `appUrl` da página pública é sempre `patudos://q/<token>`; é o único sítio onde o token viaja fora do URL (o resto da resposta pública nunca serializa `qrToken`). A app abre `/q/[token]` a partir do link; autenticado mostra "Contactar dono" (decisão 36), anónimo só o formulário.
41. **Chave do Google Maps em falta** (PR #4, testes Maestro no emulador) — sem `GOOGLE_MAPS_ANDROID_API_KEY` o SDK de mapas do Android rebentava em todos os `MapView` ("API key not found"); `app.config.ts` usa um valor de reserva (`missing-google-maps-key`) e avisa na consola, para um build sem esse segredo (CI, emulador de terceiros) continuar utilizável, com o mapa em branco.
42. **Rotação atómica do refresh token com janela de tolerância** (auditoria 26-10-2026, CODE-07; revisto depois da revisão da mesma noite e outra vez depois da segunda revisão) — o token antigo é reclamado na mesma transação que emite o novo (`updateMany` com `revokedAt` e `replacedById` ainda nulos, exige `count === 1`): de dois refreshes que cheguem ao mesmo tempo com o mesmo token só um ganha a corrida e o outro recebe 401 (sem revogar a família), em vez de ficarem dois ramos válidos na família sem a deteção de reutilização disparar. **Resposta perdida** (rede móvel, timeout de 15 s): a app fica só com o token antigo T0 e volta a tentar. Responder 401 nesse caso não ajudava ninguém — a app trata o 401 do refresh como sessão morta, termina a sessão e o `POST /auth/logout` com T0 revogava a família na mesma. → T0 reapresentado menos de `REFRESH_REUSE_GRACE_SECONDS` (30 s por omissão; 0 desliga) depois da sua rotação **e com o sucessor T1 ainda por usar** (nem rodado nem revogado) é uma nova tentativa legítima: na mesma transação, T1 é revogado de forma condicional (`updateMany` com `revokedAt` e `replacedById` nulos, `count === 1`) e é emitido um par novo T2 na mesma família (200); a app continua com sessão. T0 passa a apontar para T2 (uma segunda resposta perdida também se recupera; a janela conta sempre a partir da primeira rotação) e T1 fica revogado sem `replacedById`, por isso quem o apresentar depois dispara a deteção de roubo e revoga a família. **Reutilização** (revoga a família inteira, 401): T0 fora da janela, T0 dentro da janela mas com o sucessor **já usado** (um cliente em _single-flight_ nunca volta ao token antigo depois de usar o novo), ou um token revogado sem ter sido rodado. Se duas novas tentativas com T0 chegarem ao mesmo tempo, só uma revoga T1 (`count === 1`) e a outra recebe 401 sem revogar a família. Contrapartidas aceites: (1) quem roubar T0 e o apresentar nos 30 s seguintes a uma rotação legítima ainda não usada fica com o ramo vivo e o cliente legítimo perde o seu — mas, ao usar o token que já não vale, a app dispara a revogação da família inteira; (2) o cliente tem de fazer o refresh em _single-flight_ (a app faz: `refreshTokens` em `authed-fetch.ts`): pedidos paralelos com o mesmo token que cheguem depois de o primeiro ter terminado são indistinguíveis de uma nova tentativa, recebem 200 e substituem-se uns aos outros — só o último token fica válido (o e2e verifica que fica exatamente um token vivo, não que só um pedido recebe 200, porque isso depende da ordem de chegada).
43. **Limites próprios para refresh/logout e para apagar a conta** (auditoria 26-10-2026, LOGIC-02 e CODE-14) — `POST /auth/refresh` e `/auth/logout` saem do `AuthThrottle` (10/min/IP) para o `RefreshThrottle` (`THROTTLE_REFRESH_LIMIT`, 60/min/IP): muitos utilizadores partilham o mesmo IP público (CGNAT das operadoras, Wi‑Fi de uma escola) e abrem a app no mesmo minuto com o access token expirado; um 429 no refresh terminava-lhes a sessão e apagava o dispositivo das push. Subir o limite só afasta o problema; a outra metade está na app: `refreshTokens` (`authed-fetch.ts`) só termina a sessão quando o refresh responde 401 (`INVALID_REFRESH_TOKEN`, família revogada) ou 403 (`ACCOUNT_SUSPENDED`); 408, 429, outros 4xx inesperados, 5xx e falhas de rede são transitórios (mantém a sessão e volta a tentar no próximo 401, e a janela de tolerância da decisão 42 reemite tokens para um refresh repetido). O refresh token é opaco (32 bytes), não há nada a adivinhar por força bruta. `DELETE /me` verifica a password e passa a ter `AccountDeleteThrottle` (`THROTTLE_ACCOUNT_DELETE_LIMIT`, 5/h por utilizador), para um access token roubado não servir de oráculo de passwords (antes só tinha o limite global de 120/min).

44. **"Perto de ti" sem oráculo de localização** (auditoria 26-10-2026, CODE-01; revisto depois da segunda revisão) — com um desvio aleatório por publicação, dez fotos tiradas em casa davam dez pontos à volta da casa; o `radiusKm` decimal + `ST_DWithin` deixava medir cada ponto por pesquisa binária a partir de três sítios, e a média dos pontos do mesmo `author.id` caía a ~60 m da morada (o ataque da decisão 1). → (a) o ponto guardado é `fuzzPostLocation` (`common/geo.ts`, via `PostsService.storedLocation`, também usado pelo seed): o ponto enviado é reduzido ao centro da sua célula de **500 m** e deslocado 550–750 m numa direção e distância tiradas de `HMAC-SHA256(GEO_FUZZ_SECRET, "post:" + authorId + célula)`, **sem segundo arredondamento à grelha** (só 5 casas decimais, ~1 m). Todas as publicações do mesmo autor na mesma célula guardam **o mesmo ponto**; cada célula tem o seu desvio (conhecer um sítio real do autor não revela os outros) e autores diferentes têm desvios diferentes. O mínimo de 550 m vem da meia-diagonal da célula (~354 m): qualquer ponto da célula fica a pelo menos ~195 m do ponto guardado (e no máximo ~1,1 km); com 300 m um ponto perto de um canto podia cair quase em cima de si próprio. A primeira versão (célula de 100 m, desvio 150–250 m e novo arredondamento à grelha de 100 m) tinha dois problemas: o segundo arredondamento podia deixar o ponto a ~50 m do real e só dava ~29 resultados possíveis por célula (dois autores colidiam com frequência), e o _jitter_ do GPS em casa (20–100 m) espalhava as publicações por várias células de 100 m, cada uma com o seu desvio, e a média voltava a funcionar. Com 500 m o _jitter_ só muda de célula perto de uma fronteira, e cada célula vizinha só revela o seu próprio centro mais um desvio independente; (b) `radiusKm` só aceita inteiros de 1 a 50 (422 `VALIDATION_ERROR` com decimais; vale também para `/alerts/nearby` e `/found-reports/nearby`, que partilham o DTO; a app só envia 5/10/25); (c) `distanceKm` das publicações arredondado ao km, mínimo 1. **Linhas antigas**: as publicações gravadas antes desta mudança mantêm o ponto que já tinham (não há forma de recalcular sem o ponto exato, que nunca foi guardado); o arredondamento ao km e o raio inteiro também as protegem, mas quem as quiser retirar do feed pode apagá-las.
45. **Apagar a conta anonimiza o que ficou nos registos de outros** (auditoria 26-10-2026, CODE-10; decisão do responsável: a privacidade ganha) — antes, `Sighting.reporter` e `QrScan.scanner` ficavam só a `null` (`onDelete: SetNull`) e o dono do animal continuava a ver o telefone, a nota e o ponto exato de quem já tinha apagado a conta — muitas vezes a casa dessa pessoa, que é mais sensível do que as mensagens do chat, que já eram apagadas. → na mesma transação do `DELETE /me` (`users/erasure.geo.repository.ts`): nos `Sighting` com `reporterId` do utilizador, `note`, `contactPhone` e `ipHash` passam a `NULL` e `location` passa a ser igual a `publicLocation`; nos `QrScan` com `scannerId` do utilizador, `message`, `contactPhone`, `ipHash` e `location` passam a `NULL`. As linhas ficam: o dono mantém o histórico de que alguém viu ou teve o animal (data, tipo, ligação `sightingId`), mas já não consegue contactar nem localizar quem apagou a conta. Contrapartida aceite: se o animal ainda não tiver sido recuperado, o dono perde o contacto de quem o tinha — mas essa pessoa escolheu sair.
46. **Limites da data de um avistamento** (auditoria 26-10-2026, CODE-09 e LOGIC-09) — antes o `seenAt` só tinha de ser uma data ISO: um anónimo (ou um computador com o relógio errado) gravava `2099-01-01`, que ficava para sempre como o último ponto do trilho (`order=seenAt`) e no mapa (o `since` nunca o tirava); uma data anterior ao desaparecimento também entrava no trilho. → `SightingsService.create` (app, web anónima, "Tenho este animal" e QR) recusa `seenAt` mais de 5 min à frente do relógio do servidor (422 `SEEN_AT_IN_FUTURE`, a mesma tolerância do `lastSeenAt`/`foundAt`) e mais de 7 dias antes do `lastSeenAt` do alerta (422 `SEEN_AT_BEFORE_LOSS`, constante `SIGHTING_BEFORE_LOSS_TOLERANCE_MS`). A primeira versão usava 1 dia (a tolerância da janela da correspondência), mas o formulário do alerta põe "agora" como `lastSeenAt` por omissão e muitos donos só publicam o alerta dias depois de o animal desaparecer, por isso um avistamento verdadeiro de antes da publicação era recusado; 7 dias continua a tirar do trilho datas antigas sem relação. A regra vive em `sightingSeenAtError` (`packages/shared`), usada pela API, pelo formulário da web (que também põe `min`/`max` no campo) e pelo formulário da app (`validateSightingForm` e limites do seletor de data, para um avistamento guardado offline não falhar depois na fila); a web e a app mostram no campo da data a mesma mensagem para o erro local e para o código devolvido pela API; os schemas zod dos avistamentos recusam o futuro. "Tenho este animal" e o "encontrei" do QR usam a hora do servidor, por isso nunca caem fora dos limites.

47. **O dono também inicia a conversa com quem o contactou** (auditoria 26-10-2026, LOGIC-01 / PROD-06; alarga as decisões 27 e 36) — antes só a parte que não é dona do contexto podia abrir a conversa: o Rui lia a coleira com sessão, escrevia "Está comigo" sem telefone e a dona não tinha forma de lhe responder (o `POST /conversations {QR_SCAN, scanId}` dela dava 404 e, se passasse, 422 `CANNOT_CHAT_WITH_SELF`); o mesmo com quem reportava um avistamento com conta. → (a) `QR_SCAN` com o id de uma leitura **com `scannerId`** de um animal do próprio — o dono fica `ownerId` e o leitor `otherUserId`; (b) `contextType: SIGHTING` (só no pedido) com o id de um avistamento **com `reporterId`** de um alerta do próprio — grava a conversa `ALERT` (`contextId` = alerta, `otherUserId` = quem reportou). Em ambos a chave `(contextType, contextId, otherUserId)` é exatamente a que o outro lado criaria, por isso os dois sentidos dão sempre a mesma conversa. O anti-spam da decisão 36 mantém-se: o dono só fala com quem já o contactou; leituras/avistamentos anónimos, registos de terceiros e bloqueios (nos dois sentidos) dão 404 `CONTEXT_NOT_FOUND`. Na app, "Enviar mensagem" na linha da leitura (inbox da coleira) e na linha do avistamento (dono do alerta, quando quem reportou tem conta); quem leu a coleira com sessão continua a ver "Contactar dono" ao reabrir `/q/<token>` (o id da última leitura enviada por token fica guardado no dispositivo).
48. **Uma só conversa por reencontro** (auditoria 26-10-2026, LOGIC-10) — depois de uma correspondência o dono abria o encontrado ("Contactar" → conversa `FOUND_REPORT`) e quem encontrou abria o alerta (conversa `ALERT`): duas threads paralelas entre as mesmas pessoas, cada uma com as suas partilhas de contactos. → ao iniciar uma conversa `ALERT` ou `FOUND_REPORT`, se as mesmas duas pessoas já tiverem uma conversa sobre o outro lado de uma correspondência **não descartada** entre esse alerta e esse encontrado, a API devolve essa (`created: false`, com o `contextType` original). Uma correspondência descartada deixa de ligar os dois contextos.
49. **Encontrados anónimos têm de deixar contacto** (auditoria 26-10-2026, LOGIC-05 / PROD-02; decisão do responsável) — "Tenho este animal" (web `/a`) e "Encontrei este animal" (coleira, sem sessão) podiam chegar ao dono vazios ou só com "Achei-o": sem conta não há chat, e o dono ficava com uma notificação sem saída. → sem sessão, o pedido tem de trazer um telefone **ou** uma mensagem com pelo menos 10 caracteres (`ANONYMOUS_CONTACT_MESSAGE_MIN`, `hasAnonymousContact` em `packages/shared`); caso contrário 422 `CONTACT_REQUIRED` (a API verifica depois de resolver o slug/token, para um token regenerado continuar a dar 404). O zod partilhado aplica a mesma regra (`publicHaveItBodySchema`, `anonymousQrFoundBodySchema` usado pelo route handler da web) e a app valida-a antes de enviar sem sessão. Quem tem sessão na app fica isento (o dono pode escrever-lhe, decisão 47). O agradecimento da web já não promete que o dono vai ligar quando não há telefone, e o do avistamento passa a "Enviámos o teu aviso ao dono" (o dono pode não ter push).
50. **Alertas ENCONTRADOS ficam visíveis só para leitura, sem o ponto exato nem a recompensa** (auditoria 26-10-2026, LOGIC-06 + CODE-12 + LOGIC-17; decisão do responsável; ajusta a decisão 3) — quem recebeu "Cão desaparecido a 800 m" e tocava na push depois de a dona o marcar Encontrado via "Alerta não encontrado" na app (404), enquanto a web mostrava "Já foi encontrado!"; e a página pública do final feliz continuava, para sempre, com o mapa centrado no "visto pela última vez" (muitas vezes a casa do dono) e a recompensa. → `GET /alerts/:id` (e `/alerts/slug/:slug`) devolve também alertas `FOUND` a quem não é dono (`alertDetailVisibleWhere`); `CANCELLED` continua 404 e bloqueios continuam 404. Listas, mapa, avistamentos, conversas novas e todas as escritas continuam só `ACTIVE` (`alertVisibleWhere`, `assertActiveVisible`). Num alerta resolvido, para quem não é dono, `lastSeenLocation` e `rewardCents` vêm a `null` (regra única em `alert.mapper.ts`, que vale também para `GET /public/alerts/:slug`, que deixa de devolver avistamentos). A app mostra um cartão "Encontrado!" sem ações, sem trilho e sem lista de avistamentos; a web esconde o mapa, os formulários e a recompensa. O dono continua a ver tudo.
51. **"Tenho este animal" sem local não entra no trilho** (auditoria 26-10-2026, LOGIC-08) — sem local, o "Tenho este animal" da web e o "Encontrei" da coleira gravam o ponto da última vez visto (já público) como ponto exato e público, com `seenAt` = agora; o trilho do dono (`order=seenAt`) acabava assim à porta de casa, como se fosse o último sinal do animal. → `Sighting.locationProvided` (`false` nesses casos; migração com _backfill_ dos `HAVE_IT` cujo ponto exato é igual ao `lastSeenLocation`), exposto no `SightingDto`. O trilho da app (`locatedSightings`) e a camada de avistamentos do mapa ignoram esses pontos; a lista do dono mostra-os com "Local não indicado" e sem número no trilho. O ponto guardado continua a ser o da última vez visto (nunca um ponto novo), por isso nada muda na privacidade.
52. **Não se apaga um animal com alerta ativo** (auditoria 26-10-2026, LOGIC-12) — apagar o animal a meio de um desaparecimento apagava em cascata o alerta, os avistamentos (incluindo telefones de "Tenho este animal" ainda por ler), as correspondências e as leituras do QR, e deixava `/a/<slug>` e os cartazes já colados em 404. → `DELETE /animals/:id` com um alerta `ACTIVE` responde 422 `ANIMAL_HAS_ACTIVE_ALERT` (`details.alertId`): o dono marca-o encontrado ou cancela o alerta primeiro. A confirmação da app passa a dizer que os alertas antigos, os avistamentos e as leituras do QR também são eliminados. No chat, uma conversa cujo contexto já não existe (título vazio) mostra "Alerta eliminado" / "Registo eliminado" / "Leitura do QR eliminada".
53. **Acima do limite diário de proximidade, a notificação vai só para o inbox** (auditoria 26-10-2026, LOGIC-13; decisão do responsável; altera a decisão 24) — o limite (`PROXIMITY_PUSH_DAILY_MAX`) contava as linhas `ALERT_NEARBY`/`FOUND_NEARBY` das últimas 24 h e descartava a notificação antes de a gravar: depois de cinco gatos de rua registados de manhã, o cão desaparecido a 300 m à tarde não chegava nem como push nem ao inbox. → `notifyNearby` grava sempre a notificação no inbox de quem tem a zona a cobrir o ponto; só envia push a quem recebeu menos de `PROXIMITY_PUSH_DAILY_MAX` pushes de proximidade nas últimas 24 h, e só contam para o limite as linhas efetivamente enviadas (`pushedAt` preenchido). As outras ficam com `pushedAt` nulo. O `notified` devolvido conta as linhas gravadas (é o número de pessoas avisadas que o dono vê no alerta). O inbox tem também um teto, `PROXIMITY_INBOX_DAILY_MAX` (30) notificações de proximidade em 24 h por pessoa: acima dele a linha não é gravada nem conta no `notified`, para uma cidade movimentada não enterrar o resto do inbox (revisão do PR B, 30-10-2026).
54. **Suspender cala a conta e avisa quem falava com ela** (auditoria 26-10-2026, LOGIC-16; alarga a decisão 18) — um burlão suspenso continuava com a zona de alerta e os dispositivos: recebia "Cão desaparecido a 800 m" com o nome do animal, e quem falava com ele não sabia da suspensão. → na mesma transação do `SUSPEND_USER`, a `AlertZone` do utilizador fica `enabled = false` e os seus `Device` são apagados. No chat, `other.suspended` (`conversationCounterpartSchema`) diz se a contraparte está suspensa; a app mostra um aviso fixo "Esta conta foi suspensa — não partilhes dados nem pagamentos." e desliga o envio de mensagens. Contas suspensas antes desta decisão: a migração `suspended_users_zones_off` desliga-lhes a zona e apaga os dispositivos, e o `usersCovering` exclui sempre contas `SUSPENDED` (defesa em profundidade; também deixam de contar no `notifiedCount`).
55. **Correspondências por probabilidade** (auditoria 26-10-2026, PROD-16) — as listas `GET /alerts/:id/matches` e `GET /found-reports/:id/matches` vinham por data (`createdAt DESC`): a correspondência de 99 % podia ficar na segunda página atrás de uma de 64 %. → ordem `score DESC, createdAt DESC, id DESC` com um cursor próprio (`matching/match-cursor.ts`, escrito à mão como os de Follow/Block; opaco, `score|createdAt|id`), exceção à regra geral de paginação por `(createdAt, id)`.
56. **A página da coleira só convida a partilhar quando o animal está desaparecido** (auditoria 26-10-2026, PROD-17; completa a decisão 39) — `/q/[token]` mostrava sempre "Partilha para ajudar … a voltar para casa" com o próprio link `/q`, que a decisão 39 trata como privado (dá para escrever ao dono): um vizinho que lia a chapa de um gato em casa espalhava um falso alarme e o link. → o bloco de partilha só aparece com um alerta `ACTIVE` e partilha a página pública do alerta (`/a/<slug>`, com o cartaz), nunca o `/q`.
57. **O dono sabe quantas pessoas o alerta avisou** (auditoria 26-10-2026, PROD-04, parte) — o `{ notified }` do `notifyNearby` era descartado e o dono não sabia que, no lançamento, o alerta muitas vezes não chega a ninguém. → `LostAlert.notifiedCount` (nulo até o _fan-out_ correr, depois da resposta; nulo nos alertas anteriores), gravado com o número de pessoas cuja zona de alerta cobre o ponto (as que recebem a notificação no inbox, decisão 53), e exposto só ao dono no `AlertDto` (`null` para os outros). A app mostra no alerta ativo do dono "O alerta chegou à app de N pessoas perto" (conta quem recebeu no inbox, não quem recebeu push — revisão 29-10-2026); com 0, "Ninguém perto tinha a zona de alertas ativa — partilha o alerta e imprime o cartaz", e "Partilhar" e "Cartaz" passam a ser as ações principais. Logo a seguir à criação a app volta a ler o alerta de 3 em 3 s (até 2 min) enquanto o número não chega, em segundo plano (o indicador de "puxar para atualizar" só aparece quando o dono puxa). Mudar o último local conhecido depois de publicar não volta a avisar ninguém nem recalcula o `notifiedCount` (fica o número da criação): avisar de novo a zona nova é o "avisar outra vez quem está perto" que está nas decisões do responsável (LOGIC-04), e recalcular sem avisar mostraria pessoas que nunca receberam o alerta. A sondagem dos 2 min termina em silêncio se o número não chegar (o _fan-out_ falhou), sem erro para o dono. O resto do PROD-04 (passo de boas-vindas da zona, inbox com os alertas recentes ao criar uma zona) fica para decisão do responsável.
58. **A app pede autorização de notificações nos momentos em que o dono as quer** (auditoria 26-10-2026, PROD-01) — o único pedido estava no ecrã "Zona de alertas", que muitos donos nunca abrem; no Android 13+ sem autorização o dispositivo não é registado e o `QR_SCAN`/`HAVE_IT`/`MATCH`/`MESSAGE` ficavam só no inbox. → depois de **publicar um alerta**, de **partilhar/imprimir a chapa QR**, de **enviar uma mensagem no chat** e de **registar um encontrado**, `askForPushAt(momento)` (`src/notifications/push-prompt.ts`) abre uma folha com a explicação (`zone.pushExplain` e um título por momento) e só depois o pedido do sistema; "Agora não" ou recusar no sistema fica guardado por tipo de momento (Zustand persistido, `patudos.push-prompt`, mantém-se entre sessões) e esse momento nunca volta a perguntar; com a autorização bloqueada de vez não há folha. No alerta `ACTIVE` do dono, enquanto as notificações estiverem desligadas, um aviso "Ativa as notificações para saberes logo quando alguém vir o X" com um botão que abre o pedido do sistema (ou as definições do telemóvel quando o sistema já não pergunta); pode ser fechado e fica fechado para esse alerta.
59. **"Está comigo" também na app** (auditoria 26-10-2026, DES-05) — só a web tinha "Tenho este animal"; na app quem tinha o animal nos braços só podia enviar um avistamento comum, sem push `HAVE_IT` nem telefone. → `POST /alerts/:id/sightings` aceita `kind` (`SEEN` por omissão, ou `HAVE_IT`) e `contactPhone` (mesmo padrão que a web, guardado sem espaços; ignorado num `SEEN`). Um `HAVE_IT` da app é privado ao dono como o da web (não conta em `sightingsCount`, só o dono o lista e vê o telefone) e envia a push `HAVE_IT`. O formulário da app tem o segmento "Vi-o / Está comigo"; com sessão iniciada o telefone é opcional (o dono pode escrever-lhe pela app).
60. **O perfil de um animal desaparecido diz que está desaparecido, para todos** (auditoria 26-10-2026, DES-02 + PROD-12 parte) — `PublicAnimalDto.activeAlert` (`{ id, publicSlug, lastSeenAt }` do alerta `ACTIVE`, ou `null`), nunca o ponto da última vez visto (esse continua só no próprio alerta); `null` para quem está bloqueado com o dono em qualquer sentido, como o próprio alerta (`activeAlertVisibleTo`, a mesma regra do `alertVisibleWhere`). A app mostra logo abaixo do nome o selo "Desaparecido", "Desde …" (sem repetir o selo nem o género) e, para quem não é dono, "Vi este animal"; o aviso antigo do dono no fundo do perfil desaparece. Avisar os seguidores quando o alerta é criado continua por decidir (MORNING.md, ponto 7).
61. **"Está comigo" em destaque no alerta do dono; "Partilhar" é a ação principal** (auditoria 26-10-2026, DES-01 + PROD-07; ajusta a decisão 57) — no alerta `ACTIVE` do dono, o `HAVE_IT` mais recente (web, app ou leitura da coleira) fica num cartão no topo, "Alguém diz ter o X", com "Ligar" (principal, quando há telefone) e "Enviar mensagem" (quando quem o tem tem conta); na lista, os `HAVE_IT` têm variante própria (mão, borda e fundo verdes). A push `HAVE_IT` — e a `QR_SCAN` quando a leitura criou um `HAVE_IT` no alerta ativo, cujo _payload_ passa a levar `{ alertId, sightingId }` — abre `/alerts/:id?focus=<sightingId>`, que faz scroll até esse avistamento e o contorna. "Partilhar" (com "Cartaz" ao lado) passa a ser sempre o botão principal do alerta ativo do dono, logo abaixo do nome; "Já o encontrei" fica secundário.
62. **Uma leitura da coleira já enviada nunca esconde o formulário** (revisão 29-10-2026, ajusta a decisão 61) — a app lembrava a última leitura com sessão iniciada por chapa e, ao reabrir `/q/<token>`, trocava o formulário por "Obrigado! O dono já foi avisado." e "Falar com o dono", para sempre: meses depois, com o animal outra vez desaparecido, quem o encontrava não conseguia enviar um aviso novo (sem `QrScan`, sem `HAVE_IT` no alerta, sem push) e julgava que o dono já sabia. → a leitura lembrada (agora com a data) aparece num aviso acima do formulário, "Já enviaste um aviso sobre X a <data>. Se o voltaste a encontrar, envia outro aviso.", com "Falar com o dono"; o formulário fica sempre disponível. Logo a seguir ao envio, o agradecimento passa a "Obrigado! Enviámos o teu aviso ao dono de X." (como na web, decisão 49) e tem "Enviar outro aviso". Sem sessão, o telefone deixa de dizer "(opcional)", leva a mesma ajuda da web e o erro `CONTACT_REQUIRED` aparece no próprio campo. Com sessão, depois do envio a app pergunta pelas notificações no momento novo `haveIt` ("Queres saber quando o dono te responder?"), também usado depois de um "Está comigo" na app.
63. **"Está comigo" na app acaba numa confirmação** (revisão 29-10-2026, completa a decisão 59) — o `HAVE_IT` é privado ao dono, por isso quem o enviava voltava ao alerta sem ver nada e tendia a repetir o envio (mais uma push e mais um cartão para o dono). → depois de um "Está comigo" enviado, o formulário mostra "Enviámos o teu aviso ao dono. Só ele vê o teu telefone.", "Falar com o dono" (conversa `ALERT`, a mesma que o dono abre a partir do avistamento) e "Voltar ao alerta", e pergunta pelas notificações no momento `haveIt` (decisão 62). O título do ecrã e o aviso sem rede acompanham o tipo escolhido; o texto de ajuda deixa de prometer que o dono "recebe logo" a notificação.
64. **O cartão "Alguém diz ter X" pode ser dado como tratado e mostra onde está o animal** (revisão 29-10-2026, ajusta a decisão 61) — um `HAVE_IT` falso ou de burla ficava para sempre no topo do alerta do dono, por cima das fotos e de "Partilhar". → "Já tratei deste aviso" tira-o do topo e mostra o seguinte por tratar (guardado no telemóvel, `patudos.handled-have-its`, como os avisos de notificações fechados; o avistamento continua na lista). Quando quem o tem indicou o local (`locationProvided`), o cartão tem "Abrir no mapa" com o ponto exato. No mapa do percurso, um "Está comigo" com local tem um marcador próprio (mão, cor de sucesso) e não leva número: os números do mapa e da lista contam só os "Vi-o" com local.
65. **O mapa abre na zona de alerta** (auditoria 26-10-2026, DES-11) — o separador Mapa abria Portugal inteiro (6°, acima dos 2° que a API aceita, decisão 28) com "Aproxima o mapa" e nenhum marcador. → abre centrado na zona de alerta do utilizador (2,5 × o raio, pelo menos 0,1°); sem zona, na última região vista **neste telemóvel** (`patudos.map-prefs` em AsyncStorage, só regiões ≤ 2°, como as outras preferências do dispositivo; não vai para o servidor); sem nenhuma das duas, Portugal. A localização por GPS continua a recentrar quando já está autorizada: um GPS que chega antes do mapa montar passa a ser a região inicial (GPS > zona > última região > Portugal), nunca se perde. O mapa não espera pela zona mais de 1,5 s (nem enquanto a consulta está em pausa sem rede): abre na última região ou em Portugal e anima para a zona quando ela chega, se o utilizador ainda não lhe tocou e não houve GPS. Os filtros ficam numa só linha deslizante, cada tipo com a cor do seu marcador (sem legenda), e os desaparecidos passam a `danger` também no mapa.
66. **Uma só pergunta pelas notificações em cada momento** (revisão 29-10-2026, completa a decisão 58) — logo a seguir a publicar um alerta o dono via a folha "Queres saber logo quando alguém o vir?" e, por baixo, o aviso "Ativa as notificações" do próprio alerta. → o aviso do alerta espera enquanto há uma folha pendente; `askForPushAt('alertCreated', { alertId })` é chamado antes de abrir o alerta; enquanto o diálogo do sistema está aberto e, se o dono disser "Agora não" (ou recusar no sistema), até sair do alerta, o aviso desse alerta fica retido (`bannerHeldFor`, não persistido). Na visita seguinte volta a aparecer enquanto as notificações estiverem desligadas (revisão 30-10-2026: fechá-lo para sempre por causa de uma recusa em pânico tirava a rede de segurança do PROD-01); só o "×" do próprio aviso o fecha para sempre.

**Contas de organização** (backlog item 2; especificação em [docs/superpowers/plans/2026-10-30-organizations.md](docs/superpowers/plans/2026-10-30-organizations.md), que fixa também as decisões do responsável O1–O7: organização = `User` + `Organization` 1:1; só `VERIFIED` é pública; nome/tipo/NIF de uma verificada → volta a `PENDING`, o resto não; local exato e público; NIF privado; export, apagar e suspensão).

67. **`accountType` muda no pedido** — `ORGANIZATION` enquanto existir a linha `Organization` (qualquer estado), `PERSONAL` quando o pedido é retirado (`DELETE /me/organization`). O que é público decide-se só em `organizations/org-visibility.ts#publicOrgWhere` (`VERIFIED` e utilizador `ACTIVE`).
68. **Reenviar = editar** — um `PATCH /me/organization` numa organização `REJECTED` volta a `PENDING` e limpa o motivo; não há endpoint de reenvio. "Mudar" nome/tipo/NIF compara valores normalizados (enviar o mesmo nome não volta a `PENDING`).
69. **Nome e logótipo públicos de uma organização** — numa organização pública, o `PublicUserDto` leva `org` (`{ publicSlug, kind, name }`), `displayName` = nome da organização e `avatar` = logótipo (se houver). `GET /me` mantém o nome pessoal. O selo chega a todos os sítios via `UsersService.publicSelect`/`toPublicDto`.
70. **Slug fixo** — gerado no pedido, não muda quando o nome muda (links e partilhas continuam válidos).
71. **`GET /organizations/nearby` por distância** — ordem `(distância ASC, id ASC)` com cursor próprio (`org-cursor.ts`), exceção à paginação por `(createdAt, id)` como a decisão 55; `distanceKm` com uma casa decimal (o ponto é público).
72. **Organizações verificadas registam mais encontrados** — `FoundThrottle` com `limit` resolvível: `THROTTLE_ORG_FOUND_LIMIT` (60/h) quando `req.user.verifiedOrg` (o `JwtAuthGuard` lê o estado da organização na mesma consulta do utilizador), senão `THROTTLE_FOUND_LIMIT` (10/h). É o "registar recolhidos" da nota de produto do item 2, sem formulário novo.
73. **Um admin não revê a própria organização** (403); pode revogar uma `VERIFIED` (ação `REJECT` com motivo → `REJECTED`, com notificação).
74. **Bloqueios e organizações** — com sessão, bloqueio em qualquer sentido → 404 no perfil e fora do mapa/`nearby` (decisão 17); a página web `/o/[slug]` é anónima e mostra-a sempre. No mapa, os itens `ORG` têm limite próprio (`MAP_MAX_ORGS = 100`) e ignoram o filtro de espécie e o `since`.
75. **Sem fluxo Maestro para organizações** — aprovar muda o estado do seed e o fluxo não seria repetível; cobre-se com e2e, Jest, Playwright e verificação manual no emulador.

### Respostas às perguntas bloqueantes (25-09-2026)

- **Push**: o utilizador fornece `google-services.json` + `projectId` do Expo/EAS → dev build com FCM (placeholders até lá; o ficheiro fica no `.gitignore`).
- **Mapas**: mantém-se `react-native-maps`; chave Google Maps em `GOOGLE_MAPS_ANDROID_API_KEY` (lida pelo `app.config.ts`, fora do git).
- **Web anónimo**: sim — avistamentos e “Encontrei este animal” sem conta, com rate limit por IP (hash), honeypot e marca “anónimo” para o dono.

## 9. Riscos conhecidos

- Push/correspondência em-processo (sem fila): perde-se trabalho se o processo cair a meio. Mitigação futura: pg-boss.
- Rate limiting em memória: só válido com uma instância da API.
- Pré-visualizações OG em local usam URLs do MinIO não acessíveis ao WhatsApp — testar com túnel (ngrok/cloudflared).
- A API já não aceita `X-Forwarded-For` sem o segredo partilhado (decisão 31), mas a web continua a ler o IP do visitante dos cabeçalhos que recebe: se a web estiver exposta sem um proxy que os reescreva, o visitante escolhe o seu balde anónimo. Nesse caso `IP_FORWARD_ENABLED=false` na web (todos os visitantes passam a partilhar o balde da web). Sem `PROXY_SHARED_SECRET` o mesmo acontece — um segredo fraco ou divulgado reabre o problema. Em produção (`docker-compose.prod.yml`) o Caddy substitui `X-Forwarded-For` pelo IP real e acrescenta o segredo na rota da API ([docs/operacoes.md](docs/operacoes.md)).
- Cache pública de 60 s na página pública do alerta e no cartaz: um alerta resolvido pode continuar visível até um minuto em caches intermédias.
- O limite diário de push por proximidade é verificar-e-inserir (não atómico): fan-outs concorrentes podem ultrapassá-lo por pouco.
- Os recibos de push da Expo estão em memória: perdem-se ao reiniciar a API (os tokens inválidos só são limpos no envio seguinte).
- No Android o mapa não mostra miniaturas nos marcadores (imagens remotas em marcadores com `tracksViewChanges={false}` muitas vezes não aparecem); a foto só aparece no cartão em baixo.
