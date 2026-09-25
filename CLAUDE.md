# CLAUDE.md — Patudos

Rede social para animais de estimação + Perdidos & Achados. Mercado: Portugal (pt-PT, RGPD).
O plano, o modelo de dados, os endpoints e o estado das fases estão em [PLAN.md](PLAN.md) — atualizá-lo no fim de cada fase.

## Stack
- Monorepo pnpm workspaces + Turborepo
- `apps/api` NestJS + Prisma + PostgreSQL 16 (PostGIS + pgvector), class-validator, Swagger em `/docs`
- `apps/mobile` Expo (dev build com FCM, não Expo Go) + Expo Router, TanStack Query, Zustand, react-native-maps
- `apps/web` Next.js (App Router), só páginas públicas `/a/[slug]`, `/p/[slug]`, `/q/[token]`
- `packages/shared` schemas zod, enums, i18n (pt-PT/en), lógica pura de correspondência
- `packages/config` eslint flat config, prettier, tsconfig base

## Comandos (na raiz)
| Comando | O que faz |
|---|---|
| `corepack enable pnpm && pnpm install` | preparar o ambiente |
| `docker compose up --build` | db, minio (+ buckets), mailpit, api, web do zero |
| `pnpm dev` | api + web em modo dev (turbo) |
| `pnpm --filter mobile dev` | Metro para o dev build Android |
| `pnpm test` | testes unitários (Jest) |
| `pnpm test:e2e` | e2e da API (Supertest) contra `docker-compose.test.yml` (Postgres na porta 5433) |
| `pnpm lint` · `pnpm typecheck` | ESLint + Prettier · `tsc --noEmit` |
| `pnpm db:migrate` | `prisma migrate dev` |
| `pnpm db:deploy` | `prisma migrate deploy` |
| `pnpm db:reset` | apaga e recria a BD de dev |
| `pnpm seed` | dados realistas no Porto, Lisboa e Amarante |

URLs locais: API `http://localhost:3000` (emulador Android: `http://10.0.2.2:3000`), Swagger `/docs`,
web `http://localhost:3001`, MinIO consola `http://localhost:9001`, Mailpit `http://localhost:8025`.

## Convenções
- **Idioma**: UI em pt-PT via i18n (nunca strings soltas nos componentes). Código, identificadores e commits em inglês; docs em português.
- **Commits**: Conventional Commits (`feat(api): …`, `fix(mobile): …`, `docs: …`). No fim de cada fase: lint + typecheck + testes + e2e verdes e `docker compose up` do zero a funcionar.
- **Trabalho**: fase a fase, em fatias verticais (API + mobile/web + testes da mesma funcionalidade).
- **API**
  - Um módulo Nest por domínio; controllers finos, lógica nos services.
  - Autorização sempre no backend (guards/policies, `assertOwner`); cada recurso com teste e2e de acesso alheio (403/404).
  - DTOs de saída explícitos — nunca devolver entidades Prisma. `microchip`, `email`, `phone` e localizações exatas só em DTOs do próprio dono.
  - SQL geográfico em `*.geo.repository.ts` com `$queryRaw` parametrizado (nunca `$queryRawUnsafe` com input).
  - Erros com `code` estável (ex.: `ANIMAL_NOT_FOUND`); a tradução é feita no cliente.
  - Todas as listas com paginação por cursor `(createdAt DESC, id DESC)`.
  - Criações dos fluxos de emergência aceitam `Idempotency-Key`.
- **Mobile**
  - Server state só em TanStack Query; Zustand só para sessão, outbox offline e preferências.
  - Alvos de toque ≥ 44 pt, contraste AA, `accessibilityLabel` em todos os ícones.
  - Todos os ecrãs com estados vazio, de carregamento e de erro.
  - Localização pedida só quando é precisa, com explicação em pt-PT antes do pedido do sistema.
- **Imagens**: nunca servir originais. Upload para bucket privado `incoming` → sharp remove EXIF/GPS e gera variantes WebP no bucket `public` → original apagado.
- **Segredos**: nunca no repositório. Cada app tem `.env.example` com placeholders e um comentário por variável. `google-services.json` e chaves Google Maps ficam fora do git.

## Decisões tomadas (resumo; detalhe e porquê em PLAN.md §1, §2 e §8)
- Monólito modular, sem filas/microserviços; push e correspondências correm em-processo depois da resposta.
- Refresh tokens opacos rotativos com deteção de reutilização (revoga a família).
- Zona de alerta com desvio determinístico ~200 m + grelha (um desvio aleatório por gravação pode ser anulado pela média).
- Local do “encontrei” aproximado em público; exato só para o dono com correspondência.
- Chat por REST + polling + push (sem WebSockets no MVP).
- Recuperação de password com código de 6 dígitos por email (Mailpit em local).
- PDFs (cartaz, chapa QR) com pdfkit + qrcode na API, sem browser headless.
- Correspondência atrás da interface `MatchStrategy`; v1 por regras; `PhotoEmbedding(vector)` já criada para a v2.
- Web permite avistamentos e “Encontrei este animal” anónimos, com rate limit por IP e honeypot.
