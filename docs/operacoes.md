# Operações — Patudos

Como o código chega a `main`, o que a CI verifica, como se publica uma versão e como se opera o servidor.

Publicar na Play Store (ficha, Data safety, capturas, teste fechado, TODOs do responsável): [lancamento.md](lancamento.md).

## 1. Fluxo de trabalho no Git

- `main` está sempre verde e publicável. Todo o trabalho entra por pull request (`feat/…`, `fix/…`, `chore/…`).
- **Squash merge** para correções e alterações pequenas (um commit por PR).
- **Merge commit** para as fases (preserva os commits das fatias verticais, que já são Conventional Commits).
- Versões com tags anotadas `vX.Y.Z` em `main` (`git tag -a v0.4.0 -m "Fase 4" && git push origin v0.4.0`):
  a tag gera imagens `X.Y.Z` e `X.Y` e dispara o deploy (se estiver ativo).
- Hooks locais (`lefthook.yml`, instalados pelo `pnpm install` via `prepare`, só dentro de um repositório git (as imagens Docker não têm git); os mesmos nos três projetos):
  - `pre-commit`, em sequência: `gitleaks git --pre-commit --staged --config .gitleaks.toml` (se o binário existir —
    `brew install gitleaks`; sem ele o hook avisa e continua) e depois `lint-staged` (ESLint `--fix` nos ficheiros de
    `apps/*` e `packages/shared`, Prettier em tudo).
  - `commit-msg`: commitlint com Conventional Commits. Âmbitos permitidos: `api`, `mobile`, `web`,
    `shared`, `config`, `docker`, `ci`, `deps`, `docs`, `release` (ou nenhum: `docs: …`).
  - Num clone que ainda tem o Husky (de antes do #94), uma vez: `git config --unset core.hooksPath && pnpm install`.
    O Husky deixou o `core.hooksPath` a apontar para `.husky/_`, e o lefthook 2 recusa instalar com ele definido
    («core.hooksPath is set locally»), por isso o `pnpm install` falha até se tirar.
  - Saltar um hook numa emergência: `git commit --no-verify` (a CI volta a verificar tudo).

## 2. CI (`.github/workflows/ci.yml`)

Corre em cada PR, em cada push para `main` e em tags `v*`. Um push novo no mesmo ramo cancela a execução anterior.

| Job             | O que faz                                                                                                                                             | Quando falha                                                                                                                                                                                                                                                     |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `static`        | `pnpm lint`, `pnpm typecheck`, `pnpm format:check`                                                                                                    | Correr o mesmo localmente; `pnpm format` corrige a formatação. Erros de tipos na API depois de mudar o schema: `pnpm --filter api prisma:generate`.                                                                                                              |
| `unit`          | `pnpm test` (Vitest na api/shared/web, Jest no mobile)                                                                                                | `pnpm test` localmente; um só pacote: `pnpm --filter <pacote> test`.                                                                                                                                                                                             |
| `e2e`           | sobe `docker-compose.test.yml` e corre `pnpm test:e2e`                                                                                                | Os logs dos contentores aparecem no passo “Service logs”. Reproduzir com `pnpm test:e2e` (ver CLAUDE.md para correr um só ficheiro).                                                                                                                             |
| `web-e2e`       | sobe `docker-compose.test.yml`, aplica as migrações, corre o seed, arranca a API compilada e a web `standalone` e corre o Playwright (`apps/web/e2e`) | O relatório HTML fica no artefacto `playwright-report` (7 dias) e os logs no passo “Server logs”. Reproduzir localmente: secção 6.2.                                                                                                                             |
| `prisma-drift`  | `scripts/check-migration-drift.sh`: aplica as migrações numa BD vazia e compara com `schema.prisma`                                                   | O schema mudou sem migração: `pnpm db:migrate`. Se a diferença for um índice escrito à mão (GiST, índice parcial) que o Prisma não modela, acrescentá-lo a `KNOWN_DRIFT` no script. Localmente (com a BD de teste a correr): `scripts/check-migration-drift.sh`. |
| `audit`         | `pnpm audit --audit-level high`                                                                                                                       | `pnpm update <pacote>` dentro da mesma major. Se não houver correção, ignorar o CVE/GHSA em `package.json` → `pnpm.auditConfig`, com a justificação na chave `"//"` e o caminho da dependência.                                                                  |
| `docker-images` | constrói as imagens da api e da web; em `main` e tags publica em `ghcr.io/<dono>/patudos-api` e `patudos-web`                                         | Reproduzir com `docker build -f apps/api/Dockerfile .` (ou `apps/web/Dockerfile`). Tags: `sha-<commit>`, `main`, `latest` (em `main`), `X.Y.Z` e `X.Y` (tags).                                                                                                   |

Auditorias ignoradas neste momento (retirar cada uma quando o pacote que a traz publicar a correção; o Renovate abre o PR):

- `CVE-2026-40345` (deepmerge-ts < 8, via `@prisma/config`) e `GHSA-3f6p-5ww8-9rcr` (mysql2 < 3.22; só ligamos a PostgreSQL) — só alcançáveis pelo CLI do Prisma, que as fixa.
- `GHSA-qr28-fpjm-wq7f` (decode-uri-component ≤ 0.5.0, via `expo-router` → `query-string` 7) — a 0.5.1 é só ESM e o `query-string` 7 faz `require()` dela, por isso não dá para forçar com `overrides`; só descodifica deep links no próprio telemóvel, nunca no servidor.

Correções transitivas em `package.json` → `pnpm.overrides` (retirar quando os pais as incluírem): `cross-spawn` ≥ 7.1.0 (via `eslint`; GHSA-ghv9-86vm-4v8m, #98), `effect` ≥ 3.22.1 (via `prisma` → `@prisma/config`, que fixa a 3.20.0; GHSA-7589-6fvf-x4pw, #89), `shell-quote` (via `react-native` → `react-devtools-core`), `source-map-js` (via `postcss`), `body-parser` (via `express` 5.3.0), `node-forge` ≥ 1.4.2 (via `expo` → `@expo/cli`; seis avisos de 30-10-2026, ferramenta de desenvolvimento) e `zod` 3 do `@expo/cli` forçado para 4 (não há 3.x corrigida; os esquemas das dev tools funcionam com o 4). O `vite` é `devDependency` direta ao lado do `vitest` porque os `overrides` não chegam a peers instalados automaticamente.

A cache remota do Turborepo liga-se sozinha se existirem os segredos `TURBO_TOKEN` e `TURBO_TEAM`.

## 3. Deploy (`.github/workflows/deploy.yml`)

Dispara em tags `v*` (ou à mão em Actions → Deploy → Run workflow, com a tag da imagem). Espera até 30 min que a CI
publique as imagens dessa versão, copia `docker-compose.prod.yml`, `docker/Caddyfile`, `docker/backup/` e
`docker/postgres/` para o servidor, faz `pull` + `up -d --remove-orphans` e verifica `https://$API_HOST/health`.

Enquanto a variável `DEPLOY_ENABLED` não for `true`, o job é saltado e o workflow fica verde.

### Arquitetura em produção (`docker-compose.prod.yml`)

```
Internet ──443──▶ caddy ──▶ api:3000   (API_HOST; app móvel e chamadas diretas)
                        ├─▶ web:3000   (WEB_HOST; páginas públicas) ──▶ api:3000 (rede interna)
                        └─▶ minio:9000 (S3_HOST; só com o perfil local-s3)
                  db (perfil local-db) · backup (perfil local-db)
```

- Só o Caddy publica portas (80/443). Certificados Let's Encrypt automáticos para os hosts do `.env.prod`.
- **IP real do cliente**: o Caddy substitui `X-Forwarded-For` pelo endereço de quem lhe ligou e, na rota da API,
  acrescenta `X-Patudos-Proxy-Secret` com `PROXY_SHARED_SECRET`. A API só confia em `X-Forwarded-For` com esse
  segredo, por isso os limites por IP funcionam para a app móvel e para a web. O segredo é acrescentado do lado do
  servidor e nunca chega a nenhum cliente (um valor enviado por um cliente é substituído) — nunca o pôr na app
  móvel nem em variáveis `NEXT_PUBLIC_*`. A web recebe o IP do Caddy e reencaminha-o à API com o mesmo segredo.
- A app móvel usa `EXPO_PUBLIC_API_URL=https://<API_HOST>`.
- `WEB_BASE_URL=https://<WEB_HOST>` no `.env.prod` e a variável `NEXT_PUBLIC_SITE_URL` do GitHub com o mesmo
  valor: são o endereço impresso nos QR das coleiras, nos cartazes e nos links de partilha — nunca `localhost`, e
  as chapas já impressas continuam a apontar para o domínio antigo se ele mudar.
- Base de dados: perfil `local-db` (imagem `docker/postgres`, PostGIS + pgvector) ou uma BD gerida (precisa das
  extensões `postgis` e `vector`; basta apontar `DATABASE_URL` e tirar `local-db` de `COMPOSE_PROFILES`).
- Armazenamento: perfil `local-s3` (MinIO atrás do Caddy em `S3_HOST`) ou um fornecedor S3 externo.
- A API aplica as migrações ao arrancar (`prisma migrate deploy`).
- **Entrar com o Google** (opcional; decisões 233–254): `GOOGLE_OAUTH_CLIENT_IDS` no `.env.prod` com o ID do
  cliente OAuth **Web** (vírgulas para vários; o mesmo valor de `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` no build da app).
  Vazio = desligado (`POST /v1/auth/google` → 404 `GOOGLE_SIGN_IN_DISABLED`, `GET /v1/auth/providers` →
  `{"google":false}` e a app esconde o botão). Os IDs de cliente não são segredos (vão dentro da app), mas o
  arranque falha com um valor que não tenha a forma `<dígitos>-<id>.apps.googleusercontent.com` (p. ex. o segredo
  do cliente colado por engano — esse nunca é usado). Mudar a variável exige reiniciar a API. Com o Google ligado,
  a API precisa de **saída HTTPS para `www.googleapis.com`** (os certificados públicos com que verifica os ID
  tokens, guardados em cache pela biblioteca); nenhum dado pessoal é enviado ao Google.

### Preparar o servidor (uma vez)

1. VPS com Ubuntu 24.04 (2 vCPU / 4 GB chegam para começar), utilizador sem root com acesso por chave SSH.
2. Docker Engine + plugin compose: `curl -fsSL https://get.docker.com | sh && sudo usermod -aG docker $USER`.
3. Firewall: só 22, 80 e 443 (`sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw allow 443/udp && sudo ufw enable`).
4. DNS: registos A/AAAA de `API_HOST`, `WEB_HOST` (e `S3_HOST`) a apontar para o servidor, **antes** do primeiro arranque
   (o Caddy pede os certificados logo).
5. Pasta de deploy (a mesma de `DEPLOY_PATH`), por exemplo `/opt/patudos`: clonar o repositório lá (ou deixar o
   workflow copiar os ficheiros de compose) e criar o `.env.prod`:
   ```sh
   cp .env.prod.example .env.prod && chmod 600 .env.prod   # preencher todos os valores
   ```
   Segredos: `openssl rand -base64 48`. `GEO_FUZZ_SECRET` não deve mudar depois (desloca todos os pontos públicos).
6. Acesso às imagens: se o pacote no GHCR for privado, `docker login ghcr.io` com um token só com `read:packages`.
7. Arrancar:
   ```sh
   docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
   docker compose -f docker-compose.prod.yml --env-file .env.prod ps
   curl -f https://$API_HOST/health
   ```
   Sem imagens publicadas ainda, pode-se definir `IMAGE_TAG` para uma tag existente ou construir localmente.
8. **Primeiro administrador** — em produção não há seed, por isso nenhuma conta é `ADMIN`: sem ela a fila de
   organizações (`/admin/organizations`), a moderação e as Estatísticas respondem 403 a toda a gente. Criar a conta
   do operador na app (registo normal) e promovê-la uma vez (perfil `local-db`; com BD gerida, a mesma instrução no
   cliente SQL do fornecedor):
   ```sh
   docker compose -f docker-compose.prod.yml --env-file .env.prod exec -T db \
     psql -v ON_ERROR_STOP=1 -U patudos -d patudos -v email='operador@exemplo.pt' <<'SQL'
   UPDATE "User" SET role = 'ADMIN' WHERE email = :'email' AND status = 'ACTIVE' RETURNING id, email, role;
   SQL
   ```
   (O `psql` não substitui `:'email'` dentro de `-c`; por isso a instrução vai pelo stdin, com `exec -T`. O email
   em minúsculas, como a API o guarda.)
   Tem de devolver exatamente uma linha (`UPDATE 0` = email errado ou conta ainda por criar). A API lê o papel da BD
   a cada pedido; a app mostra as entradas de administração no Perfil quando volta a carregar o perfil (reabrir a
   app). Para retirar o papel, o mesmo com `role = 'USER'`.

### Backups e reposição (perfil `local-db`)

- O serviço `backup` faz `pg_dump | gzip` todos os dias às `BACKUP_TIME` (UTC) para o volume `backups`
  (`patudos-<data>.sql.gz`), apaga os que têm mais de `BACKUP_RETENTION_DAYS` dias e, se `BACKUP_S3_URI` estiver
  definido, copia cada ficheiro para esse bucket (cópia fora do servidor — recomendada).
- Backup manual (por exemplo antes de uma atualização):
  `docker compose -f docker-compose.prod.yml --env-file .env.prod run --rm backup once`
- Listar: `docker compose -f docker-compose.prod.yml --env-file .env.prod run --rm --entrypoint ls backup -l /backups`
- Repor (numa BD vazia; parar a API primeiro):
  ```sh
  docker compose -f docker-compose.prod.yml --env-file .env.prod stop api web
  docker compose -f docker-compose.prod.yml --env-file .env.prod exec db dropdb -U patudos patudos
  docker compose -f docker-compose.prod.yml --env-file .env.prod exec db createdb -U patudos patudos
  docker compose -f docker-compose.prod.yml --env-file .env.prod run --rm --entrypoint sh backup \
    -c 'gunzip -c /backups/patudos-AAAAMMDDTHHMMSSZ.sql.gz | psql -v ON_ERROR_STOP=1 -h db -U "$PGUSER" -d patudos'
  docker compose -f docker-compose.prod.yml --env-file .env.prod start api web
  ```
- Testar a reposição de vez em quando numa máquina à parte — um backup que nunca foi reposto não conta.
- As fotos (MinIO, volume `minio-data`) não entram neste backup: com `local-s3`, copiar o volume ou usar
  replicação do bucket; com um fornecedor externo, ativar versionamento no bucket `public`.
- BD gerida: usar os backups do fornecedor (o serviço `backup` só existe com `local-db`).

### Reverter uma versão

Actions → Deploy → Run workflow com a tag anterior (por exemplo `0.3.2`). As migrações não são revertidas: uma
migração destrutiva precisa de um plano próprio antes da tag.

## 4. Segredos e variáveis do GitHub

Settings → Secrets and variables → Actions.

| Nome                     | Tipo     | Para quê                                                                                     |
| ------------------------ | -------- | -------------------------------------------------------------------------------------------- |
| `DEPLOY_ENABLED`         | variável | `true` liga o job de deploy (sem ela o workflow é saltado e fica verde)                      |
| `API_HOST`               | variável | host público da API, usado no health check do deploy                                         |
| `NEXT_PUBLIC_SITE_URL`   | variável | URL pública da web, embutida na imagem da web no build (por omissão `http://localhost:3001`) |
| `NEXT_PUBLIC_OSM_TILES`  | variável | opcional: modelo de URL dos mosaicos do mapa na web                                          |
| `NEXT_PUBLIC_SENTRY_DSN` | variável | opcional: DSN do projeto Sentry da web, embutido na imagem da web (secção 8)                 |
| `DEPLOY_HOST`            | segredo  | IP ou nome do servidor                                                                       |
| `DEPLOY_USER`            | segredo  | utilizador SSH (no grupo `docker`)                                                           |
| `DEPLOY_SSH_KEY`         | segredo  | chave privada SSH (ed25519) só para o deploy; a pública em `~/.ssh/authorized_keys`          |
| `DEPLOY_PATH`            | segredo  | pasta no servidor com o `.env.prod` (ex.: `/opt/patudos`)                                    |
| `TURBO_TOKEN`            | segredo  | opcional: cache remota do Turborepo                                                          |
| `TURBO_TEAM`             | segredo  | opcional: equipa da cache remota do Turborepo                                                |

O `GITHUB_TOKEN` chega para publicar no GHCR (os jobs pedem `packages: write` só onde é preciso). O deploy corre no
environment `production` — pode-se exigir aprovação manual em Settings → Environments.

## 5. Renovate e CodeRabbit (o dono do repositório instala)

- **Renovate**: instalar a app <https://github.com/apps/renovate> só neste repositório. Aceitar o PR de
  onboarding; a configuração está em `renovate.json` (fins de semana, fuso Europe/Lisbon, PRs agrupados: `expo`,
  `nestjs`, `prisma`, `next`, `dev tooling`, `github actions`; majors do Expo/React Native, Prisma e Next ficam de
  fora — fazem-se à mão, o Expo com `pnpm --filter mobile exec expo install --fix`; manutenção do lockfile no dia 1
  de cada mês; etiqueta `deps`). Criar a etiqueta `deps` se não existir.
- **CodeRabbit**: instalar a app <https://github.com/apps/coderabbitai> neste repositório. A configuração está em
  `.coderabbit.yaml` (revisões em inglês, perfil `assertive`, regras de privacidade da API, i18n/acessibilidade do
  mobile, env só de servidor na web; ignora lockfile, gerados e `dist`).
- Proteção de `main` (Settings → Branches): exigir PR e os checks `lint · typecheck · format`, `unit tests`,
  `API e2e`, `web e2e (Playwright)`, `migration drift`, `dependency audit`, `image (api)` e `image (web)`. No GitHub os nomes aparecem
  prefixados pelo nome do workflow (por exemplo `CI / unit tests`); só ficam disponíveis para escolher depois da
  primeira execução do workflow.

## 6. Testes além dos unitários

### 6.1 Contrato OpenAPI ↔ zod (`apps/api/test/contract.e2e-spec.ts`)

Corre com o `pnpm test:e2e`. Gera o documento OpenAPI (o mesmo de `/docs`, `createOpenApiDocument` em
`src/app.setup.ts`) e compara, para cada rota da lista `CONTRACTS`, o schema da resposta com o schema zod
partilhado que os clientes usam (`z.toJSONSchema`): nomes das propriedades, obrigatoriedade, `null`, tipos
primitivos e enums, recursivamente e com os `$ref` resolvidos. Quando falha, a mensagem diz o caminho
(`items[].animal.name: required in zod=true, in API=false`); corrige-se o DTO (falta `@ApiProperty`,
`nullable`, `required: false`) ou o schema zod, conforme o lado que está errado. Uma rota nova com resposta JSON
entra na lista `CONTRACTS`.

### 6.2 Web — Playwright (`apps/web/e2e`)

Testa a página pública `/a/[slug]` contra uma web e uma API a correr com o seed: nome, faixa de estado e mapa,
“Vi este animal” (201 pelo route handler + mensagem de sucesso + contagem de avistamentos a subir), honeypot
(mensagem de sucesso sem linha nova) e 404. `qr.spec.ts` testa a página da coleira `/q/[token]` com o token do
Bolinhas lido pela API da dona (login `ana.silva@patudos.dev`): nome, dono/a, faixa do alerta ativo, formulário
sem mapa até “Escolher no mapa”, “Encontrei este animal” (201 + leitura nova na caixa da dona), honeypot (204, sem
leitura), link “Vi este animal” para o formulário do alerta, 404 para um token desconhecido e para o token antigo
depois de a dona regenerar o código (o último teste regenera o código do Bolinhas na BD usada). `org-page.spec.ts` testa `/o/associacao-patas-de-exemplo` (nome, selo, `tel:`, site com
`rel="noopener noreferrer nofollow"`, "Como chegar", horário, mapa com um marcador, animais recolhidos, imagem OG,
sem `noindex`) e confirma, com o NIF e o email lidos pela API de admin (`ana.silva@`), que nenhum aparece na página;
`/o/canil-municipal-de-exemplo` (em análise) e um slug desconhecido dão 404.

```sh
pnpm --filter web exec playwright install chromium   # uma vez
docker compose up -d && pnpm seed                    # web em :3001, API em :3000
pnpm --filter web test:e2e
# outra web/API: PLAYWRIGHT_BASE_URL=http://localhost:3002 PLAYWRIGHT_API_URL=http://localhost:3010 pnpm --filter web test:e2e
```

Cada teste manda um `X-Forwarded-For` aleatório para ter um balde próprio no `THROTTLE_PUBLIC_LIMIT` (5/hora por
IP) — só funciona com a web e a API com o mesmo `PROXY_SHARED_SECRET` (o compose de dev já o faz). Com uma
imagem da API anterior à decisão 31 os formulários acabam em 429 à terceira corrida numa hora. O relatório fica
em `apps/web/playwright-report` (`pnpm --filter web exec playwright show-report`).

### 6.3 Mobile — Maestro (`apps/mobile/.maestro`)

Fluxos dos caminhos de emergência: `login`, `create-alert` (cria com os valores por omissão e cancela no fim, para
poder repetir), `add-sighting` (Rui abre o alerta “Bolinhas” da Ana e envia um avistamento) e `found-report`
(espécie/porte/cor/sexo/situação → correspondências imediatas ou a caixa “sem correspondências”); da Fase 4, `qr`
(a Ana abre a **Coleira QR** do Bolinhas, vê o PNG e o URL e partilha o PDF; nunca toca em **Regenerar**, para não invalidar o token do seed); da Fase 5, `health` (a Ana abre o separador **Saúde** do Bolinhas, cria a vacina "Leptospirose Maestro" com **Daqui a 1 mês**, encontra-a em **Próximos cuidados** pelo cartão do Perfil e apaga-a — repetível sem limpar a BD). Usam `testID`s
(listados no cabeçalho de cada fluxo), não textos, exceto o nome do animal do seed e o estado do alerta.

```sh
curl -Ls "https://get.maestro.mobile.dev" | bash      # instala em ~/.maestro/bin (precisa de Java 17+)
pnpm --filter mobile dev                             # Metro em :8081 (sem CI=1)
maestro test apps/mobile/.maestro                    # todos, pela ordem do config.yaml (emulador)
maestro test apps/mobile/.maestro/login.yaml         # um só
# telemóvel físico com adb reverse tcp:8081 tcp:8081: sem localização simulada, usa o GPS do telemóvel
maestro test -e METRO_URL=http%3A%2F%2Flocalhost%3A8081 -e MOCK_LOCATION=false apps/mobile/.maestro
```

Precisam de um dev build com os módulos nativos da Fase 3 e do Sentry instalado no emulador/telemóvel e da API
com o seed. O `login.yaml` entra com `EMAIL`/`PASSWORD`/`DISPLAY_NAME` (por omissão o Rui); o `qr` passa os da Ana
(e o `health`) por `runFlow env`. Pela mesma razão que abaixo, o `login.yaml` não tem `env:` (um `env:` no próprio fluxo ganhava ao
do chamador e o `qr` entrava como Rui). O que o `subflows/open-app.yaml` (entrada de todos os fluxos) faz (os parâmetros `METRO_URL` e
`MOCK_LOCATION` não têm `env:` no fluxo, de propósito: um valor em `env:` ganha ao `-e`, e os valores por omissão
aplicam-se dentro dos comandos):

- **Localização simulada no Porto** (`setLocation`, com `MOCK_LOCATION=true` por omissão). A app só aceita uma
  posição com menos de 5 min e, sem ela, espera até `LOCATION_TIMEOUT_MS` (15 s) por um fix novo, que um emulador
  parado nunca dá. O `setLocation` do Maestro usa a consola do emulador e chegou à app (ao contrário do
  `adb emu geo fix`, que o CLAUDE.md diz ser ignorado pelo fornecedor da Google). Os fluxos só precisam de estar
  "no Porto", não de uma posição exata. **Num telemóvel físico o `setLocation` não funciona**: passar
  `-e MOCK_LOCATION=false`; o `add-sighting` só encontra o alerta "Bolinhas" se o telemóvel estiver perto do Porto.
- Fecha o menu de desenvolvimento que o dev client abre depois do `clearState`.
- Fecha o toast de LogBox do `ContextNavigator` se aparecer. É um **passo defensivo, não exercitado**: o toast
  partiu uma execução mas não voltou a aparecer nas seguintes, por isso o caminho tocar → "Dismiss" nunca correu.

Nos ecrãs com mapa o scroll faz-se com `subflows/scroll-to-id.yaml` / `scroll-to-text.yaml`: o
`scrollUntilVisible` arrasta a partir do meio do ecrã, em cima do `MapView`, e mexe no mapa em vez do formulário.

O `add-sighting` e o `found-report` deixam dados no dev DB (um avistamento no alerta "Bolinhas" e um relato aberto
do Rui, com a nota `Maestro <timestamp>`); os relatos fecham-se com `PATCH /v1/found-reports/:id
{"status":"CLOSED"}`. No emulador Pixel 9 Pro XL (27/09/2026) a suite completa demorou ~9 min: login ~1 min,
create-alert ~2 min, add-sighting ~2,5–3 min, found-report ~3 min, qr ~1,5 min. `maestro check-syntax <ficheiro>` valida um
fluxo sem dispositivo. Não correm na CI (precisariam de um emulador com aceleração e de um build nativo por
execução).

## 7. Testes de carga (`apps/api/load/public-smoke.js`)

Smoke test com [k6](https://k6.io) dos endpoints anónimos que um alerta partilhado recebe: dados da página pública,
mapa e cartaz PDF. 20 VUs durante 30 s; falha se o p95 passar 500 ms ou mais de 1 % dos pedidos falharem. Não corre
na CI — corre-se à mão antes de uma versão com mudanças nesses endpoints, ou contra produção fora de horas.

```sh
brew install k6
# local, API do compose com o seed (PROXY_SHARED_SECRET de dev do compose)
PROXY_SECRET=dev-only-proxy-secret-change-me k6 run apps/api/load/public-smoke.js
# outro servidor / alerta concreto
BASE_URL=https://api.example.pt SLUG=bolinhas-abc123 PROXY_SECRET=<PROXY_SHARED_SECRET> k6 run apps/api/load/public-smoke.js
```

`PROXY_SECRET` (o `PROXY_SHARED_SECRET` da API) faz cada iteração levar um `X-Forwarded-For` diferente, como
visitantes distintos atrás da web/Caddy. **Sem ele** todos os pedidos saem do mesmo IP e batem no limite global
anónimo `THROTTLE_DEFAULT_LIMIT` (120/min por IP): ~80 % de 429 e o limiar de erros falha (o script avisa no
arranque). Isso só prova que o limite funciona, não mede latência. Em produção isto só é possível dentro da rede do servidor (o Caddy
substitui o cabeçalho); de fora, subir temporariamente `THROTTLE_DEFAULT_LIMIT`.

Referência (27-09-2026, MacBook, API local com o seed, `PROXY_SECRET` definido): 1591 pedidos, 0 % de erros,
p95 global 135 ms (alerta 89 ms, mapa 27 ms, cartaz 376 ms). O cartaz (pdfkit + fotos) é o mais pesado.

## 8. Observabilidade

### Sentry (opcional em todas as apps; sem DSN nada é inicializado)

1. Em <https://sentry.io> (o plano gratuito chega; escolher a região de dados da UE ao criar a organização, por causa do RGPD) criar a
   organização e três projetos: `patudos-api` (Node/NestJS), `patudos-web` (Next.js) e `patudos-mobile`
   (React Native). Cada um dá um DSN.
2. **API**: `SENTRY_DSN` no `.env.prod` (e opcionalmente `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE`,
   `SENTRY_TRACES_SAMPLE_RATE`). `src/instrument.ts` inicializa antes do Nest; o `AllExceptionsFilter` envia só os
   5xx (a resposta continua `{ statusCode, code, message }`, há um e2e que o garante). Não são enviados
   utilizadores, cabeçalhos, corpos, query strings nem parâmetros SQL.
3. **Web**: variável do repositório `NEXT_PUBLIC_SENTRY_DSN` (entra na imagem no build, é usada pelo browser) e
   `WEB_SENTRY_DSN` no `.env.prod` para o servidor (pode ser o mesmo DSN). O nome do ambiente no browser vem de
   `NEXT_PUBLIC_SENTRY_ENVIRONMENT` (build arg da imagem, por omissão `production`; em local, `apps/web/.env`);
   no servidor, de `SENTRY_ENVIRONMENT`. Source maps: só com
   `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` e `SENTRY_PROJECT` no ambiente do `next build` (sem eles o upload é
   desligado; a imagem Docker não os recebe).
4. **Mobile**: `EXPO_PUBLIC_SENTRY_DSN` em `apps/mobile/.env` (local) ou nas variáveis EAS do ambiente
   (`eas env:create --environment preview --name EXPO_PUBLIC_SENTRY_DSN --value …`). O SDK tem código nativo:
   **é preciso um build novo** (`pnpm --filter mobile android` ou `eas build`). Para symbolicar os erros de
   builds de release: segredo EAS `SENTRY_AUTH_TOKEN` + `SENTRY_ORG`/`SENTRY_PROJECT` e retirar
   `SENTRY_DISABLE_AUTO_UPLOAD` do `eas.json`. O bundle JS só sai com os debug IDs que o Sentry precisa se houver um `apps/mobile/metro.config.js` com `getSentryExpoConfig` (de `@sentry/react-native/metro`) — hoje não existe (o Expo usa a configuração por omissão); criá-lo quando se ligar o upload.
5. Alertas no Sentry: “new issue” e “regression” por email; um alerta de volume (> 20 eventos/h) na API.
6. RGPD (lacuna G11 do pacote de lançamento; a política de privacidade já o afirma): organização criada na **região de
   dados da UE** e, em cada um dos três projetos, **Settings → Security & Privacy → "Prevent Storing of IP
   Addresses"** ligado. O prazo de retenção do plano vai para o marcador `[PRAZO DO SENTRY]` da política
   (`apps/web/src/lib/legal/privacy.ts`). Sem isto, deixar os DSN vazios e tirar o Sentry da política e do Data
   safety ([lancamento.md](lancamento.md) §8).

### Uptime

Um monitor externo (UptimeRobot ou Better Stack, gratuitos) a cada 1–5 min em `https://<API_HOST>/health`
(200 com `db: true`) e em `https://<WEB_HOST>/` (200), com aviso por email/Telegram. O `/health` já verifica a
BD e o PostGIS; o compose de produção reinicia os contentores que falham o healthcheck.

### Logs

`docker compose -f docker-compose.prod.yml --env-file .env.prod logs -f api web` (pino em JSON na API). Os logs
dos contentores vão para o `journald` do servidor (configuração abaixo); o `docker compose logs` continua a funcionar.

**O que fica nos logs e por quanto tempo** (RGPD; auditoria 26-10-2026, CODE-03). Cada pedido HTTP da API regista
só o método, o caminho **sem query string** (as consultas "perto de mim" e o mapa levam a posição GPS em `lat`/`lng`/`bbox`),
o id do pedido, o estado da resposta e um `ipHash` (o mesmo `hashIp` com `IP_HASH_SECRET` usado na BD) — nunca o IP
em claro, o `X-Forwarded-For`, o `X-Real-IP`, o `Authorization`, os cookies nem o `X-Patudos-Proxy-Secret`
(`apps/api/src/common/logging.ts`, com teste unitário). O Caddy não tem `log` no `Caddyfile`, por isso não escreve
access logs; se for ligado, usar `format filter` para retirar `request.remote_ip`, `request.headers` e a query.
Retenção: no máximo **14 dias** de logs da API e da web, **por idade** — é o que a política de privacidade promete.
Uma rotação só por tamanho (`max-size`/`max-file`) não chega: com pouco tráfego, 100 MB de JSON são meses de pedidos
(decisão 224). Configurar no servidor, uma vez:

1. `/etc/docker/daemon.json` com `{"log-driver": "journald"}`, `sudo systemctl restart docker` e recriar os
   contentores (`docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --force-recreate`).
2. `/etc/systemd/journald.conf.d/patudos.conf`:

   ```ini
   [Journal]
   Storage=persistent
   MaxFileSec=1day
   MaxRetentionSec=12day
   ```

   e `sudo systemctl restart systemd-journald`. Com um ficheiro por dia e a limpeza feita em cada rotação diária,
   nenhuma entrada passa dos 14 dias (12 + o dia do ficheiro + o dia até à limpeza seguinte).

3. Verificar ao fim de uns dias: `journalctl -o short-iso CONTAINER_NAME=<nome do contentor da api> | head -1` —
   a data da primeira linha não pode ter mais de 14 dias.

Não enviar os logs para serviços externos sem rever esta lista. Um pedido de apagamento de conta não precisa de tocar nos logs,
porque não guardam nada que identifique diretamente a pessoa.

## 9. Telemóvel real e builds EAS

Guia passo a passo para o Galaxy S24 (USB, rede local, chaves, dev build, push, checklist dos fluxos da Fase 3):
[docs/testar-no-telemovel.md](testar-no-telemovel.md). Perfis EAS em `apps/mobile/eas.json`.

## 10. Locais OSM (importação manual)

A orientação "Leva-o a um veterinário para ler o microchip (SIAC)" lista veterinários, abrigos e canis municipais
perto de um ponto (`GET /v1/places/nearby`): as organizações verificadas da Patudos mais os locais do
OpenStreetMap guardados na tabela `Place`. Estes chegam **só** por uma importação manual a partir da Overpass API
(`apps/api/src/places/import/`) — nunca em runtime, nunca no seed (o seed tem 7 locais fictícios com `osmId`
negativo, que a importação nunca apaga).

**Quando correr**: antes do lançamento e, depois, de poucos em poucos meses (os veterinários mudam pouco). Uma
consulta por execução, fora de horas: a [política de uso da Overpass](https://dev.overpass-api.de/overpass-doc/en/preface/commons.html)
pede poucos pedidos pesados e um `User-Agent` identificável (o script envia
`Patudos-places-import/1.0 (+https://github.com/RafaelFerraz2002/patudos)`). Para repetir sem voltar a carregar a
Overpass, guardar a resposta e usar `--file`.

**Localmente** (precisa do `@patudos/shared` compilado, como o `pnpm dev`, e de `apps/api/.env`):

```bash
pnpm --filter api places:import -- --dry-run     # descarrega, faz o parse e mostra o resumo; não escreve
pnpm --filter api places:import                  # escreve numa transação (upsert + apaga o que saiu do OSM)
```

**Produção** (o script está no `dist` da imagem; o `DATABASE_URL` já está no ambiente do contentor):

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod exec api \
  node apps/api/dist/places/import/import-osm-places.js --dry-run
docker compose -f docker-compose.prod.yml --env-file .env.prod exec api \
  node apps/api/dist/places/import/import-osm-places.js
```

Flags: `--dry-run` (nada é escrito), `--allow-shrink` (ver abaixo), `--file <overpass.json>` (uma resposta
guardada em vez da rede). `OVERPASS_URL` muda o servidor (por omissão `https://overpass-api.de/api/interpreter`).
Código de saída ≠ 0 em qualquer falha (rede, resposta parcial, recusa).

**O que o resumo deve mostrar**: `parsed`, `skipped` por motivo (`unnamed` — locais sem nome, ignorados —,
`noPoint`, `duplicate`, `excluded`, `unknownKind`, `notPets` — abrigos só de fauna selvagem, aves ou cavalos), totais por tipo e por região (continente / Madeira / Açores) e
quantas linhas importadas já há na BD. Ordem de grandeza no `--dry-run` de 30-10-2026: **638** locais (552
veterinários, 52 abrigos, 34 canis municipais; 591 no continente, 32 na Madeira, 15 nos Açores) e 112 sem nome.
Um aviso aparece se a Madeira ou os Açores ficarem a 0 (a consulta da área falhou).

**Proteções**: a escrita é uma transação; é recusada se a resposta trouxer menos de 70 % das linhas OSM atuais
(a Overpass às vezes devolve resultados parciais) — confirmar no OSM que a queda é real e só então repetir com
`--allow-shrink`; uma resposta vazia nunca é escrita; respostas 200 com erro no `remark` (tempo ou memória
esgotados) são recusadas, também quando vêm de `--file`; 429/504 têm uma nova tentativa ao fim de 60 s.

**Pedidos de remoção** (ex.: um veterinário que trabalha em casa e não quer aparecer): acrescentar o elemento a
`EXCLUDED_OSM_ELEMENTS` em `apps/api/src/places/import/excluded.ts` (com data e motivo), fazer deploy e correr a
importação — a linha é apagada e não volta. Pedir também que corrija o OSM, que é a fonte.

**Licença**: os dados do OpenStreetMap são © contribuidores do OpenStreetMap, licença
[ODbL](https://www.openstreetmap.org/copyright). Qualquer UI que liste locais `OSM` mostra
"© contribuidores do OpenStreetMap" com ligação a `https://www.openstreetmap.org/copyright` (chave i18n
`places.attribution`). Os locais são dados públicos de negócios: sem impacto no export nem no apagar conta (RGPD).
