# Relatório da manhã — noite de 2026-10-26

Trabalho feito pelo `/loop` a partir de [`docs/superpowers/plans/2026-10-26-night-backlog.md`](../../superpowers/plans/2026-10-26-night-backlog.md).
Ler por esta ordem: **Decisões para ti** → **PRs integrados** → **Decisões que tomei** → **Testar no S24**.

## Decisões para ti

_(propostas dos revisores que não apliquei: cortes de funcionalidades, mudanças grandes, perguntas de produto)_

## PRs integrados

| Item | PR  | Estado |
| ---- | --- | ------ |

## Decisões que tomei

_(também registadas em PLAN.md §8 quando alteram o produto)_

## Bloqueado / por fazer

## Testar no S24

## Diário

- **Item 0 — setup.** O IP do Mac na rede local mudou de `192.168.1.120` para `192.168.1.125`; os `.env` continuam com o antigo (não lhes toquei). Arranquei o compose e o Metro com os URLs novos por variáveis de ambiente (`S3_PUBLIC_ENDPOINT`, `WEB_BASE_URL`, `NEXT_PUBLIC_SITE_URL`, `EXPO_PUBLIC_API_URL` = `http://192.168.1.125:…`). Antes de testar no S24, atualiza os dois `.env` (raiz e `apps/mobile`) para o IP atual.
- **Item 0 — Maestro.** As duas primeiras execuções falharam (4/5) por lentidão: com o Docker (Patudos + Firefly III) a ocupar memória, o emulador caiu para renderização por software ("Software GL rendering … due to system memory pressure") e os toques nos separadores perdiam-se. Reiniciado com `emulator -avd Pixel_9_Pro_XL_2 -gpu host` → **5/5 flows passam** (7 min 46 s). Se voltares a ver flows Maestro instáveis no Mac, arranca o emulador com `-gpu host`.
