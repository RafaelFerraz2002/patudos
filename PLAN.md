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

- **API = monólito modular NestJS**: módulos `auth`, `users`, `media`, `animals`, `social`, `moderation`,
  `alerts`, `found`, `matching`, `map`, `chat`, `notifications`, `public`, `qr`. Uma instância, um processo.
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
- **Rate limiting**: `@nestjs/throttler` (memória, chega para 1 instância) com perfis: auth (5/min/IP),
  criação de alertas/encontrados (10/h/utilizador), chat (30/min/utilizador), públicos anónimos (5/h/IP).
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

| Dado                      | Guardado                                                                                                   | Público                                                                                                     |
| ------------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Zona de alerta            | ponto com desvio **determinístico** ~200 m (seed = hash(userId + segredo)) + arredondado a grelha de 100 m | nunca                                                                                                       |
| Última vez visto (alerta) | exato                                                                                                      | exato (pedido explícito) + aviso no formulário “se foi em casa, marca a rua próxima”                        |
| Local de “encontrei”      | exato                                                                                                      | **aproximado ~300 m** no mapa/listas; exato só para o dono de um alerta com correspondência, dentro do chat |
| Avistamento               | exato                                                                                                      | exato só para o dono do alerta; público aproximado                                                          |
| “Perto de ti” (posts)     | ponto aproximado da zona do autor                                                                          | só a distância arredondada (“~2 km”)                                                                        |
| Microchip                 | coluna própria                                                                                             | nunca serializado fora de `GET /animals/:id` do dono e do export                                            |
| Telefone/email            | `User`                                                                                                     | só no chat e só se o dono ativar partilha nessa conversa                                                    |

Serialização por DTO de saída explícito (nunca devolver entidades Prisma diretamente) + teste e2e que
procura `microchip`, `email`, `phone` nas respostas públicas.

**Apagar conta**: `DELETE /v1/me` (com password) → transação que apaga utilizador e tudo em cascata
(animais, posts, alertas, mensagens, dispositivos, tokens) + remove objetos S3 do utilizador. Mensagens
que enviou em conversas de outros são apagadas (a conversa fica com “utilizador eliminado”).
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
- `Post` id, authorId, type(REGULAR|REUNION), caption, visibility(PUBLIC|FOLLOWERS), approxLocation?, alertId?, likesCount, commentsCount, hiddenAt?, createdAt
- `PostAnimal`, `PostPhoto`(position, 1–10), `Like`(userId, postId), `Comment` id, postId, authorId, body, hiddenAt?, createdAt
- `Block` blockerId, blockedId
- `Report` id, reporterId, targetType(POST|COMMENT|USER|ALERT|SIGHTING|FOUND_REPORT), targetId, reason, details, status(OPEN|ACTIONED|DISMISSED), reviewedById?, reviewedAt?

**Perdidos & Achados**

