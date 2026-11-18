# Boletim de saúde do animal ("Saúde") — especificação

> Item 4 do backlog (`docs/superpowers/plans/2026-10-26-night-backlog.md`). Branch `feat/health-booklet`.
> Fonte de verdade para as decisões desta funcionalidade. Agentes: lê também `CLAUDE.md`, `PLAN.md` §2, §3, §6, §8
> (decisões 53 — limites de push —, 45 — apagar conta — e 142–160, desta especificação) e o módulo `notifications`
> (`NotificationsService`, `PushService`, `push-receipts.cron.ts`).
> Implementação em duas fatias, por esta ordem: **A — API** (+ shared, seed) e **B — Mobile** (§12). Não há fatia web:
> o boletim nunca aparece na web (H2). Test-first em cada tarefa.

**Objetivo**: o dono regista, por animal, vacinas, desparasitações (interna e externa), consultas, medicação e
peso, cada registo com a data em que aconteceu e, opcionalmente, a data do próximo. A app mostra os "Próximos
cuidados" de todos os animais (os em atraso em destaque) e um job diário manda **uma** push por animal por dia nos
dias certos ("Bolinhas: vacina (Raiva) — hoje"). É uma razão para abrir a app fora de uma emergência — e um animal
com as vacinas e a desparasitação em dia é um animal que se encontra e se devolve melhor. Ninguém além do dono vê
nada disto, nunca.

**Fora de âmbito** (H7; não construir; ficam em `MORNING.md` se alguém os pedir): partilhar o boletim com um
veterinário, exportar o boletim em PDF, anexos/fotos do boletim de vacinas, gráficos (de peso ou outros),
co-donos, lembretes por email, hora do lembrete escolhida pelo utilizador, fila offline (`submitOrQueue`) para
registos de saúde (R15), sugestões de calendário vacinal por espécie.

---

## 1. Decisões (fixadas pelo responsável + refinamentos desta especificação)

Fixadas pelo responsável (não mudar):

- **H1** Uma tabela `HealthEntry` (`animalId` com `onDelete: Cascade`; `type` ∈ `VACCINE`, `DEWORMING_INTERNAL`,
  `DEWORMING_EXTERNAL`, `VET_VISIT`, `MEDICATION`, `WEIGHT`; `date` — o dia em que aconteceu, `@db.Date`; `title` —
  nome da vacina, produto, motivo —, obrigatório exceto em `WEIGHT`; `weightKg` `Decimal` só em `WEIGHT`, com
  intervalo validado; `notes` opcional; `nextDueAt` `@db.Date` opcional, nunca em `WEIGHT`; colunas de estado dos
  lembretes; `createdAt`/`updatedAt`). São **datas de calendário**, não instantes: sem deriva de fuso; o "hoje" do
  servidor calcula-se em `Europe/Lisbon`.
- **H2** Só o dono, em todo o lado: rotas `/animals/:id/health` (listar com cursor, criar, `PATCH`, `DELETE`) e
  `GET /me/health/upcoming` (todos os meus animais, próximos por `nextDueAt ASC`). Qualquer outra pessoa recebe
  **404** (não revelar que existe) — e2e de acesso alheio em todas as rotas. Nunca em DTOs públicos, feeds, web,
  página do QR ou cartaz. DTOs explícitos.
- **H3** Lembretes: `@Cron` diário às 09:00 `Europe/Lisbon` (opção `timeZone`) num serviço próprio. No máximo
  **uma** push por animal por dia, agrupando tudo o que vence. Idempotência entre reinícios e várias instâncias
  garantida por restrição na BD — nunca duas vezes para o mesmo registo + marco. Novo `NotificationType`
  `HEALTH_REMINDER` guardado no inbox; a push respeita a preferência do utilizador e `PUSH_ENABLED`; utilizadores
  suspensos ou apagados e animais apagados nunca recebem lembretes. Job testável com relógio injetável; o e2e chama o
  método do serviço com um "hoje" fixo.
- **H4** RGPD: os registos entram no `GET /me/export` (por animal) e são apagados com o animal e com a conta
  (cascata) — e2e para os dois. Dados de saúde de animais não são categoria especial do RGPD, mas tratam-se como
  privados.
- **H5** Mobile: em `app/animals/[id]` (só para o dono) um separador "Saúde"; histórico (mais recente primeiro,
  filtrável por tipo, estados `StateView`); ecrã de adicionar/editar (tipo, data com
  `@react-native-community/datetimepicker`, próxima data, peso em kg com vírgula decimal); apagar com confirmação;
  lista "Próximos cuidados" de todos os animais com os atrasados em destaque. Tocar numa push/linha do inbox
  `HEALTH_REMINDER` abre o separador Saúde do animal. A lista pode mostrar o último peso; sem gráficos.
- **H6** Seed: alguns registos nos animais do seed (um que vence amanhã, um em atraso, um histórico de peso) para o
  emulador mostrar estados reais.
- **H7** Fora de âmbito: ver acima.

Refinamentos desta especificação (registados em PLAN.md §8, decisões 142–160):

- **R1 Nome do módulo: `health-booklet`, não `health`** (142) — `apps/api/src/health` é a sonda `GET /health` e
  `packages/shared/src/api/health.ts` é o seu contrato. Tudo o que é do boletim chama-se `health-booklet` em ficheiros
  (`apps/api/src/health-booklet/`, `packages/shared/src/api/health-booklet.ts`); as rotas HTTP continuam
  `/animals/:id/health` e `/me/health/upcoming` (H2) e o domínio i18n chama-se `health` (não colide com nada).
- **R2 Histórico por `(date DESC, createdAt DESC, id DESC)`, com cursor próprio** (143, 177) — o dono regista muitas vezes coisas
  passadas (as vacinas do ano anterior, copiadas do boletim em papel): por `createdAt` a vacina de 2025 escrita hoje
  ficava no topo, acima da desparasitação de ontem. O histórico é "o que aconteceu, do mais recente para o mais
  antigo", por isso a ordem é a data do acontecimento; dentro do mesmo dia, o escrito por último primeiro
  (`createdAt`, como no "pendente"; o `id` aleatório punha o "Último peso" errado — 177), e o `id` no fim. Exceção à regra
  `(createdAt DESC, id DESC)` como a de `org-cursor.ts` (decisão 71): cursor opaco
  `health-booklet/health-cursor.ts` (base64url de `YYYY-MM-DD|id`; malformado → 400 `INVALID_CURSOR`). Os próximos
  usam `(nextDueAt ASC, id ASC)` com o mesmo codificador.
- **R3 Séries e "pendente", sem coluna de "feito"** (144) — um registo com `nextDueAt` só está **pendente** se for
  o mais recente da sua **série** `(animalId, type, seriesKey)` (por `date DESC, createdAt DESC, id DESC`).
  `seriesKey` é calculada na escrita por `healthSeriesKey(type, title)` (shared, pura): o título normalizado
  (minúsculas, sem acentos, espaços colapsados) em `VACCINE`, `MEDICATION`, `VET_VISIT` e, desde o #47 (decisão
  277), `DEWORMING_EXTERNAL` (há várias vacinas e medicações em paralelo: "Raiva" e "Polivalente" são séries
  diferentes; a coleira da leishmaniose e a pipeta mensal também); **vazia** em `DEWORMING_INTERNAL` (uma só série
  por tipo — trocar de Milbemax para Drontal não deixa o Milbemax "em atraso" para sempre) e em `WEIGHT`. Registar a vacina seguinte da mesma série fecha a anterior sozinho; "Já não é
  preciso" = `PATCH nextDueAt: null`. Na app, "Registar como feito" num próximo abre o formulário já preenchido
  (tipo, título, data de hoje e a próxima data com o mesmo intervalo do registo anterior). Assim não há estado
  "feito" a manter coerente com edições e apagamentos: apagar a vacina nova volta a pôr a antiga pendente, como deve.
