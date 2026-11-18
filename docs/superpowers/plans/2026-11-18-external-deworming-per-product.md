# Desparasitação externa por produto (#47) — plano

**Objetivo:** cada produto de desparasitação externa (pelo nome escrito) passa a ser uma série à parte, como as
vacinas: registar a pipeta mensal deixa de "fechar" a coleira da leishmaniose de 6 meses e de apagar o lembrete dela.

**Origem:** decisão 28 do questionário (`docs/reviews/2026-10-26/MORNING.md`), aceite; altera a decisão 144 do PLAN.md.
O desenho foi aprovado no chat (2026-11-18); este plano é a versão escrita.

## Decisões

1. Só `DEWORMING_EXTERNAL` muda: sai de `HEALTH_SERIES_BY_TYPE_ONLY` (shared), e `healthSeriesKey` passa a devolver o
   título normalizado (acentos, maiúsculas e espaços), igual às vacinas, consultas e medicação.
   `DEWORMING_INTERNAL` e `WEIGHT` continuam com uma só série por tipo (trocar de Milbemax para Drontal fecha o
   anterior).
2. Migração SQL recalcula o `seriesKey` dos registos `DEWORMING_EXTERNAL` existentes com a mesma normalização:
   `btrim(regexp_replace(lower(regexp_replace(normalize(title, NFD), '[̀-ͯ]', '', 'g')), '\s+', ' ', 'g'))`.
   Só essa coluna muda; datas e marcas dos lembretes (`earlyRemindedFor`/`dueRemindedFor`) ficam iguais, por isso
   nenhum lembrete se perde e um registo que volta a estar pendente com data futura volta a ser lembrado.
3. Efeito aceite: um registo antigo que só estava fechado por um produto diferente e cuja data já passou volta a
   aparecer "em atraso" nos Próximos cuidados (sem push: decisão 146). Resolve-se com "Já não é preciso". Ainda não há
   produção.
4. App: sem texto novo. Os chips "Já marcado para este animal" (`PendingSeriesChips`) derivam de
   `HEALTH_SERIES_BY_TYPE_ONLY` e passam a aparecer também na desparasitação externa.

## Tarefas

1. **Shared** — `packages/shared/src/api/health-booklet.ts` (constante) e `health-booklet-rules.test.ts`:
   `healthSeriesKey('DEWORMING_EXTERNAL', '  Coleira  ESCALIBOR ')` → `'coleira escalibor'`; a interna e o peso
   continuam `''`.
2. **API e2e** — `apps/api/test/health-booklet.e2e-spec.ts` ("pending (series)"): coleira + pipeta ficam as duas
   pendentes; uma segunda pipeta fecha só a primeira pipeta. `apps/api/test/health-reminders.e2e-spec.ts`: coleira e
   pipeta com marco no mesmo dia aparecem as duas no lembrete.
3. **Migração** — `apps/api/prisma/migrations/<ts>_external_deworming_series/migration.sql` com o `UPDATE`, e um e2e
   que grava um registo com `seriesKey` antigo (`''`), corre o SQL da migração e verifica o valor igual ao de
   `healthSeriesKey` para títulos com acentos, maiúsculas, tabs e espaços repetidos.
4. **Mobile** — `HealthEntryForm.test.tsx`: os chips aparecem na desparasitação externa (e continuam ausentes na
   interna).
5. **Docs** — PLAN.md (144 atualizada, nova 277), comentário do `seriesKey` no `schema.prisma` (e o `prisma format`),
   `docs/superpowers/plans/2026-10-30-health-booklet.md` (§ séries), `MORNING.md` decisão 28 marcada como feita se
   houver esse hábito.

## Verificação

`pnpm --filter shared test`, `pnpm --filter mobile test -- HealthEntryForm`, e2e de `health-booklet` e
`health-reminders` com `E2E_KEEP_DB=1`, `scripts/check-migration-drift.sh`, `pnpm lint`, `pnpm typecheck`.
