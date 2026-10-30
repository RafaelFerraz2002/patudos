# Contas de organização (abrigos, associações, veterinários, canis municipais) — especificação

> Item 2 do backlog (`docs/superpowers/plans/2026-10-26-night-backlog.md`). Branch `feat/organizations`.
> Fonte de verdade para as decisões desta funcionalidade. Agentes: lê também `CLAUDE.md`, `PLAN.md` §2, §3, §6, §8
> e `docs/reviews/2026-10-26/product.md` (nota final sobre o item 2, PROD-03, PROD-15).
> Implementação em três fatias, por esta ordem: **A — API**, **B — Web**, **C — Mobile** (§13). Test-first em cada tarefa.

**Objetivo**: uma conta pode pedir para ser organização (abrigo, associação, veterinário, canil municipal); um
ADMIN verifica-a; só uma organização **verificada** ganha página pública `/o/[slug]`, perfil na app, selo
"Verificado", pino no mapa e entra em `GET /organizations/nearby` (que o item 3 reutiliza). O valor para o
reencontro está nos animais recolhidos: um encontrado com "Está comigo" de uma organização verificada diz
"Está em <organização>" e liga à página dela.

**Fora de âmbito** (não construir; ficam em `MORNING.md` se alguém os pedir): várias pessoas a gerir a mesma
organização, adoções, conversa direta com a organização sem contexto, notificação aos admins quando chega um pedido
(a fila tem contador), importação de locais OSM (item 3), selo "Tem microchip" (PROD-15).

---

## 1. Decisões (fixadas pelo responsável + refinamentos desta especificação)

Fixadas pelo responsável (não mudar):

- **O1** Organização = `User` com `accountType = ORGANIZATION` + linha 1:1 `Organization`.
- **O2** Qualquer utilizador com sessão pode pedir, a partir do Perfil. Até `VERIFIED` a conta comporta-se
  **exatamente** como uma pessoal: sem página pública, sem selo, sem pino, fora do `nearby`.
- **O3** O ADMIN aprova ou rejeita (com motivo) numa fila; quem pediu recebe a notificação `ORG_VERIFICATION`;
  depois de uma rejeição pode editar e reenviar.
- **O4** Numa organização `VERIFIED`, mudar **nome, tipo ou NIF** volta a `PENDING`; mudar qualquer outro campo
  (morada, local, telefone, site, email, horário, descrição, logótipo) mantém `VERIFIED`.
- **O5** O local de uma organização é **exato e público** (é um negócio, não uma casa) — nunca passa por
  `fuzzLatLng`/`fuzzDeterministic`. As regras de localização dos utilizadores pessoais e dos encontrados não mudam.
- **O6** NIF guardado, visível só à própria organização, aos admins e no export.
- **O7** RGPD: a linha `Organization` está no `GET /me/export` e é apagada com a conta; suspender o utilizador
  esconde a página e o pino.

Refinamentos desta especificação (registados em PLAN.md §8, decisões 67–75):

- **R1 `accountType` muda no pedido, não na aprovação** — `ORGANIZATION` enquanto a linha `Organization` existir
  (em qualquer estado); volta a `PERSONAL` quando o pedido é retirado (`DELETE /me/organization`). O que é público
  decide-se por um só predicado, `publicOrgWhere` em `organizations/org-visibility.ts`:
  `verificationStatus = VERIFIED AND user.status = ACTIVE`. Nenhum outro sítio decide isso.
- **R2 Reenviar = editar** — um `PATCH /me/organization` com a organização `REJECTED` passa-a a `PENDING` e limpa
  `rejectionReason`. Não há endpoint "reenviar".
- **R3 Nome e logótipo públicos** — numa organização pública, `PublicUserDto.displayName` é o nome da organização e
  `avatar` é o logótipo (se houver; senão o avatar da conta). `PrivateUserDto` (`GET /me`) continua com o nome
  pessoal. Assim o selo e o nome certos aparecem em todos os sítios que já usam `UsersService.toPublicDto`.
- **R4 O slug é fixo** — gerado no pedido (`makePublicSlug(name)`), não muda quando o nome muda: links e cartazes
  partilhados continuam válidos.
- **R5 `nearby` ordena por distância** — `GET /organizations/nearby` é ordenado por `(distância ASC, id ASC)`
  com cursor próprio (`organizations/org-cursor.ts`, opaco, como o de correspondências da decisão 55): exceção à
  regra `(createdAt DESC, id DESC)`, porque o item 3 mostra "o mais próximo primeiro". `distanceKm` com uma casa
  decimal (o ponto é público, não há oráculo).