- **R4 Regras de validação num só sítio; o tipo não muda** (145) — `healthEntryIssues(entry, todayIso)` (shared,
  pura) devolve `{ field, constraint }[]` e é usada pela API (criar e `PATCH`, sobre o registo **fundido**) e pelo
  formulário da app:
  - `WEIGHT`: `weightKg` obrigatório, 0,05–150 kg, no máximo 2 casas decimais; `title` e `nextDueAt` têm de ser
    nulos.
  - Outros tipos: `title` obrigatório (1–80 depois de `trim`); `weightKg` tem de ser nulo.
  - `date`: `YYYY-MM-DD` válida, ≥ `2000-01-01` e ≤ hoje (Lisboa) **+ 1 dia** (um dono nos Açores ou no estrangeiro
    perto da meia-noite não pode ver "data no futuro" para o próprio dia).
  - `nextDueAt`: opcional, **depois** de `date` e no máximo `date + 10 anos`; pode estar no passado (o dono regista
    uma desparasitação que já devia ter repetido — aparece logo "em atraso").
  - `notes` ≤ 1000.

  `type` só existe na criação: o `UpdateHealthEntryDto` não o tem e, como qualquer propriedade desconhecida, o
  `ValidationPipe` (`whitelist: true`) descarta-o — mudar `WEIGHT` ↔ vacina era um formulário diferente; apaga-se e
  cria-se outro. A BD tem `CHECK`s equivalentes (§2) como rede de segurança.

- **R5 Regra dos lembretes: dois marcos, e só "hoje ou ontem"** (146) — cada registo pendente tem dois marcos:
  **ANTES** = `nextDueAt − 7 dias` e **DIA** = `nextDueAt`. A execução do dia `D` (Lisboa) lembra todos os marcos que
  caíram em `D` ou `D − 1` e ainda não foram enviados para essa `nextDueAt`. Porquê:
  - 7 dias antes dá tempo de marcar o veterinário ou comprar a pipeta; no dia é o "não te esqueças".
  - **Um registo em atraso não volta a ser lembrado** todos os dias: depois do marco DIA (e do dia de recuperação)
    só aparece em "Próximos cuidados", em destaque. Uma push diária por uma coisa que o dono decidiu adiar ensina-o a
    desligar as notificações — e com elas os alertas de animais perdidos.
  - `D − 1` cobre uma execução perdida (deploy ou reinício às 09:00): no dia seguinte o marco ainda sai, com o texto
    certo ("ontem"). Mais para trás não: um lembrete de há uma semana é ruído.
  - Os dois marcos nunca se juntam no mesmo registo (ANTES em `D`/`D−1` implica `nextDueAt` daqui a 6–7 dias).
  - Um registo criado com `nextDueAt` daqui a menos de 6 dias não tem marco ANTES — o dono acabou de pensar nisso;
    tem o marco DIA.
  - Nada para um animal com alerta de desaparecimento `ACTIVE` (175): os marcos desses dias passam; voltam a
    aparecer só em "Próximos cuidados".
  - A push sai no canal Android `health` (importância normal, prioridade `normal`): desligá-lo nas definições do
    telemóvel não cala os alertas de animais perdidos do canal `default` (174).
- **R6 Idempotência: marcas por registo + `HealthReminderLog(animalId, day)` único** (147) — cada registo guarda
  `earlyRemindedFor` e `dueRemindedFor`: a `nextDueAt` para a qual o marco já foi enviado. Mudar a `nextDueAt`
  "rearma" os marcos sem código extra (deixam de ser iguais). Por animal e por dia há uma linha
  `HealthReminderLog` com `@@unique([animalId, day])`. Para cada animal, numa transação:
  releitura do que é devido a esse animal agora (176: entre a primeira leitura e a vez dele o dono pode ter adiado,
  registado como feito ou desligado os lembretes; sem nada → sem linha do dia) → `INSERT … ON CONFLICT DO NOTHING`
  do registo do dia (sem linha → outra instância ou outra execução já tratou este animal hoje: salta) → marcas dos
  registos incluídos (com a data lembrada e só se ainda for a `nextDueAt`) → linha `Notification`. A push sai **depois** do `COMMIT`. Se o processo
  morrer entre o `COMMIT` e a push, a notificação fica no inbox sem push (no máximo uma vez, nunca duas — o mesmo
  "melhor esforço" do resto das pushes). Linhas `HealthReminderLog` com mais de 30 dias são apagadas no fim de cada
  execução.
- **R7 Preferência: `User.healthReminders Boolean @default(true)`** (148) — hoje não há modelo de preferências por
  tipo; a única preferência de notificações é `AlertZone.enabled` (uma coluna booleana da própria funcionalidade).
  Segue-se o mesmo padrão com a coluna mais pequena possível: `healthReminders` no `User`, em `PrivateUserDto`
  (`GET /me`) e em `PATCH /me`. Uma tabela `NotificationPreference(userId, type)` só se justifica quando houver uma
  segunda preferência por tipo (fica em `MORNING.md`). Por omissão **ligada**: quem escreve uma próxima data quer ser
  lembrado. Desligada = **nada** (nem inbox, nem push, nem marcas — voltar a ligar não dispara lembretes antigos para
  além da regra "hoje ou ontem"). `PUSH_ENABLED=false` mantém o comportamento de todos os outros tipos: grava no
  inbox, não chama a Expo. Só utilizadores `ACTIVE`. O interruptor está no ecrã "Próximos cuidados".
- **R8 O texto vem das datas do payload, no momento de mostrar** (149) — o payload guarda os itens com `dueOn`
  (`YYYY-MM-DD`) e o marco, não frases. `healthReminderText(payload, todayIso, t)` (shared, pura) produz o título e
  o corpo: a API usa-a para a push (hoje = Lisboa, `t` sobre o dicionário do idioma do utilizador, como
  `pushCopy`), a app para a linha do inbox (hoje = data local do telemóvel). Assim a linha do inbox vista dois dias
  depois diz "há 2 dias", não "hoje". Rótulos de dia sem plurais (o `interpolate` da API não os conhece): "hoje",
  "amanhã", "ontem", "dia 13/11". No máximo 5 itens no payload (+ `moreCount`); primeiro os do marco DIA.
