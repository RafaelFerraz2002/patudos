# Auditoria — Lógica de negócio e fluxos (2026-10-26)

Lente: regras de negócio e fluxos ponta a ponta (alertas, avistamentos, encontrados, correspondência, chat,
notificações, QR, público, moderação, contas) e os fluxos do mobile/web que as exercem. Leitura de código
(`apps/api/src/**`, `packages/shared/src/matching`, `apps/mobile/{app,src}`, `apps/web/src`); decisões de
PLAN.md §8 respeitadas — só as revisito quando há uma razão concreta nova (indicada em cada caso).

## Veredito

As regras centrais são consistentes e bem defendidas: transições de estado protegidas por `updateMany … WHERE
status = 'ACTIVE'`, índice parcial para um só alerta ativo, idempotência por `(utilizador, clientRequestId)`
com tratamento da corrida, bloqueios simétricos aplicados em push por proximidade, correspondências, chat,
avistamentos e leituras do QR, e fusos horários tratados corretamente (UTC na BD, `Europe/Lisbon` na web e no
cartaz, janela móvel de 24 h no limite diário). Os problemas estão nos **caminhos de volta entre pessoas**: o
dono não consegue responder a quem leu a coleira autenticado, uma leitura anónima pode chegar vazia, e depois
de "Encontrado" os ajudantes veem "alerta não encontrado" e os encontrados ligados ficam abertos para sempre.
A correspondência v1 dá correspondência só com distância + tempo (cor e porte opostos passam), o que vai gerar
pushes `MATCH` em série nas cidades, e deixa de correr para alertas com mais de 60 dias. Há ainda um bug de
sessão: um 429 no `/auth/refresh` (10/min por IP, partilhado em CGNAT/Wi‑Fi) termina a sessão e desliga as push.

---

## BLOCKER

### LOGIC-01 — O dono não tem forma de responder a quem leu a coleira com sessão iniciada

- **Onde**: `apps/api/src/chat/conversations.service.ts:105-112` e `:230-246`; `apps/mobile/src/features/qr/QrFoundForm.tsx:45,68,74-93`; `apps/mobile/src/features/qr/ScanRow.tsx:29-79`
- **Cenário**:
  1. O Rui (autenticado) lê a coleira do Bobi, escreve "Está comigo na Rua X" sem telefone (o próprio formulário diz-lhe que, com sessão, pode falar com o dono) e envia.
  2. O ecrã mostra "Contactar dono"; o Rui fecha a app sem tocar (ou a app vai para segundo plano e é morta). O estado `sent` é local ao componente — ao reabrir `/q/<token>` aparece outra vez o formulário vazio; se reenviar cria um segundo `QrScan`.
  3. A Ana (dona) recebe a push `QR_SCAN`, abre a inbox de leituras e vê "Rui · há 2 min" com a mensagem — o `ScanRow` só tem "Ligar" (sem telefone, não aparece), "Abrir no mapa" e "Ver no alerta". Não há botão de mensagem.
  4. Mesmo pela API: `POST /conversations {QR_SCAN, scanId}` feito pela Ana falha — `contextOwner` exige `scannerId = caller` (404 `CONTEXT_NOT_FOUND`) e, se passasse, `ownerId === callerId` dá 422 `CANNOT_CHAT_WITH_SELF`.
     Resultado: o animal está com alguém identificado na app e o dono não o consegue contactar. O mesmo vale para avistamentos de utilizadores autenticados (o dono não pode iniciar `ALERT` com quem reportou).