- **R6 Limite de encontrados mais alto para organizações verificadas** — `FoundThrottle` passa a ter `limit`
  resolvível (`@nestjs/throttler` 6 aceita função): `THROTTLE_ORG_FOUND_LIMIT` (60/h) quando
  `req.user.verifiedOrg`, senão `THROTTLE_FOUND_LIMIT` (10/h). O `JwtAuthGuard` já lê o utilizador em cada pedido;
  passa a ler também `organization.verificationStatus` e põe `verifiedOrg: boolean` no `AuthUser`. É o "fluxo
  rápido de registar recolhidos" da nota de produto, sem formulário novo.
- **R7 Um admin não revê a própria organização** (403 `FORBIDDEN`). Um admin pode **revogar** uma organização
  `VERIFIED` (ação `REJECT` com motivo → `REJECTED`).
- **R8 Bloqueios** — na app (com sessão), quem está bloqueado com a organização em qualquer sentido recebe 404 no
  perfil e não a vê no mapa nem no `nearby` (decisão 17). A página web é anónima e mostra-a sempre (como `/a`).
- **R9 Sem Maestro nesta funcionalidade** — o fluxo admin-aprova muda o estado do seed e não é repetível sem
  limpeza; cobre-se com e2e + Jest + verificação manual no emulador (capturas no relatório da fatia C).

---

## 2. Modelo de dados

```prisma
enum AccountType { PERSONAL ORGANIZATION }
enum OrganizationKind { SHELTER ASSOCIATION VET MUNICIPAL_KENNEL }
enum OrganizationVerificationStatus { PENDING VERIFIED REJECTED }
// NotificationType += ORG_VERIFICATION

model User {
  // …
  accountType           AccountType   @default(PERSONAL)
  organization          Organization? @relation("OrganizationUser")
  verifiedOrganizations Organization[] @relation("OrganizationVerifier")
}

model Organization {
  id                 String   @id @default(uuid()) @db.Uuid
  userId             String   @unique @db.Uuid
  user               User     @relation("OrganizationUser", fields: [userId], references: [id], onDelete: Cascade)
  kind               OrganizationKind
  name               String
  publicSlug         String   @unique
  description        String?
  addressText        String
  /// Exact and public (it is a business). GiST index in migration SQL. Written via $queryRaw.
  location           Unsupported("geography(Point,4326)")?
  phone              String          // public, normalised with normalizePhone
  website            String?         // http(s) only
  contactEmail       String?         // public; never falls back to User.email
  openingHours       String?         // free text
  logoPhotoId        String?  @db.Uuid
  logoPhoto          Photo?   @relation("OrganizationLogo", fields: [logoPhotoId], references: [id], onDelete: SetNull)
  /// Private: owner, admins, export.
  nif                String?
  verificationStatus OrganizationVerificationStatus @default(PENDING)
  rejectionReason    String?
  submittedAt        DateTime @default(now())   // last (re)submission → PENDING
  verifiedAt         DateTime?
  verifiedById       String?  @db.Uuid
  verifiedBy         User?    @relation("OrganizationVerifier", fields: [verifiedById], references: [id], onDelete: SetNull)
  createdAt          DateTime @default(now())
  updatedAt          DateTime @updatedAt

  @@index([verificationStatus, createdAt(sort: Desc), id(sort: Desc)])
}
```

Notas da migração (`pnpm exec prisma migrate dev --name organizations --create-only`):

- Acrescentar à mão `CREATE INDEX "Organization_location_gist" ON "Organization" USING GIST (location);`.
- **Rever o SQL**: apagar qualquer `DROP INDEX` de índices GiST escritos à mão noutras tabelas que o Prisma tente
  remover, e o índice único parcial `LostAlert_one_active_per_animal`.
- `ALTER TYPE "NotificationType" ADD VALUE 'ORG_VERIFICATION'` fica na mesma migração (não é usado nela).
- `location` é nulo só no Prisma (limitação do `Unsupported`); o serviço escreve-o sempre na criação
  (`organizations.geo.repository.ts`, `ST_SetSRID(ST_MakePoint($lng,$lat),4326)::geography`, parametrizado).
- `verifiedAt`/`verifiedById` ficam a `NULL` quando a organização volta a `PENDING` ou é rejeitada.
- PLAN.md §3: acrescentar `Organization` em **Contas** e `accountType` no `User`.

Transições (função pura `nextVerificationState(current, changedFields)` em `organizations/org-state.ts`, com testes):

