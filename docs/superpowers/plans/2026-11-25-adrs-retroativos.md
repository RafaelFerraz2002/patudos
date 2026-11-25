# ADRs retroativos do Patudos — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Registar as decisões de arquitetura já tomadas no Patudos como 12 ADRs em `docs/adr/`, no formato do senior-care, sem mudar nenhuma decisão.

**Architecture:** Só documentação. Cada ADR resume decisões do `PLAN.md` e aponta para elas. Três PRs por tema; o último liga o `CLAUDE.md` e o `PLAN.md` a `docs/adr/`.

**Tech Stack:** Markdown, Prettier (`pnpm format:check`), `gh`.

**Spec:** `docs/superpowers/specs/2026-11-25-adrs-retroativos-design.md`

## Global Constraints

- Português de Portugal. Nomes de código, ficheiros e variáveis entre crases, como no `PLAN.md`.
- Ficheiros `docs/adr/NNN-titulo-curto.md` (kebab-case, sem acentos), numeração 001–012 fixa (tabela abaixo).
- Cabeçalho de cada ADR, por esta ordem: `# ADR-NNN: Título`, depois `- **Estado:** Aceite`, `- **Data:** AAAA-MM-DD`, `- **Ticket:** [#87](https://github.com/RafaelFerraz2002/patudos/issues/87)`, `- **Origem:** registado a posteriori a partir do PLAN.md …`.
- Secções, por esta ordem: `## Contexto`, `## Opções consideradas`, `## Decisão`, `## Consequências`.
- Nada que não esteja no `PLAN.md`, no `CLAUDE.md`, em `docs/operacoes.md` ou no código. Alternativas não registadas → «Não registadas na altura.» Nunca inventar um porquê.
- Cada número de decisão citado existe no §8 (1–277).
- Branch `docs/#87-adrs-retroativos`. Commits e títulos de PR em Conventional Commits (`docs(adr): …`). **Sem** rodapé «Generated with Claude Code», sem link da sessão e sem linha `Claude-Session` (regra 4 do `CLAUDE.md`).
- PR com o template do repositório. PR 1 e 2: `Refs #87`; PR 3: `Closes #87`. Nunca merge: só o dono.
- O ticket fica «Em curso» até ao PR 3; ao abrir o PR 3: `scripts/ticket-status.sh 87 "Em revisão"`.

## Review Focus

1. **ADR que contradiz a fonte** (o mais provável): um resumo que generaliza («nunca», «sempre») o que o `PLAN.md` diz com exceções. O revisor relê cada decisão citada e confirma cada frase da secção Decisão.
2. **Decisão substituída citada como atual**: o §8 tem decisões que substituem outras (ex.: 44 substitui o desvio de 1 e os 0,1 km de 15; 134 revê 105; 276 resolve 210). O ADR descreve o estado atual e diz qual substituiu qual.
3. **Porquê inventado**: «Opções consideradas» com alternativas que não aparecem nas fontes.
4. **Data errada**: a data tem de vir da fase/revisão no `PLAN.md` ou do `git log` (`git log --diff-filter=A -S '<texto da decisão>' -- PLAN.md`), não do dia de hoje.
5. **Ligações partidas**: caminhos relativos para `../../PLAN.md`, `../operacoes.md` e entre ADRs.

## Tabela dos ADRs (fontes a ler antes de escrever)

