# ADR-006: Visibilidade, DTOs do dono e dados pessoais

- **Estado:** Aceite
- **Data:** 2026-09-26 (revisto na auditoria de 26-10-2026, na Fase 5 e no #53)
- **Ticket:** [#87](https://github.com/RafaelFerraz2002/patudos/issues/87)
- **Origem:** registado a posteriori a partir do [`PLAN.md`](../../PLAN.md) §2, das decisões 16, 17, 45, 74, 122, 200, 222 e 275 do §8 e das convenções do [`CLAUDE.md`](../../CLAUDE.md) (DTOs explícitos, `post-visibility.ts`).

## Contexto

A parte social mistura conteúdo público, conteúdo só para seguidores, bloqueios, moderação e contas suspensas. Ao mesmo tempo há dados que nunca podem sair fora do dono: microchip, email, telefone, boletim de saúde e localizações exatas. Se cada leitura tiver a sua própria regra, uma esquece-se de uma condição e expõe o que não devia.

## Opções consideradas

- **Pôr só a `null` a ligação ao autor quando uma conta é apagada**: rejeitado; o dono do animal continuava a ver o telefone, a nota e o ponto exato de quem tinha apagado a conta. O responsável decidiu que a privacidade ganha (decisão 45).

## Decisão

- **Serialização por DTO de saída explícito**: nunca devolver entidades Prisma. `microchip`, `email`, `phone` e as localizações exatas só saem em DTOs do próprio dono. Um teste e2e procura `microchip`, `email` e `phone` nas respostas públicas (§2).
- **A visibilidade decide-se num só sítio** (`posts/post-visibility.ts`), usado por todas as leituras da parte social: bloqueio nos dois sentidos, conteúdo oculto pela moderação, `FOLLOWERS` e contas suspensas (decisões 16 e 275).
- **Bloquear é simétrico** e remove os follows nos dois sentidos; com sessão, um bloqueio também esconde perfis de organizações e itens do mapa (decisões 17 e 74).
- **Uma conta suspensa desaparece da parte social para todos**, incluindo anónimos, por filtro na leitura (`activeAccount`); a suspensão só muda `User.status` (decisão 275). O mesmo vale para organizações suspensas entre duas leituras (decisão 122).
- **Apagar a conta** apaga tudo em cascata e **anonimiza** o que ficou nos registos de outros: sem nota, telefone nem hash do IP, e com o ponto público no lugar do exato (§2, decisão 45).
- **O Sentry da app não recebe dados pessoais:** as migalhas passam por uma lista branca (navegação e HTTP), sem query strings, fragmentos nem texto do ecrã (decisões 200 e 222).
- O inventário completo dos dados pessoais está em `docs/superpowers/plans/2026-10-30-launch-pack.md` §2, a fonte da política de privacidade e do Data safety.

## Consequências

- Uma leitura nova da parte social usa `post-visibility.ts`; um endpoint novo leva um DTO de saída e um e2e de acesso alheio.
- Um dado pessoal novo entra no inventário, na política e no Data safety (checklist do PR).
- Os contadores (`commentsCount`, `likesCount`, `followersCount`) continuam a contar o conteúdo de contas suspensas, como com os bloqueios (decisão 275).