| Estado atual | Evento                                       | Novo estado                                               |
| ------------ | -------------------------------------------- | --------------------------------------------------------- |
| —            | `POST /me/organization`                      | `PENDING` (`accountType = ORGANIZATION`)                  |
| `PENDING`    | `PATCH` (qualquer campo)                     | `PENDING` (`submittedAt` não muda)                        |
| `PENDING`    | admin `APPROVE`                              | `VERIFIED` (`verifiedAt`, `verifiedById`)                 |
| `PENDING`    | admin `REJECT` + motivo                      | `REJECTED` (`rejectionReason`)                            |
| `REJECTED`   | `PATCH` (qualquer campo)                     | `PENDING` (limpa motivo, `submittedAt = now`)             |
| `VERIFIED`   | `PATCH` que **muda** `name`, `kind` ou `nif` | `PENDING` (`submittedAt = now`, limpa `verified*`)        |
| `VERIFIED`   | `PATCH` só com outros campos                 | `VERIFIED`                                                |
| `VERIFIED`   | admin `REJECT` + motivo (revogar)            | `REJECTED`                                                |
| qualquer     | `DELETE /me/organization`                    | linha apagada, `accountType = PERSONAL`, logótipo apagado |

"Muda" = valor normalizado diferente do guardado (enviar o mesmo nome não volta a `PENDING`).

---

## 3. Contratos partilhados (`packages/shared`)

- `enums.ts`: `ACCOUNT_TYPES`, `ORGANIZATION_KINDS`, `ORGANIZATION_VERIFICATION_STATUS`; `NOTIFICATION_TYPES += 'ORG_VERIFICATION'`
  (documentar o payload no comentário); `MAP_ITEM_TYPES += 'ORG'`.
- `api/organizations.ts` (novo):
  - `organizationInputSchema` — `kind`, `name` (2–80, trim), `description?` (≤ 1000), `addressText` (5–200),
    `location {lat,lng}`, `phone` (`phoneSchema`), `website?` (URL `http:`/`https:` só, ≤ 200), `contactEmail?`
    (email ≤ 254), `openingHours?` (≤ 500, multilinha), `logoPhotoId?` (uuid, `null` remove), `nif?` (9 dígitos
    com dígito de controlo — `isValidNif` puro, testado; `null` remove). `organizationPatchSchema` = parcial.
  - `orgRefSchema` = `{ publicSlug, kind, name }` (usado no selo e no "Está em").
  - `publicOrganizationSchema` — `id, publicSlug, kind, name, description, addressText, location {lat,lng},
phone, website, contactEmail, openingHours, logo (photoSchema|null), verifiedAt`. **Sem** `nif`, `userId`,
    email da conta, estado (só existe público se `VERIFIED`).
  - `nearbyOrganizationSchema` = `publicOrganizationSchema` + `distanceKm`.
  - `ownOrganizationSchema` = `publicOrganizationSchema` (com `verifiedAt` nulo) + `nif`, `verificationStatus`,
    `rejectionReason`, `submittedAt`, `createdAt`.
  - `adminOrganizationSchema` = `ownOrganizationSchema` + `requester { id, displayName, email, status, createdAt }`.
  - `publicOrganizationPageSchema` = `{ organization: publicOrganizationSchema, foundReports: publicOrgFoundReportSchema[] }`
    — encontrados `OPEN` da organização, máx. 20, **sem localização** (o animal está na morada da organização);
    cada um: `id, species, size, colors, sex, custody, note, foundAt, photos`.
  - `adminOrganizationActionSchema` = `{ action: 'APPROVE' | 'REJECT', reason?: string (10–500) }`, `reason`
    obrigatório em `REJECT`.
- `api/users.ts`: `publicUserSchema += org: orgRefSchema.nullable()` (não nulo só numa organização pública);
  `privateUserSchema += accountType`.
- `api/found-reports.ts`: `foundReportSchema += heldAt: orgRefSchema.nullable()` — não nulo quando quem reportou é
  uma organização pública **e** `custody = WITH_ME` (regra única em `found.mapper.ts`).
- `api/map.ts`: `mapItemSchema.species` passa a `nullable` (nulo só em `ORG`); `+ orgKind` e `+ slug`
  (não nulos só em `ORG`). Ajustar quem lê `species` no mobile (`MapItemCard`, `MapMarker`).
- `api/errors.ts`: `ORGANIZATION_ERROR_CODES` — `ORG_NOT_FOUND` (404), `ORG_ALREADY_EXISTS` (409),
  `ORG_INVALID_TRANSITION` (409). Validação → 422 `VALIDATION_ERROR` como sempre; logótipo que não é do próprio ou
  não está `READY` → os códigos de media já usados pelo avatar.