| ADR | Ficheiro                               | PR  | Fontes                                                                                                                                |
| --- | -------------------------------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 001 | `001-stack-e-monorepo.md`              | 1   | PLAN §1 (árvore e apps), Fase 0 (§7), §8: 5, 8, 10, 11; respostas às perguntas bloqueantes (§8, fim)                                  |
| 002 | `002-monolito-sem-filas.md`            | 1   | PLAN §1 («API = monólito», «Sem filas»), §8: 24, 154; §9 (riscos em-processo); `CLAUDE.md` (convenção `@Cron`)                        |
| 008 | `008-correspondencia-matchstrategy.md` | 1   | PLAN §4, §8: 23, 32, 55; `CLAUDE.md` («Correspondência atrás da interface»)                                                           |
| 009 | `009-contratos.md`                     | 1   | PLAN §1 («Contratos», «i18n»: erros por `code`), §6; §8: 14                                                                           |
| 003 | `003-autenticacao-e-limites.md`        | 2   | PLAN §1 («Auth», «Rate limiting», «Emails»), §8: 19, 31, 42, 43, 233–240, 242, 258, 265, 266, 269, 270; §9 (rate limiting em memória) |
| 004 | `004-privacidade-localizacao.md`       | 2   | PLAN §2, §5, §8: 1, 2, 3, 15, 20, 21, 29, 44, 50, 125, 127, 129, 223                                                                  |
| 005 | `005-fotos.md`                         | 2   | PLAN §1 («Ficheiros»), §8: 4, 12, 13, 210, 276                                                                                        |
| 006 | `006-visibilidade-e-dados-pessoais.md` | 2   | PLAN §2, §8: 16, 17, 45, 74, 122, 200, 222, 275; `CLAUDE.md` (DTOs explícitos, `post-visibility.ts`)                                  |
| 007 | `007-chat.md`                          | 2   | PLAN §1 («Chat»), §8: 6, 27, 36, 47, 48                                                                                               |
| 010 | `010-offline-e-idempotencia.md`        | 2   | PLAN §1 («Offline»), §8: 22, 38, 156                                                                                                  |
| 011 | `011-testes.md`                        | 3   | §8: 7, 9, 34, 118, 167, 254; `CLAUDE.md` (BD de teste)                                                                                |
| 012 | `012-alojamento-e-operacoes.md`        | 3   | `docs/operacoes.md`, §8: 224, 259; ticket #70 (fica de fora: fornecedor)                                                              |

Se, ao ler as fontes, aparecer outra decisão do §8 que pertence claramente a um ADR, acrescenta-se à linha **Origem** desse ADR e diz-se no relatório da tarefa.

## Verificação comum (usada em todas as tarefas de ADR)

Correr na raiz da worktree, com `F=docs/adr/NNN-….md`:

```bash
for h in '- **Estado:** Aceite' '- **Data:** ' '- **Ticket:** [#87]' '- **Origem:** ' '## Contexto' '## Opções consideradas' '## Decisão' '## Consequências'; do grep -qF -- "$h" "$F" || echo "FALTA: $h"; done
grep -oE 'decis(ão|ões) [0-9, –e]+' "$F" | grep -oE '[0-9]+' | awk '$1>277{print "NÃO EXISTE: " $1}'
grep -oE '\]\(\.[^)#]+' "$F" | sed 's/](//' | while read -r l; do [ -e "docs/adr/$l" ] || echo "LIGAÇÃO PARTIDA: $l"; done
"$HOME/Desktop/Rich baby/Lost&Found/node_modules/.bin/prettier" --check "$F"
```

Esperado: nenhuma linha `FALTA`, `NÃO EXISTE` ou `LIGAÇÃO PARTIDA`, e o Prettier diz «All matched files use Prettier code style!».

---

### Task 1: `docs/adr/README.md`

**Files:**

- Create: `docs/adr/README.md`

**Interfaces:**

- Produces: o índice (tabela `| ADR | Título | Estado | Ticket |`) a que cada tarefa seguinte acrescenta a sua linha.

