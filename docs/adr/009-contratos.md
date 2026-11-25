# ADR-009: Contratos entre a API e as apps

- **Estado:** Aceite
- **Data:** 2026-09-25
- **Ticket:** [#87](https://github.com/RafaelFerraz2002/patudos/issues/87)
- **Origem:** registado a posteriori a partir do [`PLAN.md`](../../PLAN.md) §1 («Contratos», «i18n», «Web → API») e §6, e da decisão 14 do §8.

## Contexto

A API serve a app móvel e a web. As apps precisam de validar formulários e de conhecer a forma das respostas, e os textos têm de sair em pt-PT ou en conforme o utilizador. Sem uma regra, os tipos da API e os das apps divergem.

## Opções consideradas

Não registadas na altura.

## Decisão

- **Na API**, os pedidos validam-se com DTOs NestJS e class-validator, e o OpenAPI (Swagger em `/docs`) gera-se a partir deles.
- **Nas apps**, os schemas zod de `packages/shared` são a fonte para a validação de formulários e para os tipos das respostas.
- **Um teste de contrato** compara o OpenAPI gerado com os schemas zod das respostas principais, para não divergirem.
- **Os erros da API** devolvem um `code` estável; o texto é traduzido no cliente. A língua do utilizador guardada no servidor prevalece sobre a do dispositivo (decisão 14).
- **Endpoints** com o prefixo `/v1` e paginação por cursor (`?cursor=&limit=`), por `(createdAt, id)` salvo exceção registada (decisão 55).
- **A web** só fala com a API pelos endpoints `/v1/public/*`, chamados do lado do servidor pelo Next.

## Consequências

- Mudar a forma de uma resposta obriga a mudar o DTO e o schema zod; o teste de contrato apanha o esquecimento nas respostas principais.
- Um erro novo é um `code` novo, com tradução nas duas línguas.
- A web nunca vê endpoints autenticados.