- **R9 Próximos sem janela de datas; filtro por animal; sem endpoint "resumo"** (150) — `GET /me/health/upcoming`
  devolve todos os pendentes por `(nextDueAt ASC, id ASC)`, paginados; a app agrupa ("Em atraso", "Hoje", "Próximos
  30 dias", "Mais tarde"). Com `?animalId=` (tem de ser meu, senão 404 `ANIMAL_NOT_FOUND`) serve o topo do
  separador Saúde. O último peso vem de `GET /animals/:id/health?type=WEIGHT&limit=2` (último e anterior). Menos um
  endpoint e uma só definição de "pendente".
- **R10 Apagar o animal apaga os seus `HEALTH_REMINDER`** (151) — as linhas do inbox trazem o nome do animal e os
  títulos dos registos; sem o animal ficavam a apontar para um 404. `AnimalsService.remove` apaga-as na mesma
  transação (`DELETE FROM "Notification" WHERE type = 'HEALTH_REMINDER' AND payload->>'animalId' = $id`, o padrão
  do `MESSAGE` no apagar conta). Apagar a conta já apaga o inbox todo (cascata).
- **R11 "Hoje" na app = data local do telemóvel** (152) — o servidor decide lembretes e validação com Lisboa; a app
  só usa o "hoje" para os rótulos ("em atraso", "daqui a 3 dias") e para a data por omissão do formulário, com a data
  local (`localTodayIso(new Date())`, sem `Intl` com `timeZone`, que o Hermes não garante). A diferença só existe
  perto da meia-noite para quem não está em Portugal continental, e a tolerância de +1 dia (R4) absorve-a.
  **Nunca** `new Date('YYYY-MM-DD')` na app (é UTC e recua um dia a oeste de Greenwich): datas de calendário
  andam como strings e convertem-se com `new Date(y, m − 1, d)` só para o seletor.
- **R12 Separador "Perfil | Saúde" no ecrã do animal, no URL** (153) — o ecrã não tem separadores; para o dono, um
  `SegmentedControl` (o componente que já existe, `accessibilityRole="tablist"`) logo depois do bloco do nome (e do
  `MissingBanner`, que fica sempre visível). O separador ativo vive no parâmetro `?tab=health` (`router.setParams`),
  por isso a push abre `/animals/<id>?tab=health` e o "voltar" do formulário regressa ao separador certo. "Perfil"
  mostra o que já existe (números, ficha, perdido, coleira QR, painel do dono, publicações); "Saúde" substitui tudo
  isso pelo boletim. Quem não é dono não vê o controlo, e `?tab=health` num animal alheio é ignorado.
- **R13 Cron desligável e relógio injetado** (154) — `HealthRemindersCron` (`@Cron` às 09:00 com
  `timeZone: 'Europe/Lisbon'`, §5) só chama `runForDay(lisbonTodayIso(clock.now()))` quando `HEALTH_REMINDERS_CRON_ENABLED` é `true` (por omissão `true`; `false` em `test/e2e-env.ts`: uma execução
  real às 09:00 a meio de um `pnpm test:e2e` gastava os marcos dos registos de teste). `CLOCK` (`common/clock.ts`,
  `{ now(): Date }`) é um provider; os unitários usam um relógio fixo e o e2e chama `runForDay('2026-11-06')`
  diretamente. `runForDay` devolve `{ animals, notifications, pushed, skippedLogged }` para os testes e para o log.
- **R14 Pedido de notificações depois do primeiro registo com próxima data** (155) — novo momento
  `healthReminder` em `PUSH_PROMPT_MOMENTS` ("Queres que te lembremos quando chegar a data?"), com o
  `PushPromptHost` de sempre; nunca antes, nunca sem explicação.
- **R15 Fora da fila offline e sem `Idempotency-Key`** (156) — não é um fluxo de emergência: sem rede, o formulário
  mostra o erro "Sem rede" e mantém os valores. Um toque duplo é travado pelo botão em `loading`.
- **R16 Export** (157) — `animals[].healthEntries` (todos os campos de §3 menos as marcas internas, por `date ASC`)
  e `user.healthReminders`. `HealthReminderLog` não entra: é um registo operacional (animal + dia) e o que foi
  enviado já está em `notifications`.
- **R17 Limites** (158) — no máximo 500 registos por animal (422 `HEALTH_ENTRY_LIMIT`; protege o export e a lista);
  `HealthThrottle()` = `perMinute('THROTTLE_HEALTH_LIMIT', 30)` no `POST`, `PATCH` e `DELETE`; 100000 nos e2e.
- **R18 Seed com ids fixos e datas relativas, refrescadas a cada `pnpm seed`** (159) — os registos do seed têm UUIDs
  fixos e são `upsert` por id: cada execução recalcula as datas a partir do "hoje" de Lisboa e limpa as marcas, por
  isso o emulador mostra sempre "amanhã" e "em atraso", mesmo semanas depois.
- **R19 Maestro: `health.yaml` adiciona e apaga** (160) — o fluxo cria uma vacina com próxima data, vê-a nos
  "Próximos cuidados" e apaga-a no fim (confirmação incluída), por isso é repetível sem limpar a BD.

---

## 2. Modelo de dados

```prisma
enum HealthEntryType {
  VACCINE
  DEWORMING_INTERNAL
  DEWORMING_EXTERNAL
  VET_VISIT
  MEDICATION
  WEIGHT
}
// NotificationType += HEALTH_REMINDER

model User {
  // …
  /// Health booklet reminders (push + inbox). Owner preference; default on (R7).
  healthReminders Boolean @default(true)
}

model Animal {
  // …
  healthEntries      HealthEntry[]
  healthReminderLogs HealthReminderLog[]
}

/// One fact of an animal's health booklet. Owner-only everywhere (H2); never in a public DTO.
/// Calendar dates (@db.Date), not instants (H1). CHECKs in the migration SQL mirror healthEntryIssues.
model HealthEntry {
  id               String          @id @default(uuid()) @db.Uuid
  animalId         String          @db.Uuid
  animal           Animal          @relation(fields: [animalId], references: [id], onDelete: Cascade)
  type             HealthEntryType
  /// The day it happened.
  date             DateTime        @db.Date
  /// Vaccine, product, reason or medicine. NULL only for WEIGHT.
  title            String?
  /// healthSeriesKey(type, title): normalised title, '' for deworming and WEIGHT (R3).
  seriesKey        String          @default("")
  /// WEIGHT only, 0.05–150.
  weightKg         Decimal?        @db.Decimal(5, 2)
  notes            String?
  /// Next one due. Never for WEIGHT; after `date`.
  nextDueAt        DateTime?       @db.Date
  /// The nextDueAt the D−7 / D reminder was sent for (R6). Changing nextDueAt re-arms them.
  earlyRemindedFor DateTime?       @db.Date
  dueRemindedFor   DateTime?       @db.Date
  createdAt        DateTime        @default(now())
  updatedAt        DateTime        @updatedAt

  @@index([animalId, date(sort: Desc), id(sort: Desc)])
  @@index([animalId, type, seriesKey])
  @@index([nextDueAt])
}

/// One reminder push per animal per day (H3, R6): inserted before the notification, in the same transaction.
model HealthReminderLog {
  id             String   @id @default(uuid()) @db.Uuid
  animalId       String   @db.Uuid
  animal         Animal   @relation(fields: [animalId], references: [id], onDelete: Cascade)
  /// Lisbon calendar day of the run.
  day            DateTime @db.Date
  notificationId String?  @db.Uuid
  createdAt      DateTime @default(now())

  @@unique([animalId, day])
  @@index([day])
}
```

Notas da migração (`pnpm exec prisma migrate dev --name health_booklet --create-only`):

- Acrescentar à mão:
  ```sql
  ALTER TABLE "HealthEntry" ADD CONSTRAINT "HealthEntry_type_fields" CHECK (
    (type = 'WEIGHT' AND "weightKg" IS NOT NULL AND title IS NULL AND "nextDueAt" IS NULL)
    OR (type <> 'WEIGHT' AND "weightKg" IS NULL AND title IS NOT NULL));
  ALTER TABLE "HealthEntry" ADD CONSTRAINT "HealthEntry_next_after_date"
    CHECK ("nextDueAt" IS NULL OR "nextDueAt" > date);
  ```
- `ALTER TYPE "NotificationType" ADD VALUE 'HEALTH_REMINDER'` fica na mesma migração (não é usado nela).
- **Rever o SQL**: apagar qualquer `DROP INDEX` dos índices GiST escritos à mão e do índice único parcial
  `LostAlert_one_active_per_animal`.
- Correr `scripts/check-migration-drift.sh` (Postgres de teste na 5433). O Prisma não modela `CHECK`s; se o diff os
  listar (`DROP CONSTRAINT`/`ADD CONSTRAINT`), acrescentá-los a `KNOWN_DRIFT` e ao comentário do script.
- Datas: a API recebe e devolve `YYYY-MM-DD`; converte com `isoDateToDb(s)` (`new Date(`${s}T00:00:00.000Z`)`) e
  `dbDateToIso(d)` (`d.toISOString().slice(0, 10)`) em `common/calendar.ts` — o Prisma lê `@db.Date` como meia-noite
  UTC, por isso não há fuso envolvido. `weightKg` sai com `Number(d.toFixed(2))`.
- PLAN.md §3: nova secção **Saúde** com `HealthEntry` e `HealthReminderLog`; `healthReminders` no `User`.

---

## 3. Contratos partilhados (`packages/shared`)

- `enums.ts`: `HEALTH_ENTRY_TYPES` (os seis de H1); `NOTIFICATION_TYPES` += `'HEALTH_REMINDER'` com o payload
  documentado no comentário:
  `{ animalId, animalName, items: [{ entryId, type, title, dueOn, milestone }], moreCount }` (`milestone` é
  `EARLY` ou `DUE`).
- `api/health-booklet.ts` (novo):
  - Constantes: `HEALTH_WEIGHT_KG = { min: 0.05, max: 150 }`, `HEALTH_TITLE_MAX = 80`, `HEALTH_NOTES_MAX = 1000`,
    `HEALTH_MIN_DATE = '2000-01-01'`, `HEALTH_NEXT_DUE_MAX_YEARS = 10`, `HEALTH_MAX_ENTRIES_PER_ANIMAL = 500`,
    `HEALTH_EARLY_REMINDER_DAYS = 7`, `HEALTH_REMINDER_CATCHUP_DAYS = 1`, `HEALTH_REMINDER_MAX_ITEMS = 5`,
    `HEALTH_SOON_DAYS = 30` (grupo "Próximos 30 dias" na app), `HEALTH_SERIES_BY_TYPE_ONLY`
    (`DEWORMING_INTERNAL`, `WEIGHT`; `DEWORMING_EXTERNAL` saiu no #47).
  - `isoDateSchema` (`z.iso.date()`), `createHealthEntryBodySchema` (`type`, `date`, `title?`, `weightKg?`,
    `notes?`, `nextDueAt?`), `updateHealthEntryBodySchema` (o mesmo sem `type`, tudo opcional, `null` permitido nos
    opcionais).
  - `healthEntrySchema` — `id`, `animalId`, `type`, `date`, `title` (nulo só em `WEIGHT`), `weightKg` (número ou
    nulo), `notes`, `nextDueAt`, `pending: boolean` (R3), `createdAt`, `updatedAt`. **Sem** `seriesKey` nem marcas
    de lembrete (detalhe interno).
  - `healthEntryPageSchema = cursorPageSchema(healthEntrySchema)`.
  - `upcomingHealthItemSchema` = `healthEntrySchema` + `animal: { id, name, species, photo (nulo) }`, e
    `upcomingHealthPageSchema`.
  - `healthReminderPayloadSchema` (o payload acima; o mobile valida antes de mostrar).
  - `HEALTH_ERROR_CODES = { HEALTH_ENTRY_NOT_FOUND, HEALTH_ENTRY_LIMIT }`.
- `api/health-booklet-rules.ts` (novo, **puro**, um só teste):
  - Calendário: `addDaysIso(iso, n)`, `daysBetweenIso(a, b)`, `lisbonTodayIso(now)` (só API e seed:
    `Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' })`), `localTodayIso(now)` (app, componentes locais).
  - `healthSeriesKey(type, title)` (R3).
  - `healthEntryIssues(entry, todayIso)` (R4) → `{ field, constraint }[]`; `constraint` são códigos estáveis
    (`required`, `mustBeEmpty`, `range`, `decimals`, `afterDate`, `notFuture`, `tooFar`, `maxLength`) que a app mapeia
    para `health.form.errors.*`.
  - `reminderMilestones(nextDueAt, todayIso)` → `('EARLY' | 'DUE')[]` (R5, para os unitários e para a documentação;
    o SQL do repositório aplica a mesma regra e um teste compara os dois).
  - `dueStatus(nextDueAt, todayIso)` → `'OVERDUE' | 'TODAY' | 'SOON' | 'LATER'`.
  - `relativeDayLabel(dueOn, todayIso)` → `{ key: 'today' | 'tomorrow' | 'yesterday' | 'onDate', date: 'dd/MM' }`.
  - `healthReminderText(payload, todayIso, t)` → `{ title, body }` (R8); `joinHumanList(parts, andWord)` ("a, b e c").
  - `parseWeightInput('12,4')` → `12.4 | null` (vírgula ou ponto, ≤ 2 casas).
- `api/users.ts`: `privateUserSchema` += `healthReminders: z.boolean()`; `updateMeBodySchema` +=
  `healthReminders: z.boolean().optional()`.
- Erros: validação → 422 `VALIDATION_ERROR` com `details: [{ field, constraints }]` (o mesmo formato do
  `ValidationPipe`); animal alheio → 404 `ANIMAL_NOT_FOUND`; registo alheio ou de outro animal → 404
  `HEALTH_ENTRY_NOT_FOUND`; cursor → 400 `INVALID_CURSOR`; limite → 422 `HEALTH_ENTRY_LIMIT`; 429.

---

## 4. Endpoints (prefixo `/v1`; módulo Nest `health-booklet`; controllers finos)

| Método e caminho                                   | Auth, limite             | Pedido → resposta                                                                           | Erros                                                   |
| -------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `GET /animals/:id/health?type=&type=&cursor&limit` | sessão                   | → `HealthEntryPageDto` (`date DESC, createdAt DESC, id DESC`); `type` repetível             | 404 `ANIMAL_NOT_FOUND`, 400 `INVALID_CURSOR`, 422       |
| `POST /animals/:id/health`                         | sessão, `HealthThrottle` | `CreateHealthEntryDto` → 201 `HealthEntryDto`                                               | 404, 422 `VALIDATION_ERROR` / `HEALTH_ENTRY_LIMIT`, 429 |
| `GET /animals/:id/health/:entryId`                 | sessão                   | → `HealthEntryDto`                                                                          | 404 `ANIMAL_NOT_FOUND` / `HEALTH_ENTRY_NOT_FOUND`       |
| `PATCH /animals/:id/health/:entryId`               | sessão, `HealthThrottle` | `UpdateHealthEntryDto` → `HealthEntryDto` (valida o registo fundido; recalcula `seriesKey`) | 404, 422, 429                                           |
| `DELETE /animals/:id/health/:entryId`              | sessão, `HealthThrottle` | → 204                                                                                       | 404, 429                                                |
| `GET /me/health/upcoming?animalId&cursor&limit`    | sessão                   | → `UpcomingHealthPageDto` (pendentes, `nextDueAt ASC, id ASC`)                              | 404 `ANIMAL_NOT_FOUND` (animal alheio), 400, 422        |
| `PATCH /me`                                        | sessão                   | `+ healthReminders?: boolean` → `PrivateUserDto` (com `healthReminders`)                    | 422                                                     |

Implementação (`apps/api/src/health-booklet/`):

- `health-booklet.module.ts` — importa `AnimalsModule` (usa `AnimalsService.findOwnedOrThrow` para o 404 de dono,
  como o `qr`); providers: serviço, repositório, `HealthRemindersService`, `HealthRemindersCron`, `CLOCK`.
- `health-booklet.controller.ts` (`@Controller('animals/:id/health')`) e `my-health.controller.ts`
  (`@Controller('me/health')`), `@ApiTags('health')`, `@ApiBearerAuth()`.
- `health-booklet.service.ts`:
  - Cada método começa por `animals.findOwnedOrThrow(animalId, userId)` (404 a quem não é dono; id malformado
    também 404). O registo procura-se com `{ id: entryId, animalId }` (um id de outro animal do mesmo dono é 404
    `HEALTH_ENTRY_NOT_FOUND`; um id malformado também).
  - `create`: `healthEntryIssues` com `lisbonTodayIso(clock.now())` → 422; conta os registos do animal (≥ 500 →
    `HEALTH_ENTRY_LIMIT`); grava com `seriesKey`. `update`: funde, valida, regrava `seriesKey` se o `title` mudou.
  - `pending`: calculado pelo repositório para os ids da página (R3).
- `health-booklet.repository.ts` — todo o SQL próprio, parametrizado (`Prisma.sql`, nunca `$queryRawUnsafe`):
  - `latestInSeries` (CTE comum): `DISTINCT ON ("animalId", type, "seriesKey")` com
    `ORDER BY "animalId", type, "seriesKey", date DESC, "createdAt" DESC, id DESC`.
  - `pendingIds(animalId, ids)` para as páginas do histórico.
  - `upcoming({ ownerId, animalId?, cursor, take })`: pendentes = mais recentes da série com `nextDueAt IS NOT NULL`,
    só animais do dono, keyset `("nextDueAt", id) > ($d, $id)`, `ORDER BY "nextDueAt" ASC, id ASC`, `LIMIT take`.
  - `dueForReminders(todayIso)` (§5).
- `health-cursor.ts` (+ spec), `dto/health-booklet.dto.ts` (DTOs de entrada com class-validator — formatos e
  tamanhos; as regras por tipo vêm de `healthEntryIssues` no serviço — e DTOs de saída explícitos),
  `health-entry.mapper.ts` (`toHealthEntryDto(row, pending)`; nunca devolve a linha Prisma).
- `users`: `healthReminders` em `UpdateMeDto`, `PrivateUserDto`, `toPrivateDto` e no export (§6).
- `animals.service.ts` `remove`: apaga os `HEALTH_REMINDER` do animal na mesma transação (R10).
- PLAN.md §6: nova linha **Saúde** com estas rotas e `PATCH /me` com `healthReminders`.

---

## 5. Lembretes (`health-booklet/health-reminders.service.ts`, `health-reminders.cron.ts`)

`runForDay(todayIso)`:

1. `repository.dueForReminders(todayIso)` — um `$queryRaw`:

   ```sql
   WITH latest AS (<latestInSeries>),
   due AS (
     SELECT e.id, e."animalId", e.type, e.title, e."nextDueAt",
            CASE WHEN e."nextDueAt" BETWEEN $today - 1 AND $today
                      AND e."dueRemindedFor" IS DISTINCT FROM e."nextDueAt" THEN 'DUE'
                 WHEN e."nextDueAt" - 7 BETWEEN $today - 1 AND $today
                      AND e."earlyRemindedFor" IS DISTINCT FROM e."nextDueAt" THEN 'EARLY' END AS milestone
     FROM "HealthEntry" e
     JOIN latest l ON l.id = e.id
     JOIN "Animal" a ON a.id = e."animalId"
     JOIN "User" u ON u.id = a."ownerId"
     WHERE e."nextDueAt" IS NOT NULL
       AND u.status = 'ACTIVE' AND u."healthReminders" = true
   )
   SELECT due.*, a.name AS "animalName", a."ownerId" FROM due JOIN "Animal" a ON a.id = due."animalId"
   WHERE milestone IS NOT NULL
   ORDER BY due."animalId", (milestone = 'DUE') DESC, due."nextDueAt" ASC, due.id ASC
   ```

   (`$today` é um parâmetro `::date`; `7` e `1` vêm das constantes partilhadas, por `Prisma.sql`.)

2. Agrupa por animal. Para cada animal, `prisma.$transaction`:
   - `INSERT … ON CONFLICT ("animalId", "day") DO NOTHING RETURNING id` em `HealthReminderLog` → sem linha: `skippedLogged++`, salta o animal (outra instância/execução já o tratou hoje — R6).
   - `UPDATE "HealthEntry"` das marcas (`dueRemindedFor`/`earlyRemindedFor` = `nextDueAt`) para **todos** os itens do
     grupo (também os que ficam fora dos 5 do payload).
   - `NotificationsService.store(tx, ownerId, 'HEALTH_REMINDER', payload)` (novo; devolve a linha) e
     `UPDATE "HealthReminderLog" SET "notificationId"`.
3. Depois de cada `COMMIT`, `NotificationsService.pushStored([row])` (novo, público; é o `deliver` de hoje, que já
   respeita `PUSH_ENABLED` e o idioma). O texto da push vem de `pushCopy` → ramo `HEALTH_REMINDER` →
   `healthReminderText(payload, todayIso, t)` (R8).
4. No fim, `DELETE FROM "HealthReminderLog" WHERE day < $today - 30`. Log
   `health reminders <day>: <n> animals, <m> pushed, <k> already done`; erros por animal são registados e não
   param os outros animais.

O limite diário de proximidade (`PROXIMITY_PUSH_DAILY_MAX`, decisão 53) **não** se aplica nem é afetado:
`HEALTH_REMINDER` não está em `PROXIMITY_TYPES`, e o limite próprio é "um por animal por dia".

`HealthRemindersCron`:

```ts
@Cron('0 9 * * *', { name: 'health-reminders', timeZone: 'Europe/Lisbon' })
async run() { if (this.enabled) await this.reminders.runForDay(lisbonTodayIso(this.clock.now())); }
```

`config/env.ts` + `.env.example`: `HEALTH_REMINDERS_CRON_ENABLED` (boolean, por omissão `true`; `false` em
`test/e2e-env.ts`), `THROTTLE_HEALTH_LIMIT`.

---

## 6. Privacidade e RGPD

- **Só o dono** (H2): todas as rotas passam por `findOwnedOrThrow`; não há rota de admin, os admins não têm exceção
  e nenhum `ReportTargetType` aponta para registos de saúde. Nada do boletim entra em `PublicAnimalDto`,
  `OwnerAnimalDto` (o boletim tem as suas rotas), feeds, mapa, `/public/*`, página do QR, cartaz ou páginas web.
  `seriesKey` e marcas de lembrete nunca saem da API.
- **Push e inbox**: o texto do lembrete (nome do animal + títulos) só vai para os dispositivos do próprio dono —
  como hoje o nome do animal em `QR_SCAN`. O ecrã de bloqueio pode mostrá-lo; é dado do próprio.
- **Export** (`UsersService.exportData`, R16): `include` de `animals` += `healthEntries` (por `date ASC`, `id ASC`);
  cada animal ganha `healthEntries: [{ id, type, date, title, weightKg, notes, nextDueAt, createdAt, updatedAt }]`;
  `user.healthReminders`. As notificações `HEALTH_REMINDER` já saem em `notifications`.
- **Apagar**: com o animal (cascata `HealthEntry` e `HealthReminderLog` + R10 para o inbox) e com a conta (cascata
  `User → Animal → HealthEntry/HealthReminderLog`, `Notification`). Nada fica anonimizado — não há dados de
  terceiros no boletim.
- **Suspensão**: um utilizador `SUSPENDED` não recebe lembretes (R7); os registos ficam para quando voltar a
  `ACTIVE`.
- PLAN.md §2: linha nova na tabela — "Boletim de saúde | por animal, datas de calendário | nunca (só o dono, export
  incluído; apagado com o animal e a conta)".

---

## 7. Mobile (`apps/mobile`; TanStack Query; `MIN_TOUCH`; `accessibilityLabel`; textos do i18n)

Dados:

- `src/api/health.ts` (via `apiFetch`) e `src/features/health/queries.ts`:
  - `useHealthEntries(animalId, types)` — `useInfiniteQuery`, chave `['health', animalId, 'list', types]`.
  - `useHealthEntry(animalId, entryId)` — semeado a partir das páginas em cache (`initialData`), senão pede.
  - `useUpcomingHealth(animalId?)` — `useInfiniteQuery`, chave `['health', 'upcoming', animalId ?? 'all']`.
  - `useLatestWeights(animalId)` — `?type=WEIGHT&limit=2`, chave `['health', animalId, 'weights']`.
  - `useCreateHealthEntry`, `useUpdateHealthEntry`, `useDeleteHealthEntry` — invalidam `['health']` inteiro (o
    pendente de outros registos da série muda). `useSetHealthReminders` (`PATCH /me`) atualiza o `useMe`.
  - Apagar um animal invalida `['health']`; terminar sessão já limpa o cache.
- `src/features/health/form-mapping.ts` (puro): valores do formulário ↔ corpo (`weightKg` com `parseWeightInput`,
  `title` sem espaços, campos de `WEIGHT` limpos), erros de `healthEntryIssues` → chaves i18n, predefinições da
  próxima data (`+1 mês`, `+3 meses`, `+1 ano`, a partir da `date` do formulário) e `prefillFromEntry(entry, today)`
  para "Registar como feito" (R3: tipo, título, data = hoje, próxima = hoje + intervalo do registo anterior).

Componentes e ecrãs:

- `src/components/ui/DateField.tsx` (novo): rótulo, valor `YYYY-MM-DD` formatado com
  `Intl.DateTimeFormat(locale, { dateStyle: 'medium' })` sobre `new Date(y, m − 1, d)` (R11), botão ≥ `MIN_TOUCH` que abre o
  `DateTimePicker` `mode="date"` (diálogo no Android, `inline` no iOS, padrão do `DateTimeField`), `minimumDate`/
  `maximumDate`, opcional com "Sem data" quando `clearable`.
- `app/animals/[id]/index.tsx` (R12): para o dono, `SegmentedControl` `testID="animal-tab"` com `Perfil`/`Saúde`
  (`animal-tab-profile`, `animal-tab-health`) depois do bloco do nome; `tab` lido de `useLocalSearchParams`, trocado
  com `router.setParams({ tab })`. Com `health`, o resto do ecrã é `<HealthTab animal={…} />`.
- `src/features/health/HealthTab.tsx` (`testID="health-tab"`):
  1. **Próximos** deste animal (`useUpcomingHealth(animal.id)`): até 5 linhas `UpcomingRow`; vazio → linha curta
     "Sem cuidados marcados" (não um `StateView` de ecrã inteiro — está dentro do separador, decisão 130).
  2. **Peso**: "12,4 kg · 3 out. 2026" e "Anterior: 12,1 kg" (se houver dois); sem peso → nada.
  3. Botão **"Adicionar registo"** (`health-add`) → `/animals/[id]/health/new`, e logo abaixo a linha
     "Lembretes: ligados/desligados · Gerir" → `/health/upcoming` (onde está o interruptor, R7); ligados mas sem
     permissão de notificações no telemóvel → "Lembretes: só na app (notificações desligadas no telemóvel)" (179).
  4. Filtro por tipo com `Chip`s: Tudo · Vacinas · Desparasitação (interna + externa) · Consultas · Medicação · Peso
     (`health-filter-<key>`).
  5. **Histórico** (`useHealthEntries`): `StateView` a carregar / erro com "Tentar outra vez" / vazio ("Ainda sem
     registos" + porquê: "Regista vacinas, desparasitações e consultas e lembramos-te do próximo."; com um filtro
     que não seja "Tudo", só a linha "Sem registos deste tipo."), linhas `HealthEntryRow` (ícone decorativo, título
     ou peso, data, "Próximo: …" quando `pending`; em atraso o rótulo acessível também diz "Em atraso há N dias"),
     "Carregar mais" quando há `nextCursor`. Tocar numa linha abre a edição.
  6. Nos "Próximos" do separador: no máximo 5 e, se houver mais, "Ver todos os próximos cuidados" →
     `/health/upcoming` (`health-upcoming-all`).
  7. Aberto com `?tab=health` (push, cartão do Perfil), o ecrã desce até às abas e mantém-nas no topo enquanto o
     conteúdo carrega, até o dono mexer na lista ou mudar de aba (178).
- `src/features/health/UpcomingRow.tsx`: nome do animal (só na lista de todos), ícone, título, rótulo relativo
  ("Em atraso há 3 dias", "Hoje", "Amanhã", "Daqui a 5 dias", data) — `OVERDUE` com contorno e texto `danger` **e** a
  palavra "Em atraso" (nunca só cor); `TODAY` com destaque `primary`. Ação "Registar como feito"
  (`health-done-<id>`) → formulário com `?from=<entryId>`. Rótulo acessível com tudo numa frase.
- `app/animals/[id]/health/new.tsx` e `app/animals/[id]/health/[entryId].tsx` → `HealthEntryForm`
  (`FormScreen`):
  - Tipo (`health-type-<TYPE>`, `Chip`s; só na criação — na edição mostra-se como texto, R4).
  - Data (`DateField`, por omissão hoje, máximo hoje).
  - Título com o rótulo do tipo ("Vacina", "Produto", "Motivo da consulta", "Medicamento"), escondido em `WEIGHT`.
  - Peso (`health-weight`, `keyboardType="decimal-pad"`, sufixo "kg", aceita "4,35"), só em `WEIGHT`.
  - Novo registo de vacina, consulta ou medicação: "Já marcado para este animal" com os títulos pendentes desse tipo
    como `Chip`s (um toque copia o nome exato e fecha essa série; 180).
  - Próxima data (`health-next-due`, escondida em `WEIGHT`): `Chip`s "+1 mês" / "+3 meses" / "+1 ano" /
    "Outra data" / "Sem data" — contados a partir da Data do registo; a dica diz "Próximo: dd/MM/aaaa" ou, se essa
    data já passou, "Próximo: dd/MM/aaaa — já passou" (180).
  - Notas (`TextArea`).
  - Erros por campo vindos de `healthEntryIssues` (local) e do 422 da API (mesmo formato).
  - "Guardar" (`health-save`, `loading` durante o pedido); sem rede → `Notice` "Sem rede" e mantém os valores (R15).
  - Na edição: "Já não é preciso" (limpa a próxima data, só quando há uma) e **"Apagar registo"** (`health-delete`,
    vermelho, afastado) com o cartão de confirmação inline (padrão do `OwnerPanel`), `health-delete-confirm`.
  - Depois de criar o primeiro registo com próxima data: momento `healthReminder` do `PushPromptHost` (R14).
  - 404 (registo apagado noutro telemóvel) → `StateView` "Este registo já não existe".
- `app/health/upcoming.tsx` ("Próximos cuidados", `testID="health-upcoming"`): interruptor `Toggle` "Lembretes de
  saúde" (`health-reminders-toggle`, com a linha "Por volta das 9h, uma semana antes e no próprio dia."; ligados e sem
  permissão de notificações → aviso e "Ativar notificações"/"Abrir definições", 179), depois a lista de todos
  os animais agrupada em "Em atraso", "Hoje", "Próximos 30 dias", "Mais tarde", com `StateView` a carregar / erro /
  vazio ("Nada marcado. Quando registares uma vacina ou desparasitação com próxima data, aparece aqui.").
