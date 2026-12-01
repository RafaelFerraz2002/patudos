# ADR-007: Chat por REST, polling e push

- **Estado:** Aceite
- **Data:** 2026-09-25 (alargado na auditoria de 26-10-2026)
- **Ticket:** [#87](https://github.com/RafaelFerraz2002/patudos/issues/87)
- **Origem:** registado a posteriori a partir do [`PLAN.md`](../../PLAN.md) §1 («Chat») e das decisões 6, 27, 36, 47 e 48 do §8.

## Contexto

O chat é onde o dono e quem encontrou o animal combinam o reencontro. Nasce sempre de um contexto (um alerta, um encontrado, uma leitura da coleira QR, um avistamento) e é onde se partilham, ou não, telefone e email.

## Opções consideradas

- **WebSockets**: rejeitados para o MVP; polling + push chega e é mais simples (decisão 6).
- **Abrir uma conversa com o dono a partir do id do animal**: rejeitado, porque qualquer utilizador autenticado podia abrir conversas com o dono só por conhecer o id (decisão 36).

## Decisão

- **Transporte:** REST + polling (com o ecrã aberto, a app consulta as mensagens a cada 4 s com o `refetchInterval` do TanStack Query) + push para mensagens novas. Sem WebSockets no MVP.
- **Cada conversa tem um contexto verificado pela API.** Numa leitura do QR, o `contextId` é sempre o id de um `QrScan`, nunca o id do animal: o do próprio leitor (decisão 36) ou, quando é o dono a iniciar, uma leitura com conta de um animal seu. O dono também pode iniciar a conversa a partir de um avistamento com conta (decisão 47).
- **Uma só conversa por reencontro:** se as mesmas duas pessoas já falam sobre o outro lado de uma correspondência não descartada, a API devolve essa conversa em vez de abrir outra (decisão 48).
- **A partilha de telefone e email é simétrica e por conversa:** cada lado liga a sua; os contactos do outro só aparecem se ele os tiver ligado. Quem está bloqueado, nos dois sentidos, recebe 404 (decisão 27).

## Consequências

- Não há ligação permanente para manter no servidor nem na app; com o ecrã aberto a app consulta a cada 4 s, e fora dele as mensagens novas chegam por push.
- Passar a tempo real (WebSockets) pede um ADR novo.