- **Recomendação**: permitir que o **dono do animal** inicie a conversa de um `QrScan` com `scannerId` não nulo (chave `(QR_SCAN, scanId, scannerId)`, `ownerId` = dono — o mesmo registo que o leitor criaria, por isso não há duplicados), com botão "Enviar mensagem" no `ScanRow`; o mesmo para avistamentos `SEEN/HAVE_IT` com `reporterId` (chave `(ALERT, alertId, reporterId)`). Do lado do leitor, guardar o último `scanId` enviado por token (estado persistido ou query `GET /me/qr-scans?token=`) para o "Contactar dono" sobreviver a sair do ecrã. Bloqueios continuam a dar 404. e2e de acesso alheio: só o dono do animal do scan.
- **Esforço**: M · **Tipo**: fix

---

## SHOULD

### LOGIC-02 — Um 429 no `/auth/refresh` termina a sessão e remove o dispositivo das push

- **Onde**: `apps/api/src/auth/auth.controller.ts:24,42` (`@AuthThrottle()` na classe → `refresh` a 10/min); `apps/api/src/common/app-throttler.guard.ts:23-29` (o refresh não tem JWT → balde por IP); `apps/mobile/src/api/authed-fetch.ts:24-28`
- **Cenário**: 11 pessoas atrás do mesmo IP público (CGNAT das operadoras móveis, Wi‑Fi de uma associação/escola, o Caddy de produção passa o IP real) abrem a app no mesmo minuto com o access token de 15 min expirado. O 11.º `POST /auth/refresh` recebe 429. `refreshTokens` trata qualquer `400 ≤ status < 500` como "sessão morta" e chama `signOut()`, que limpa os tokens e envia `POST /auth/logout` com o `expoPushToken` → a API apaga o `Device`. O utilizador fica com sessão terminada e **deixa de receber push** (alertas perto, mensagens do chat de um reencontro) até voltar a entrar — e o login partilha o mesmo limite por IP.
- **Recomendação**: no cliente, tratar 429 (e 408) no refresh como transitório (manter a sessão, tentar mais tarde), tal como já se faz para 5xx; só 400/401/403 com código de token inválido terminam a sessão. Na API, tirar `refresh`/`logout` do `AuthThrottle` por IP (um limite por refresh token/família chega, o token é opaco e de 32 bytes).
- **Esforço**: S · **Tipo**: fix

### LOGIC-03 — Correspondência v1 aceita "mesma espécie, perto e recente" com porte e cores opostos

- **Onde**: `packages/shared/src/matching/rules-v1.ts:10,16-24,86-136`; o próprio teste documenta-o em `packages/shared/src/matching/rules-v1.test.ts:237-242`; pushes em `apps/api/src/matching/matching.service.ts:156-181` (sem limite diário)
- **Cenário**: alerta de um cão PEQUENO, PRETO, MACHO em Lisboa. Alguém regista um cão GRANDE, DOURADO, sexo desconhecido a 10 km no mesmo dia: distância 35·(1−10/30)=23,3 + tempo 20 + porte 0 + cores 0 + sexo desconhecido 5 = **48 ≥ 40** → `Match` + push `MATCH` ao dono e a quem encontrou. Qualquer cão encontrado a ≤ 17 km no próprio dia passa o limiar, seja como for. Numa área metropolitana com 15 alertas de cão ativos, um único encontrado gera 15 pushes `MATCH` para quem encontrou e um para cada dono — que deixam de confiar no "Possível correspondência". O inverso também falha: o sexo conhecido e diferente **exclui** (`:96-97`), e é o atributo que quem encontra erra mais vezes (cão de pelo comprido, gato). Para `OTHER`, um coelho e um papagaio "correspondem" pelos mesmos 48 pontos. O raio de 30 km é igual para gatos (que raramente se afastam mais de 1–2 km) e cães.
- **Recomendação**: exigir evidência de aparência para passar o limiar (p.ex. `colors > 0` **ou** porte igual), ou penalizar cores disjuntas/porte oposto; trocar a exclusão por sexo diferente por 0 pontos; raio/decaimento por espécie (gato ~5 km, cão 30 km); limitar o número de pushes `MATCH` por encontrado (p.ex. só os 3 melhores notificam, o resto fica na lista). Altera as regras de PLAN §4 → decisão do dono; o código é pequeno e os testes já cobrem os pontos.
- **Esforço**: M · **Tipo**: decisão do dono

