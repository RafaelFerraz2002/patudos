# ADRs retroativos do Patudos — desenho

Ticket: #87. Aprovado pelo dono a 2026-11-25.

## Porquê

As decisões de arquitetura do Patudos estão no `PLAN.md` (§1, §2, §4 e as 277 decisões do §8) e num resumo do `CLAUDE.md`. O senior-care e o bate-certo registam-nas como ADRs em `docs/adr/`. Pôr o Patudos no mesmo formato:

- deixa os três projetos a trabalhar da mesma maneira;
- dá ao futuro agente `revisor-adr` e aos loops noturnos uma lista curta de decisões que não se podem contrariar, em vez de 600 linhas de `PLAN.md`.

## Objetivos

- `docs/adr/` com um `README.md` (regras, índice e modelo, como no senior-care) e 12 ADRs.
- Cada ADR regista o que já foi decidido, com a origem exata no `PLAN.md`.
- Daqui para a frente, decisões de arquitetura novas entram como ADR por PR.

## Não objetivos

- Mudar código ou qualquer decisão.
- Reescrever o `PLAN.md`: mantém-se como histórico e notas de implementação.
- Um ADR por decisão do §8.
- Escolher o fornecedor do servidor (#70).

## Anti-objetivos (falha, mesmo que "funcione")

- Um ADR que diga algo diferente do `PLAN.md` ou do código.
- Alternativas rejeitadas ou porquês inventados agora.

## Critério para virar ADR

Uma decisão vira ADR quando, se um loop a contrariasse, isso seria um erro grave. O resto fica no `PLAN.md`.

## Abordagens consideradas

1. **Um ADR por decisão do §8**: 277 ficheiros; ninguém os lê; muitos são pormenores de implementação. Rejeitada.
2. **Só daqui para a frente, sem retroativos**: o `revisor-adr` ficava sem nada contra que comparar durante meses. Rejeitada.
3. **12 ADRs retroativos por tema + novos por PR**: escolhida pelo dono.

## Formato

O modelo do senior-care (`Estado`, `Data`, `Ticket`, `Contexto`, `Opções consideradas`, `Decisão`, `Consequências`), com estes acertos para os retroativos:

- **Estado:** Aceite.
- **Data:** a data original da decisão (a da fase ou da revisão no `PLAN.md`; senão, a do commit que a introduziu).
- **Ticket:** #87 (registo); a origem vai numa linha **Origem:** «registado a posteriori a partir do `PLAN.md` §8, decisões N, M» (e §1/§2/§4 quando for o caso).
- **Opções consideradas:** só as que estão registadas; senão, «não registadas na altura».
- Português de Portugal, como o resto dos documentos.

## Os 12 ADRs e as entregas

| PR  | ADR | Tema                                                                 |
| --- | --- | -------------------------------------------------------------------- |
| 1   | 001 | Stack e monorepo                                                     |
| 1   | 002 | Monólito modular, sem filas (trabalho em-processo e jobs `@Cron`)    |
| 1   | 008 | Correspondência atrás de `MatchStrategy`                             |
| 1   | 009 | Contratos: DTOs, zod partilhado, teste de contrato, erros por `code` |
| 2   | 003 | Autenticação e limites de pedidos                                    |
| 2   | 004 | Privacidade da localização                                           |
| 2   | 005 | Fotos: bucket privado, processamento, sem metadados                  |
| 2   | 006 | Visibilidade, DTOs do dono e dados pessoais em logs/Sentry           |
| 2   | 007 | Chat por REST, polling e push                                        |
| 2   | 010 | Offline e idempotência                                               |
| 3   | 011 | Testes                                                               |
| 3   | 012 | Alojamento e operações: Compose, Caddy, backups (sem fornecedor)     |

O PR 1 leva também o `README.md` de `docs/adr/`. O PR 3 leva as ligações: a secção «Decisões tomadas» do `CLAUDE.md` passa a índice de `docs/adr/` e o `PLAN.md` ganha uma nota no topo do §8. Os PRs 1 e 2 levam `Refs #87`; o 3 leva `Closes #87`.

## Decidido pelo Claude (o dono pode corrigir)

- Os limites de pedidos (rate limiting) entram no ADR-003, por serem a outra metade da defesa das contas.
- A convenção dos jobs `@Cron` (`timeZone`, `CLOCK`, interruptor `*_CRON_ENABLED`) entra no ADR-002.
- Sentry e logs sem dados pessoais entram no ADR-006; a retenção de 14 dias dos logs entra no ADR-012.
