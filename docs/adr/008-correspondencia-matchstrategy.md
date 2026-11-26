# ADR-008: Correspondência atrás de `MatchStrategy`

- **Estado:** Aceite
- **Data:** 2026-09-25 (revisto na Fase 3, 26-09-2026, e na auditoria de 26-10-2026)
- **Ticket:** [#87](https://github.com/RafaelFerraz2002/patudos/issues/87)
- **Origem:** registado a posteriori a partir do [`PLAN.md`](../../PLAN.md) §4 e das decisões 23, 32 e 55 do §8.

## Contexto

O centro dos Perdidos & Achados é ligar um alerta de animal perdido a um registo de animal encontrado. A v1 é por regras e diz ao utilizador porquê («mesma espécie, 1,2 km, cores parecidas»); uma v2 por imagem fica para depois.

## Opções consideradas

- **Correspondência por imagem já na v1**: adiada; a tabela `PhotoEmbedding(vector)` já existe para a v2.
- **Listas de correspondências por data**: rejeitada na auditoria de 26-10-2026, porque uma de 99 % podia ficar na segunda página atrás de uma de 64 % (decisão 55).

## Decisão

- A correspondência fica atrás da interface **`MatchStrategy`** (`apps/api/src/matching/match-strategy.ts`), com vários fornecedores em `MATCH_STRATEGIES`. Hoje só existe a `RulesV1Strategy`; a v2 por imagem junta-se à lista e escreve `Match` com outra `strategy` (decisão 23).
- A lógica da v1 é **pura** e vive em `packages/shared/matching`, para se testar sem BD:
  - filtro duro: mesma espécie, até 30 km, `foundAt` entre `lastSeenAt − 1 dia` e `+ 60 dias`, alerta ativo;
  - pontos por distância, tempo, porte, cores e sexo, com limiar 40;
  - as razões (`reasons`) são códigos i18n, para o utilizador perceber porquê.
- **Quando corre:** ao criar um encontrado, de forma síncrona (o encontrado mostra logo as correspondências); ao criar um alerta, depois da resposta; e outra vez ao mudar o local ou a data de um alerta (decisões 23 e 32).
- Uma correspondência cuja contraparte deixou de estar visível sai das listas, mas fica na BD (decisão 23); ao editar o alerta, as que deixaram de fazer sentido **não são apagadas** (decisão 32).
- As listas ordenam por `score DESC, createdAt DESC, id DESC`, com cursor próprio (`matching/match-cursor.ts`), exceção à paginação geral por `(createdAt, id)` (decisão 55).

## Consequências

- Uma estratégia nova não mexe nos alertas, nos encontrados nem nas listas: regista-se e escreve `Match`.
- As regras da v1 testam-se como funções puras; os pesos e o limiar estão no §4 do `PLAN.md`.
- As correspondências ficam na BD mesmo quando deixam de aparecer, o que guarda histórico mas obriga a filtrar a visibilidade em cada leitura.