### LOGIC-04 — Alertas com mais de 60 dias deixam de corresponder; e alertas abandonados nunca expiram

- **Onde**: `apps/api/src/matching/matching.geo.repository.ts:124-161` (janela `[lastSeenAt − 1 d, lastSeenAt + 60 d]`); `packages/shared/src/api/alerts.ts:13` (`ALERT_MAX_LAST_SEEN_AGE_DAYS = 365`); `apps/api/src/alerts/alerts.service.ts:74-93`
- **Cenário A** (falso negativo): a gata Mimi desapareceu a 1 de julho; o alerta está ATIVO. A 20 de setembro (81 dias) alguém regista uma gata igual a 200 m. `candidatesForFound` só procura alertas com `lastSeenAt ≥ foundAt − 60 d` → nenhuma correspondência, nenhuma push. Pior: a API aceita criar um alerta com `lastSeenAt` até 365 dias atrás, que **nunca** corresponde a nada novo — sem aviso ao dono. Gatos aparecem muitas vezes meses depois.
- **Cenário B** (ruído): o dono reencontra o cão e nunca abre a app; o alerta fica ATIVO para sempre no mapa (decisão 33) e durante 60 dias continua a gerar `MATCH` para quem encontra outros cães parecidos.
- **Recomendação**: ancorar a janela também na data de criação/última confirmação do alerta (p.ex. `max(lastSeenAt, confirmedAt)`), e um lembrete ao dono aos 7/30 dias ("O Bobi ainda está desaparecido?") que atualiza `confirmedAt` ou leva a Encontrado/Cancelado; sem resposta em N dias, sai do mapa. A razão nova face à decisão 33 é o efeito na correspondência, não a visibilidade.
- **Esforço**: M · **Tipo**: decisão do dono

### LOGIC-05 — "Encontrei este animal" anónimo pelo QR pode ir completamente vazio

- **Onde**: `packages/shared/src/api/qr.ts:44-49` (tudo opcional); `apps/web/src/components/QrFoundForm.tsx` (`noteRequired={false}`); `apps/api/src/qr/qr.service.ts:205-265`
- **Cenário**: alguém lê a chapa no browser, toca em "Enviar" sem mensagem, sem telefone e sem local. A API grava um `QrScan` vazio e envia ao dono "Alguém encontrou o teu animal" (`notification-copy`); se houver alerta ativo cria também um `HAVE_IT` no ponto da última vez visto. O dono não tem telefone, nem local, nem forma de chat (anónimo nunca vira conversa — o próprio mobile o diz em `qr.found.phoneNextTime`). É o pior momento para uma notificação sem saída.
- **Recomendação**: para leituras **anónimas** exigir telefone **ou** mensagem com ≥ 10 caracteres (zod partilhado + DTO da API quando `scannerId` é nulo), com o texto "Sem telefone o dono não te consegue contactar". Autenticadas podem continuar opcionais (com LOGIC-01 resolvido).
- **Esforço**: S · **Tipo**: fix

### LOGIC-06 — Na app, um alerta resolvido aparece a quem ajudou como "Alerta não encontrado"

- **Onde**: `apps/api/src/alerts/alert-visibility.ts:14-20`; `apps/mobile/src/notifications/handle-notification.ts:19-24`; `apps/mobile/app/alerts/[id]/index.tsx:41-57`; compare com `apps/api/src/alerts/alerts.service.ts:224-231` (web mostra FOUND)
- **Cenário**: o João recebe "Cão desaparecido a 800 m" (`ALERT_NEARBY`). No dia seguinte a dona marca Encontrado. O João toca na push (ou na inbox, ou no cabeçalho do chat sobre esse alerta): `GET /alerts/:id` dá 404 para não-donos com estado ≠ ACTIVE e a app mostra `errors.ALERT_NOT_FOUND` — parece apagado. O mesmo link na web (`/a/<slug>`) mostra "Já foi encontrado!". Quem ajudou nunca vê o final feliz na app.
- **Recomendação**: para não-donos, devolver também `FOUND` (só leitura, como a web; `CANCELLED` continua 404) em `GET /alerts/:id`, mantendo listas/mapa/ações só para `ACTIVE` (`assertActiveVisible` já protege as escritas). No ecrã, cartão "Encontrado!" sem ações.
- **Esforço**: S · **Tipo**: fix