---

## 4. Endpoints (prefixo `/v1`; módulo Nest `organizations`; controllers finos)

| Método e caminho                                               | Auth                                           | Pedido → resposta                                                                               | Erros                                                                                    |
| -------------------------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `GET /me/organization`                                         | sessão                                         | → `OwnOrganizationDto`                                                                          | 404 `ORG_NOT_FOUND`                                                                      |
| `POST /me/organization`                                        | sessão, `OrgThrottle`                          | `OrganizationInputDto` → 201 `OwnOrganizationDto`                                               | 409 `ORG_ALREADY_EXISTS`, 422                                                            |
| `PATCH /me/organization`                                       | sessão, `OrgThrottle`                          | `OrganizationPatchDto` → `OwnOrganizationDto` (com novo estado)                                 | 404, 422                                                                                 |
| `DELETE /me/organization`                                      | sessão                                         | → 204                                                                                           | 404                                                                                      |
| `GET /organizations/nearby?lat&lng&radiusKm&kind&cursor&limit` | `@Public` (+ utilizador opcional)              | → `NearbyOrganizationPageDto` (R5)                                                              | 422 (`radiusKm` inteiro 1–50, decisão 44)                                                |
| `GET /organizations/:slug`                                     | `@Public` (+ utilizador opcional)              | → `PublicOrganizationDto`                                                                       | 404 `ORG_NOT_FOUND` (não pública, suspensa, bloqueio R8)                                 |
| `GET /organizations/:slug/found-reports?cursor&limit`          | `@Public` (+ utilizador opcional)              | → `FoundReportPageDto` (`OPEN`, regras de visibilidade e localização de sempre, `found.mapper`) | 404                                                                                      |
| `GET /public/organizations/:slug`                              | `@Public`, `Cache-Control: public, max-age=60` | → `PublicOrganizationPageDto` (web)                                                             | 404 `ORG_NOT_FOUND`                                                                      |
| `GET /admin/organizations?status&cursor&limit`                 | `@Roles('ADMIN')`                              | `status` por omissão `PENDING` → `AdminOrganizationPageDto`                                     | 403                                                                                      |
| `GET /admin/organizations/:id`                                 | `@Roles('ADMIN')`                              | → `AdminOrganizationDto`                                                                        | 403, 404                                                                                 |
| `PATCH /admin/organizations/:id`                               | `@Roles('ADMIN')`                              | `AdminOrganizationActionDto` → `AdminOrganizationDto`                                           | 403 (não admin; própria organização R7), 404, 409 `ORG_INVALID_TRANSITION`, 422 (motivo) |

Alterados:

- `GET /map`: `types` aceita `ORG` (e omitido = todos, incluindo `ORG`). Itens `ORG`: ponto exato da organização,
  `title` = nome, `thumb` = logótipo, `at` = `verifiedAt`, `species`/`alertId` nulos, `orgKind`, `slug`. O filtro de
  espécie e o `since` **não** se aplicam a `ORG`. Camada com limite próprio `MAP_MAX_ORGS = 100` para não tirar
  espaço aos alertas; `truncated` é verdadeiro se alguma camada foi cortada. Só `publicOrgWhere` + filtro de bloqueios.
  SQL em `map.geo.repository.ts`.
- `GET /me` → `accountType`. Todas as respostas com `PublicUserDto` → `org` + nome/logótipo da R3 (basta
  `UsersService.publicSelect`/`toPublicDto`; **procurar `select` ad hoc de autores** e trocá-los pelo `publicSelect`).
- `FoundReportDto.heldAt` em todas as respostas de encontrados (detalhe, listas, correspondências).
- `GET /me/export` → chave `organization` (todos os campos, incluindo `nif`, `location`, `verificationStatus`,
  `rejectionReason`, `submittedAt`, `verifiedAt`; **sem** `verifiedById`, que identifica o admin).
- `DELETE /me`: a linha sai em cascata; o logótipo é uma `Photo` do utilizador e já é apagado com as outras.
  Um admin que apague a conta deixa `verifiedById = NULL` nas organizações que verificou.
- Suspensão (`SUSPEND_USER`): nada a escrever — `publicOrgWhere` exige `user.status = ACTIVE`; o `JwtAuthGuard`
  já dá 403 à própria conta.
- Apagar o pedido (`DELETE /me/organization`) apaga a `Photo` do logótipo e os objetos S3 (como o `deleteAccount`).

Rotas: declarar `nearby` antes de `:slug` no controller. Um utilizador nunca passa o id da organização nos
endpoints `/me/*` — o acesso alheio é impossível por desenho (o e2e prova-o, §9).