- `app/(tabs)/profile.tsx`: `UpcomingCareCard` (`src/features/health/UpcomingCareCard.tsx`, `testID="profile-upcoming-care"`)
  depois de "Os meus animais" — até 3 itens `OVERDUE`/`TODAY`/`SOON` e "Ver todos" → `/health/upcoming`; sem itens
  nesses grupos o cartão não aparece (a lista completa continua acessível pelo separador Saúde e pela linha
  "Próximos cuidados" das ações do Perfil, sempre visível — 179).
- Notificações:
  - `routeForNotification`: `HEALTH_REMINDER` → `/animals/${animalId}?tab=health` (sem `animalId` → `null`).
  - `notification-text.ts`: ramo `HEALTH_REMINDER` com `healthReminderText(payload, localTodayIso(now), t)` (título
    - corpo numa linha); payload inválido → texto genérico `notifications.types.HEALTH_REMINDER`.
  - `NotificationRow.tsx`: ícone `medkit-outline`.
  - `push-prompt.ts`: `PUSH_PROMPT_MOMENTS` += `healthReminder`.
- Cores só dos tokens de `src/theme`; nenhum token novo.

---

## 8. i18n (`packages/shared/src/i18n/{pt-PT,en}/health.ts`, novo domínio `health`; paridade testada)

