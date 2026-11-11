# Apagar as fotos com a publicação ou o animal — desenho (#55)

Ticket: #55 (épico #23, M1). Fecha a lacuna **G14** do inventário de dados
(`docs/superpowers/plans/2026-10-30-launch-pack.md` §2.4; `docs/lancamento.md` §8 item 15; PLAN §8, 210).
Decisão do responsável: pergunta nova das fotos (`n_fotos`) — "sim"; desenho aprovado em conversa a 2026-11-10.

## Porquê

Apagar uma publicação ou um animal apaga as ligações (`PostPhoto`, `AnimalPhoto`, …) mas deixa a linha `Photo`
e as variantes WebP no bucket `public`. Quem tiver o URL continua a abrir a fotografia. A política de
privacidade tem de o confessar ("os ficheiros só são apagados com a conta ou a pedido"). Queremos que apagar
conteúdo apague de facto as fotografias, e que nada fique guardado sem uso.

## Objetivos

1. Ao apagar uma publicação ou um animal, as fotos que deixam de estar ligadas a qualquer coisa são apagadas
   **no momento**: linha na BD e objetos nos buckets `public` e `incoming`.
2. Uma limpeza diária apaga as fotos sem nenhuma ligação há mais de **7 dias** (envios nunca usados, `PENDING`
   nunca concluídos, `FAILED`, e todas as órfãs que já existem hoje).
3. A política, o inventário e os docs deixam de dizer que as fotos ficam guardadas.

## Não-objetivos

- Apagar fotos de registos de encontrados (a app não deixa apagar encontrados).
- Alterações na web ou ecrãs novos na app (os ecrãs já deixam de mostrar o conteúdo apagado). A única mudança na app é
  a da fila offline (§3).
- Procurar no bucket ficheiros sem linha na BD (não há inventário de objetos; fica para operações à mão).
- Mudar o `DELETE /photos/:id` e o apagamento da conta (já apagam ficheiros).

## Anti-objetivos (falha mesmo que "funcione")

- Apagar uma foto que ainda está ligada a outra coisa. **As fotos são partilhadas**: as do alerta vêm do animal
  (`AlertPhoto` aponta para as mesmas `Photo` que `AnimalPhoto`) e passam para a publicação de reencontro
  (`AlertsService.markFound` → `createReunionPost` com os `photoIds` do alerta). Apagar essa publicação não pode
  partir o alerta, nem o animal.
- Apagar uma foto acabada de enviar que a pessoa ainda vai usar (formulário aberto, ou a fila offline da app que
  guarda `uploadedPhotoIds` e só depois cria o encontrado/avistamento — `apps/mobile/src/offline/outbox-runner.ts`).
- Fazer falhar o pedido do utilizador porque o armazenamento (MinIO/S3) falhou.

## O que conta como "ligada"

Uma `Photo` está ligada se existir pelo menos uma destas referências:

| Referência              | Tabela / coluna            |
| ----------------------- | -------------------------- |
| Foto de animal          | `AnimalPhoto.photoId`      |
| Foto de publicação      | `PostPhoto.photoId`        |
| Foto de alerta          | `AlertPhoto.photoId`       |
| Foto de encontrado      | `FoundReportPhoto.photoId` |
| Foto de avistamento     | `Sighting.photoId`         |
| Avatar                  | `User.avatarPhotoId`       |
| Logótipo de organização | `Organization.logoPhotoId` |

(`PhotoEmbedding` não conta: vai com a foto por cascata.) Esta lista tem de viver **num só sítio** no código (uma
condição SQL `NOT EXISTS …` partilhada pelos dois caminhos), com um teste que falha se o schema ganhar uma
relação nova com `Photo` que lá não esteja (por exemplo, comparando com as relações do modelo `Photo` no DMMF do
Prisma ou com o `schema.prisma`).

## Comportamento

### 1. No momento (caminho síncrono)

Um serviço novo no módulo `media` (ex.: `PhotoCleanupService.deleteIfUnreferenced(photoIds: string[])`):

1. Numa transação: `SELECT id FROM "Photo" WHERE id = ANY($ids) FOR UPDATE` e só depois
   `DELETE … WHERE id = ANY($ids) AND NOT EXISTS (…ligações…) RETURNING id, variants, "incomingKey"`.
   **Porquê o bloqueio**: as tabelas de ligação apontam para `Photo` com `onDelete: Cascade` (`Sighting`, avatar e
   logótipo com `SetNull`). Sem ele, em READ COMMITTED, um `DELETE` com `NOT EXISTS` não vê uma ligação inserida
   por outra transação ainda por confirmar, espera pelo bloqueio da FK e depois apaga a foto — e a cascata leva
   (ou anula) a ligação acabada de confirmar. Com o `FOR UPDATE` primeiro, o `DELETE` (instrução seguinte, novo
   snapshot) já vê a ligação confirmada; quem tentar ligar a foto depois do bloqueio espera e recebe um erro de
   FK quando a foto já não existe (raro; o pedido falha em vez de perder dados em silêncio). Nos e2e não se testa
   a corrida; um comentário no SQL explica o porquê.