### LOGIC-07 — Terminar sessão descarta em silêncio os relatos de emergência na fila offline

- **Onde**: `apps/mobile/app/(tabs)/profile.tsx:162-166`; `apps/mobile/src/features/profile/use-profile-mutations.ts:13-19`
- **Cenário**: sem rede, a Carla regista "Encontrei um cão — está comigo" com 3 fotos; a app diz que fica na fila (aviso só no separador Perdidos). Mais tarde, ainda sem rede, troca de conta (ou termina sessão para emprestar o telemóvel). `useEndSession` chama `clearOutbox()` → o encontrado e as fotos são apagados sem confirmação. O dono do cão nunca recebe a correspondência.
- **Recomendação**: antes de terminar sessão, se `usePendingOutboxCount() > 0`, confirmar "Tens N relatos por enviar. Se saíres agora, perdem-se." com "Enviar primeiro" (tenta `flushOutbox`) / "Sair e apagar". O mesmo no apagar conta.
- **Esforço**: S · **Tipo**: fix

### LOGIC-08 — "Tenho este animal" sem local fica no trilho do dono como a posição mais recente

- **Onde**: `apps/api/src/qr/qr.service.ts:297-317` e `apps/api/src/public/public.service.ts:86-116` (sem local usa o `lastSeenLocation` como ponto exato e `seenAt = agora`); `apps/api/src/alerts/sightings.service.ts:170-188` (o trilho do dono inclui `HAVE_IT`); `apps/mobile/src/features/alerts/TrailMap.tsx` (não distingue o tipo)
- **Cenário**: a dona marcou "última vez visto" em casa (Rua A). Às 15:00 há um avistamento SEEN a 2 km (Rua B). Às 18:00 alguém lê a coleira e envia "Encontrei" sem partilhar local. O trilho (`order=seenAt`) termina às 18:00 **na Rua A**: o mapa diz à dona que o último sinal foi à porta de casa, quando na verdade não se sabe onde o animal está.
- **Recomendação**: guardar um indicador `locationProvided=false` (ou não criar ponto) e expô-lo no `SightingDto`; o trilho exclui esses pontos e a lista mostra "local não indicado".
- **Esforço**: S · **Tipo**: fix

### LOGIC-09 — `seenAt` dos avistamentos não tem limites (futuro, anos atrás, antes do desaparecimento)

- **Onde**: `apps/api/src/alerts/dto/sighting.dto.ts:68-70` (só `@IsIsoUtc`); `apps/api/src/alerts/sightings.service.ts:112`; compare `parseLastSeenAt` em `alerts.service.ts:74-93` e `parseFoundAt` em `found.service.ts:59-69`
- **Cenário**: na web, um computador com o relógio errado (ou um ano trocado no `datetime-local`, cujo `max` é só uma sugestão do browser) envia `seenAt = 2027-10-26`. O avistamento fica para sempre como último ponto do trilho e no topo do mapa (`ORDER BY at DESC`, e o filtro `since` nunca o tira). Um `seenAt` anterior a `lastSeenAt` (o animal ainda estava em casa) também é aceite e entra no trilho.
- **Recomendação**: validar no `SightingsService.create`: `seenAt ≤ agora + 5 min` (`*_IN_FUTURE` 422) e `seenAt ≥ lastSeenAt − 1 dia` (mesma tolerância da correspondência).
- **Esforço**: S · **Tipo**: fix

