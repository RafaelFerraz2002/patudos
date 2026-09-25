# CLAUDE.md — Patudos

Rede social para animais de estimação + Perdidos & Achados. Mercado: Portugal (pt-PT, RGPD).
O plano, o modelo de dados, os endpoints e o estado das fases estão em [PLAN.md](PLAN.md) — atualizá-lo no fim de cada fase.

## Stack

- Monorepo pnpm 10 workspaces (`node-linker=hoisted`, por causa do Metro) + Turborepo
- `apps/api` NestJS 12 (ESM) + Prisma 7 (`@prisma/adapter-pg`) + PostgreSQL 16 (PostGIS + pgvector), class-validator, Swagger em `/docs`
- `apps/mobile` Expo SDK 57 (dev build com FCM, não Expo Go) + Expo Router, TanStack Query, Zustand, react-native-maps
- `apps/web` Next.js 16 (App Router, `output: standalone`), só páginas públicas `/a/[slug]`, `/p/[slug]`, `/q/[token]`
- `packages/shared` schemas zod, enums, i18n (pt-PT/en), lógica pura de correspondência — compilado para `dist/` (turbo trata da ordem)
- `packages/config` eslint flat config (ESLint 9), tsconfig base
- TypeScript 6.0 em todo o repositório

## Comandos (na raiz)

| Comando                                | O que faz                                                                        |
| -------------------------------------- | -------------------------------------------------------------------------------- |
| `corepack enable pnpm && pnpm install` | preparar o ambiente (Node ≥ 22)                                                  |
| `docker compose up --build`            | db, minio (+ buckets), mailpit, api, web do zero; sem `.env` usa defaults de dev |
| `pnpm dev`                             | api + web em modo dev (turbo)                                                    |
| `pnpm --filter mobile dev`             | Metro para o dev build (`pnpm --filter mobile android` compila e instala)        |
| `pnpm test`                            | testes unitários (Vitest na api/shared, Jest no mobile)                          |
| `pnpm test:e2e`                        | e2e da API (Supertest) contra `docker-compose.test.yml` (Postgres na porta 5433) |
| `pnpm lint` · `pnpm typecheck`         | ESLint · `tsc --noEmit`                                                          |
| `pnpm format` · `pnpm format:check`    | Prettier                                                                         |
| `pnpm db:migrate`                      | `prisma migrate dev` (dev; precisa de `apps/api/.env`)                           |
| `pnpm db:deploy`                       | `prisma migrate deploy`                                                          |
| `pnpm db:reset`                        | apaga e recria a BD de dev (destrutivo; só o programador o corre)                |
| `pnpm seed`                            | dados realistas no Porto, Lisboa e Amarante                                      |

Antes da primeira execução local: `cp apps/api/.env.example apps/api/.env` e `pnpm --filter api prisma:generate`.

URLs locais: API `http://localhost:3000` (emulador Android: `http://10.0.2.2:3000`), Swagger `/docs`,
web `http://localhost:3001`, MinIO consola `http://localhost:9001` (patudos / patudos-dev), Mailpit `http://localhost:8025`.

## Convenções

- **Idioma**: UI em pt-PT via i18n (`packages/shared/src/i18n`; nunca strings soltas nos componentes). Código, identificadores e commits em inglês; docs em português.
- **Commits**: Conventional Commits (`feat(api): …`, `fix(mobile): …`, `docs: …`). No fim de cada fase: lint + typecheck + testes + e2e verdes e `docker compose up` do zero a funcionar.
- **Trabalho**: fase a fase, em fatias verticais (API + mobile/web + testes da mesma funcionalidade).
- **API**
  - Um módulo Nest por domínio; controllers finos, lógica nos services. Imports ESM com extensão `.js`.
  - Classes injetadas importam-se como valor (`import { X }`), nunca `import type` — o DI do Nest depende dos metadados dos decorators.
  - Autorização sempre no backend (guards/policies, `assertOwner`); cada recurso com teste e2e de acesso alheio (403/404).
  - DTOs de saída explícitos — nunca devolver entidades Prisma. `microchip`, `email`, `phone` e localizações exatas só em DTOs do próprio dono.
  - SQL geográfico em `*.geo.repository.ts` com `$queryRaw` parametrizado (nunca `$queryRawUnsafe` com input).
  - Erros: lançar `AppError(code, status, message, details?)`; o filtro global devolve `{ statusCode, code, message, details? }`. Validação → 422 `VALIDATION_ERROR` com `details: [{ field, constraints }]`.
  - Todas as listas com paginação por cursor `(createdAt DESC, id DESC)`.
  - Criações dos fluxos de emergência aceitam `Idempotency-Key`.
  - Prefixo global `/v1` (exceto `/health` e `/docs`). Testes e2e arrancam a app com `configureApp()` (`src/app.setup.ts`), igual ao `main.ts`.
- **Mobile**
  - Server state só em TanStack Query; Zustand só para sessão, outbox offline e preferências.
  - `apiFetch` (`src/api/client.ts`) é o único ponto de acesso à API; erros chegam como `ApiClientError` com `code`.
  - Alvos de toque ≥ 44 pt (`MIN_TOUCH`), contraste AA (tokens em `src/theme`), `accessibilityLabel` em todos os ícones.
  - Todos os ecrãs com estados vazio, de carregamento e de erro (`StateView`).
  - Localização pedida só quando é precisa, com explicação em pt-PT antes do pedido do sistema.
  - Dependências Expo adicionam-se com `pnpm --filter mobile exec expo install <pkg>` (versões alinhadas com o SDK).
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
- Vitest (não Jest) na API e no shared: é o que o Nest 12 gera para projetos ESM; Jest mantém-se no mobile (`jest-expo`).
- Imagem Postgres própria (`docker/postgres`): `pgvector/pgvector:pg16` + PostGIS via apt (a imagem `postgis/postgis` não tem arm64).
- MinIO via `bitnamilegacy/minio` (a MinIO deixou de publicar imagens); buckets criados por `MINIO_DEFAULT_BUCKETS`.
- BD de teste: `DROP SCHEMA` + `migrate deploy` no `globalSetup` do Vitest (o `prisma migrate reset` recusa correr a partir de agentes de IA).
