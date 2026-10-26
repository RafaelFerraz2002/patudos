# Revisão de código e segurança — 2026-10-26

Lente: qualidade de código e segurança (`apps/api`, `apps/mobile`, `apps/web`, `packages/shared`).
Auditoria só de leitura; nenhum ficheiro do projeto foi alterado.

## Veredicto

A base está acima da média: a autorização é feita no backend de forma consistente (`findOwnOrThrow`, `visibleWhere`, `alertVisibleWhere`, `foundVisibleWhere`, `findMineOrThrow`), os DTOs de saída são explícitos e os e2e cobrem o acesso alheio em quase todos os recursos (alertas, avistamentos, encontrados, correspondências, chat, QR, fotos, notificações). Não encontrei nenhuma rota em que um utilizador leia ou altere dados de outro. Os problemas reais estão noutros sítios: (1) o feed público "Perto de ti" deixa triangular e fazer a média das localizações das publicações, que é precisamente o ataque que a decisão 1 quer evitar; (2) o export RGPD não inclui publicações, comentários, gostos, seguimentos, bloqueios nem denúncias; (3) os logs HTTP guardam o IP em claro e as coordenadas exatas de quem consulta; (4) há vários bugs de correção com um gatilho concreto (contadores decrementados duas vezes, `seenAt` sem limites, corridas no refresh e no código de recuperação) e (5) a app termina a sessão quando recebe um 429 no refresh e não limpa a cache nessa saída forçada.

**`pnpm lint`**: 0 erros, 1 aviso — `apps/web/src/app/q/[token]/opengraph-image.tsx:53` "Unused eslint-disable directive (@next/next/no-img-element)".
**`pnpm typecheck`**: verde nos 5 pacotes. (Nota: o turbo reaproveitou os logs da cache de uma worktree em `.claude/worktrees/…`; o resultado vale na mesma, porque a chave de cache é o conteúdo.)

---

## BLOCKER

### CODE-01 — "Perto de ti" permite recuperar a morada de quem publica a partir de casa (desvio aleatório por publicação + oráculo de raio)

- **Onde**: `apps/api/src/posts/posts.service.ts:131` (`fuzzLatLng` novo em cada publicação); `apps/api/src/posts/posts.geo.repository.ts:47-53` (`ST_DWithin(..., radiusM)` + `ST_Distance`); `apps/api/src/posts/dto/post.dto.ts:204-214` (`radiusKm` com `@IsNumber()`, aceita decimais entre 1 e 50); `apps/api/src/common/geo.ts:90` (`metresToKm1`, arredonda a 0,1 km); `GET /v1/feed/nearby` é `@Public()` (`feeds.controller.ts:29`); a app envia o GPS atual (`apps/mobile/app/posts/new.tsx:160`, `useApproxLocation`).
- **Cenário**: o utilizador U publica 10 fotos do cão a partir de casa, com a localização ligada. Cada publicação guarda um ponto diferente, a 100–300 m de casa, numa direção aleatória. Um anónimo chama `GET /v1/feed/nearby?lat=…&lng=…&radiusKm=…` a partir de três pontos à escolha e faz pesquisa binária no `radiusKm` (aceita, por exemplo, 3.1416). O `ST_DWithin` diz-lhe se a publicação está dentro do raio, e com isso obtém a distância ao metro e depois o ponto desviado de cada publicação, com cerca de 90 pedidos por publicação, dentro do limite de 120/min. O `author.id` do `PostDto` agrupa as publicações por autor. A média de 10 pontos uniformes num anel de 100–300 m cai a cerca de 60 m da casa. É o ataque descrito na decisão 1 do PLAN ("gravar várias vezes e fazer a média revela a morada"), e o PLAN §2 promete para os posts "ponto aproximado da zona do autor" e "só a distância arredondada (~2 km)", o que o código não cumpre.
- **Recomendação**: (a) usar um desvio determinístico por autor e por célula de grelha (o mesmo esquema do `fuzzDeterministic` da zona de alerta, com seed `authorId + GEO_FUZZ_SECRET`), para que várias publicações do mesmo sítio deem o mesmo ponto; (b) aceitar `radiusKm` só em degraus inteiros (`@IsInt()` ou um enum 1/2/5/10/25/50); (c) arredondar `distanceKm` a 1 km (ou ao que o PLAN diz, "~2 km") em vez de 0,1 km. Acrescentar um e2e que crie N publicações no mesmo ponto e verifique que os pontos guardados coincidem.
- **Esforço**: M · **Tipo**: fix

