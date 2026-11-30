# ADR-001: Stack e monorepo

- **Estado:** Aceite
- **Data:** 2026-09-25
- **Ticket:** [#87](https://github.com/RafaelFerraz2002/patudos/issues/87)
- **Origem:** registado a posteriori a partir do [`PLAN.md`](../../PLAN.md) §1, §6 e §7 (Fase 0), de [`docs/operacoes.md`](../operacoes.md) §3, das decisões 5, 8, 10 e 11 do §8 e das respostas às perguntas bloqueantes de 25-09-2026; versões atuais e a imagem própria do Postgres em [`CLAUDE.md`](../../CLAUDE.md) («Stack» e «Decisões tomadas»).

## Contexto

O Patudos é uma rede social para animais de estimação com Perdidos & Achados, para Portugal (pt-PT, RGPD). Tem três faces: uma API, uma app móvel (Android primeiro, iPhone depois) e uma web só com páginas públicas (alerta, coleira QR, organização, páginas legais). As três partilham tipos, validações, textos (pt-PT e en) e a lógica pura da correspondência.

## Opções consideradas

As alternativas à stack em si não foram registadas na altura. Ficaram registadas estas, em pontos concretos:

- **Expo Go** em vez de um development build: rejeitado, porque desde o SDK 53 o Expo Go não suporta push no Android (decisão 5).
- **PDFs com um browser headless** (Chromium): rejeitado; os PDFs fazem-se com `pdfkit` + `qrcode` na API (§6).
- **Imagem `postgis/postgis`**: rejeitada por não ter arm64; usa-se uma imagem própria (`docker/postgres`).
- **ESLint 10**: ainda não suportado por `eslint-config-expo` e `eslint-config-next` (decisão 10).
- **Seed com `tsx`**: rejeitado, porque o esbuild não emite metadados de decorators e a injeção de dependências do Nest falha (decisão 11).

## Decisão

- **Monorepo** pnpm workspaces (`node-linker=hoisted`, por causa do Metro) + Turborepo, com:
  - `apps/api`: NestJS (ESM) + Prisma + PostgreSQL com PostGIS e pgvector, class-validator e Swagger em `/docs`;
  - `apps/mobile`: Expo com development build e FCM (não Expo Go), Expo Router, TanStack Query, Zustand, `react-native-maps`;
  - `apps/web`: Next.js (App Router, `output: standalone`) com Leaflet/OSM, só páginas públicas;
  - `packages/shared`: schemas zod, enums, i18n (pt-PT/en) e a lógica pura da correspondência, compilado para `dist/`;
  - `packages/config`: ESLint (flat config), tsconfig base e Prettier.
- **TypeScript** em todo o repositório.
- **Desenvolvimento local** com `docker-compose.yml` (Postgres, MinIO, Mailpit, API e web) e uma BD de teste à parte (`docker-compose.test.yml`).
- **Ficheiros** num armazenamento compatível com S3: MinIO em local (`bitnamilegacy/minio`, porque a MinIO deixou de publicar imagens; alternativa `rustfs/rustfs`); em produção, MinIO no servidor (perfil `local-s3`) ou um fornecedor S3 externo ([`docs/operacoes.md`](../operacoes.md) §3, ADR-012; a decisão 8 previa só S3 real).
- As versões de cada peça estão no [`CLAUDE.md`](../../CLAUDE.md) e nos `package.json`.

## Consequências

- Schemas zod, enums e textos escrevem-se uma vez no `shared` e usam-se no mobile e na web; a API valida com class-validator (ADR-009). O Turborepo trata da ordem de compilação.
- A app precisa de um development build para testar push; não dá para usar o Expo Go.
- O `node-linker=hoisted` é uma exceção ao comportamento normal do pnpm, imposta pelo Metro.
- Algumas peças dependem de imagens congeladas ou de versões presas (MinIO, ESLint 9); estão registadas nas decisões 8 e 10.
