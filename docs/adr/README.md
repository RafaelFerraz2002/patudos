# Architecture Decision Records (ADR)

Um ADR regista **uma decisão de arquitetura**: o contexto, as opções que foram pesadas, o que se decidiu e as consequências. Serve para que, daqui a meses, se perceba _porquê_ o sistema é assim, e não só _como_ é.

## Regras

- Um ficheiro por decisão: `NNN-titulo-curto.md`, com numeração sequencial.
- Cada ADR nasce de um ticket no GitHub e entra por PR, como o resto do código.
- Um ADR aceite não se reescreve. Se a decisão mudar, cria-se um ADR novo com estado _Substitui ADR-NNN_, e o antigo passa a _Substituído por ADR-MMM_.
- Escritos em português de Portugal.
- Os ADR-001 a 012 registam a posteriori ([#87](https://github.com/RafaelFerraz2002/patudos/issues/87)) decisões que já estavam no [`PLAN.md`](../../PLAN.md). Entram em três PRs; o índice abaixo mostra os que já entraram. Cada um diz, na linha **Origem**, de que secções e decisões vem. O `PLAN.md` mantém-se como histórico e notas de implementação: o detalhe está lá, a decisão que não se pode contrariar está aqui.

## Índice

| ADR                                         | Título                                               | Estado | Ticket                                                       |
| ------------------------------------------- | ---------------------------------------------------- | ------ | ------------------------------------------------------------ |
| [001](001-stack-e-monorepo.md)              | Stack e monorepo                                     | Aceite | [#87](https://github.com/RafaelFerraz2002/patudos/issues/87) |
| [002](002-monolito-sem-filas.md)            | Monólito modular, sem filas                          | Aceite | [#87](https://github.com/RafaelFerraz2002/patudos/issues/87) |
| [003](003-autenticacao-e-limites.md)        | Autenticação e limites de pedidos                    | Aceite | [#87](https://github.com/RafaelFerraz2002/patudos/issues/87) |
| [004](004-privacidade-localizacao.md)       | Privacidade da localização                           | Aceite | [#87](https://github.com/RafaelFerraz2002/patudos/issues/87) |
| [005](005-fotos.md)                         | Fotos: bucket privado, processamento e sem metadados | Aceite | [#87](https://github.com/RafaelFerraz2002/patudos/issues/87) |
| [006](006-visibilidade-e-dados-pessoais.md) | Visibilidade, DTOs do dono e dados pessoais          | Aceite | [#87](https://github.com/RafaelFerraz2002/patudos/issues/87) |
| [007](007-chat.md)                          | Chat por REST, polling e push                        | Aceite | [#87](https://github.com/RafaelFerraz2002/patudos/issues/87) |
| [008](008-correspondencia-matchstrategy.md) | Correspondência atrás de `MatchStrategy`             | Aceite | [#87](https://github.com/RafaelFerraz2002/patudos/issues/87) |
| [009](009-contratos.md)                     | Contratos entre a API e as apps                      | Aceite | [#87](https://github.com/RafaelFerraz2002/patudos/issues/87) |
| [010](010-offline-e-idempotencia.md)        | Offline e idempotência nos fluxos de emergência      | Aceite | [#87](https://github.com/RafaelFerraz2002/patudos/issues/87) |
| [011](011-testes.md)                        | Testes                                               | Aceite | [#87](https://github.com/RafaelFerraz2002/patudos/issues/87) |
| [012](012-alojamento-e-operacoes.md)        | Alojamento e operações                               | Aceite | [#87](https://github.com/RafaelFerraz2002/patudos/issues/87) |

## Modelo

```markdown
# ADR-NNN: Título

- **Estado:** Proposto | Aceite | Substituído por ADR-MMM
- **Data:** AAAA-MM-DD
- **Ticket:** #NN
- **Origem:** (opcional) de onde vem a decisão, se foi registada a posteriori

## Contexto

O problema, as restrições e os critérios de decisão.

## Opções consideradas

As alternativas, com prós e contras.

## Decisão

O que se escolheu e porquê.

## Consequências

O que fica mais fácil, o que fica mais difícil, os riscos e o que fica para outros ADRs.
```