### CODE-02 — Export RGPD (`GET /me/export`) sem publicações, comentários, gostos, seguimentos, bloqueios e denúncias

- **Onde**: `apps/api/src/users/users.service.ts:144-353` (`exportData`). O `include` do utilizador (l. 147-157) só traz `avatarPhoto`, `photos`, `animals` e `identities`, e as consultas paralelas (l. 169-217) só cobrem alertas, encontrados, avistamentos, conversas, notificações, zona, dispositivos e QR.
- **Cenário**: um utilizador com 40 publicações, legendas e comentários pede o export (art. 15.º/20.º RGPD) e recebe um JSON sem `posts`, `comments`, `likes`, `follows`, `blocks` nem `reports` (as denúncias que fez, com o texto livre `details`). Só vêm as fotos soltas, sem as legendas. O PLAN §2 promete "JSON com todos os dados pessoais" e a Fase 1 está marcada ✅. Há ainda uma incoerência: as conversas exportam só as mensagens do próprio, "the counterpart's are their personal data" (l. 194), mas `notifications` (l. 340) exporta o `payload` em bruto, e as notificações `MESSAGE` levam `fromName` e `preview` (os primeiros 80 caracteres da mensagem da outra pessoa, `messages.service.ts:83-89`).
- **Recomendação**: acrescentar `posts` (legenda, visibilidade, tipo, animais, ids das fotos, `createdAt`, `hiddenAt`), `comments` (corpo, `postId`), `likes`/`follows` (ids + data), `blocks` (ids bloqueados) e `reports` (alvo, motivo, `details`, estado). Nas notificações `MESSAGE`, retirar `preview` (ou o payload inteiro). Alargar o e2e de `chat.e2e-spec.ts:593` com uma publicação, um comentário e um gosto.
- **Esforço**: S · **Tipo**: fix

---

## SHOULD

### CODE-03 — Os logs HTTP guardam o IP em claro e as coordenadas exatas de cada consulta "perto de mim"

- **Onde**: `apps/api/src/app.module.ts:42-58` (pino-http com `redact` só de `authorization`, `cookie` e `x-patudos-proxy-secret`); `docker/Caddyfile` (`header_up X-Forwarded-For {remote_host}`).
- **Cenário**: o serializador `req` por omissão do pino-http escreve `url` (com a query string), `headers` (incluindo `x-forwarded-for` e `user-agent`) e `remoteAddress`. Em produção, cada `GET /v1/feed/nearby?lat=41.15791&lng=-8.62911`, `GET /v1/alerts/nearby?...`, `GET /v1/found-reports/nearby?...` e `GET /v1/map?bbox=...` fica no log com o IP real do cliente e a posição GPS do telemóvel. A BD guarda o IP só como hash (`hashIp`) e o Sentry exclui query strings e cabeçalhos (decisão 34), mas os logs, que são o maior repositório de dados pessoais, ficam com IP e localização precisa.
- **Recomendação**: serializador `req` próprio que registe só `method`, o caminho sem query string e o id do pedido; acrescentar `req.headers["x-forwarded-for"]`, `req.headers["x-real-ip"]` e `req.remoteAddress` ao `redact` (ou registar `hashIp(ip)`). Documentar a retenção dos logs em `docs/operacoes.md`.
- **Esforço**: S · **Tipo**: fix

### CODE-04 — Mobile: um 429 no `/auth/refresh` termina a sessão do utilizador