---

## 5. Rate limits (`common/throttle.ts`; `config/env.ts`; `.env.example`; `test/e2e-env.ts` a `100000`)

- `OrgThrottle()` = `perHour('THROTTLE_ORG_LIMIT', 10)` — `POST` e `PATCH /me/organization`, por utilizador.
- `FoundThrottle()` com `limit` resolvível (R6): `THROTTLE_ORG_FOUND_LIMIT` (60/h) para `req.user.verifiedOrg`,
  senão `THROTTLE_FOUND_LIMIT` (10/h). Teste unitário do resolvedor.
- Leituras públicas (`/organizations/*`, `/public/organizations/:slug`) e admin: limite global por omissão.

---

## 6. Notificações

- `ORG_VERIFICATION` payload `{ organizationId, status: 'VERIFIED' | 'REJECTED', reason: string | null }`, gravada
  no inbox e enviada por push (`afterResponse`) a quem pediu, em cada `APPROVE`/`REJECT` (incluindo revogação).
  Não conta para limites de proximidade.
- Texto da push em `notification-copy.ts` (pt-PT/en, conforme o `locale` do destinatário):
  aprovada — "A tua organização foi verificada" / "{{name}} já tem página pública e selo Verificado.";
  rejeitada — "Pedido de organização não aprovado" / "Motivo: {{reason}}. Podes corrigir e reenviar."
- Voltar a `PENDING` por edição não notifica ninguém.
- Mobile: `routeForNotification` → `/profile/organization`; linha do inbox com ícone próprio.

---

## 7. Web (`apps/web`, só server components + route handlers; textos em `src/lib/copy.ts`)

