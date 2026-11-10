# Esconder o conteúdo de contas suspensas — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** publicações, comentários, perfis de animais e entradas de seguidores de uma conta `SUSPENDED` deixam de aparecer a toda a gente (ticket #53, decisão 13 do MORNING.md).

**Arquitetura:** filtro na leitura, sem mexer em dados (a suspensão continua a só mudar `User.status`). A regra de publicações vive em `posts/post-visibility.ts` (`visibleWhere` + o espelho SQL do feed "Perto de ti") e a de comentários numa função nova no mesmo ficheiro; os animais exigem dono ativo nas leituras públicas. O painel de moderação passa a marcar como "oculto" o que a app esconde.

**Stack:** NestJS 12 + Prisma 7 (`apps/api`), Vitest + Supertest nos e2e.

**Desenho:** aprovado no chat a 2026-11-04 (resumo abaixo); ticket #53.

- Publicações: `visibleWhere` exige autor `ACTIVE` também para anónimos; `posts.geo.repository.ts#nearby` igual. Publicação, feeds, grelha do animal, gostar e comentar → 404 quando o autor está suspenso.
- Comentários: `commentVisibleWhere` em `post-visibility.ts`.
- Animais: `GET /animals/:id`, `GET /animals/:id/posts`, `POST /animals/:id/follow` e `GET /animals/:id/followers` → 404 `ANIMAL_NOT_FOUND` com dono suspenso; a lista de seguidores de qualquer animal esconde seguidores suspensos.
- Painel de moderação: `hidden: true` também para publicações/comentários de autor suspenso.
- Decisões minhas: `commentsCount`/`likesCount`/`followersCount` continuam a contar contas suspensas (como os bloqueios hoje); uma publicação de outra pessoa que marca o animal de um dono suspenso fica visível; inbox de notificações e chapa QR (#37) fora do âmbito; `DELETE /animals/:id/follow` continua a funcionar (deixar de seguir é sempre permitido).

## Restrições globais

- Imports ESM com extensão `.js`; classes injetadas importadas como valor.
- Nenhum `select` ad hoc de autores — o estado vem de `UsersService.publicSelect` (já inclui `status`).
- SQL só com `$queryRaw` parametrizado.
- Erros: `postNotFound()` / `AppError(ANIMAL_ERROR_CODES.ANIMAL_NOT_FOUND, 404, 'Animal not found')` já existentes — nenhum código de erro novo (suspenso é indistinguível de inexistente).
- Um visitante nunca é ele próprio suspenso (o `JwtAuthGuard` recusa), por isso a regra não precisa de exceção "o próprio autor".

## Pontos a vigiar na revisão

1. Anónimo: `visibleWhere(null, …)` também tem de filtrar o autor suspenso (hoje o ramo anónimo devolve cedo).
2. Feed "Perto de ti": a hidratação em `FeedsService.nearby` não reaplica a regra — se o SQL não filtrar, a publicação aparece.
3. Paginação: o filtro tem de estar no `where`/SQL (não depois da página), senão páginas saem curtas e o cursor salta itens.
4. Feed "A seguir" de quem segue o animal de um dono suspenso: as publicações FOLLOWERS desse dono também desaparecem.
5. Publicação de um utilizador ativo que marca o animal de um dono suspenso continua visível (não pode partir por arrasto).

Os testes de 1, 2, 4 e 5 estão nas Tarefas 1 e 2; o 3 fica garantido por o filtro estar no `where`.

---

### Tarefa 1: publicações e comentários de autores suspensos

**Ficheiros:**

- Criar: `apps/api/src/users/active-account.ts`
- Alterar: `apps/api/src/posts/post-visibility.ts`, `apps/api/src/posts/comments.service.ts:32-52`, `apps/api/src/posts/posts.geo.repository.ts:20-56`
- Teste: `apps/api/test/suspended-content.e2e-spec.ts` (novo)

**Interfaces:**

- Produz: `export const activeAccount = { status: 'ACTIVE' } as const satisfies Prisma.UserWhereInput;` em `users/active-account.ts`, com um comentário de uma linha (contas suspensas desaparecem das leituras sociais, decisão 13).
- Produz: `commentVisibleWhere(hiddenUserIds: string[]): Prisma.CommentWhereInput` em `post-visibility.ts` → `{ hiddenAt: null, authorId: { notIn: hiddenUserIds }, author: activeAccount }`.
- `visibleWhere(viewerId, hiddenUserIds)` mantém a assinatura; os dois ramos passam a incluir `author: activeAccount`. Atualizar o comentário JSDoc da função (nova alínea "the author's account is not suspended").

- [ ] **Passo 1: escrever os testes e2e que falham** em `test/suspended-content.e2e-spec.ts` (`describe('suspended accounts (e2e)')`, `createTestApp()` + `PrismaService` como nos outros ficheiros). Cenário partilhado por teste: `bad` (registerUser) com animal `Faísca`, publicação PUBLIC com localização e marcando o animal (`createTestPost` com `photoIds` de `uploadTestPhoto`, ou `insertTestPost` + `prisma.post.update` para `location` se for mais simples — ver `feeds.e2e-spec.ts`), e um comentário de `bad` numa publicação de `good` (utilizador ativo). `viewer` segue o animal de `bad`. Depois `prisma.user.update({ where: { id: bad.user.id }, data: { status: 'SUSPENDED' } })`.
  - `it('hides a suspended author\'s post from everyone')`: `GET /v1/posts/:id` → 404 `POST_NOT_FOUND` com `viewer.auth` e sem auth; `POST /v1/posts/:id/like` → 404; `POST /v1/posts/:id/comments` → 404.
  - `it('drops the post from the following and nearby feeds')`: `GET /v1/feed/following` (viewer) e `GET /v1/feed/nearby?lat&lng&radiusKm` (anónimo e viewer) não contêm o id; um controlo — antes de suspender, o mesmo pedido contém-no.
  - `it('hides a suspended author\'s comments but keeps the post they were on')`: `GET /v1/posts/:goodPostId` → 200; `GET /v1/posts/:goodPostId/comments` não contém o comentário de `bad` e contém um comentário de `good`.
  - `it('keeps an active user\'s post that tags a suspended owner\'s animal')`: post de `good` marcando o animal de `bad` (inserir com `insertTestPost`, que não verifica a posse) → `GET /v1/posts/:id` 200 para anónimo.

- [ ] **Passo 2: correr e confirmar que falham**
      `cd apps/api && E2E_KEEP_DB=1 pnpm exec vitest run --config vitest.e2e.config.ts test/suspended-content.e2e-spec.ts`
      Esperado: FAIL (200 em vez de 404; ids presentes nos feeds e nos comentários). O último teste já passa.

- [ ] **Passo 3: implementar**
  - `active-account.ts` e `visibleWhere`/`commentVisibleWhere` como nas Interfaces.
  - `CommentsService.list`: `where: { postId, ...commentVisibleWhere(hidden), ...cursorWhere(key) }`; atualizar o comentário do método ("…and those by hidden or suspended users").
  - `PostsGeoRepository.nearby`: `AND EXISTS (SELECT 1 FROM "User" u WHERE u.id = p."authorId" AND u.status = 'ACTIVE')`; acrescentar "and is not suspended" ao JSDoc.

- [ ] **Passo 4: correr os e2e do ficheiro e os de publicações/feeds**
      `E2E_KEEP_DB=1 pnpm exec vitest run --config vitest.e2e.config.ts test/suspended-content.e2e-spec.ts test/posts.e2e-spec.ts test/feeds.e2e-spec.ts`
      Esperado: PASS.

- [ ] **Passo 5: commit** — `feat(api): hide posts and comments of suspended accounts`

### Tarefa 2: animais e seguidores de contas suspensas

**Ficheiros:**

- Alterar: `apps/api/src/animals/animals.service.ts:93-109,218-246`, `apps/api/src/posts/posts.service.ts:313-333`, `apps/api/src/animals/follows.service.ts:27-125`
- Teste: `apps/api/test/suspended-content.e2e-spec.ts`

**Interfaces:**

- Consome: `activeAccount` (Tarefa 1).
- `AnimalsService.findOrThrow` passa a aceitar `where: { id: string; ownerId?: string; owner?: Prisma.UserWhereInput }` nas três sobrecargas; `getForViewer` chama `findOrThrow({ id, owner: activeAccount })`. As leituras do dono (`findOwnedOrThrow`, `assertOwned`, `update`, `remove`) ficam como estão.

- [ ] **Passo 1: escrever os testes que falham** (mesmo ficheiro, cenário da Tarefa 1):
  - `it('hides a suspended owner\'s animal profile, grid and followers')`: `GET /v1/animals/:id`, `GET /v1/animals/:id/posts`, `GET /v1/animals/:id/followers` → 404 `ANIMAL_NOT_FOUND` com `viewer.auth` e sem auth; `POST /v1/animals/:id/follow` com um terceiro utilizador → 404; `DELETE /v1/animals/:id/follow` com `viewer` → 204 (deixar de seguir continua a funcionar).
  - `it('drops suspended followers from an active owner\'s animal')`: `bad` segue o animal de `good` antes da suspensão; depois `GET /v1/animals/:goodAnimalId/followers` não contém `bad.user.id` e contém `viewer.user.id`.

- [ ] **Passo 2: correr e confirmar que falham** (mesmo comando da Tarefa 1, Passo 2).

- [ ] **Passo 3: implementar**
  - `AnimalsService`: `findOrThrow` e `getForViewer` como nas Interfaces.
  - `PostsService.listForAnimal`: `findFirst({ where: { id: animalId, owner: activeAccount }, select: { id: true } })`.
  - `FollowsService.follow` e `followers`: o `findUnique` do animal passa a `findFirst` com `owner: activeAccount`; `followers` acrescenta `user: activeAccount` ao `where` da lista.

- [ ] **Passo 4: correr** `… test/suspended-content.e2e-spec.ts test/animals.e2e-spec.ts test/follows-blocks.e2e-spec.ts` — esperado PASS.

- [ ] **Passo 5: commit** — `feat(api): hide animals and follower entries of suspended accounts`

### Tarefa 3: painel de moderação, documentação

**Ficheiros:**

- Alterar: `apps/api/src/moderation/reports.service.ts:422-455`, `PLAN.md` §8 (nova entrada 275), `CLAUDE.md` (linha "Regras de visibilidade de publicações…")
- Teste: `apps/api/test/moderation.e2e-spec.ts`

- [ ] **Passo 1: teste que falha** em `moderation.e2e-spec.ts`: `it('SUSPEND_USER shows the author\'s reported post and comment as hidden')` — `scenario()`, denunciar o POST e o COMMENT, denunciar o USER e resolver com `SUSPEND_USER`; `getReport` de cada uma das duas primeiras denúncias → `target.hidden === true` (e antes da suspensão `false`).

- [ ] **Passo 2: correr e confirmar que falha** — `… test/moderation.e2e-spec.ts`.

- [ ] **Passo 3: implementar** — POST: `hidden: p.hiddenAt !== null || p.author.status === 'SUSPENDED'`; COMMENT: o mesmo com `c`.

- [ ] **Passo 4: documentação**
  - PLAN.md §8, entrada 275: "**Contas suspensas desaparecem da parte social** (#53, decisão 13 do MORNING) — publicações, comentários, perfis de animais e entradas de seguidores de uma conta `SUSPENDED` deixam de aparecer a todos (filtro na leitura: `activeAccount` em `post-visibility.ts`, no SQL do feed "Perto de ti" e nas leituras públicas de animais); o painel marca-os como ocultos. Os contadores continuam a contá-los (como os bloqueios); uma publicação de outra pessoa que marca o animal de um dono suspenso fica visível."
  - CLAUDE.md: a linha "Regras de visibilidade de publicações só em `posts/post-visibility.ts`" passa a "Regras de visibilidade de publicações e comentários só em `posts/post-visibility.ts` (autor `ACTIVE`: `users/active-account.ts`)".

- [ ] **Passo 5: verificação completa** — na raiz: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e`; esperado tudo verde.

- [ ] **Passo 6: commit** — `feat(api): flag suspended authors' content as hidden in the moderation queue`