2. Depois, apaga os objetos devolvidos (`photoObjectKeys` + `StorageService.deleteObjects`, bucket `public` e
   `incoming`). Uma falha do armazenamento **não** falha o pedido: fica no log com as chaves, como em
   `MediaService.deletePhoto` e `UsersService.deleteAccount`.

Chamado **depois do commit** da transação que remove o conteúdo, com os ids recolhidos antes:

| Ação                                       | Fotos candidatas                                                                                                                                                                                                |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PostsService.remove`                      | as da publicação (`PostPhoto`)                                                                                                                                                                                  |
| `AnimalsService.remove`                    | as do animal (`AnimalPhoto`) + as dos seus alertas (`AlertPhoto`) + as dos avistamentos desses alertas (`Sighting.photoId`, também os de outras pessoas — o avistamento já desaparece por cascata com o alerta) |
| `AnimalsService.update` com `photoIds`     | as que estavam no animal e não estão na lista nova                                                                                                                                                              |
| `UsersService.updateMe` com avatar novo    | o avatar anterior, se mudou ou foi retirado (`avatarPhotoId: null` é aceite)                                                                                                                                    |
| `OrganizationsService.update` (logótipo)   | o logótipo anterior, se mudou ou foi retirado (hoje fica guardado)                                                                                                                                              |
| `OrganizationsService.remove`              | o logótipo — passa a usar `deleteIfUnreferenced` em vez da contagem `_count` feita à mão (linhas ~214–229), para a lista de ligações viver num só sítio                                                         |
| Moderação `HIDE_CONTENT` de um avistamento | a foto do avistamento (`reports.service.ts`, ~290: o avistamento é apagado, não escondido). Publicações escondidas pela moderação **não** perdem as fotos (é reversível)                                        |

Uma candidata ainda ligada noutro sítio (ex.: foto do animal usada num alerta resolvido; foto do alerta na
publicação de reencontro) simplesmente não é apagada pela instrução do passo 1.

O pedido continua a devolver o mesmo que hoje (204/200). Se o passo 1 ou 2 lançar, o erro é registado e
engolido: o conteúdo já foi apagado e a limpeza diária volta a apanhar a foto (se a linha ficou).

### 2. Limpeza diária (caminho de recuperação)

- `PhotoCleanupCron` às **04:00 Europe/Lisbon** (`@Cron('0 4 * * *', { name: 'photo-cleanup', timeZone: 'Europe/Lisbon' })`),
  com `CLOCK` injetado e interruptor `PHOTO_CLEANUP_CRON_ENABLED` (env zod, default `true`; `false` em
  `test/e2e-env.ts`; entrada comentada no `.env.example`) — o mesmo padrão de `HealthRemindersCron`.
- Chama `PhotoCleanupService.sweep(now)`: apaga, em lotes (ex.: 500 por iteração até esvaziar), as `Photo` com
  `createdAt < now − 7 dias` e sem nenhuma ligação, de qualquer estado (`READY`, `PENDING`, `FAILED`), pelo
  mesmo `DELETE … NOT EXISTS … RETURNING` e depois os objetos. Devolve contagens para o log
  (`photos`, `objects`, falhas de armazenamento).
- A primeira execução em produção apaga as órfãs já existentes (critério 2 do ticket), sem script à parte.
- **Porquê 7 dias**: a fila offline da app guarda os ids das fotos já enviadas e repete a criação mais tarde;
  um telemóvel que fique sem rede a meio pode demorar dias. 24 h seria curto.
- A margem conta a partir de `Photo.createdAt` (não há "desligada desde"). Uma foto desligada pela limpeza
  síncrona já não existe; as que ficam para a diária são envios nunca usados ou casos em que a síncrona falhou —
  para estas, contar desde a criação é suficiente.

### 3. Fila offline da app (decidido pelo responsável a 2026-11-10: no mesmo PR)

Uma entrada da fila (`found`/`sighting`) que já enviou fotos (`uploadedPhotoIds`) e só volta a tentar a criação
mais de 7 dias depois receberia `PHOTO_NOT_FOUND` (as fotos foram limpas) e ficaria `failed` para sempre.
Em `apps/mobile/src/offline/outbox-runner.ts`: se a criação falhar com `ApiClientError` de código
`PHOTO_NOT_FOUND` e a entrada tinha `uploadedPhotoIds`, limpar os ids (`setUploadedPhotoIds(id, [])`), voltar a
enviar as fotos a partir das cópias locais (`photoUris`, que a fila mantém) e repetir a criação **uma vez** (com a
mesma `Idempotency-Key`). Se voltar a falhar, segue o fluxo normal (`failed`). Testes Jest no
`outbox-runner.test.ts` (reenvio uma vez; segunda falha → `failed`; sem `uploadedPhotoIds` não repete).

## Textos legais e docs

- `apps/web/src/lib/legal/privacy.ts`:
  - `conservacao` (linha "Fotografias: até apagares a conta…") passa a: as fotografias são apagadas quando
    apagas a publicação, o animal ou a conta (ou trocas a fotografia de perfil, ou tiras a foto de um animal); as
    que enviaste e não chegaste a usar, e os originais de envios que não chegaram ao fim, são apagados ao fim de
    7 dias. Uma fotografia que também aparece noutro conteúdo teu (por exemplo, no alerta e na publicação de
    reencontro) só é apagada quando deixar de aparecer em todos.
  - Incluir o logótipo da organização na mesma frase (trocar ou retirar apaga o anterior).
  - Direito ao apagamento (linha "Apagar dados sem apagar a conta…"): retirar o exemplo "as fotografias de
    publicações ou animais que já apagaste (os ficheiros continuam guardados…)"; o registo de encontrado continua.
  - Os testes de `apps/web` que fixem estes textos atualizam-se.
- Inventário (`launch-pack.md` §2): G14 dada como resolvida, com o prazo de 7 dias para fotos não usadas.
- `docs/lancamento.md` §8 item 15: marcado como feito, com referência ao #55.
- PLAN §8: nova decisão (as duas vias, a lista de ligações num só sítio, 7 dias e porquê); PLAN 210 aponta para ela.
- CLAUDE.md (secção API): uma linha sobre o `PhotoCleanupService` (usar sempre `deleteIfUnreferenced` ao
  desligar fotos de conteúdo; nunca `photo.delete` direto) e o cron.
- Data safety (`docs/lancamento.md`): só se o texto lá disser que as fotos ficam até apagar a conta.

## Testes

- **Unitário** (Vitest): o cron (horário, fuso, interruptor, chama `sweep` com o relógio); a lista de ligações
  bate certo com as relações do modelo `Photo`.
- **e2e** (Supertest, MinIO do compose de teste; ver `test/media.e2e-spec.ts` para enviar fotos reais):
  - apagar uma publicação apaga a linha e os objetos (o URL público dá 404/NoSuchKey);
  - publicação de reencontro: apagá-la não apaga as fotos do alerta/animal;
  - apagar um animal apaga as fotos do animal, dos alertas e dos avistamentos (incluindo de outro utilizador);
    uma foto do animal que também está noutra coisa sobrevive;
  - editar o animal sem uma foto apaga essa foto; trocar/retirar o avatar e o logótipo apaga o anterior;
  - moderação que retira um avistamento apaga a foto dele;
  - `sweep`: foto sem ligação com 8 dias é apagada; com 6 dias fica; com ligação e 30 dias fica; `PENDING`
    antigo com objeto no `incoming` é apagado com o objeto;
  - falha do armazenamento (StorageService simulado a lançar) não muda o código de resposta do `DELETE`.
- Acesso alheio: os endpoints não mudam de autorização; os testes 403/404 existentes cobrem-nos.

## Decidido pelo construtor (decisões minhas, para o responsável conferir)

- Nomes (`PhotoCleanupService`, `photo-cleanup.cron.ts`, `PHOTO_CLEANUP_CRON_ENABLED`), tamanho do lote e hora
  (04:00, fora das 09:00 dos lembretes).
- Apagar a linha **antes** dos objetos (atómico com a verificação; uma falha deixa objetos órfãos registados no
  log, como hoje), em vez de objetos primeiro (que arriscaria apagar ficheiros de uma foto ligada entretanto).
- Bloqueio `FOR UPDATE` antes do `DELETE … NOT EXISTS` (ver §1), sem migração para `RESTRICT` (mudaria o
  apagamento em cascata da conta e do `DELETE /photos/:id`).
- Logótipo da organização (troca/retirada e `remove`) e avistamentos apagados pela moderação entram no caminho
  síncrono — o desenho inicial dizia, por engano, que o logótipo já era tratado.
- A síncrona corre em linha depois do commit, não com `afterResponse` (são poucos objetos; mais simples de testar).
- Sem migração de schema (nenhuma coluna nova; a margem usa `createdAt`). Se o construtor achar que um índice
  ajuda o `sweep` (ex.: `Photo.createdAt`), pode acrescentá-lo numa migração.