- `src/app/o/[slug]/page.tsx`: `apiGet('/v1/public/organizations/:slug')` com `proxyHeaders`; 404 → `notFound()`.
  Conteúdo: logótipo (ou iniciais), nome + selo "Verificado", tipo (`t('org.kind.X')`), descrição, morada + mapa
  Leaflet com um marcador no ponto exato (componente de mapa do `/a`), "Ligar" (`tel:`), "Site" (só `http(s)`,
  `rel="noopener noreferrer nofollow"`, `target="_blank"`), email (`mailto:`), horário (quebras de linha
  preservadas, texto escapado), "Como chegar" (link OSM `https://www.openstreetmap.org/directions?to=lat,lng`),
  lista "Animais recolhidos" (encontrados `OPEN`: foto, espécie, porte, cores, data; vazio → "Neste momento não há
  animais recolhidos publicados."), e "Abrir na app" (`patudos://organizations/<slug>`).
- `generateMetadata` (título "Nome — Patudos", descrição = tipo + morada) e `opengraph-image.tsx` (logótipo
  convertido para JPEG com `sharp`, decisão 30; sem logótipo, cartão com nome e tipo). Página indexável (é pública
  de propósito), ao contrário do `/q`.
- `src/lib/organizations.ts`: `getPublicOrganization(slug)` (valida com `publicOrganizationPageSchema`) e
  `safeWebsite(url)` (devolve `null` se não for `http(s)`).

---

## 8. Mobile (`apps/mobile`; TanStack Query; `StateView` em todos os ecrãs; `MIN_TOUCH`; `accessibilityLabel`)

- **Tema**: novo token `verified` (azul; claro `#1D4ED8`, escuro `#93C5FD`) com teste de contraste AA em
  `theme.test.ts`. Usado no selo e na cor do pino/filtro `ORG` (`type-color.ts`).
- **`src/components/ui/VerifiedBadge.tsx`**: ícone de selo + "Verificado" (`variant="full"`) ou só o ícone
  (`variant="compact"`, `accessibilityLabel` = "Organização verificada"). E `src/components/ui/UserName.tsx`, que
  mostra `displayName` + selo quando `user.org` existe — trocar por ele o nome do autor em publicações, comentários,
  encontrados (cartão e detalhe), avistamentos (lista do dono) e chat (lista e cabeçalho). Tocar no nome de uma
  organização abre o perfil dela.
- **Perfil** (`app/(tabs)/profile.tsx`): `accountType = PERSONAL` → `ActionRow` "Sou uma associação, abrigo,
  veterinário ou canil" → `/profile/organization/edit`; `ORGANIZATION` → "A minha organização" com o estado
  (Em análise / Verificada / Não aprovada) → `/profile/organization`. Admins: `ActionRow` "Pedidos de organização"
  (com o número de `PENDING`) → `/admin/organizations`.
- **`app/profile/organization/edit.tsx`** (pedido e edição, `FormScreen`): tipo (`SegmentedControl`/`Select`),
  nome, descrição, morada, local (seletor de pino do formulário do alerta; pedido de localização com explicação
  prévia), telefone, site, email, horário, logótipo (image picker + upload existente), NIF (ajuda: "Só a equipa
  Patudos vê o NIF."). Texto inicial explica a verificação e que o local fica **público e exato**. Numa
  organização `VERIFIED`, ao mudar nome/tipo/NIF aparece um `Notice` "Mudar o nome, o tipo ou o NIF volta a pôr a
  organização em análise; até lá deixa de aparecer como verificada." Validação local com os schemas zod partilhados.
- **`app/profile/organization/index.tsx`** (estado): `PENDING` — "Pedido em análise"; `REJECTED` — motivo +
  "Corrigir e reenviar"; `VERIFIED` — selo, "Ver perfil" (`/organizations/[slug]`), "Partilhar página"
  (`WEB_BASE_URL/o/<slug>`), "Editar". Em todos, "Retirar pedido" / "Deixar de ser organização" (`Button danger` +
  confirmação).
- **`app/organizations/[slug].tsx`** (perfil): logótipo, nome + selo, tipo, descrição, morada + mini-mapa,
  "Ligar", "Site", "Email", "Como chegar" (abre a app de mapas), horário, "Animais recolhidos"
  (`useInfiniteQuery` de `/organizations/:slug/found-reports`), "Denunciar" (denúncia `USER` existente). 404 →
  `StateView` "Organização não encontrada".
- **`app/admin/organizations/index.tsx`**: fila com `SegmentedControl` Em análise / Verificadas / Rejeitadas,
  cartões com nome, tipo, morada, quem pediu, data. **`app/admin/organizations/[id].tsx`**: todos os dados
  (incluindo NIF e email da conta), mini-mapa, "Aprovar" e "Rejeitar" (motivo obrigatório, `TextArea`, 10–500);
  numa `VERIFIED`, "Revogar verificação" (mesma ação `REJECT`). Sem botões na própria organização do admin.
- **Encontrado** (`app/found/[id]/index.tsx` e cartão): `heldAt` → cartão "Está em <nome>" com o selo e ligação a
  `/organizations/[slug]`. A localização mostrada continua a ser a de sempre (decisão 21).
- **Mapa**: chip "Abrigos e veterinários" (`map.typeORG`), ligado por omissão; marcador `ORG` com a cor
  `verified`; `MapItemCard` de `ORG` mostra logótipo, nome, tipo e abre `/organizations/[slug]`.
- **Notificações**: `ORG_VERIFICATION` no inbox e no toque (§6).
- **Deep link**: `patudos://organizations/<slug>` funciona pela rota do Expo Router (sem configuração extra).
- `src/api/organizations.ts` (+ `admin.ts`): hooks `useMyOrganization`, `useSaveOrganization`,
  `useDeleteOrganization`, `useOrganization(slug)`, `useOrganizationFoundReports(slug)`, `useAdminOrganizations`,
  `useReviewOrganization`. Depois de guardar/aprovar, invalidar `['me']`, `['me','organization']`, `['map']` e
  `['feed']` (o nome público mudou).

---

## 9. i18n (`packages/shared/src/i18n/{pt-PT,en}/organizations.ts`, novo domínio; paridade testada)

Grupos: `org.kind.{SHELTER,ASSOCIATION,VET,MUNICIPAL_KENNEL}` · `org.status.{PENDING,VERIFIED,REJECTED}` ·
`org.badge.{label,a11y}` · `org.entry.{request,mine}` · `org.form.*` (títulos, campos, ajudas, aviso de local
público, aviso de volta a análise, NIF privado) · `org.statusScreen.*` · `org.profile.*` (ações, horário,
"Animais recolhidos", vazio) · `org.heldAt` ("Está em {{name}}") · `org.admin.*` (fila, ações, motivo, revogar,
confirmações) · `errors.{ORG_NOT_FOUND,ORG_ALREADY_EXISTS,ORG_INVALID_TRANSITION}` ·
`notifications.ORG_VERIFICATION.{approvedTitle,approvedBody,rejectedTitle,rejectedBody}` · `map.typeORG`
(no ficheiro onde estão os outros `map.type*`). Web: `copy.ts` → `orgPage.*`.

---

## 10. Seed (`apps/api/prisma/seed.ts`; nomes **obviamente fictícios**, nunca organizações reais)

| Conta (password `patudos123`) | Organização                           | Tipo               | Estado     | Local                          |
| ----------------------------- | ------------------------------------- | ------------------ | ---------- | ------------------------------ |
| `patas.exemplo@patudos.dev`   | Associação Patas de Exemplo           | `ASSOCIATION`      | `VERIFIED` | Porto, "Rua do Exemplo, 100"   |
| `clinica.exemplo@patudos.dev` | Clínica Veterinária Exemplo de Lisboa | `VET`              | `VERIFIED` | Lisboa, "Avenida Fictícia, 25" |
| `canil.exemplo@patudos.dev`   | Canil Municipal de Exemplo            | `MUNICIPAL_KENNEL` | `PENDING`  | Amarante, "Largo Inventado, 1" |

- Slugs fixos para o Playwright: `associacao-patas-de-exemplo`, `clinica-veterinaria-exemplo-lisboa`,
  `canil-municipal-de-exemplo`. Sites `https://example.org/...`, emails `@example.org`, telefones `+351 200 000 00X`,
  NIF de teste válido no dígito de controlo (o NIF da associação aparece só no export/admin).
- `verifiedById` = `ana.silva@patudos.dev`. A associação tem 2 encontrados `OPEN` com `custody = WITH_ME` no Porto
  (perto de um alerta ativo do seed, para gerar correspondência). Sem logótipo (a UI mostra iniciais).
- Atualizar a lista de contas de seed no `CLAUDE.md`.

---

## 11. Testes (test-first)

**API e2e** — `test/organizations.e2e-spec.ts`:

1. Pedido: `POST` → 201 `PENDING`, `GET /me` com `accountType = ORGANIZATION`; segundo `POST` → 409; 422 para
   site `javascript:alert(1)`, NIF com dígito de controlo errado, `lat` fora de [-90, 90], nome com 1 carácter.
2. Logótipo de outro utilizador → erro de media (como o avatar); logótipo `PENDING` → idem.
3. **Acesso alheio**: B (sem organização) → `GET/PATCH/DELETE /me/organization` 404 e a organização de A intacta;
   B não-admin → `GET/PATCH /admin/organizations[/:id]` 403; admin rever a própria → 403.
4. Antes de `VERIFIED` comporta-se como pessoal: `GET /organizations/:slug` e `/public/organizations/:slug` 404,
   fora de `/map?types=ORG` e de `nearby`, `org = null` e nome pessoal no autor de uma publicação.
5. Aprovar → `VERIFIED`, notificação `ORG_VERIFICATION` no inbox de quem pediu (`flushBackgroundJobs`); selo
   (`org` não nulo, `displayName` = nome da organização) em publicação, comentário, encontrado, avistamento,
   contraparte do chat; aparece no mapa (com filtro de espécie ativo, também) e no `nearby`.
6. Rejeitar sem motivo → 422; com motivo → `REJECTED` + notificação; `PATCH` → `PENDING`, motivo limpo.
   Aprovar uma `VERIFIED` → 409; revogar uma `VERIFIED` → `REJECTED` e desaparece.
7. Editar em `VERIFIED`: telefone/morada/local → continua `VERIFIED`; nome (diferente) → `PENDING` e desaparece;
   o mesmo nome → continua `VERIFIED`; slug igual depois da mudança de nome.
8. `nearby`: ordem por distância, cursor estável sem repetições entre páginas, `kind` filtra, `radiusKm=1.5` → 422.
9. Encontrado `WITH_ME` de organização verificada → `heldAt`; `SEEN_ON_STREET` → `null`; organização `PENDING` →
   `null`; para terceiros o encontrado continua com o ponto público (aproximado).
10. Suspender (`PATCH /admin/reports/:id` `SUSPEND_USER`) → página, perfil, pino, `nearby` e `org` do selo somem.
11. Bloqueio (R8): bloqueado → 404 no perfil, fora do mapa e do `nearby` com sessão; anónimo continua a ver.
12. RGPD: `GET /me/export` tem `organization.nif`; `DELETE /me` apaga a linha (e objetos do logótipo); admin
    verificador apaga a conta → `verifiedById = NULL` e a organização continua `VERIFIED`.
13. `DELETE /me/organization` → `accountType = PERSONAL`, linha e logótipo apagados.
14. Limites: com `THROTTLE_ORG_FOUND_LIMIT` baixo num app próprio (padrão de `public-rate-limit.e2e-spec.ts`),
    uma organização verificada passa do limite pessoal de encontrados e um utilizador pessoal não.

**Privacidade** — `test/privacy.e2e-spec.ts`: o NIF, o email da conta e o `userId` da organização nunca aparecem
em `/public/organizations/:slug`, `/organizations/*`, `/map`, publicações, encontrados, chat.
**Contrato** — `test/contract.e2e-spec.ts`: `publicOrganizationSchema`, `nearbyOrganizationSchema`,
`ownOrganizationSchema`, `adminOrganizationSchema`, `publicOrganizationPageSchema`, `mapItemSchema` (com `ORG`),
`publicUserSchema`, `foundReportSchema`.

**Unitários (Vitest)**: `org-state.spec.ts` (tabela §2), `isValidNif` (shared), `org-cursor.spec.ts`,
`map-query.spec.ts` (`ORG`), `notification-copy.spec.ts` (`ORG_VERIFICATION`), resolvedor do `FoundThrottle`,
`found.mapper` (`heldAt`), `UsersService.toPublicDto` (R3), schemas zod (website só http(s)).

**Web (Vitest)**: `getPublicOrganization` (404 → `notFound`), `safeWebsite`, formatação do horário.
**Playwright** — `e2e/org-page.spec.ts` contra o seed: `/o/associacao-patas-de-exemplo` mostra nome, "Verificado",
mapa, `tel:`, animais recolhidos, e o texto da página não contém o NIF; `/o/canil-municipal-de-exemplo` → 404.

**Mobile (Jest)**: `VerifiedBadge`/`UserName` (a11y), formulário (validação, aviso de volta a análise só em
`VERIFIED` ao mudar nome/tipo/NIF), ecrã de estado por estado, perfil da organização (carregamento/erro/404/vazio),
fila admin (rejeitar exige motivo; sem ações na própria), `MapFilters` com o chip `ORG` + `typeColor`,
`routeForNotification(ORG_VERIFICATION)`, cartão "Está em" no encontrado.

**Maestro**: nenhum (R9). Verificação manual no emulador: pedido → admin aprova → selo no feed e pino no mapa.

---

## 12. Documentação a atualizar no fim de cada fatia

PLAN.md §3 (modelo), §6 (endpoints e web `/o/[slug]`), §7 (Fase 5: "Contas de organização"), §8 (decisões 67–75 já
escritas por esta especificação; acrescentar as que surgirem), `CLAUDE.md` (módulo `organizations`, contas de seed,
`publicOrgWhere`, `OrgThrottle`), `apps/api/.env.example` (`THROTTLE_ORG_LIMIT`, `THROTTLE_ORG_FOUND_LIMIT`).

---

## 13. Ordem de implementação

### Fatia A — API (+ shared, seed)

1. Shared: enums, schemas, `isValidNif`, erros, i18n (todas as chaves das três fatias, para a paridade passar já).
   Commit `feat(shared): organization contracts and i18n`.
2. Schema + migração (rever SQL, GiST) + `pnpm db:deploy`. Commit `feat(api): organization schema`.
3. Módulo `organizations`: `org-state.ts`, `org-visibility.ts`, `organizations.geo.repository.ts`,
   `org-cursor.ts`, controllers `me`/`public`/`admin`, DTOs, `OrgThrottle`, notificação `ORG_VERIFICATION`.
   e2e 1–8, 13. Commit `feat(api): organization requests, verification and public profile`.
4. Integrações: `publicSelect`/`toPublicDto` (R3), `heldAt`, camada `ORG` do `/map`, `verifiedOrg` no `AuthUser` +
   `FoundThrottle` resolvível, export/apagar, suspensão, bloqueios. e2e 9–12, 14, privacidade, contrato.
   Commit `feat(api): verified badge, map layer and found custody for organizations`.
5. Seed + `CLAUDE.md`/PLAN.md. Commit `feat(api): seed organizations`.
   Verde: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`; reconstruir `api` no compose + `pnpm seed`.

### Fatia B — Web

6. `src/lib/organizations.ts` + testes; `o/[slug]/page.tsx`, metadados, OG; Playwright. Commit
   `feat(web): public organization page`. Verde: `pnpm --filter web test`, `pnpm --filter web test:e2e`.

### Fatia C — Mobile

7. Token `verified`, `VerifiedBadge`, `UserName` e substituição nos ecrãs. Commit `feat(mobile): verified badge`.
8. Perfil → pedido/edição/estado + hooks. Commit `feat(mobile): request and manage an organization`.
9. Perfil da organização, cartão "Está em", mapa `ORG`, notificação. Commit `feat(mobile): organization profile and map layer`.
10. Fila e detalhe admin. Commit `feat(mobile): admin organization review`.
    Verde: `pnpm --filter mobile test`, `typecheck` (arrancar o Metro para gerar as rotas tipadas), verificação
    manual no emulador com capturas; PLAN.md §7 Fase 5 marcado.
