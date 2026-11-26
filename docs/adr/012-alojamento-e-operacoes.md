# ADR-012: Alojamento e operações

- **Estado:** Aceite
- **Data:** 2026-09-27 (logs revistos no pacote de lançamento, 30-10-2026)
- **Ticket:** [#87](https://github.com/RafaelFerraz2002/patudos/issues/87)
- **Origem:** registado a posteriori a partir de [`docs/operacoes.md`](../operacoes.md) §3 e §8 e das decisões 224 e 259 do §8 do [`PLAN.md`](../../PLAN.md). O fornecedor do servidor está em aberto no [#70](https://github.com/RafaelFerraz2002/patudos/issues/70).

## Contexto

A API é um monólito com uma instância (ADR-002), com Postgres (PostGIS + pgvector), armazenamento S3 e uma web Next.js. A política de privacidade promete no máximo 14 dias de logs.

## Opções consideradas

- **Base de dados no próprio servidor ou gerida**: as duas ficam possíveis, por perfil (`local-db` ou `DATABASE_URL` de uma BD gerida com `postgis` e `vector`).
- **MinIO no próprio servidor ou um fornecedor S3 externo**: as duas ficam possíveis, por perfil (`local-s3`).
- **Rotação dos logs por tamanho** (`max-size`/`max-file`): rejeitada, porque com pouco tráfego guardava meses de pedidos (decisão 224).

## Decisão

- **Produção com Docker Compose** (`docker-compose.prod.yml`): Caddy à frente da API e da web (e do MinIO, com `local-s3`). Só o Caddy publica portas (80/443), com certificados Let's Encrypt automáticos. A API lê toda a configuração do `.env.prod` (decisão 259).
- **Deploy por tag** `v*` (`.github/workflows/deploy.yml`): espera pelas imagens da CI, copia os ficheiros para o servidor, faz `pull` + `up -d` e verifica `/health`. Fica desligado enquanto `DEPLOY_ENABLED` não for `true`. A API aplica as migrações ao arrancar.
- **Reverter** é fazer deploy da tag anterior; as migrações não se revertem, por isso uma migração destrutiva precisa de um plano próprio antes da tag.
- **Backups** (com `local-db`): `pg_dump` diário, com retenção por dias e cópia opcional para fora do servidor (`BACKUP_S3_URI`, recomendada). As fotos não entram neste backup.
- **Logs:** sem query strings nem IP em claro (só `ipHash`); o Caddy não escreve access logs. Retenção de no máximo 14 dias, por idade, no `journald` do servidor (decisão 224).
- O fornecedor do servidor fica para um ADR novo, quando o #70 fechar.

## Consequências

- O mesmo compose serve um servidor com tudo dentro ou um servidor com BD e S3 geridos; muda-se por perfis e variáveis.
- A retenção dos logs e os backups dependem de configuração feita uma vez no servidor, fora do repositório (`docs/operacoes.md` §3 e §8).
- As fotos precisam de uma cópia à parte (volume, replicação ou versionamento do bucket).