- `health.tab` ("Saúde"), `health.profileTab` ("Perfil"), `health.tabsLabel` ("Secções do perfil de {{name}}").
- `health.type.{VACCINE,DEWORMING_INTERNAL,DEWORMING_EXTERNAL,VET_VISIT,MEDICATION,WEIGHT}` ("Vacina",
  "Desparasitação interna", "Desparasitação externa", "Consulta", "Medicação", "Peso").
- `health.filter.{all,vaccines,deworming,visits,medication,weight}`.
- `health.titleLabel.{VACCINE,DEWORMING_INTERNAL,DEWORMING_EXTERNAL,VET_VISIT,MEDICATION}` ("Vacina", "Produto",
  "Produto", "Motivo da consulta", "Medicamento") e `health.titlePlaceholder.*` ("Ex.: Raiva", "Ex.: Milbemax", …).
- `health.itemLabel.*` para o texto dos lembretes ("vacina ({{title}})", "desparasitação interna ({{title}})",
  "desparasitação externa ({{title}})", "consulta ({{title}})", "medicação ({{title}})").
- `health.day.{today,tomorrow,yesterday,onDate}` ("hoje", "amanhã", "ontem", "dia {{date}}"),
  `health.due.{overdue_one,overdue_other,today,tomorrow,inDays_one,inDays_other}` ("Em atraso há {{count}} dia(s)",
  "Hoje", "Amanhã", "Daqui a {{count}} dia(s)"), `health.group.{overdue,today,soon,later}`.
