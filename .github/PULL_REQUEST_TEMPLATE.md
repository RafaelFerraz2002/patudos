## O quê e porquê

<!-- Resumo curto da alteração e da motivação. Ligar a fase do PLAN.md, se aplicável. -->

## Checklist

- [ ] Testes unitários adicionados/atualizados (`pnpm test`)
- [ ] e2e da API cobre a alteração, incluindo acesso alheio 403/404 (`pnpm test:e2e`)
- [ ] Migração Prisma criada e revista, se o schema mudou (o job `prisma-drift` passa)
- [ ] Documentação atualizada (`PLAN.md`, `CLAUDE.md`, `.env.example`, `docs/`)
- [ ] Privacidade: sem entidades Prisma nas respostas; microchip/email/telefone/localização exata só para quem tem direito
- [ ] Textos novos via i18n (pt-PT e en) e acessibilidade (≥ 44 pt, `accessibilityLabel`)