- **Onde**: `apps/mobile/src/api/authed-fetch.ts:26` (`statusCode >= 400 && < 500` → `signOut()`); `apps/api/src/auth/auth.controller.ts:24` (`@AuthThrottle()` na classe: 10/min **por IP**, porque o refresh não leva bearer e o `AppThrottlerGuard` usa o IP).
- **Cenário**: o access token dura 15 min, por isso todos os utilizadores ativos fazem refresh com essa frequência. As operadoras móveis portuguesas usam CGNAT, e uma rede Wi-Fi de escola ou evento partilha também um IP: a partir de cerca de 10 refreshes por minuto no mesmo IP, a API responde 429 `RATE_LIMITED`, e a app trata isso como "sessão rejeitada": apaga os tokens e manda o utilizador para o ecrã de login. Também um 422 inesperado tem o mesmo efeito.
- **Recomendação**: no cliente, terminar a sessão só com 401/403 (`INVALID_REFRESH_TOKEN`, `ACCOUNT_SUSPENDED`); com 429 ou outros 4xx, manter a sessão e voltar a tentar depois. Na API, dar ao `refresh` (e ao `logout`) um perfil próprio mais largo ou por `familyId`, em vez dos 10/min/IP do login.
- **Esforço**: S · **Tipo**: fix

### CODE-05 — Saída forçada (refresh rejeitado) não limpa a cache do TanStack Query: o utilizador seguinte vê dados do anterior

- **Onde**: `apps/mobile/src/api/authed-fetch.ts:27` chama só `useSession.getState().signOut()`; a limpeza (`clearOutbox()` + `queryClient.removeQueries()`) só existe em `useEndSession` (`features/profile/use-profile-mutations.ts:13-20`). As chaves não dependem do utilizador (`['animals','mine']`, `['me']`, conversas, notificações), `staleTime` 30 s e `gcTime` 5 min por omissão (`api/query-client.ts`).
- **Cenário**: num telemóvel partilhado, A fica com a sessão expirada (ou suspensa) e a app volta ao login. B entra logo a seguir: os ecrãs "Os meus animais" (`OwnerAnimalDto` com `microchip` e `qrToken`), "Mensagens" e "Notificações" mostram de imediato os dados de A guardados na cache (o stale-while-revalidate mostra primeiro e só depois volta a pedir). O outbox está protegido pelo `userId`; a cache não está.
- **Recomendação**: centralizar a limpeza num só sítio, por exemplo um efeito no `app/_layout.tsx` que chame `queryClient.removeQueries()` quando `status` passa a `signedOut`, ou fazer o `signOut` da store receber/limpar o `queryClient`. Acrescentar um teste: refresh rejeitado → cache vazia.
- **Esforço**: S · **Tipo**: fix

### CODE-06 — Contadores decrementados duas vezes: apagar uma publicação ou um comentário já ocultados pela moderação

- **Onde**: `apps/api/src/moderation/reports.service.ts:206-236` (`HIDE_CONTENT` já decrementa `Animal.postsCount` / `Post.commentsCount`); `apps/api/src/posts/posts.service.ts:234-248` (`remove` volta a decrementar `postsCount`, sem `gt: 0`); `apps/api/src/posts/comments.service.ts:76-100` (`remove` decrementa `commentsCount` sem olhar para `hiddenAt`).
- **Cenário**: o animal tem 1 publicação. O moderador oculta-a (`postsCount` 1 → 0) e o autor, que continua a vê-la, apaga-a (`postsCount` 0 → **-1**). O perfil mostra "-1 publicações" e o schema zod (`postsCount: z.number().int()`) aceita. O mesmo acontece com `commentsCount` num comentário ocultado e depois apagado pelo autor do comentário ou do post.
- **Recomendação**: em `remove`, decrementar só se `hiddenAt IS NULL` (ler o `hiddenAt` na mesma transação) e proteger com `postsCount: { gt: 0 }` / `commentsCount: { gt: 0 }`, como já faz a moderação. Acrescentar um e2e: ocultar → apagar → contador 0.
- **Esforço**: S · **Tipo**: fix

### CODE-07 — Refresh tokens: rotação não atómica (corrida) e sem janela de tolerância (logout por resposta perdida)

- **Onde**: `apps/api/src/auth/token.service.ts:61-95` (`findUnique` → `issue` → `update` sem condição sobre `revokedAt`/`replacedById`).
- **Cenário 1 (corrida)**: dois pedidos com o mesmo refresh token, por exemplo o do atacante que o roubou e o do cliente legítimo, chegam ao mesmo tempo. Ambos leem `revokedAt = null`, ambos emitem um token novo, e o último `update` ganha. Ficam dois ramos válidos na família e a deteção de reutilização nunca dispara. **Cenário 2 (rede móvel)**: o refresh é aplicado no servidor, mas a resposta perde-se (timeout de 15 s em `client.ts`). O cliente fica com o token antigo, o próximo refresh é tratado como reutilização, a família inteira é revogada e o utilizador é desligado.
- **Recomendação**: marcar o token antigo com `updateMany({ where: { id, revokedAt: null, replacedById: null } })` **antes** de emitir e exigir `count === 1` (senão aplicar a regra de reutilização). Para o cenário 2, considerar uma janela curta (ex. 30 s) em que reapresentar o token acabado de rodar devolve 401 sem revogar a família (ou volta a emitir no mesmo ramo).
- **Esforço**: S · **Tipo**: fix