- `health.reminder.{title,bodyDue,bodySoon,more,and}` ("{{animalName}}: cuidados de saúde", "{{list}} — {{day}}",
  …, "e mais {{count}}", "e").
- `health.list.*`, `health.weight.*` ("{{kg}} kg", "Anterior: {{kg}} kg"), `health.form.*` (rótulos, `nextDue.*`,
  `save`, `delete`, `deleteConfirmTitle`, `deleteConfirmBody`, `notNeeded`, `offline`, `saveError`,
  `errors.{required,mustBeEmpty,range,decimals,afterDate,notFuture,tooFar,maxLength}`), `health.upcoming.*`
  (título, vazio, erro, `remindersToggle`, `remindersHint`, `markDone`, `seeAll`), `health.notFound`.
- `notifications.types.HEALTH_REMINDER` ("Lembrete de saúde de {{animalName}}") e
  `notifications.pushTitle.HEALTH_REMINDER` (só para o fallback), `notifications.prompt.healthReminder`.
- `errors.HEALTH_ENTRY_NOT_FOUND`, `errors.HEALTH_ENTRY_LIMIT` ("Este animal já tem 500 registos.").
- Rótulos de acessibilidade com o nome ("Apagar o registo {{title}}", "Registar {{title}} como feito").

---

## 9. Seed (`apps/api/prisma/data/seed-health.ts`; `seedHealth()` depois de `seedQr()`)