- [ ] **Step 1:** Escrever o README a partir do do senior-care (`~/Desktop/Rich baby/CoopHousing/senior-care-platform/docs/adr/README.md`): o mesmo parágrafo de abertura, as mesmas regras, mais uma regra: «Os ADR-001 a 012 foram registados a posteriori (#87) a partir do `PLAN.md`; o `PLAN.md` mantém-se como histórico e notas de implementação.» Índice vazio (só o cabeçalho). O modelo inclui a linha opcional `- **Origem:**`.
- [ ] **Step 2:** `prettier --check docs/adr/README.md` (caminho como na Verificação comum). Esperado: passa.
- [ ] **Step 3:** Commit com o desenho e o plano: `git add docs/adr/README.md docs/superpowers && git commit -m "docs(adr): índice e regras dos ADRs"`.

### Tasks 2–5 (PR 1): ADR-001, 002, 008, 009 · Tasks 6–11 (PR 2): ADR-003, 004, 005, 006, 007, 010 · Tasks 12–13 (PR 3): ADR-011, 012

Uma tarefa por ADR, pela ordem da lista. Cada uma:

**Files:**

- Create: `docs/adr/<ficheiro da tabela>`
- Modify: `docs/adr/README.md` (uma linha no índice)

- [ ] **Step 1:** Ler todas as fontes da linha da tabela (no `PLAN.md`, `grep -nE '^N\. ' PLAN.md` dá a linha de cada decisão N).
- [ ] **Step 2:** Escrever o ADR com o cabeçalho e as secções das Global Constraints. **Contexto:** o problema e as restrições, como estão nas fontes. **Opções consideradas:** só as registadas. **Decisão:** o estado atual, com o porquê das fontes e a indicação de decisões substituídas. **Consequências:** o que fica mais fácil e mais difícil e os riscos (do §9, quando houver). Curto: o detalhe fica no `PLAN.md`, para onde o ADR aponta.
- [ ] **Step 3:** Acrescentar a linha ao índice do README.
- [ ] **Step 4:** Correr a Verificação comum. Esperado: limpa.
- [ ] **Step 5:** Commit: `git add docs/adr && git commit -m "docs(adr): ADR-NNN <título em minúsculas>"`.

No ADR-012, a secção Decisão termina com: «O fornecedor do servidor fica para um ADR novo, quando o #70 fechar.»

### Task 14: Ligações no `CLAUDE.md` e no `PLAN.md` (PR 3)

**Files:**

- Modify: `CLAUDE.md` (secção «## Decisões tomadas …»)
- Modify: `PLAN.md` (topo do §8)

- [ ] **Step 1:** No `CLAUDE.md`, a frase de abertura da secção passa a: «Decisões de arquitetura: `docs/adr/` (começa pelo `docs/adr/README.md`). **Não contrariar um ADR aceite**; se algo pedir uma mudança, propõe-se um ADR novo. Resumo abaixo; detalhe e porquê no ADR e no PLAN.md §8.» As linhas do resumo ficam.
- [ ] **Step 2:** No topo do §8 do `PLAN.md`, uma linha: «As decisões de arquitetura estão resumidas em ADRs (`docs/adr/`, #87). Esta lista continua a ser o registo completo.»
- [ ] **Step 3:** `prettier --check CLAUDE.md PLAN.md docs/adr`. Esperado: passa.
- [ ] **Step 4:** Commit: `git commit -am "docs: apontar para os ADRs no CLAUDE.md e no PLAN.md"`.

### Task 15: Abrir os PRs

Os três PRs saem em série, cada um a partir do anterior já com merge, para o dono rever um de cada vez.

- [ ] **Step 1 (PR 1, depois das Tasks 1–5):** `git push -u origin docs/#87-adrs-retroativos`; `gh pr create --title "docs(adr): ADRs de arquitetura e stack (001, 002, 008, 009)"` com o template: «O que muda» (os 4 ADRs + o README), checklist «Pronto?» marcada no que se aplica, `Refs #87`.
- [ ] **Step 2 (PR 2 e PR 3):** depois do merge do anterior, branch novo `docs/#87-adrs-<tema>` a partir do `main` atualizado; mesmas regras; o PR 3 leva `Closes #87` e muda o ticket para «Em revisão» (`scripts/ticket-status.sh 87 "Em revisão"`).