### LOGIC-10 — Depois de uma correspondência abrem-se duas conversas paralelas para o mesmo reencontro

- **Onde**: `apps/mobile/src/features/alerts/use-alert-actions.ts:59` (quem encontrou → `ALERT`); `apps/mobile/app/found/[id]/index.tsx:146` (dono → `FOUND_REPORT`); `apps/api/src/chat/conversations.service.ts:113-126`
- **Cenário**: a correspondência envia `MATCH` aos dois ao mesmo tempo. A dona abre o encontrado e toca "Contactar" → conversa `FOUND_REPORT`. Quem encontrou abre o alerta e toca "Contactar" → conversa `ALERT`. Ficam duas threads entre as mesmas pessoas sobre o mesmo animal, cada uma com as suas partilhas de telefone/email; cada um escreve numa e espera resposta na outra.
- **Recomendação**: em `start`, se já existir conversa entre o par sobre o alerta ou sobre o encontrado de uma correspondência não descartada que os liga (a mesma condição que `found-visibility.ts#exactLocationReportIds` já usa), devolver essa (`created: false`).
- **Esforço**: S · **Tipo**: fix

### LOGIC-11 — Partilha de contactos: o interruptor do telefone liga sem telefone e o outro lado não é avisado

- **Onde**: `apps/mobile/src/features/chat/SharingSheet.tsx:61-80`; `apps/api/src/chat/conversation.mapper.ts` (`contactsFor`); `apps/api/src/chat/conversations.service.ts:144-156`
- **Cenário**: (a) o Miguel não tem telefone no perfil (`User.phone` é opcional) e liga "Partilhar telefone" — o interruptor fica ligado, ele julga que partilhou; a dona vê "sem contactos". (b) A dona liga a partilha do telefone; nada aparece na conversa nem há push — quem encontrou só descobre se abrir a folha de detalhes, coisa que ninguém faz a meio de uma conversa urgente.
- **Recomendação**: desativar o interruptor do telefone quando `me.phone` é nulo, com ligação para "Editar perfil"; quando um lado liga uma partilha, mostrar no topo da conversa do outro um cartão "A Ana partilhou o telefone: 912 …" (o DTO já traz `otherContacts`) e, opcionalmente, uma push `MESSAGE`-like.
- **Esforço**: S · **Tipo**: fix

### LOGIC-12 — Apagar um animal com alerta ativo apaga o alerta, avistamentos, telefones de quem o tem e a página pública

- **Onde**: `apps/api/src/animals/animals.service.ts:166-169`; `apps/api/prisma/schema.prisma:455,500,569,665` (cascatas); `packages/shared/src/i18n/pt-PT/animals.ts:134-137`; `apps/api/src/chat/conversations.service.ts:268`
- **Cenário**: a dona, a meio de um desaparecimento, apaga o animal (para "o tirar do perfil", por engano, ou porque soube que morreu). A API apaga sem verificar: `LostAlert` (cascata) → avistamentos, incluindo `HAVE_IT` com telefones que ainda não leu, correspondências e leituras do QR; `/a/<slug>` e os cartazes já colados passam a 404; as conversas `ALERT` ficam com título vazio ("Sobre o alerta de "). O aviso só fala de "fotos e publicações".
- **Recomendação**: `DELETE /animals/:id` com alerta ACTIVE → 422 `ANIMAL_HAS_ACTIVE_ALERT` (resolver/cancelar primeiro), e acrescentar ao texto de confirmação "o alerta, os avistamentos e as leituras do QR também são eliminados". No chat, título de reserva "Alerta eliminado".
- **Esforço**: S · **Tipo**: fix

### LOGIC-13 — Limite diário de proximidade descarta a notificação por completo, sem prioridade