### CODE-08 — Limite de 5 tentativas do código de recuperação contornável com pedidos em paralelo

- **Onde**: `apps/api/src/auth/auth.service.ts:146-185` (`reset.attempts >= 5` é lido na l. 161; o `increment` só acontece depois do `argon2.verify`, na l. 167).
- **Cenário**: o atacante conhece o email da vítima, pede `password/forgot` e envia N pedidos `password/reset` em simultâneo, a partir de N IPs (o `AuthThrottle` conta por IP). Todos leem `attempts = 0` antes de qualquer `increment` e, como o `argon2.verify` é lento, a janela é larga: N palpites em vez de 5 sobre um espaço de 10⁶. Com 1000 IPs por ciclo de 15 min chega-se a 0,1 % por ciclo, e o ciclo pode repetir-se com novos `forgot`.
- **Recomendação**: reservar a tentativa de forma atómica antes de verificar: `updateMany({ where: { id: reset.id, attempts: { lt: 5 }, usedAt: null }, data: { attempts: { increment: 1 } } })`, e com `count === 0` → `INVALID_RESET_CODE`. Considerar também um limite por email (não só por IP) no `forgot`/`reset`.
- **Esforço**: S · **Tipo**: fix

### CODE-09 — `seenAt` dos avistamentos sem limites: um anónimo fixa um "último avistamento" falso no trilho e no mapa

- **Onde**: `apps/api/src/alerts/sightings.service.ts:112` (`seenAt: new Date(dto.seenAt)`, só com `@IsIsoUtc()`); os alertas (`parseLastSeenAt`, `alerts.service.ts:76`) e os encontrados (`parseFoundAt`, `found.service.ts:56`) validam o futuro, os avistamentos não; `public/dto/public.dto.ts` idem.
- **Cenário**: na página pública `/a/[slug]`, um anónimo submete "Vi este animal" com `seenAt = 2099-01-01T00:00:00Z`. O trilho do dono (`order=seenAt`, "o trilho termina onde o animal foi visto por último", `sightings.service.ts:170-178`) passa a acabar nesse ponto falso, e o filtro `since` do mapa (`map.geo.repository.ts`, `s."seenAt" >= since`) mostra-o para sempre. Uma data de 1970 também passa.
- **Recomendação**: reutilizar a mesma validação: no máximo +5 min no futuro e não antes de `alert.lastSeenAt − 1 dia` (ou `ALERT_MAX_LAST_SEEN_AGE_DAYS`), com 422 `VALIDATION_ERROR` em `seenAt`. Fazer o mesmo no schema zod partilhado.
- **Esforço**: S · **Tipo**: fix

### CODE-10 — Apagar a conta deixa o telefone, a nota e a localização exata do utilizador nos avistamentos "Tenho este animal" e nas leituras do QR

- **Onde**: `apps/api/prisma/schema.prisma` — `Sighting.reporter` e `QrScan.scanner` com `onDelete: SetNull`; `apps/api/src/users/users.service.ts:113-142` só apaga as mensagens e as notificações `MESSAGE`; o e2e `qr.e2e-spec.ts:547-566` confirma que "the find stays" com `message`.
- **Cenário**: B encontrou o cão de A, enviou um "Encontrei" com `contactPhone: +351 912…` e localização (provavelmente a casa de B) e depois apaga a conta. A continua a ver o telefone, a nota e o ponto exato de B no inbox do QR e nos avistamentos HAVE_IT. Para as mensagens do chat, o projeto decidiu apagar (PLAN §2, "Mensagens que enviou… são apagadas"); para estes dados, que são mais sensíveis (telefone, localização), não.
- **Recomendação**: decidir a regra. A sugestão é, ao apagar a conta, anonimizar `contactPhone` (e eventualmente `location`/`note`) nas linhas `Sighting`/`QrScan` com `reporterId`/`scannerId` = utilizador, mantendo o registo de que houve um "encontrei". Atualizar PLAN §2 e o e2e.
- **Esforço**: S · **Tipo**: decisão do dono