Datas relativas a `lisbonTodayIso(new Date())` = `T`; ids fixos `00000000-0000-4000-8000-0000000004xx`; `upsert` por
id que reescreve datas e limpa marcas (R18).

| Animal (dono)  | Tipo                 | Título                 | `date`                   | `nextDueAt` | Estado mostrado                 |
| -------------- | -------------------- | ---------------------- | ------------------------ | ----------- | ------------------------------- |
| Bolinhas (Ana) | `VACCINE`            | Raiva                  | T − 2 a                  | T − 1 a + 1 | fechado (série seguinte abaixo) |
| Bolinhas       | `VACCINE`            | Raiva                  | T − 364                  | T + 1       | **amanhã**                      |
| Bolinhas       | `DEWORMING_INTERNAL` | Milbemax               | T − 100                  | T − 10      | **em atraso há 10 dias**        |
| Bolinhas       | `VACCINE`            | Polivalente (DHPPi)    | T − 150                  | T + 215     | mais tarde                      |
| Bolinhas       | `VET_VISIT`          | Revisão anual          | T − 150                  | —           | só histórico                    |
| Bolinhas       | `WEIGHT`             | —                      | T − 180 / T − 90 / T − 7 | —           | 11,8 → 12,1 → **12,4 kg**       |
| Mia (Ana)      | `DEWORMING_EXTERNAL` | Pipeta antiparasitária | T − 25                   | T + 5       | próximos 30 dias                |
| Thor (Rui)     | `MEDICATION`         | Anti-inflamatório      | T − 3                    | T + 4       | prova de que Ana não o vê       |

- Linha no `CLAUDE.md` (contas de seed): "Bolinhas e Mia (Ana) têm boletim de saúde: um em atraso, um amanhã,
  histórico de peso; `pnpm seed` refresca as datas."

---

## 10. Testes (test-first)

**Unitários (Vitest, shared)** — `health-booklet-rules.test.ts`:

- `healthSeriesKey`: acentos, maiúsculas e espaços; vazia em desparasitação e peso.
- `healthEntryIssues`: cada regra de R4 por tipo (peso sem valor, peso 0,04 / 150,01 / 3 casas, título em peso,
  próxima data em peso, título em falta, `weightKg` numa vacina, data < 2000, data hoje + 2, `nextDueAt` = `date`,
  `nextDueAt` > 10 anos, notas > 1000); válidos de todos os tipos.
- `reminderMilestones` e `dueStatus`: D−8 nada, D−7 e D−6 `EARLY`, D−5…D−1 nada, D e D+1 `DUE`, D+2 nada; mudança de
  ano e 29/02.
- `lisbonTodayIso`: 2026-03-29 00:30 UTC (mudança de hora), 2026-10-24 23:30 UTC (= 25/10 em Lisboa no verão), 31/12
  23:59 UTC; `localTodayIso`; `addDaysIso`/`daysBetweenIso`.
- `healthReminderText`: um item hoje; DUE + EARLY agrupados com "e"; ontem (recuperação); `moreCount`; pt-PT e en.
- `parseWeightInput`: "12,4", "12.40", "0,05", "1.234,5" (nulo), "abc", "12,345".
- Paridade i18n (o teste existente).

**Unitários (Vitest, API)**:

- `health-cursor.spec.ts` (ida e volta, malformado → 400).
- `health-reminders.service.spec.ts` com repositório e `NotificationsService` falsos: agrupa por animal; DUE antes de
  EARLY no payload; corta em 5 com `moreCount`; um animal cujo `INSERT` do registo não devolve linha é saltado sem
  marcas nem notificação; um erro num animal não pára os outros.
- `health-reminders.cron.spec.ts`: metadados do `@Cron` (`0 9 * * *`, `timeZone: 'Europe/Lisbon'`); com o relógio
  fixo em `2026-10-24T23:30:00Z` chama `runForDay('2026-10-25')`; com `HEALTH_REMINDERS_CRON_ENABLED=false` não chama.
- `notification-copy.spec.ts`: ramo `HEALTH_REMINDER` em pt-PT e en.
- `HealthThrottle` lido do ambiente.

**API e2e** — `test/health-booklet.e2e-spec.ts`:

1. CRUD de cada tipo; resposta só com os campos do DTO (sem `seriesKey`, marcas, `ownerId`).
2. Validação por tipo (422 `VALIDATION_ERROR` com `details[].field`): os casos de R4, também num `PATCH` que só
   torna o registo fundido inválido (ex.: `nextDueAt` antes da `date` existente); `type` num `PATCH` é ignorado.
3. Ordem e cursor: registos com datas fora de ordem de criação saem por `date DESC, createdAt DESC`; `limit=2` até
   ao fim sem repetições; filtro `type` repetido; cursor malformado → 400; vários pesos no mesmo dia → o último
   escrito primeiro, também entre páginas.
4. Pendente (R3): segunda "Raiva" fecha a primeira; "raiva " com outro espaçamento/acento também; "Polivalente"
   não; nova desparasitação interna com outro produto fecha a anterior, a externa não; apagar a nova reabre a antiga;
   `PATCH nextDueAt: null` tira-a dos próximos.
5. Próximos: só pendentes, `nextDueAt ASC, id ASC`, de todos os meus animais; `?animalId=` filtra; `animal` com
   nome e foto; cursor.
6. **Acesso alheio** em **todas** as rotas: outro utilizador → 404 `ANIMAL_NOT_FOUND` no `GET`/`POST` da lista,
   404 no `GET`/`PATCH`/`DELETE` do registo (e o registo não muda), `?animalId=` alheio → 404; anónimo → 401; id de
   registo de outro animal do mesmo dono → 404 `HEALTH_ENTRY_NOT_FOUND`; ids malformados → 404.
7. Limite de 500 (inserção direta de 500 linhas pelo Prisma) → 422 `HEALTH_ENTRY_LIMIT`.
8. Cascatas: `DELETE /animals/:id` apaga registos, `HealthReminderLog` e os `HEALTH_REMINDER` do inbox (R10), sem
   tocar nos de outro animal; `DELETE /me` apaga tudo.

`test/health-reminders.e2e-spec.ts` (padrão do `push-delivery.e2e-spec.ts`: `PUSH_ENABLED=true` antes de importar
o `AppModule`, cliente Expo falso; `HealthRemindersService.runForDay` chamado com dias fixos):

1. Dois registos do mesmo animal a vencer no dia `D` e um terceiro com `nextDueAt = D + 7` → **uma** notificação e
   **uma** push para esse animal, com os três itens (DUE primeiro).
2. Segunda chamada `runForDay(D)` → nada novo; `runForDay(D + 1)` → nada (marcas); duas chamadas em paralelo
   (`Promise.all`) → uma só notificação (unicidade do `HealthReminderLog`).
3. Recuperação: `runForDay(D + 1)` sem execução em `D` → lembra o marco DIA ("ontem"); `runForDay(D + 2)` sem nenhuma
   antes → nada; em atraso não volta a ser lembrado.
4. Mudar a `nextDueAt` depois de lembrado → rearma (novo lembrete no novo dia).
5. Registo fechado por um mais recente da série → sem lembrete.
6. `healthReminders: false` → nem inbox nem push nem marcas; voltar a `true` no dia seguinte só lembra o que R5
   permite.
7. Utilizador `SUSPENDED` → nada. Animal apagado → nada (e o `HealthReminderLog` foi com ele).
8. Dois animais do mesmo dono no mesmo dia → duas pushes (uma por animal).
9. `PUSH_ENABLED=false` (outra app de teste) → linha no inbox, `pushedAt` nulo, nenhuma chamada à Expo.
10. A push vai no idioma do utilizador (`locale = 'en'`).
11. Registos `HealthReminderLog` com mais de 30 dias são apagados.