- **Onde**: `apps/api/src/notifications/notifications.service.ts:104-117`
- **Cenário**: o Pedro tem zona de 5 km no centro do Porto. Até às 10:00 recebe 5 `FOUND_NEARBY` (gatos de rua registados por voluntários). Às 11:00 desaparece um cão a 300 m de casa dele: o `ALERT_NEARBY` é filtrado **antes** de ser gravado — nem push, nem entrada na inbox. O limite conta `ALERT_NEARBY` e `FOUND_NEARBY` juntos e não olha à distância.
- **Recomendação**: acima do limite, gravar na inbox sem push (contando para o limite só as linhas com push); limite separado (ou prioridade) para `ALERT_NEARBY`, e preferência pelas mais próximas. Muda a semântica de PLAN §5 → decisão do dono.
- **Esforço**: M · **Tipo**: decisão do dono

### LOGIC-14 — "Encontrado" não fecha nem avisa nada à volta do alerta

- **Onde**: `apps/api/src/alerts/alerts.service.ts:431-453` (`markFound` só muda o estado e, opcionalmente, cria o post)
- **Cenário**: a Joana registou "Encontrei um cão — está comigo"; houve correspondência e a dona veio buscá-lo. A dona marca Encontrado. O encontrado da Joana fica `OPEN`: continua no mapa e em "Perto de ti", continua a gerar correspondências com **outros** alertas de cães parecidos (e pushes `MATCH` a esses donos), e ninguém diz à Joana nem a quem enviou avistamentos que o animal está em casa.
- **Recomendação**: ao marcar Encontrado, perguntar "Quem o encontrou?" (lista das correspondências/conversas) e fechar esse `FoundReport` como `REUNITED`; notificar com um tipo novo (`ALERT_RESOLVED`) quem tem correspondência não descartada, conversa ou avistamento no alerta. Regra de produto nova.
- **Esforço**: M · **Tipo**: decisão do dono

### LOGIC-15 — Suspender o dono desliga a coleira QR: quem tem o animal na mão vê "QR não encontrado"

- **Onde**: `apps/api/src/qr/qr.service.ts:269-276`; `apps/api/src/moderation/reports.service.ts:276-289`
- **Cenário**: um utilizador é suspenso por spam numa publicação. Semanas depois o cão foge; alguém lê a chapa: `findByToken` filtra `owner.status ≠ SUSPENDED` → 404 "QR não encontrado". O animal não tem como voltar a casa por esta via, embora a suspensão não tenha nada a ver com ele. (Razão nova face à decisão 18: o efeito sobre o animal, não sobre o conteúdo.)
- **Recomendação**: manter o formulário "Encontrei" ativo para donos suspensos (grava o `QrScan`, sem expor o perfil) ou, no mínimo, mostrar "Leva-o a um veterinário para ler o microchip" em vez de 404.
- **Esforço**: S · **Tipo**: decisão do dono

### LOGIC-16 — Utilizadores suspensos continuam a receber push e as conversas com eles continuam abertas

- **Onde**: `apps/api/src/moderation/reports.service.ts:276-289` (só alertas/encontrados); `apps/api/src/notifications/alert-zone.geo.repository.ts:62-77` (sem filtro de estado); `apps/api/src/notifications/notifications.service.ts:187-225`
- **Cenário**: um burlão é suspenso por pedir dinheiro no chat. A zona de alerta e os `Device` dele ficam: continua a receber `ALERT_NEARBY` com nome do animal e distância (o perfil exato de quem procura vítimas). Quem falava com ele continua a ver a conversa normal, sem indicação de que a conta foi suspensa, e pode continuar a enviar-lhe o telefone.
- **Recomendação**: na transação de suspensão, desativar a `AlertZone` e apagar os `Device`; no `ConversationDto`, `other.suspended: true` e um aviso fixo "Esta conta foi suspensa — não partilhes dados nem pagamentos" (desativar o envio).
- **Esforço**: S · **Tipo**: fix

