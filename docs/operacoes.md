# Operações — Patudos

Como o código chega a `main`, o que a CI verifica, como se publica uma versão e como se opera o servidor.

## 1. Fluxo de trabalho no Git

- `main` está sempre verde e publicável. Todo o trabalho entra por pull request (`feat/…`, `fix/…`, `chore/…`).
- **Squash merge** para correções e alterações pequenas (um commit por PR).
- **Merge commit** para as fases (preserva os commits das fatias verticais, que já são Conventional Commits).
- Versões com tags anotadas `vX.Y.Z` em `main` (`git tag -a v0.4.0 -m "Fase 4" && git push origin v0.4.0`):
  a tag gera imagens `X.Y.Z` e `X.Y` e dispara o deploy (se estiver ativo).
- Hooks locais (instalados pelo `pnpm install`, via Husky):
  - `pre-commit`: `gitleaks protect --staged` (se o binário existir — `brew install gitleaks`; sem ele o
    hook avisa e continua) e `lint-staged` (ESLint `--fix` nos ficheiros de `apps/*` e `packages/shared`,
    Prettier em tudo).
  - `commit-msg`: commitlint com Conventional Commits. Âmbitos permitidos: `api`, `mobile`, `web`,
    `shared`, `config`, `docker`, `ci`, `deps`, `docs`, `release` (ou nenhum: `docs: …`).
  - Saltar um hook numa emergência: `git commit --no-verify` (a CI volta a verificar tudo).

## 2. CI (`.github/workflows/ci.yml`)

Corre em cada PR, em cada push para `main` e em tags `v*`. Um push novo no mesmo ramo cancela a execução anterior.

| Job             | O que faz                                                                                                     | Quando falha                                                                                                                                                                                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `static`        | `pnpm lint`, `pnpm typecheck`, `pnpm format:check`                                                            | Correr o mesmo localmente; `pnpm format` corrige a formatação. Erros de tipos na API depois de mudar o schema: `pnpm --filter api prisma:generate`.                                                                                                              |
| `unit`          | `pnpm test` (Vitest na api/shared/web, Jest no mobile)                                                        | `pnpm test` localmente; um só pacote: `pnpm --filter <pacote> test`.                                                                                                                                                                                             |
| `e2e`           | sobe `docker-compose.test.yml` e corre `pnpm test:e2e`                                                        | Os logs dos contentores aparecem no passo “Service logs”. Reproduzir com `pnpm test:e2e` (ver CLAUDE.md para correr um só ficheiro).                                                                                                                             |
| `prisma-drift`  | `scripts/check-migration-drift.sh`: aplica as migrações numa BD vazia e compara com `schema.prisma`           | O schema mudou sem migração: `pnpm db:migrate`. Se a diferença for um índice escrito à mão (GiST, índice parcial) que o Prisma não modela, acrescentá-lo a `KNOWN_DRIFT` no script. Localmente (com a BD de teste a correr): `scripts/check-migration-drift.sh`. |
| `audit`         | `pnpm audit --audit-level high`                                                                               | `pnpm update <pacote>` dentro da mesma major. Se não houver correção, ignorar o CVE/GHSA em `package.json` → `pnpm.auditConfig`, com a justificação na chave `"//"` e o caminho da dependência.                                                                  |
| `docker-images` | constrói as imagens da api e da web; em `main` e tags publica em `ghcr.io/<dono>/patudos-api` e `patudos-web` | Reproduzir com `docker build -f apps/api/Dockerfile .` (ou `apps/web/Dockerfile`). Tags: `sha-<commit>`, `main`, `latest` (em `main`), `X.Y.Z` e `X.Y` (tags).                                                                                                   |

Auditorias ignoradas neste momento (só alcançáveis pelo CLI do Prisma, que as fixa; retirar quando o Prisma publicar a correção):
`CVE-2026-40345` (deepmerge-ts < 8, via `@prisma/config`) e `GHSA-3f6p-5ww8-9rcr` (mysql2 < 3.22; só ligamos a PostgreSQL).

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
- Base de dados: perfil `local-db` (imagem `docker/postgres`, PostGIS + pgvector) ou uma BD gerida (precisa das
  extensões `postgis` e `vector`; basta apontar `DATABASE_URL` e tirar `local-db` de `COMPOSE_PROFILES`).
- Armazenamento: perfil `local-s3` (MinIO atrás do Caddy em `S3_HOST`) ou um fornecedor S3 externo.
- A API aplica as migrações ao arrancar (`prisma migrate deploy`).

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

| Nome                    | Tipo     | Para quê                                                                                     |
| ----------------------- | -------- | -------------------------------------------------------------------------------------------- |
| `DEPLOY_ENABLED`        | variável | `true` liga o job de deploy (sem ela o workflow é saltado e fica verde)                      |
| `API_HOST`              | variável | host público da API, usado no health check do deploy                                         |
| `NEXT_PUBLIC_SITE_URL`  | variável | URL pública da web, embutida na imagem da web no build (por omissão `http://localhost:3001`) |
| `NEXT_PUBLIC_OSM_TILES` | variável | opcional: modelo de URL dos mosaicos do mapa na web                                          |
| `DEPLOY_HOST`           | segredo  | IP ou nome do servidor                                                                       |
| `DEPLOY_USER`           | segredo  | utilizador SSH (no grupo `docker`)                                                           |
| `DEPLOY_SSH_KEY`        | segredo  | chave privada SSH (ed25519) só para o deploy; a pública em `~/.ssh/authorized_keys`          |
| `DEPLOY_PATH`           | segredo  | pasta no servidor com o `.env.prod` (ex.: `/opt/patudos`)                                    |
| `TURBO_TOKEN`           | segredo  | opcional: cache remota do Turborepo                                                          |
| `TURBO_TEAM`            | segredo  | opcional: equipa da cache remota do Turborepo                                                |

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
  `API e2e`, `migration drift`, `dependency audit`, `image (api)` e `image (web)`. No GitHub os nomes aparecem
  prefixados pelo nome do workflow (por exemplo `CI / unit tests`); só ficam disponíveis para escolher depois da
  primeira execução do workflow.