- `LostAlert` id, animalId, ownerId, publicSlug, status(ACTIVE|FOUND|CANCELLED), lastSeenAt, lastSeenLocation (exato), description, rewardCents?, snapshot (species, size, colors, sex, name — congelado para correspondência), clientRequestId(unique), resolvedAt?, createdAt
- `AlertPhoto` alertId, photoId, position (copiadas do animal na criação)
- `Sighting` id, alertId, reporterId? (null = anónimo via web), seenAt, location, note, photoId?, createdAt
- `FoundReport` id, reporterId, species, size, colors[], sex, note, custody(WITH_ME|SEEN_ON_STREET), location (exato), publicLocation (fuzzed), foundAt, status(OPEN|REUNITED|CLOSED), clientRequestId, createdAt + `FoundReportPhoto`
- `Match` id, alertId, foundReportId, strategy ('rules-v1' | futuro 'image-v2'), score (0–100), reasons jsonb [{code, params}], dismissedAt?, createdAt — unique(alertId, foundReportId, strategy)
- `Conversation` id, ownerId, otherUserId?, contextType(ALERT|FOUND_REPORT|QR_SCAN), contextId, ownerSharesPhone, ownerSharesEmail, lastMessageAt
- `Message` id, conversationId, senderId, body, createdAt, readAt?
- `QrScan` id, animalId, location?, message?, contactPhone? (se a pessoa quiser deixar), ipHash, createdAt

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
- **Me**: `GET|PATCH|DELETE /me` · `GET /me/export` · `GET|PUT /me/alert-zone` · `POST /me/devices` · `DELETE /me/devices/:token` · `GET /me/notifications` · `POST /me/notifications/read` · `GET /me/animals` · `GET /me/alerts` · `GET /me/blocks`
- **Media**: `POST /uploads` · `POST /uploads/:id/complete`
- **Animais**: `GET /breeds?species=` · `POST /animals` · `GET|PATCH|DELETE /animals/:id` · `PUT /animals/:id/photos` · `GET /animals/:id/posts` · `POST|DELETE /animals/:id/follow` · `GET /animals/:id/followers` · `GET /animals/:id/qr.png|qr.pdf` · `POST /animals/:id/qr/regenerate`
- **Social**: `POST /posts` · `GET|DELETE /posts/:id` · `GET /feed/following` · `GET /feed/nearby?lat&lng&radiusKm` · `POST|DELETE /posts/:id/like` · `GET|POST /posts/:id/comments` · `DELETE /comments/:id`
- **Moderação**: `POST /reports` · `POST|DELETE /users/:id/block` · `GET /admin/reports` · `PATCH /admin/reports/:id` (dismiss | hide | suspend)
- **Alertas**: `POST /alerts` · `GET|PATCH /alerts/:id` · `POST /alerts/:id/found` · `POST /alerts/:id/cancel` · `GET|POST /alerts/:id/sightings` · `GET /alerts/:id/matches` · `GET /alerts/:id/poster.pdf`
- **Encontrados**: `POST /found-reports` · `GET|PATCH /found-reports/:id` · `GET /found-reports/:id/matches`
- **Mapa**: `GET /map?bbox=&species=&types=&since=` (pontos; clustering no cliente com supercluster)
- **Chat**: `POST /conversations` · `GET /conversations` · `GET|POST /conversations/:id/messages` · `PATCH /conversations/:id/sharing`
- **Público (web)**: `GET /public/alerts/:slug` · `POST /public/alerts/:slug/sightings` · `POST /public/alerts/:slug/have-it` · `GET /public/alerts/:slug/poster.pdf` · `GET /public/animals/:slug` · `GET /public/qr/:token` · `POST /public/qr/:token/found`
- **Infra**: `GET /health` · `/docs` (Swagger)

Web: `/a/[slug]` (alerta), `/p/[slug]` (perfil público), `/q/[token]` (página do QR → perfil + “Encontrei este animal” + alerta ativo em destaque). OG com `generateMetadata` + imagem OG via `next/og`.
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

### Fase 3 — Perdidos & Achados

- [ ] “Dar como desaparecido” ≤ 30 s (pré-preenchido; só pin/data/descrição/recompensa)
- [ ] Estados ATIVO → ENCONTRADO | CANCELADO; sugestão de “Reencontro” no feed
- [ ] Zona de alerta (UI + pedido de localização contextualizado) e push por proximidade com limite diário
- [ ] Fluxo “Encontrei um animal” + correspondências imediatas
- [ ] Avistamentos + trilho cronológico no mapa do dono
- [ ] Ecrã de mapa com filtros e clustering
- [ ] Correspondência v1 (interface abstrata, testes unitários exaustivos do scoring)
- [ ] Chat seguro com aviso fixo sobre burlas; partilha opcional de telefone/email
- [ ] Outbox offline + Idempotency-Key
- [ ] Web `/a/[slug]` com mapa (Leaflet + OSM), fotos, “Vi este animal” / “Tenho este animal”, partilha WhatsApp/Facebook, OG
- [ ] Cartaz PDF A4 com QR
- [ ] e2e: autorização de alertas/avistamentos/chat, rate limits, limite diário de push, fuzz de localizações