### CODE-11 — A suspensão não oculta nada: publicações, comentários e perfis de animais de um suspenso continuam públicos, mas o painel admin mostra "oculto"

- **Onde**: `posts/post-visibility.ts` (sem filtro `author.status`); `animals/animals.service.ts:90` (`getForViewer` sem filtro de estado nem de bloqueio); só o QR filtra (`qr.service.ts:271`); `moderation/reports.service.ts:439` e `:454` calculam `hidden: u.status === 'SUSPENDED'` / `a.owner.status === 'SUSPENDED'` para alvos USER/ANIMAL.
- **Cenário**: o moderador suspende um utilizador que publica spam ou fotos impróprias. Na fila, a denúncia USER/ANIMAL aparece como `hidden: true`, mas as publicações continuam no "Perto de ti" e no feed "A seguir", os comentários continuam visíveis e `GET /v1/animals/:id` (público) devolve o perfil. A decisão 18 só diz que a suspensão revoga os tokens e retira alertas e encontrados, e o indicador do painel engana o moderador.
- **Recomendação**: decidir se suspender também oculta o conteúdo social. Se sim, juntar `author: { status: 'ACTIVE' }` ao `visibleWhere`, ao SQL de `posts.geo.repository.ts` e aos comentários, e filtrar o dono em `getForViewer`/`listForAnimal`. Se não, corrigir o `hidden` do painel para refletir a realidade e documentar a regra em PLAN §8.
- **Esforço**: M · **Tipo**: decisão do dono

### CODE-12 — A página pública de um alerta ENCONTRADO continua a publicar o ponto exato do "visto pela última vez", sem prazo

- **Onde**: `apps/api/src/alerts/alerts.service.ts:226` (`findPublicBySlug`: `status in ['ACTIVE','FOUND']`); `apps/web/src/app/a/[slug]/page.tsx:70-72` (o `AlertMap` desenha sempre `lastSeenLocation`); `public-alerts.controller.ts` com `Cache-Control: public, max-age=60`.
- **Cenário**: a decisão 3 aceita o ponto exato (muitas vezes a casa do dono) porque ajuda a procurar. Depois de o animal aparecer, a página "final feliz" continua indexável e partilhada, com o mapa centrado na casa do dono, para sempre. A justificação da decisão 3 deixa de valer a partir de `resolvedAt`.
- **Recomendação**: num alerta FOUND, devolver o ponto público com desvio (ou só a freguesia/concelho) e esconder o mapa na web; opcionalmente, deixar de servir a página N dias depois de `resolvedAt`.
- **Esforço**: S · **Tipo**: decisão do dono

---

## NIT

### CODE-13 — Duplo toque em "Gosto"/"Seguir" dá 500 (P2002 não tratado)

- **Onde**: `apps/api/src/posts/posts.service.ts:251-265` e `apps/api/src/animals/follows.service.ts:50-62` (`findUnique` → `create` dentro de uma transação Read Committed).
- **Cenário**: dois `POST /posts/:id/like` simultâneos (duplo toque com update otimista): ambos veem "não existe", o segundo `create` falha com P2002 na chave composta, a API responde 500 `INTERNAL_ERROR` e o Sentry regista o erro.
- **Recomendação**: `createMany({ data: [...], skipDuplicates: true })` e incrementar só se `count === 1`, ou apanhar o `uniqueViolation` e tratar como idempotente. O mesmo para `follow`.
- **Esforço**: S · **Tipo**: fix

### CODE-14 — `DELETE /me` é um oráculo de password sem o limite de autenticação

- **Onde**: `apps/api/src/users/me.controller.ts:47-65` (`WRONG_PASSWORD` 401, só com o limite global de 120/min por utilizador).
- **Cenário**: com um access token roubado (válido 15 min), o atacante testa cerca de 1800 passwords com `DELETE /v1/me` (cada uma custa um `argon2.verify`) e, se acertar, faz login noutro dispositivo ou apaga a conta. O login equivalente está limitado a 10/min.
- **Recomendação**: `@AuthThrottle()` (ou um perfil próprio, ex. 5/h por utilizador) no `DELETE /me`.
- **Esforço**: S · **Tipo**: fix