**Outros e2e**: `me.e2e-spec.ts` — export com `animals[].healthEntries` e `user.healthReminders`; `PATCH /me`
`healthReminders`. `privacy.e2e-spec.ts` — com registos de saúde com um título único, esse título, `weightKg` e
`nextDueAt` não aparecem em `GET /animals/:id` (dono e outros), feeds, mapa, `/public/qr/:token`,
`/public/alerts/:slug` nem no cartaz; `GET /me` de outro utilizador não tem nada. `contract.e2e-spec.ts` —
`healthEntryPageSchema`, `upcomingHealthPageSchema`, `privateUserSchema` com `healthReminders`.

**Mobile (Jest/RNTL)**:

- `app/animals/[id]` — o separador só aparece ao dono; `?tab=health` abre Saúde; `?tab=health` num animal alheio
  mostra o perfil; trocar de separador chama `setParams`.
- `HealthTab` — a carregar, erro + tentar outra vez, vazio, lista com "Próximo: …", filtro por tipo muda a chave,
  "Carregar mais", último peso e anterior, estado dos lembretes.
- `HealthEntryForm` — campos por tipo (peso esconde título e próxima data), vírgula decimal, erros locais
  (`healthEntryIssues`) e do 422, predefinições da próxima data, prefill de "Registar como feito", tipo fixo na
  edição, apagar com confirmação, "Já não é preciso", sem rede mantém os valores, momento `healthReminder`.
- `UpcomingRow`/`app/health/upcoming.tsx` — grupos, "Em atraso" com palavra e cor, interruptor chama `PATCH /me`,
  estados; `UpcomingCareCard` escondido sem itens próximos.
- `DateField` — valor local sem recuo de dia (fuso simulado a oeste), "Sem data".
- `form-mapping.test.ts`; `handle-notification.test.ts` (`HEALTH_REMINDER` → `/animals/<id>?tab=health`, sem
  `animalId` → `null`); `notification-text` para `HEALTH_REMINDER` (válido e inválido).

**Maestro** — `apps/mobile/.maestro/health.yaml` (novo, R19): login da Ana → Bolinhas → `animal-tab-health` →
`assertVisible` do Milbemax em atraso → `health-add` → `health-type-VACCINE` → título "Leptospirose Maestro" →
`health-next-due` "+1 mês" → `health-save` → "Agora não" opcional (pedido de push) → a linha aparece no
histórico → voltar ao Perfil → `profile-upcoming-care` → "Ver todos" → `health-upcoming` mostra
"Leptospirose Maestro" → abrir → `health-delete` → `health-delete-confirm` → já não aparece. Correr os 6 fluxos no
emulador; capturas do separador, do formulário e dos próximos no relatório da fatia B.

---

## 11. Documentação a atualizar no fim de cada fatia

- PLAN.md §2 (linha "Boletim de saúde", §6 desta especificação), §3 (secção **Saúde**: `HealthEntry`,
  `HealthReminderLog`; `User.healthReminders`), §5 (parágrafo: lembretes de saúde às 09:00 de Lisboa, um por animal
  por dia, fora dos limites de proximidade), §6 (linha **Saúde** + `PATCH /me` com `healthReminders`), §7 Fase 5 —
  nova entrada "Boletim de saúde (especificação: `docs/superpowers/plans/2026-10-30-health-booklet.md`)" com as duas
  fatias, §8 (decisões 142–160 já escritas por esta especificação; acrescentar as que surgirem a partir de 161).
- `CLAUDE.md`:
  - API: "Boletim de saúde (item 4): `health-booklet` (o módulo `health` é a sonda) — só o dono
    (`AnimalsService.findOwnedOrThrow`, 404 a todos os outros), nunca em DTOs públicos; datas de calendário
    `YYYY-MM-DD` (`common/calendar.ts`, `lisbonTodayIso`); histórico por `(date DESC, createdAt DESC, id DESC)` com
    `health-cursor.ts`; "pendente" = mais recente da série (`seriesKey`, só em `health-booklet.repository.ts`);
    regras de validação só em `healthEntryIssues` (shared). Lembretes: `HealthRemindersCron` 09:00 Lisboa →
    `runForDay(day)` (marcos D−7 e D, hoje ou ontem; marcas por registo + `HealthReminderLog(animalId, day)` único;
    `User.healthReminders`; `HEALTH_REMINDERS_CRON_ENABLED=false` nos e2e). `HealthThrottle()`."
  - API, cron: "Jobs `@Cron` com efeitos para utilizadores levam `timeZone: 'Europe/Lisbon'`, relógio `CLOCK`
    injetado e um interruptor `*_CRON_ENABLED` desligado nos e2e; o e2e chama o método do serviço."
  - Mobile: "Saúde (item 4): separador `Perfil | Saúde` no ecrã do animal (só dono, `?tab=health`, destino do
    `HEALTH_REMINDER`); `features/health`; datas de calendário como strings `YYYY-MM-DD` — nunca
    `new Date('YYYY-MM-DD')`, `DateField` para escolher; "Próximos cuidados" em `app/health/upcoming.tsx` com o
    interruptor dos lembretes."
  - Contas de seed: a linha de §9.
- `apps/api/.env.example`: `HEALTH_REMINDERS_CRON_ENABLED`, `THROTTLE_HEALTH_LIMIT` (com comentário cada).
- `docs/testar-no-telemovel.md`: checklist curto da Saúde — adicionar uma vacina com próxima data, "Registar como
  feito", apagar, o toque numa push `HEALTH_REMINDER` (a do seed chega às 09:00 do dia seguinte ao `pnpm seed`,
  porque a Raiva do Bolinhas vence "amanhã": marco DIA). **Não** se acrescenta endpoint
  de admin nem comando para disparar o job à mão: o comportamento cobre-se com o e2e (`runForDay`).

---

## 12. Ordem de implementação

### Fatia A — API (+ shared, seed)

1. Shared: enums, `api/health-booklet.ts`, `api/health-booklet-rules.ts` (+ testes), `users.ts`, i18n `health` e as
   chaves novas de `notifications`/`errors` (todas as das duas fatias, para a paridade passar já).
   Commit `feat(shared): health booklet contracts, rules and copy`.
2. Schema + migração (CHECKs, `ALTER TYPE`, rever SQL) + `pnpm db:deploy` + `scripts/check-migration-drift.sh`.
   Commit `feat(api): health booklet schema`.
3. Módulo `health-booklet`: `common/calendar.ts`, `common/clock.ts`, cursor, repositório, serviço, controllers,
   DTOs, mapper, `HealthThrottle`; `healthReminders` em `/me`; R10 no `AnimalsService.remove`; export. e2e
   `health-booklet`, `me`, privacidade, contrato. Commit `feat(api): owner-only health booklet endpoints`.
4. Lembretes: `NotificationsService.store`/`pushStored`, ramo `HEALTH_REMINDER` do `pushCopy`, serviço + cron +
   env; unitários e `health-reminders.e2e-spec.ts`. Commit `feat(api): daily health reminders`.
5. Seed (`seed-health.ts`) + `.env.example` + `CLAUDE.md`/PLAN.md da fatia A.
   Commit `feat(api): seed health booklet entries`. Verde: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`, drift; reconstruir `api`
   no compose, `pnpm db:deploy` + `pnpm seed`.

### Fatia B — Mobile

6. Cliente, queries, `form-mapping`, `DateField`; Jest.
   Commit `feat(mobile): health booklet data layer and date field`.
7. Separador no ecrã do animal, `HealthTab`, formulário (novo/editar/apagar), push prompt; Jest.
   Commit `feat(mobile): health tab and entry form`.
8. "Próximos cuidados" (ecrã + cartão no Perfil + interruptor), inbox/toque `HEALTH_REMINDER`; Jest.
   Commit `feat(mobile): upcoming care and health reminders`.
9. `health.yaml` + Maestro 6/6 no emulador (capturas). Commit `test(mobile): health booklet maestro flow`.
   Verde: `pnpm --filter mobile test`, `typecheck` (arrancar o Metro uma vez para as rotas tipadas novas), Maestro;
   PLAN.md §7 marcado.