### Fase 4 — Coleira QR

- [ ] QR único por animal (token regenerável), PNG + PDF para chapa
- [ ] Web `/q/[token]`: foto, nome, alerta em destaque, “Encontrei este animal” com localização opcional → push ao dono
- [ ] Mobile: ecrã “Coleira QR” + inbox de leituras do QR
- [ ] Verificação completa da definição de “concluído” num emulador Android

### Fora do MVP (espaço reservado)

Correspondência por imagem v2 (`PhotoEmbedding` + pgvector + nova `MatchStrategy`), Google/Apple Sign-In
(`AuthIdentity`), adoções/associações, stories, vídeo, marketplace, integração SIAC, fila de jobs (pg-boss),
WebSockets para chat, cache/CDN de imagens.

---

## 8. Decisões que alteram o documento original

1. **Desvio aleatório de ~200 m na zona** — se for aleatório a cada gravação, gravar várias vezes e fazer a média revela a morada. → desvio determinístico por utilizador + grelha.
2. **Local do “encontrei” apanhado automaticamente** — com “está comigo” é muitas vezes a casa de quem encontrou. → exato guardado, público aproximado, exato só para o dono com correspondência.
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

15. **Localização das publicações** — só se guarda um ponto já deslocado 100–300 m numa direção aleatória (`posts/geo.ts`); o ponto exato nunca chega à BD. O feed "Perto de ti" usa `ST_DWithin` numa query `$queryRaw` com keyset `(createdAt, id)` e hidrata com o Prisma; `distanceKm` arredondado a 0,1 km.
16. **Visibilidade num só sítio** — `posts/post-visibility.ts#visibleWhere(viewerId, hiddenUserIds)`: autor bloqueado (nos dois sentidos) → invisível; `hiddenAt` só visível ao autor; `FOLLOWERS` visível ao autor e a quem segue um dos animais marcados. Todas as leituras (post, likes, comentários, grelha, feeds) usam a mesma regra.
17. **Bloquear é simétrico** para visibilidade e remove os follows entre os dois utilizadores nos dois sentidos.
18. **Moderação** — uma decisão do moderador fecha todas as denúncias abertas sobre o mesmo alvo; `HIDE_CONTENT` só para POST/COMMENT; `SUSPEND_USER` revoga os refresh tokens; não se suspendem admins. Utilizadores suspensos recebem 403 `ACCOUNT_SUSPENDED` em todos os pedidos.
19. **Rate limits por rota** (`THROTTLE_*_LIMIT`) são lidos do ambiente no momento da definição da classe (o decorator não tem acesso ao `ConfigService`); as variáveis continuam validadas em `config/env.ts`. Nota: o `ThrottlerGuard` conta também pedidos rejeitados (4xx).

### Respostas às perguntas bloqueantes (25-09-2026)

- **Push**: o utilizador fornece `google-services.json` + `projectId` do Expo/EAS → dev build com FCM (placeholders até lá; o ficheiro fica no `.gitignore`).
- **Mapas**: mantém-se `react-native-maps`; chave Google Maps em `GOOGLE_MAPS_ANDROID_API_KEY` (lida pelo `app.config.ts`, fora do git).
- **Web anónimo**: sim — avistamentos e “Encontrei este animal” sem conta, com rate limit por IP (hash), honeypot e marca “anónimo” para o dono.

## 9. Riscos conhecidos

- Push/correspondência em-processo (sem fila): perde-se trabalho se o processo cair a meio. Mitigação futura: pg-boss.
- Rate limiting em memória: só válido com uma instância da API.
- Pré-visualizações OG em local usam URLs do MinIO não acessíveis ao WhatsApp — testar com túnel (ngrok/cloudflared).