### CODE-15 — Web: textos fora de `src/lib/copy.ts` e aviso de lint

- **Onde**: `apps/web/src/app/not-found.tsx:7-14`, `apps/web/src/app/page.tsx:4-12`, `apps/web/src/app/a/[slug]/opengraph-image.tsx:7` e `q/[token]/opengraph-image.tsx:7` (`alt`); aviso `q/[token]/opengraph-image.tsx:53` (`eslint-disable` sem uso).
- **Cenário**: viola a convenção do CLAUDE.md ("Textos só da web em `src/lib/copy.ts`") e deixa o 404 e a página inicial impossíveis de traduzir.
- **Recomendação**: mover para `copy.notFound`, `copy.home` e `copy.og.*`; remover a diretiva sem uso.
- **Esforço**: S · **Tipo**: fix

### CODE-16 — Cartaz PDF: recompensa formatada com ponto decimal ("50.00 €")

- **Onde**: `apps/api/src/pdf/poster.service.ts:131` (`(rewardCents / 100).toFixed(2)`).
- **Cenário**: em pt-PT, o cartaz impresso e colado na rua mostra "Recompensa: 50.00 €" em vez de "50,00 €". A data ao lado (l. 22-35) já usa `Intl` com `Europe/Lisbon`.
- **Recomendação**: `new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'pt-PT', { style: 'currency', currency: 'EUR' })`.
- **Esforço**: S · **Tipo**: fix

### CODE-17 — Código morto e duplicação

- **Onde / evidência**:
  - `apps/mobile/src/components/ApiStatus.tsx` e `src/features/health/use-health.ts`: sem nenhum import em `app/` nem em `src/` (resto da Fase 0).
  - `apps/api/src/posts/geo.ts`: só reexporta `common/geo.ts` ("kept so post imports stay stable"); tem 3 consumidores.
  - `apps/api/src/common/client-ip.ts#clientIp`: alias sem lógica de `resolveClientIp`.
  - `isUniqueViolation` repetido em `animals/animals.service.ts:268` e `moderation/reports.service.ts:540`, quando já existe `common/errors/unique-violation.ts`.
  - `isBot` repetido em `public/public.service.ts:22` e `qr/qr.service.ts:70`; `FUTURE_TOLERANCE_MS` em `alerts.service.ts:52` e `found.service.ts:41`.
  - Limites de pedidos fora de `common/throttle.ts`: `posts/throttle.ts`, a constante local em `moderation/reports.controller.ts:12` e `media/uploads.controller.ts:29` (30/min fixo, sem `THROTTLE_UPLOADS_LIMIT` em `config/env.ts`, ao contrário dos outros perfis).
- **Recomendação**: apagar `ApiStatus`/`use-health`; trocar os imports de `posts/geo.ts` e de `clientIp` pelos originais; usar `uniqueViolation()`; juntar `isBot`/`FUTURE_TOLERANCE_MS` em `common/`; passar todos os perfis de limite para `common/throttle.ts`, com uma variável de ambiente cada.
- **Esforço**: S · **Tipo**: fix

---

## Verificado sem problemas (para não repetir)

- Acesso alheio: alertas (`findOwnOrThrow`), encontrados, correspondências (`setDismissed` restringido a dono/quem reportou), conversas (`findMineOrThrow` + bloqueios), QR (`findOwnedOrThrow`), fotos (`findOwned`) e notificações (`userId` em todas as escritas). Tudo com e2e de 404.
- `microchip`/`qrToken` só em `toOwnerAnimalDto`; `contactPhone` só com `isOwner`; o QR público usa `toPublicQrAnimalDto` explícito; os contactos do chat passam por `contactsFor`.
- Não há `$queryRawUnsafe`/`$executeRawUnsafe`; todo o SQL geográfico é parametrizado.
- Nenhuma classe injetada é importada com `import type` (os `type` existentes estão em mappers, que são funções puras).
- O papel ADMIN é lido da BD no `JwtAuthGuard` (não do JWT); o suspenso recebe 403 em todos os pedidos e no refresh.
- O web codifica `slug`/`token` com `encodeURIComponent` em todas as chamadas à API.
