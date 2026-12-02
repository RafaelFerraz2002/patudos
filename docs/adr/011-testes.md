# ADR-011: Testes

- **Estado:** Aceite
- **Data:** 2026-09-25 (completado em 27-09-2026 com a base de DevOps, em 30-10-2026 e em 30-11-2026)
- **Ticket:** [#87](https://github.com/RafaelFerraz2002/patudos/issues/87)
- **Origem:** registado a posteriori a partir do [`PLAN.md`](../../PLAN.md) §7 (Fase 0), das decisões 7, 9, 34, 118, 167 e 254 do §8, de [`docs/operacoes.md`](../operacoes.md) §6–7 e do [`CLAUDE.md`](../../CLAUDE.md) (BD de teste) e do [#92](https://github.com/RafaelFerraz2002/patudos/issues/92) (testes do mobile no CI).

## Contexto

O monorepo tem uma API com regras de privacidade e de acesso que não podem falhar (ADR-004 e ADR-006), uma app móvel e uma web. Os testes correm na CI e também a partir de agentes de IA (decisão 9).

## Opções consideradas

- **Jest na API e no `shared`**: rejeitado; o Nest gera projetos ESM com Vitest, e Jest com ESM e decorators exige `ts-jest` com configuração frágil (decisão 7).
- **`prisma migrate reset` para limpar a BD de teste**: rejeitado, porque é bloqueado quando corre a partir de um agente de IA (decisão 9).
- **e2e dos locais numa zona fixa**: rejeitado, porque com `E2E_KEEP_DB=1` as linhas de corridas anteriores ficavam dentro do raio (decisão 118).

## Decisão

- **API e `shared`:** Vitest (unitários) e e2e com Supertest contra uma BD de teste própria (`docker-compose.test.yml`, porta 5433). O `globalSetup` faz `DROP SCHEMA public CASCADE`, só se a URL for `patudos_test`, e `prisma migrate deploy` (decisão 9).
- **Mobile:** Jest (`jest-expo`), o caminho suportado pelo Expo (decisão 7), com `TZ=America/Sao_Paulo` para apanhar erros de datas de calendário que em UTC não se veem (decisão 167). Cada teste tem 15 s e o CI guarda o cache do Jest entre execuções: a frio, o primeiro teste de cada ficheiro paga a transformação dos módulos e passava dos 5 s ([#92](https://github.com/RafaelFerraz2002/patudos/issues/92)).
- **Além dos unitários** (decisão 34, `docs/operacoes.md` §6–7):
  - teste de contrato OpenAPI ↔ zod no e2e da API (ADR-009);
  - Playwright na página pública da web, na CI (`web-e2e`);
  - fluxos Maestro dos caminhos de emergência, fora da CI;
  - smoke test k6 dos endpoints públicos, à mão.
- **O Google substitui-se por um falso nos e2e** (`test/fake-google.ts`), com a verificação real testada em unitários (decisão 254); a push desliga-se com `PUSH_ENABLED=false` (decisão 24). O MinIO e o Mailpit dos testes são os reais.
- Cada PR traz testes unitários e e2e, incluindo o acesso alheio (403/404), e a CI verde (checklist do PR).

## Consequências

- Os testes e2e podem correr a partir de agentes de IA sem comandos bloqueados.
- Dois corredores de testes no repositório (Vitest e Jest), com a mesma API de `describe/it/expect`.
- Os fluxos Maestro e o k6 não correm na CI: correm-se à mão (o k6 antes de uma versão que mude os endpoints públicos, `docs/operacoes.md` §7).
