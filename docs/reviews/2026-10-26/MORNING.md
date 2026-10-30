# Relatório da manhã — noite de 2026-10-26

Trabalho feito pelo `/loop` a partir de [`docs/superpowers/plans/2026-10-26-night-backlog.md`](../../superpowers/plans/2026-10-26-night-backlog.md).
Ler por esta ordem: **Decisões para ti** → **PRs integrados** → **Decisões que tomei** → **Testar no S24**.

## Decisões para ti

_(propostas dos revisores que não apliquei: cortes de funcionalidades, mudanças grandes, perguntas de produto)_

Relatórios completos da auditoria: [product.md](product.md) · [code.md](code.md) · [design.md](design.md) · [logic.md](logic.md).
Ordenadas pelo impacto que acho que têm nos reencontros; entre parênteses a minha recomendação.

1. **Correspondência demasiado larga** (LOGIC-03) — hoje basta mesma espécie + perto + mesmo dia: um cão pequeno preto "corresponde" a um grande dourado a 10 km, e um encontrado numa cidade com 15 alertas ativos manda 15 pushes MATCH sem limite. _(Recomendo: exigir pelo menos uma cor em comum ou o mesmo porte; raio por espécie — gato ~5 km; push só para as 3 melhores correspondências.)_
2. **Alertas sem fim** (LOGIC-04 + PROD-11) — alertas com mais de 60 dias deixam de corresponder, e alertas abandonados ficam ativos para sempre no topo. _(Recomendo: lembrete ao dono aos 3/7/14 dias "ainda está desaparecido?" com ações; janela de correspondência ancorada na última confirmação; um "avisar outra vez quem está perto" por alerta.)_
3. **Quem encontra um animal sem chapa e sem app não tem porta de entrada** (PROD-03) — a home da web não tem ações. _(Recomendo: home com "Encontrei um animal" / "Perdi o meu animal"; "Encontrei" anónimo na web com contacto obrigatório, que cria um encontrado e mostra logo alertas parecidos. É um item grande — candidato à próxima noite.)_
4. **Onboarding da zona de alerta** (PROD-04) — nada leva um utilizador novo a ativar a zona, por isso a rede de vizinhos que recebe alertas fica vazia. _(Recomendo: passo saltável depois do registo; ao gravar uma zona nova, pôr no inbox os alertas ativos dos últimos 7 dias.)_
5. **Fechar o ciclo ao marcar "Encontrado"** (LOGIC-14) — o encontrado ligado continua ABERTO e a gerar correspondências; quem ajudou nunca sabe. _(Recomendo: perguntar "quem o encontrou?", marcar esse encontrado como REUNITED e notificar quem ajudou.)_
6. **Encontrados sem página pública nem cartaz** (PROD-10) — _(Recomendo: `/e/[slug]` com partilha e cartaz "ENCONTRADO"; vai bem com o ponto 3.)_
7. **Seguidores não são avisados quando o animal desaparece** (PROD-12) — _(Recomendo: notificar seguidores fora do limite diário; a faixa "Desaparecido" no perfil já vai no PR B.)_
8. **Estrutura das tabs** (PROD-13 + DES-08) — a app abre num feed vazio; o Mapa ocupa uma tab inteira; Mensagens só existe dentro do Perfil. _(Recomendo: sem sessão/sem animais abrir em Perdidos & Achados; fundir Mapa em Perdidos & Achados como lista/mapa; Mensagens com tab própria.)_
9. **Rede social sem notificações** (PROD-14) — sem avisos de comentários/seguidores o social não retém ninguém. _(Escolher: A) notificações COMMENT/FOLLOW + resumo de gostos, ou B) encolher o social a perfis + seguir + reencontros. Recomendo A, com preferências separadas das de emergência.)_
10. **Local legível do desaparecimento** (PROD-08) — alerta, partilha e cartaz não dizem onde ("Paranhos, Porto"). _(Recomendo: freguesia/concelho por geocodificação inversa na escrita — precisa de escolher fornecedor: Nominatim próprio ou API paga.)_
11. **Telefone no cartaz** (PROD-09) — o cartaz em papel não tem contacto. _(Recomendo: opção opt-in "mostrar o meu telefone no cartaz" com aviso.)_
12. **Suspensão vs. coleira QR** (LOGIC-15) — um dono suspenso fica com a chapa a dar 404, mesmo com o animal perdido. _(Recomendo: o formulário "Encontrei" continua a funcionar sem mostrar o perfil.)_
13. **Suspensão não oculta conteúdo social** (CODE-11) — o painel diz "oculto" mas os posts continuam visíveis. _(Recomendo: filtrar autores suspensos nos feeds, comentários e perfis.)_
14. **Reabrir um alerta** (LOGIC-19) — "Encontrado" por engano é irreversível e invalida os cartazes já colados. _(Recomendo: reabrir até 72 h.)_
15. **Ponto exato para encontrados "visto na rua"** (LOGIC-18) — o dono com correspondência só vê o ponto exato depois de quem viu responder no chat; na rua não há casa a proteger. _(Recomendo: ponto exato logo para o dono com correspondência quando custody = SEEN_ON_STREET.)_
16. **Organizações: histórico e auditoria** — uma organização VERIFICADA pode mudar telefone, site, email, localização e logótipo sem nova análise; uma revogação ou rejeição desaparece quando a organização edita e volta à fila. _(Recomendo: tabela `OrganizationReview` com o histórico de decisões e um aviso ao admin quando uma verificada muda contactos.)_
17. **Organizações: duplicados** — não há aviso de NIF ou nome repetido na análise, por isso fazer-se passar por um canil conhecido depende só da atenção do admin. _(Recomendo: mostrar "mesmo NIF / nome parecido" no ecrã de análise.)_
18. **Associações sem instalações** — o pedido exige um pin exato público, que na prática pode ser a casa de um voluntário. _(Recomendo: permitir "sem morada pública", só com o concelho, para associações.)_
19. **Entrega de um animal a um canil ou veterinário** — um cidadão não consegue registar que entregou o animal que encontrou a uma organização verificada (o caso mais comum). _(Recomendo: no encontrado, "Entreguei-o a…" com pesquisa de organizações perto; liga-se ao item 3.)_
20. **Pedidos rejeitados guardam o ponto exato e o NIF** sem prazo. _(Recomendo: apagar 90 dias depois da rejeição.)_

