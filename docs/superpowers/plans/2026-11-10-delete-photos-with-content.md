# Apagar as fotos com a publicação ou o animal — plano de implementação (#55)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** As fotos deixam de ficar guardadas depois de o conteúdo que as usava ser apagado: no momento ao apagar/editar, e numa limpeza diária para as não usadas há mais de 7 dias.

**Architecture:** Um `PhotoCleanupService` global (módulo `media`) com uma única definição de "foto ligada" (`PHOTO_LINKS` → SQL `NOT EXISTS`), usado depois do commit por cada serviço que desliga fotos, e por um `PhotoCleanupCron` às 04:00 de Lisboa. A fila offline da app reenvia as fotos uma vez se a API responder `PHOTO_NOT_FOUND`.

**Tech Stack:** NestJS 12 (ESM), Prisma 7 `$queryRaw`/`$transaction`, `@nestjs/schedule`, MinIO/S3 (`StorageService`), Vitest + Supertest; Expo/Jest na app.

**Spec:** `docs/superpowers/specs/2026-11-10-delete-photos-with-content-design.md`

## Global Constraints

- Margem da limpeza diária: **7 dias** desde `Photo.createdAt`; cron `'0 4 * * *'`, `name: 'photo-cleanup'`, `timeZone: 'Europe/Lisbon'`.
- Interruptor `PHOTO_CLEANUP_CRON_ENABLED` (zod `enum(['true','false']).default('true')`), `'false'` em `test/e2e-env.ts`, comentado no `.env.example`.
- Ligações (as 7, e só estas): `AnimalPhoto.photoId`, `PostPhoto.photoId`, `AlertPhoto.photoId`, `FoundReportPhoto.photoId`, `Sighting.photoId`, `User.avatarPhotoId`, `Organization.logoPhotoId`. `PhotoEmbedding` e `owner` não contam.
- Antes do `DELETE … NOT EXISTS`, `SELECT … FOR UPDATE` das mesmas linhas `Photo` na mesma transação (corrida com as cascatas; spec §1).
- Linha primeiro, objetos depois; falha do armazenamento ou da BD na limpeza **nunca** muda a resposta do pedido (log + engolir).
- Nunca `photo.delete` direto nos serviços de conteúdo; sempre `PhotoCleanupService.deleteIfUnreferenced`.
- SQL parametrizado (`Prisma.sql`); identificadores das ligações vêm de constantes (`Prisma.raw` só sobre `PHOTO_LINKS`, nunca input).
- Imports ESM com `.js`; classes injetadas importadas como valor. Docs em português, código/commits em inglês.
- Commits Conventional Commits com a linha `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; sem `Claude-Session`.

## Review Focus

1. Foto partilhada (alerta → publicação de reencontro; foto do animal também num alerta resolvido) — apagar um dos lados não pode partir o outro. → testes nas Tarefas 2 e 3.
2. A mesma foto em duas posições da mesma lista ou repetida nos candidatos (ex.: foto do animal = foto do alerta) — sem erro, apagada uma vez. → `deleteIfUnreferenced` faz `new Set` dos ids; teste na Tarefa 1.
3. Avatar/logótipo enviado igual ao atual (`PATCH` com o mesmo id) — não pode apagar a foto em uso. → teste na Tarefa 4.
4. Foto de outro utilizador como candidata (avistamento de terceiro num alerta do animal apagado) — apagada (o avistamento já não existe), mas nunca uma foto alheia que continua ligada. → teste na Tarefa 3.
5. `sweep` com mais órfãs do que um lote — esvazia tudo sem ciclo infinito quando um lote fica todo ligado entretanto. → teste na Tarefa 1 (lote pequeno injetado).

---

### Tarefa 1: `PhotoCleanupService`, ligações e cron

**Files:**

- Create: `apps/api/src/media/photo-links.ts` (constante `PHOTO_LINKS` + `unreferencedSql(alias)`)
- Create: `apps/api/src/media/photo-cleanup.service.ts`
- Create: `apps/api/src/media/photo-cleanup.cron.ts`
- Create: `apps/api/src/media/photo-cleanup.module.ts` (`@Global()`, providers/exports `PhotoCleanupService`, provider `PhotoCleanupCron`)
- Modify: `apps/api/src/app.module.ts` (importar `PhotoCleanupModule` a seguir a `MediaModule`)
- Modify: `apps/api/src/config/env.ts` (a seguir a `HEALTH_REMINDERS_CRON_ENABLED`), `apps/api/.env.example`, `apps/api/test/e2e-env.ts`
- Test: `apps/api/src/media/photo-links.spec.ts`, `apps/api/src/media/photo-cleanup.cron.spec.ts`, `apps/api/test/photo-cleanup.e2e-spec.ts`

**Interfaces:**

- Produces:
  - `PHOTO_LINKS: readonly { relation: string; table: string; column: string }[]` — `relation` é o nome do campo no modelo `Photo` (`animalPhotos`, `postPhotos`, `alertPhotos`, `foundReportPhotos`, `sightings`, `avatarOf`, `organizationLogos`).
  - `unreferencedSql(alias: string): Prisma.Sql` — `NOT EXISTS (SELECT 1 FROM "<table>" WHERE "<column>" = <alias>.id) AND …`.
  - `PhotoCleanupService.deleteIfUnreferenced(photoIds: readonly string[]): Promise<number>` — nº de fotos apagadas; nunca lança.
  - `PhotoCleanupService.sweep(now: Date, batchSize = 500): Promise<{ photos: number; objects: number; storageFailures: number }>`.
  - `PHOTO_UNUSED_GRACE_DAYS = 7` (exportado do serviço).

- [ ] **Passo 1: testes que falham**
  - `photo-links.spec.ts` — `it('lists every relation of the Photo model except owner and embedding')`: lê `apps/api/prisma/schema.prisma` (`fs`, caminho relativo a `import.meta.dirname`), extrai o bloco `model Photo { … }`, recolhe os nomes dos campos cujo tipo é outro modelo (`/^\s+(\w+)\s+([A-Z]\w*)(\[\]|\?)?/`, excluindo tipos escalares `String|Int|DateTime|Json|PhotoStatus|Boolean`) e espera `new Set(PHOTO_LINKS.map(l => l.relation))` igual a esses nomes sem `owner` e `embedding`.
  - `photo-cleanup.cron.spec.ts` — como `health-reminders.cron.spec.ts`: metadados `{ cronTime: '0 4 * * *', name: 'photo-cleanup', timeZone: 'Europe/Lisbon' }`; `run()` chama `sweep(clock.now())`; com o interruptor `false` não chama.
  - `photo-cleanup.e2e-spec.ts` (usar `uploadTestPhoto` para fotos com objetos reais e `createReadyPhotoRow` para linhas; `createdAt` ajustado com `prisma.photo.update`):
    - `deleteIfUnreferenced` apaga uma foto sem ligações: linha desaparece e `fetch(photo.large.url)` deixa de dar 200;
    - não apaga uma foto ligada (ex.: avatar via `prisma.user.update`), e devolve 0;
    - ids repetidos e ids inexistentes não lançam (`deleteIfUnreferenced([id, id, randomUUID()])` → 1);
    - `StorageService.deleteObjects` simulado a lançar (`vi.spyOn(app.get(StorageService), 'deleteObjects').mockRejectedValueOnce(...)`) → resolve sem lançar, a linha foi apagada;
    - `sweep(now)`: sem ligação com 8 dias → apagada; com 6 dias → fica; ligada (avatar) com 30 dias → fica; `PENDING` com 8 dias e objeto no `incoming` (criar com `POST /v1/uploads` + PUT, sem `complete`) → apagada com o objeto (`storage.objectSize('incoming', key)` → `null`);
    - `sweep(now, 2)` com 5 órfãs antigas → `photos: 5`.
      Adicionar `PHOTO_CLEANUP_CRON_ENABLED: 'false'` a `test/e2e-env.ts` já neste passo.

- [ ] **Passo 2: correr e ver falhar**
      Run: `cd apps/api && pnpm exec vitest run src/media/photo-links.spec.ts src/media/photo-cleanup.cron.spec.ts` → FAIL (módulos em falta).
      Run: `cd apps/api && E2E_KEEP_DB=1 pnpm exec vitest run --config vitest.e2e.config.ts test/photo-cleanup.e2e-spec.ts` (BD de teste do `docker-compose.test.yml` a correr; se nunca foi criada, `pnpm test:e2e` uma vez) → FAIL.

- [ ] **Passo 3: implementar**
  - `deleteIfUnreferenced`: ids únicos; vazio → 0. `this.prisma.$transaction(async tx => { await tx.$queryRaw\`SELECT id FROM "Photo" WHERE id = ANY(${ids}::uuid[]) FOR UPDATE\`; return tx.$queryRaw<Row[]>\`DELETE FROM "Photo" p WHERE p.id = ANY(${ids}::uuid[]) AND ${unreferencedSql('p')} RETURNING p.id, p.variants, p."incomingKey"\` })`, depois apagar os objetos (`photoObjectKeys`, `deleteObjects`por bucket, um pedido por bucket) num`try/catch`que regista as chaves (mesma mensagem "orphaned objects after …" de`MediaService.deletePhoto`). Todo o método num `try/catch`exterior que regista e devolve 0. Comentário no SQL a explicar o`FOR UPDATE` (spec §1).
  - `sweep`: ciclo; em cada iteração, transação com `SELECT id FROM "Photo" p WHERE p."createdAt" < ${cutoff} AND ${unreferencedSql('p')} ORDER BY p."createdAt" LIMIT ${batchSize} FOR UPDATE SKIP LOCKED` e o mesmo `DELETE … RETURNING` sobre esses ids; apaga os objetos do lote; termina quando o `SELECT` devolve menos de `batchSize` linhas. `cutoff = now − 7 dias`. Log `info` com as contagens no fim.
  - Cron: cópia do padrão de `HealthRemindersCron` com `PhotoCleanupService` e `config.get('PHOTO_CLEANUP_CRON_ENABLED', { infer: true })`.
  - `env.ts`: comentário "The daily cleanup of unused photos (04:00 Europe/Lisbon). false = never runs (the e2e suite calls PhotoCleanupService.sweep)". `.env.example`: `PHOTO_CLEANUP_CRON_ENABLED=true` com comentário.

- [ ] **Passo 4: correr e ver passar** — os mesmos comandos do Passo 2 → PASS.

- [ ] **Passo 5: commit**
      `git commit -m "feat(api): delete unreferenced photos, now and in a daily sweep"`

### Tarefa 2: publicações

**Files:**

- Modify: `apps/api/src/posts/posts.service.ts` (`remove`, ~254; construtor)
- Test: `apps/api/test/photo-cleanup.e2e-spec.ts` (novo `describe('posts')`)

**Interfaces:** Consumes `PhotoCleanupService.deleteIfUnreferenced` (Tarefa 1; injetado no construtor, módulo global).

- [ ] **Passo 1: testes que falham**
  - `'deleting a post deletes its photos'`: publicação com 2 fotos de `uploadTestPhoto`; `DELETE /v1/posts/:id` → 204; as 2 linhas `Photo` desaparecem; `fetch(url)` ≠ 200.
  - `'deleting a reunion post keeps the alert and animal photos'`: animal com foto → alerta (as fotos vêm do animal) → `POST /v1/alerts/:id/found` com `createPost: true` → apagar a publicação de reencontro → a foto continua (`prisma.photo.findUnique` não nulo, `fetch` 200) e o alerta ainda a mostra.
  - `'storage failure does not change the response'`: `deleteObjects` a lançar → `DELETE` continua 204.
- [ ] **Passo 2: correr e ver falhar** — `E2E_KEEP_DB=1 … test/photo-cleanup.e2e-spec.ts -t posts` → FAIL nos dois primeiros.
- [ ] **Passo 3: implementar** — dentro da transação existente, ler `tx.postPhoto.findMany({ where: { postId: id }, select: { photoId: true } })` antes do `deleteMany`; devolver os ids da transação e, depois dela, `await this.photoCleanup.deleteIfUnreferenced(ids)`.
- [ ] **Passo 4: correr e ver passar** — mesmo comando → PASS; `E2E_KEEP_DB=1 … test/posts.e2e-spec.ts` continua verde.
- [ ] **Passo 5: commit** — `feat(api): delete a post's photos with the post`

### Tarefa 3: animais (apagar e editar fotos)

**Files:**

- Modify: `apps/api/src/animals/animals.service.ts` (`update` ~142–177, `remove` ~194–216; construtor)
- Test: `apps/api/test/photo-cleanup.e2e-spec.ts` (`describe('animals')`)

**Interfaces:** Consumes `deleteIfUnreferenced`.

- [ ] **Passo 1: testes que falham**
  - `'deleting an animal deletes its photos, its alerts\' photos and their sightings\' photos'`: animal com foto A; alerta (fotos do animal) resolvido/cancelado; avistamento de **outro utilizador** com foto S; `DELETE /v1/animals/:id` → 204; A e S desaparecem (linha e objeto).
  - `'a photo of the deleted animal that is also in a post survives'`: foto A no animal e numa publicação que marca o animal; apagar o animal → A continua (a publicação fica, `PostAnimal` cascata).
  - `'editing the animal without a photo deletes that photo'`: animal com A e B; `PUT /v1/animals/:id/photos` com `{ photoIds: [B] }` → A desaparece, B fica.
  - `'a photo removed from the animal but used by its alert survives'`: alerta com A; tirar A do animal → A continua.
- [ ] **Passo 2: correr e ver falhar** — `-t animals` → FAIL.
- [ ] **Passo 3: implementar**
  - `remove`: antes da transação, recolher `animalPhoto` do animal, `alertPhoto` com `alert: { animalId: id }` e `sighting.photoId` (não nulo) com `alert: { animalId: id }`; depois da transação, `deleteIfUnreferenced` de todos.
  - `update` com `photoIds`: na transação, ler os `photoId` atuais antes do `deleteMany`; depois do commit, `deleteIfUnreferenced(anteriores − novos)`.
- [ ] **Passo 4: correr e ver passar** — `-t animals` → PASS; `test/animals.e2e-spec.ts` e `test/alerts.e2e-spec.ts` verdes.
- [ ] **Passo 5: commit** — `feat(api): delete an animal's photos when it is deleted or its photos change`

### Tarefa 4: avatar, logótipo e moderação

**Files:**

- Modify: `apps/api/src/users/users.service.ts` (`updateMe` ~146)
- Modify: `apps/api/src/organizations/organizations.service.ts` (`update` ~144–200, `remove` ~205–257: retirar o `_count`, o `photo.delete` e o bloco de `deleteObjects`; o `StorageService` deixa de ser preciso se não houver outro uso)
- Modify: `apps/api/src/moderation/reports.service.ts` (`resolve` ~180–205, `hideContent` ~217–296)
- Test: `apps/api/test/photo-cleanup.e2e-spec.ts` (`describe('avatar, logo and moderation')`); `test/organizations.e2e-spec.ts` (os testes existentes do logótipo no `remove` continuam a passar sem mudanças)

**Interfaces:** Consumes `deleteIfUnreferenced`. `hideContent` passa a devolver `Promise<string[]>` (ids de fotos a limpar depois do commit; `[]` salvo `SIGHTING`).

- [ ] **Passo 1: testes que falham**
  - `'changing the avatar deletes the previous one'` e `'removing the avatar (null) deletes it'`; `'sending the same avatar again keeps it'`.
  - `'changing or removing the organization logo deletes the previous one'` (`PATCH /v1/me/organization`) e `'same logo again keeps it'`.
  - `'a moderator hiding a sighting deletes its photo'`: denúncia `SIGHTING` + `HIDE_CONTENT` por um ADMIN (`makeAdmin`) → a foto desaparece.
  - `'a hidden post keeps its photos'`: `HIDE_CONTENT` numa publicação → a foto continua.
- [ ] **Passo 2: correr e ver falhar** — `-t "avatar, logo"` → FAIL.
- [ ] **Passo 3: implementar**
  - `updateMe`: com `dto.avatarPhotoId !== undefined`, ler o `avatarPhotoId` atual antes do `update`; depois, se o anterior existe e `!== dto.avatarPhotoId`, `deleteIfUnreferenced([anterior])`.
  - Organização `update`: o mesmo com `current.logoPhotoId` da tentativa que vingou (`updated === true`), antes do `return this.getMine(userId)`.
  - Organização `remove`: transação só com `organization.delete` + `user.update`; depois `deleteIfUnreferenced([org.logoPhotoId])` se existir (só fotos do próprio: `checkLogo` já garante o dono na escrita).
  - Moderação: no ramo `SIGHTING`, ler o `photoId` (`findUnique`) antes do `deleteMany` e devolvê-lo; `resolve` guarda o resultado da transação e chama `deleteIfUnreferenced` depois do commit, junto ao `revokeAllForUser`.
- [ ] **Passo 4: correr e ver passar** — `-t "avatar, logo"` → PASS; `test/me.e2e-spec.ts`, `test/organizations.e2e-spec.ts`, `test/moderation.e2e-spec.ts` verdes.
- [ ] **Passo 5: commit** — `feat(api): delete replaced avatars and logos and photos of removed sightings`

### Tarefa 5: fila offline reenvia fotos limpas

**Files:**

- Modify: `apps/mobile/src/offline/outbox-runner.ts` (`send`, casos `found` e `sighting`; `uploadAll`)
- Test: `apps/mobile/src/offline/outbox-runner.test.ts`

**Interfaces:** nenhuma nova exportada. Helper interno `withPhotos<T>(item, deps, create: (photoIds: string[]) => Promise<T>): Promise<T>`.

- [ ] **Passo 1: testes que falham** (seguir os fixtures do ficheiro; erro `new ApiClientError({ statusCode: 404, code: 'PHOTO_NOT_FOUND', message: 'Photo not found' })`)
  - `'re-uploads once when the photos it uploaded earlier are gone'`: item `found` com 2 `photoUris` e `uploadedPhotoIds: ['old-1','old-2']`; `found.create` rejeita com `PHOTO_NOT_FOUND` à primeira e resolve à segunda; `uploadPhoto` chamado 2× (novos ids); a segunda criação leva os ids novos e a mesma `Idempotency-Key` (`item.id`); item descartado; `sent: 1`.
  - `'a second PHOTO_NOT_FOUND marks the item failed'`: as duas criações rejeitam → `failed: 1`, item `failed`.
  - `'without earlier uploads it does not retry'`: sem `uploadedPhotoIds`, `PHOTO_NOT_FOUND` → `failed` com uma só criação.
  - O mesmo primeiro caso para `sighting` (1 foto).
- [ ] **Passo 2: correr e ver falhar** — `cd apps/mobile && pnpm exec jest src/offline/outbox-runner.test.ts` → FAIL.
- [ ] **Passo 3: implementar** — `withPhotos`: `const hadEarlier = (item.uploadedPhotoIds?.length ?? 0) > 0` (do instantâneo no início do envio); `ids = await uploadAll(item, deps)`; `try { return await create(ids) } catch (err) { if (!(hadEarlier && err instanceof ApiClientError && err.code === 'PHOTO_NOT_FOUND')) throw err; setUploadedPhotoIds(item.id, []); return create(await uploadAll({ ...item, uploadedPhotoIds: [] }, deps)); }`. Comentário: as fotos enviadas há mais de 7 dias são limpas pela API (#55). Itens sem `photoUris` (fotos já no corpo) não passam por aqui.
- [ ] **Passo 4: correr e ver passar** — mesmo comando → PASS; `pnpm --filter mobile test` verde.
- [ ] **Passo 5: commit** — `fix(mobile): re-upload outbox photos the API has already cleaned up`

### Tarefa 6: política, docs e verificação final

**Files:**

- Modify: `apps/web/src/lib/legal/privacy.ts` (linha ~113 "Apagar dados sem apagar a conta…"; ~548 "Fotografias: até apagares a conta…")
- Modify: testes do web que fixem esses textos, se algum (`grep -rn "continuam guardados\|Fotografias: até" apps/web`)
- Modify: `docs/lancamento.md` §8 item 15 (`[x]`, "feito no #55"); Data safety no mesmo ficheiro só se disser que as fotos ficam até apagar a conta
- Modify: `docs/superpowers/plans/2026-10-30-launch-pack.md` §2 (linha/coluna de conservação das fotografias: com o conteúdo; não usadas 7 dias)
- Modify: `PLAN.md` §8 — nova decisão **276** (as duas vias, `PHOTO_LINKS` num só sítio com o teste ao schema, `FOR UPDATE` e porquê, 7 dias e a fila offline, logótipo/avatar/moderação); na 210 acrescentar "— resolvida no #55 (decisão 276)"
- Modify: `CLAUDE.md` secção API — uma linha: "Fotos: ao desligar fotos de conteúdo (apagar/editar publicação, animal, avatar, logótipo, avistamento) chamar `PhotoCleanupService.deleteIfUnreferenced(ids)` depois do commit — nunca `photo.delete` direto; 'ligada' só em `media/photo-links.ts` (`PHOTO_LINKS`, um teste compara com o schema); `PhotoCleanupCron` 04:00 Lisboa apaga as não ligadas há mais de 7 dias (`PHOTO_CLEANUP_CRON_ENABLED`)."

- [ ] **Passo 1: textos da política** (pt-PT, tom do resto do ficheiro)
  - ~548 → `'Fotografias: até apagares a publicação, o animal ou a conta, ou até trocares ou retirares a fotografia de perfil ou o logótipo da organização. Uma fotografia que aparece em mais do que um sítio (por exemplo, no alerta e na publicação de reencontro) só é apagada quando deixar de aparecer em todos. As fotografias que envias e não chegas a usar, e os originais de envios que não chegaram ao fim, são apagados ao fim de 7 dias.'`
  - ~113: retirar "as fotografias de publicações ou animais que já apagaste (os ficheiros continuam guardados até apagares a conta) ou" — fica "Para apagar outros dados — por exemplo, um registo de animal encontrado — escreve para o mesmo endereço."
- [ ] **Passo 2: docs** (lista de ficheiros acima).
- [ ] **Passo 3: verificação completa (na raiz)**
      Run: `pnpm lint && pnpm typecheck && pnpm test && pnpm --filter web test && pnpm test:e2e` → tudo verde (o `pnpm test:e2e` recria a BD de teste). `pnpm format:check` verde.
- [ ] **Passo 4: commit** — `docs: photos are deleted with their content (#55)`
