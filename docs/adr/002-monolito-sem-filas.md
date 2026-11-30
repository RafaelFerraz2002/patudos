# ADR-002: Monólito modular, sem filas

- **Estado:** Aceite
- **Data:** 2026-09-25 (convenção dos jobs `@Cron` em 30-10-2026)
- **Ticket:** [#87](https://github.com/RafaelFerraz2002/patudos/issues/87)
- **Origem:** registado a posteriori a partir do [`PLAN.md`](../../PLAN.md) §1 («API = monólito modular», «Sem filas») e §9, das decisões 24 e 154 do §8 e das convenções do [`CLAUDE.md`](../../CLAUDE.md) (trabalho depois da resposta e jobs `@Cron`).

## Contexto

A API tem trabalho que não precisa de acabar antes da resposta: enviar push, calcular correspondências, limpar tokens e fotos, lembretes de saúde. A API corre numa só instância.

## Opções consideradas

- **Filas e microserviços**: rejeitados para o MVP. O porquê não foi registado além do risco que se aceita (ver Consequências).
- **Uma fila (pg-boss)**: é onde entra uma fila se for preciso (§1, §9); o porquê da escolha não foi registado.

## Decisão

- A API é um **monólito modular NestJS**: uma instância, um processo, com módulos por domínio (`auth`, `users`, `media`, `animals`, `social`, `moderation`, `alerts`, `found`, `matching`, `map`, `chat`, `notifications`, `public`, `pdf`, `qr` e os seguintes).
- **Sem filas.** O trabalho depois da resposta corre em-processo com `afterResponse(label, fn)` (`common/after-response.ts`: `setImmediate` + registo de erros). Nos e2e, `flushBackgroundJobs()` espera por ele antes de verificar os efeitos.
- **Jobs periódicos** com `@nestjs/schedule` dentro do mesmo processo. Os que têm efeitos para os utilizadores seguem a convenção:
  - `timeZone: 'Europe/Lisbon'`;
  - relógio `CLOCK` injetado (`common/clock.ts`);
  - interruptor `*_CRON_ENABLED`, desligado nos e2e, que chamam o método do serviço com um dia fixo (decisão 154).
- O push pode ser desligado (`PUSH_ENABLED=false`): as notificações ficam no inbox sem chamar a Expo (decisão 24).

## Consequências

- Uma só coisa para fazer deploy e para observar; o trabalho em segundo plano testa-se nos e2e sem infraestrutura extra.
- **Risco aceite:** se o processo cair a meio, perde-se esse trabalho (uma push, um cálculo de correspondências). Os recibos de push da Expo vivem em memória e perdem-se ao reiniciar (§9).
- O rate limiting em memória só vale com uma instância (§9, ADR-003).
- Uma fila (pg-boss) entra num ADR novo, se e quando for preciso.