## PRs integrados

| Item                                         | PR                                                         | Estado    |
| -------------------------------------------- | ---------------------------------------------------------- | --------- |
| 1 — dependências (avisos de segurança novos) | [#9](https://github.com/RafaelFerraz2002/patudos/pull/9)   | integrado |
| 1 — API: segurança, privacidade, correção    | [#7](https://github.com/RafaelFerraz2002/patudos/pull/7)   | integrado |
| 1 — fluxos de Perdidos & Achados             | [#8](https://github.com/RafaelFerraz2002/patudos/pull/8)   | integrado |
| 1 — design, acessibilidade e limpeza         | [#10](https://github.com/RafaelFerraz2002/patudos/pull/10) | integrado |
| 2 — contas de organização                    | [#11](https://github.com/RafaelFerraz2002/patudos/pull/11) | integrado |

## Decisões que tomei

_(também registadas em PLAN.md §8 quando alteram o produto)_

- **Apagar conta anonimiza o que deixaste nos registos dos outros** (CODE-10): telefone, nota e localização exata em "Tenho este animal" e leituras do QR passam a null (a localização de um avistamento fica igual à pública); o registo "alguém encontrou" mantém-se.
- **Encontrados anónimos têm de deixar contacto** (LOGIC-05 / PROD-02): na web, "Tenho este animal" e "Encontrei este animal" (QR) sem sessão exigem telefone ou uma mensagem com ≥ 10 caracteres; o texto de agradecimento deixa de prometer que o dono vai contactar quando não há contacto.
- **Acima do limite diário de proximidade, a notificação vai só para o inbox** (LOGIC-13) em vez de desaparecer; só as enviadas por push contam para o limite.
- **Alertas ENCONTRADOS ficam visíveis só para leitura** para quem ajudou (LOGIC-06), mas sem o ponto exato nem a recompensa, na app e na web (CODE-12 / LOGIC-17).

## Bloqueado / por fazer

## Testar no S24

## Diário

- **Item 0 — setup.** O IP do Mac na rede local mudou de `192.168.1.120` para `192.168.1.125`; os `.env` continuam com o antigo (não lhes toquei). Arranquei o compose e o Metro com os URLs novos por variáveis de ambiente (`S3_PUBLIC_ENDPOINT`, `WEB_BASE_URL`, `NEXT_PUBLIC_SITE_URL`, `EXPO_PUBLIC_API_URL` = `http://192.168.1.125:…`). Antes de testar no S24, atualiza os dois `.env` (raiz e `apps/mobile`) para o IP atual.
- **Item 0 — Maestro.** As duas primeiras execuções falharam (4/5) por lentidão: com o Docker (Patudos + Firefly III) a ocupar memória, o emulador caiu para renderização por software ("Software GL rendering … due to system memory pressure") e os toques nos separadores perdiam-se. Reiniciado com `emulator -avd Pixel_9_Pro_XL_2 -gpu host` → **5/5 flows passam** (7 min 46 s). Se voltares a ver flows Maestro instáveis no Mac, arranca o emulador com `-gpu host`.
- **Item 1 — auditoria.** Os 4 relatórios estão em `docs/reviews/2026-10-26/` (product, code, design, logic). Nenhum buraco de autorização; os achados foram divididos em PR A (segurança/privacidade da API), PR B (fluxos) e PR C (design + limpeza).
- **Item 1 — PR A.** 10 commits de correção + suite completa verde (267 e2e). A revisão de 4 lentes encontrou 2 BLOCKER (janela de tolerância do refresh não salvava a sessão após uma resposta perdida; teste e2e do feed instável ~6 %) e alguns SHOULD — corrigidos (o refresh repetido dentro da janela agora recebe um par novo; desvio dos posts por célula de 500 m e 550–750 m, sem segunda grelha; limite inferior do `seenAt` alargado para 7 dias antes do desaparecimento; o formulário de avistamento da app valida a data antes de ir para a fila offline). Retirei também do `.claude/settings.json` a regra `docker compose config *`, que imprimiria os segredos do `.env` nas transcrições.
- **Incidente (2026-10-29).** Uma atualização do macOS (26.7.2) removeu as Command Line Tools (git, python3) e o Docker Desktop, e o corepack ficou sem o `pnpm.js`; o loop parou com "can't reach the API server". Reinstalaste as CLT e o Docker; reinstalei o corepack (`npm i -g corepack@latest`). **O disco do Docker foi recriado do zero**: perderam-se todos os volumes — os do Patudos recriam-se com `pnpm db:deploy && pnpm seed`, mas **os dados do Firefly III também desapareceram** (verifica se tens backup). O CLI do Docker não ficou em `/usr/local/bin`; uso `/Applications/Docker.app/Contents/Resources/bin` no PATH (no Docker Desktop: Settings → Advanced → "System" para instalar os links).
- **Item 1 — PR A pronto, à espera do `gh`.** Branch `fix/audit-api-privacy` no GitHub com a suite toda verde (269 e2e). A atualização do macOS também apagou o Homebrew, e com ele o `gh`; o modo automático não me deixou descarregar o binário, por isso **não consigo abrir PRs nem ver o CI**. Instala o `gh` (Homebrew + `brew install gh`, ou o pacote de cli.github.com) para eu abrir e integrar os PRs. Até lá os PRs seguintes ficam empilhados: B sobre A, C sobre B.
- **Item 1 — PR B (`fix/audit-flows`, 40+ commits, 287 e2e verdes).** Fluxos de Perdidos & Achados: o dono fala com quem leu a coleira ou fez um avistamento com conta (e é sempre a mesma conversa, venha de onde vier); encontrados anónimos exigem telefone ou mensagem; alertas ENCONTRADOS só de leitura, sem ponto exato nem recompensa; "Está comigo" fixo no topo do alerta do dono com Ligar/Mensagem (pode marcar-se "Já tratei"); a app pede permissão de notificações nos momentos-chave (sempre com explicação primeiro); "O alerta chegou à app de N pessoas perto"; selo "Desaparecido" no perfil do animal; não se apaga um animal com alerta ativo; suspensos deixam de receber alertas por proximidade; a app só termina a sessão com 401/403 no refresh e limpa a cache ao sair; sair com envios offline pendentes pede confirmação. Decisões 47–64 em PLAN.md §8.
- **Item 1 concluído (2026-10-30).** #9 (dependências: next 16.4.3, sharp, zod, Nest 12.3, expo-server-sdk 8, overrides; `node-forge` e `decode-uri-component` ignorados com justificação em operacoes.md), #7, #8 e #10 integrados com o CI verde. Pelo caminho: o teste do ecrã do alerta passou a ter 20 s de limite (o runner do CI é lento a carregar o ecrã), a página web da chapa QR usa texto com género ("O Bolinhas está dado como desaparecido"), e o merge de `main` nos ramos empilhados repôs linhas que o PR C tinha apagado — corrigido. O modo automático não me deixou apagar os ramos remotos já integrados (`fix/audit-api-privacy`, `fix/audit-flows`); podes apagá-los no GitHub.
- **Ferramentas que a atualização do macOS levou** (além do git/Docker/gh): `gitleaks` (o pre-commit salta o scan de segredos até `brew install gitleaks`) e o Java (o Maestro precisa de `JAVA_HOME`; usei o JDK 17 que o Gradle descarregou em `~/.gradle/jdks`). Reinstala o Homebrew, `brew install gitleaks` e um JDK 17.
- **Item 2 — organizações (2026-10-30).** Ramo `feat/organizations`: um utilizador pede para ser organização (associação, abrigo, veterinário, canil municipal); um admin aprova, rejeita ou revoga (a aprovação só passa se nada mudou desde que o admin abriu o pedido); só as VERIFICADAS ganham página pública `/o/[slug]`, selo "Verificado" nas publicações, comentários, encontrados e chat, pin no mapa e entrada em `/organizations/nearby` (para o item 3); "Está em <organização>" nos encontrados que a organização tem consigo. O NIF nunca é público. Seed com 3 organizações inventadas. Decisões 67–101 em PLAN.md §8; spec em `docs/superpowers/plans/2026-10-30-organizations.md`. Verde: lint, typecheck, unit (mobile 561), e2e 322, build web, Playwright 16/16, Maestro 5/5. O que ficou por fazer está em "Decisões para ti" (16–20).
- **Paragem pedida (2026-10-30).** Paro o loop depois do item 2 para limpares a sessão; o backlog tem agora a secção "How to resume in a fresh session". Para continuar: `/clear` e o mesmo `/loop …` — começa no item 3.