---

## NIT

### LOGIC-17 — A página pública de um alerta encontrado mantém para sempre o ponto exato, a recompensa e a descrição

- **Onde**: `apps/web/src/app/a/[slug]/page.tsx:52-56,66-90`; `apps/api/src/alerts/alerts.service.ts:224-231`
- **Cenário**: a "última vez visto" foi marcada em casa (o formulário avisa, mas acontece). Depois de Encontrado, `/a/<slug>` continua indexável com o mapa no ponto exato, a recompensa e a descrição, sem prazo. A razão para o ponto exato ser público (decisão 3: ajudar a procurar) acabou.
- **Recomendação**: com `status = FOUND`, a API devolve `lastSeenLocation` arredondado (ou nulo) e sem `rewardCents`; a página mostra só foto + "Já foi encontrado". Ajusta a decisão 3 → decisão do dono.
- **Esforço**: S · **Tipo**: decisão do dono

### LOGIC-18 — Animal "visto na rua" fica aproximado também para o dono com correspondência

- **Onde**: `apps/api/src/found/found-visibility.ts:33-58`; `apps/api/src/found/found.service.ts:231`
- **Cenário**: alguém vê um cão solto (`custody = SEEN_ON_STREET`) e regista-o. A dona tem correspondência, mas só vê o ponto deslocado 100–300 m até quem o viu lhe responder no chat — quem passou na rua raramente responde a tempo, e o cão continua a andar. A razão da decisão 2 ("está comigo" é muitas vezes a casa de quem encontrou) não se aplica a `SEEN_ON_STREET`.
- **Recomendação**: para `SEEN_ON_STREET`, dar o ponto exato ao dono de um alerta ATIVO com correspondência não descartada sem exigir a resposta no chat (o público continua aproximado).
- **Esforço**: S · **Tipo**: decisão do dono

### LOGIC-19 — "Encontrado" é irreversível; um toque errado mata os cartazes já colados

- **Onde**: `apps/api/src/alerts/alerts.service.ts:536-547` (só `ACTIVE → FOUND|CANCELLED`)
- **Cenário**: a dona toca em "Encontrado" por engano (ou o cão volta a fugir no dia seguinte). Não há reabrir: tem de criar um alerta novo, com slug novo. Os cartazes colados e as partilhas no WhatsApp apontam para o slug antigo, que agora diz "Já foi encontrado!"; os avistamentos e correspondências ficam no alerta antigo.
- **Recomendação**: `POST /alerts/:id/reopen` (FOUND/CANCELLED → ACTIVE) nas primeiras 72 h, se não houver outro alerta ativo para o animal (o índice parcial já o garante), voltando a correr a correspondência.
- **Esforço**: S · **Tipo**: decisão do dono

---

## Verificado e sem problema (para não voltar a auditar)

- Bloqueios: push por proximidade (`notifyNearby` exclui `hiddenUserIds` do autor), correspondências (`runForAlert/runForFound` filtram), chat (`findMineOrThrow` → 404), avistamentos (`assertActiveVisible`), leituras do QR autenticadas (404) e listas do dono (scans/avistamentos ocultam bloqueados).
- Um só alerta ativo por animal: pré-verificação + índice parcial; corrida traduzida em 422 `ALERT_ALREADY_ACTIVE`.
- Idempotência entre dispositivos: chave UUID por utilizador; replay antes de validar devolve o original mesmo depois de resolvido; a outbox só envia itens do utilizador com sessão.
- Fusos horários: datas em UTC na BD e nas queries (`AT TIME ZONE 'UTC'`), web e cartaz em `Europe/Lisbon`, o `datetime-local` da web converte na hora local do browser, limite diário em janela móvel de 24 h (sem dependência do dia civil).
- Desvio de ~100–300 m nos avistamentos públicos: continua útil para quem ajuda (o dono tem o exato).
