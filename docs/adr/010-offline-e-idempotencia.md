# ADR-010: Offline e idempotência nos fluxos de emergência

- **Estado:** Aceite
- **Data:** 2026-09-25 (detalhado na Fase 3, 26-09-2026; boletim fora da fila em 30-10-2026)
- **Ticket:** [#87](https://github.com/RafaelFerraz2002/patudos/issues/87)
- **Origem:** registado a posteriori a partir do [`PLAN.md`](../../PLAN.md) §1 («Offline (fluxos de emergência)») e das decisões 22, 38 e 156 do §8.

## Contexto

Os fluxos de emergência (criar um alerta, reportar um encontrado, registar um avistamento) acontecem muitas vezes na rua, com rede fraca ou sem rede. Perder o pedido é mau; repeti-lo e criar dois alertas também.

## Opções consideradas

Não registadas na altura. Ficou registado o que fica de fora da fila offline:

- **Boletim de saúde**: fora da fila e sem `Idempotency-Key`, porque não é um fluxo de emergência; sem rede, o formulário mostra «Sem rede» e mantém os valores (decisão 156).
- **"Encontrei" anónimo do QR e avistamentos anónimos da web**: sem idempotência; mitigados pelo limite por IP e pelo honeypot (decisões 22 e 38).

## Decisão

- **Outbox na app:** sem rede, os pedidos de emergência ficam numa fila em Zustand persistida (AsyncStorage); as fotos copiam-se para `FileSystem.documentDirectory`; o `NetInfo` dispara o envio quando a rede volta.
- **Cada pedido leva um `Idempotency-Key`** (UUID do cliente), guardado em `clientRequestId`, único por utilizador. Um replay devolve o recurso original (200) em vez de criar outro, mesmo depois de o alerta ter sido resolvido (decisão 22).
- **Os URLs pré-assinados das fotos pedem-se só no momento do envio**, porque expiram (ADR-005).

## Consequências

- Um fluxo novo que entre na outbox tem de levar `Idempotency-Key` e a coluna `clientRequestId` com a restrição de unicidade.
- **Risco aceite:** nos formulários anónimos, um duplo toque pode criar dois registos (decisão 38).
