# Revisão de produto — 2026-10-26

Âmbito: a app inteira (mobile + web), lida a partir do PLAN.md, do código e das 77 capturas (`…/scratchpad/screens/`). Lente: um gestor de produto exigente de apps de consumo. Avaliei duas funções. A principal é devolver depressa a casa um animal perdido em Portugal. A secundária é a rede social, que mantém as pessoas com a app instalada e faz com que as zonas de alerta cheguem a gente suficiente.

Não repito decisões do PLAN §8 nem itens do backlog da noite (organizações, orientação veterinária/locais, boletim de saúde, pacote de lançamento/estatísticas, Google Sign-In). No fim deixo notas sobre como esses itens devem ser desenhados.

## Veredicto

A engenharia do fluxo de emergência é boa: outbox offline, idempotência, desvio de localizações, cartaz com QR, página web anónima e coleira QR. As peças certas existem. **Mas o produto falha nos elos onde o fluxo real se parte.**

1. **O dono não recebe as notificações mais críticas.** Só se pede autorização de push no ecrã "Zona de alertas", e esse ecrã é a 4.ª linha do Perfil. Sem essa visita, a leitura do QR, o "Tenho este animal", as correspondências e as mensagens não chegam como push.
2. **Um estranho pode "avisar o dono" sem deixar contacto.** A página diz-lhe que o dono "vai entrar em contacto contigo", o que não é verdade.
3. **Quem encontra um cão sem chapa QR e não tem a app não tem por onde entrar.** A página inicial da web é um beco sem saída.
4. **O arranque a frio está por resolver.** Nada leva um utilizador novo a definir a zona de alerta, o alerta é enviado uma só vez, e o dono nem sabe quantas pessoas foram avisadas.

Do lado social, não há nenhuma notificação de envolvimento (gostos, comentários, seguidores), por isso a rede social não consegue cumprir a sua função de retenção.

Nenhum destes problemas exige reescrever o produto. Quase todos são decisões de produto pequenas ou médias. Os quatro BLOCKER devem ser resolvidos antes de qualquer teste com pessoas reais.

---

## BLOCKER

### PROD-01 — O dono só recebe push se tiver ido, por iniciativa própria, à "Zona de alertas"

- **Onde**: `apps/mobile/src/notifications/push.ts:35-42` ("Never asks for permission (the alert-zone screen does…)"; com `!permission.granted` devolve `null` e não regista o dispositivo); o único pedido está em `apps/mobile/src/features/zone/PushSection.tsx:44`; o ecrã só se abre a partir de `app/(tabs)/profile.tsx:142` (captura 20: 4.ª linha, abaixo de "Mensagens" e "Notificações").
- **Cenário**: a Ana regista-se, cria o Bolinhas, imprime a chapa QR e, semanas depois, o cão foge. Nunca abriu "Zona de alertas", porque não quer ser avisada de animais dos outros. Um estranho lê a chapa e escreve "Está comigo na bomba da Boavista". A API cria a notificação `QR_SCAN` com o título "Alguém encontrou o teu animal", mas o dispositivo da Ana não está registado e a notificação fica no inbox. A Ana só a vê quando abrir a app. O mesmo acontece com `HAVE_IT`, `MATCH` e `MESSAGE`. No Android 13+ a autorização em tempo de execução é obrigatória, por isso este é o caso normal, não uma exceção.
- **Recomendação**: pedir a autorização (com a explicação em pt-PT que já existe em `zone.pushExplain`) nos momentos em que o dono a quer de certeza: depois de **publicar um alerta**, depois de **gerar/partilhar a chapa QR**, depois de **enviar a primeira mensagem no chat** e depois de **registar um encontrado**. Mostrar também no detalhe do alerta ativo um aviso persistente "Não vais receber avisos de avistamentos — ativar notificações" enquanto `!granted`.
- **Esforço**: M · **Tipo**: fix

### PROD-02 — Quem encontra o animal pode "avisar o dono" sem deixar forma de contacto, e a web promete-lhe que o dono vai entrar em contacto

- **Onde**: `packages/shared/src/api/qr.ts:46` e `packages/shared/src/api/alerts.ts:130` (`contactPhone … optional()`); `apps/web/src/lib/copy.ts:41` ("Telefone (opcional)") e `:46` (`haveItThanks`: "O dono foi avisado e vai entrar em contacto contigo."); captura web-qr-mobile (o formulário só exige a mensagem). O dono não pode abrir conversa com um anónimo (`Conversation.otherUserId` exige conta).
- **Cenário**: num sábado à noite, um senhor lê a chapa da Mia, escreve "Está comigo" e carrega em "Avisar o dono" sem pôr o telefone, porque o campo diz "opcional". A página agradece e diz que o dono vai contactá-lo. A Ana recebe "Alguém sem conta · Está comigo" (captura 36, mas sem o botão "Ligar") e não tem como responder. O animal está seguro, mas o reencontro depende de o senhor voltar à página. É o pior desfecho possível para a função principal da app.
- **Recomendação**: (a) **decisão**: no "Tenho este animal" e no "Encontrei este animal" anónimos, exigir telefone **ou** email (o email pode receber a resposta do dono por um link de uso único). Se a decisão for manter o campo opcional, pelo menos (b) **fix de texto**: sem contacto, a mensagem de agradecimento deve dizer "O dono foi avisado, mas não deixaste contacto: volta a esta página ou deixa o teu número para ele te ligar". Também `sightingThanks` (`copy.ts:35`, "O dono já foi avisado") é falso quando o dono não tem push (PROD-01). Deve passar a "Enviámos o teu aviso ao dono".
- **Esforço**: S · **Tipo**: decisão do dono (contacto obrigatório) + fix (texto)

### PROD-03 — Quem encontra um animal sem chapa QR e sem a app não tem por onde entrar

- **Onde**: `apps/web/src/app/page.tsx:1-14` (captura web-home-mobile: dois parágrafos, nenhuma ligação, nenhum botão); `apps/web/src/app/` só tem `a/[slug]`, `q/[token]` e `not-found`. O fluxo "Encontrei um animal" só existe na app e exige sessão (captura 03: "Inicia sessão para criar um alerta ou registar um animal encontrado").
- **Cenário**: este é o caso mais comum em Portugal. Uma pessoa encontra um cão sem chapa à porta de casa, ouve falar do Patudos (ou vê um cartaz de outro animal) e abre `patudos.pt`. Encontra um texto que diz "Tudo o resto acontece na app". Para ajudar, tem de instalar a app, criar conta com email e palavra-passe (captura 07) e preencher o formulário. Quase ninguém o faz. Volta ao grupo de Facebook do bairro, e o dono, que publicou no Patudos, nunca fica a saber. Os concorrentes resolvem isto pela web: o Petco Love Lost deixa qualquer pessoa carregar uma foto e procurar animais perdidos parecidos na zona, sem conta, e o PawBoost tem um diretório público de perdidos e achados por cidade.
- **Recomendação**: transformar a página inicial na porta de entrada de quem encontra um animal. (1) Dois botões grandes: "Encontrei um animal" e "Perdi o meu animal" (o segundo leva à loja). (2) "Encontrei" anónimo na web: espécie, porte, cores, foto e local. Grava um `FoundReport` anónimo, com o mesmo modelo de rate limit por IP e honeypot da decisão 25 e contacto obrigatório (PROD-02), corre o `runForFound` síncrono e **mostra logo os alertas ATIVOS parecidos perto** (fotos + "É este? Avisar o dono", que reutiliza o formulário `have-it`). (3) Lista pública dos alertas ativos por concelho, que também ajuda o SEO. Isto alarga a decisão 25 (a web anónima passa a criar encontrados) e precisa de uma entrada em §8.
- **Esforço**: L · **Tipo**: decisão do dono

### PROD-04 — Arranque a frio: nada leva um utilizador a ativar a zona de alerta, o alerta dispara uma só vez e o dono não sabe quantas pessoas avisou

- **Onde**: não há ecrã de boas-vindas depois de `app/(auth)/register.tsx` (o registo leva diretamente às tabs); a zona só se abre a partir do Perfil (`profile.tsx:142`); `AlertZone` só existe depois de o utilizador a gravar (`schema.prisma:627`, `radiusM @default(5000)`); `apps/api/src/alerts/alerts.service.ts:378-392` chama `notifyNearby`, que devolve `{ notified }` (`notifications.service.ts:96-137`), e o valor é descartado; não há reenvio nem notificação de quem define a zona depois.
- **Cenário**: o produto depende de haver gente com zona de alerta e push ativos num raio de 5 km. Hoje um utilizador instala a app por causa da rede social, segue animais e publica fotos sem nunca saber que existe uma "Zona de alertas". Quando a Ana publica o alerta do Bolinhas, a resposta é um ecrã de detalhe sem qualquer retorno (captura 47). Se o número de pessoas avisadas for 0, o que no lançamento é o caso normal, a Ana não sabe que tem de partilhar fora da app _agora_. Quem define a zona uma hora depois também nunca recebe o alerta do Bolinhas, porque o fan-out acontece só na criação.
- **Recomendação**: (1) Depois do registo, um passo único e saltável: "Queres ser avisado quando um animal se perder perto de ti?" Abre a zona já centrada na localização, com 5 km, e pede a autorização de push com a explicação. É o principal mecanismo de crescimento, não uma definição. (2) Devolver `notified` na resposta do `POST /alerts` (ou guardá-lo no alerta) e mostrar ao dono: "Avisámos 37 pessoas a menos de 5 km. Partilha agora para chegar a mais." Com 0 pessoas, a partilha e o cartaz passam a ser a ação principal. (3) Ao gravar uma zona nova, enviar no inbox os alertas ATIVOS dos últimos 7 dias dentro dela (contam para o limite diário).
- **Esforço**: M · **Tipo**: decisão do dono

---

## SHOULD

### PROD-05 — "Desapareceu o meu animal" sem animal registado obriga a preencher o perfil completo e depois perde o fluxo

- **Onde**: `apps/mobile/app/alerts/new.tsx:74-86` (sem animais → "Adicionar animal" → `/animals/new`); `apps/mobile/app/animals/new.tsx:18` (`onSuccess: router.replace('/animals/${animal.id}')`); o PLAN Fase 3 promete "Dar como desaparecido ≤ 30 s".
- **Cenário**: este é o utilizador mais valioso, alguém que instala a app _porque_ perdeu o cão. Percorre registo → "Desapareceu o meu animal" → "ainda não tens animais" → formulário completo do animal (raça, data de nascimento, microchip, até 10 fotos) → **acaba no perfil do animal**, não no alerta. Tem de descobrir sozinho o aviso "Desapareceu?" a meio do perfil. Isto leva minutos, não 30 s, e acontece num momento de pânico.
- **Recomendação**: **fix imediato**: quando `/animals/new` é aberto a partir do alerta, voltar a `/alerts/new?animalId=…` depois de criar o animal. **Decisão**: um modo "animal rápido" dentro do formulário do alerta (nome, espécie, foto obrigatória, cores, porte), em que o resto do perfil se completa mais tarde.
- **Esforço**: S (redirecionamento) / M (modo rápido) · **Tipo**: fix + decisão do dono

### PROD-06 — O dono não consegue responder a quem viu o animal nem a quem leu a chapa com conta

- **Onde**: `apps/api/src/chat/conversations.service.ts:98-110` (a conversa só é iniciada pela parte que _não_ é dona do contexto; se `ownerId === callerId` dá erro); `apps/mobile/src/features/alerts/SightingRow.tsx:59-62` (o único botão é "Ligar", e só para `HAVE_IT` com telefone); captura 36 (a leitura de "Rui Costa" só tem "Abrir no mapa" / "Ver no alerta").
- **Cenário**: o Rui regista "Vi-o perto do Parque da Cidade há 10 min" sem abrir o chat. A Ana quer perguntar-lhe "Ia para que lado? Tinha a trela?" e não pode. Fica à espera de que o Rui escreva primeiro. Nas leituras da chapa feitas com conta acontece o mesmo: quem tem o cão é a única pessoa com quem o dono precisa de falar, e o dono não tem forma de a contactar.
- **Recomendação**: permitir ao dono do alerta iniciar uma conversa a partir de um avistamento ou de um `QrScan` cujo autor tem conta, com `contextType` SIGHTING/QR_SCAN e `contextId` = id desse registo. O anti-spam da decisão 36 mantém-se, porque o dono só fala com quem já o contactou. Botão "Enviar mensagem" no `SightingRow` e na linha da leitura.
- **Esforço**: M · **Tipo**: decisão do dono (altera as regras do chat, decisões 27/36)

### PROD-07 — No alerta do dono, "Está comigo" fica perdido no meio da lista e o botão principal é "Já o encontrei", não "Partilhar"

- **Onde**: `apps/mobile/app/alerts/[id]/index.tsx:226-250` (o primeiro botão, a laranja, é `markFound`; "Partilhar" e "Cartaz" vêm a seguir, como secundários) e `:301-306` (os avistamentos aparecem todos juntos, sem destaque para `HAVE_IT`); capturas 48 e 49 (os dois "Está comigo", #47 e #46, estão entre avistamentos comuns e só se veem depois de dois ecrãs de scroll).
- **Cenário**: com o alerta ativo, a ação que mais ajuda é partilhar. Fechar o alerta faz-se uma vez, no fim, e o dono sabe onde está. Em vez disso, o botão mais forte do ecrã é "Já o encontrei", e "Partilhar" e "Cartaz" ficam abaixo de um mapa de 300 pt. Se alguém diz "Está comigo, liga-me", isso é _a_ notícia, e aparece como mais uma linha num total de 49.
- **Recomendação**: (1) Com o alerta ativo, "Partilhar" passa a ser o botão principal, logo abaixo da foto, com "Cartaz" ao lado; "Já o encontrei" passa a secundário (abre uma folha de confirmação, como já acontece). (2) Um cartão fixo no topo, "Alguém diz ter o Bolinhas", com o último `HAVE_IT`/`QR_SCAN` não tratado e os botões "Ligar"/"Mensagem".
- **Esforço**: S · **Tipo**: fix

### PROD-08 — O alerta não diz _onde_ desapareceu o animal em lado nenhum que se leia sem mapa

- **Onde**: `LostAlert` não tem nome do local (`PLAN §3`); `packages/shared/src/i18n/pt-PT/lost-found.ts:112` (texto de partilha: "Ajuda a encontrar {{name}}! Visto pela última vez: {{when}}. {{url}}"); cartão da lista (captura 42: "Visto pela última vez: 26 de setembro"); detalhe (captura 47: só "Abrir no mapa"); cartaz (`apps/api/src/pdf/poster.service.ts:128`: só a data).
- **Cenário**: num grupo de WhatsApp ou de Facebook, "Ajuda a encontrar Bolinhas! Visto pela última vez: 26 de setembro" não diz a ninguém se o assunto lhe interessa. Nos grupos portugueses de animais perdidos, a primeira coisa que se escreve é sempre a zona ("Desaparecido em Paranhos, Porto"). Num cartaz colado na rua, o mesmo. O PawBoost põe "last seen location" no gráfico que gera. Sem esta informação, a partilha perde a maior parte do efeito.
- **Recomendação**: guardar `lastSeenPlace` (freguesia + concelho) no momento da escrita, por geocodificação inversa (Nominatim/OSM a partir do ponto, uma vez, nunca em leitura) e editável pelo dono, sem número de porta. Usá-lo no cartão, no detalhe, no título OG ("Bolinhas desapareceu em Paranhos, Porto"), no texto de partilha e no cartaz. O mesmo nos encontrados, a partir do ponto público.
- **Esforço**: M · **Tipo**: decisão do dono

### PROD-09 — O cartaz em papel não tem nenhum contacto do dono

- **Onde**: `packages/shared/src/i18n/pt-PT/lost-found.ts:275-276` (`scan`: "Lê o código…", `contact`: "Se o viste, avisa através da app Patudos"); `poster.service.ts:209-220`.
- **Cenário**: o cartaz serve para a rua: a senhora do café, o idoso que passeia o cão, o carteiro. Muitos não leem QR e não vão instalar uma app para dizer "vi-o ali". Um cartaz de animal perdido em Portugal tem sempre um número de telefone, e o do Patudos manda as pessoas "avisar através da app". Isto troca o canal mais eficaz do mundo físico por fricção.
- **Recomendação**: ao gerar o cartaz, a opção "Mostrar o meu telefone no cartaz" (opt-in, desligada por omissão, com aviso de que fica público em papel), usando `User.phone`. Com a opção desligada, o texto passa a "Lê o código ou abre patudos.pt/a/…, **não precisas da app**".
- **Esforço**: S · **Tipo**: decisão do dono

### PROD-10 — Um animal encontrado não tem página pública, partilha nem cartaz

- **Onde**: `apps/web/src/app` não tem rota de encontrados; `apps/api/src/public/` só expõe alertas e QR; nenhuma partilha em `apps/mobile/app/found/` nem em `src/features/found/` (grep "share" sem resultados); captura 60 (só "1 alerta parecido", "Voltou para o dono" e "Fechar registo").
- **Cenário**: o Rui tem em casa um cão castanho encontrado. A primeira coisa que qualquer pessoa em Portugal faz é publicar em grupos de Facebook do bairro, e o Patudos não lhe dá nada para partilhar. O dono verdadeiro, que só está no Facebook, nunca chega ao Patudos. É o lado "Achados" do PawBoost (publica cada achado na página local) e do Petco Love Lost (diretório pesquisável), e aqui falta por completo.
- **Recomendação**: página `/e/[slug]` para encontrados OPEN, com fotos, espécie/porte/cores, zona aproximada (local público, decisão 21) e "É o teu? Contactar quem encontrou" (formulário anónimo com contacto obrigatório). Acrescentar partilha WhatsApp/Facebook, imagem OG e cartaz "ENCONTRADO". Nunca mostrar a nota livre, que pode ter moradas.
- **Esforço**: M · **Tipo**: decisão do dono

### PROD-11 — Os alertas não expiram, não lembram o dono e não voltam a ser enviados

- **Onde**: o único cron da API é `notifications/push-receipts.cron.ts:15`; `alerts/` não tem expiração nem lembretes; o alerta do seed tem 30 dias e continua "Desaparecido" no topo de "Perto de ti" (capturas 03/42).
- **Cenário**: (a) o Bolinhas volta para casa sozinho e a Ana esquece-se do Patudos. O alerta fica ATIVO para sempre, no mapa e na lista de quem passa, e as pessoas deixam de confiar nos alertas (e na push). (b) Ao contrário, ao 3.º dia sem notícias, a Ana não recebe nenhum incentivo ("Ainda procuras o Bolinhas? Partilha de novo, atualiza o local, alarga a zona"), e o alerta deixa de ter alcance depois do pico da criação.
- **Recomendação**: um cron diário com: lembrete ao dono aos 3, 7 e 14 dias ("Ainda procuras? / Já voltou?", com ações na própria notificação); ao fim de N dias sem resposta, `status` passa para um estado "sem atualização" que sai do topo das listas, mas continua acessível pelo link; opção "Avisar outra vez quem está perto" (uma vez por alerta, ao 3.º dia, dentro do limite diário).
- **Esforço**: M · **Tipo**: decisão do dono

### PROD-12 — A rede social não ajuda o alerta: quem segue o animal não é avisado e o perfil público não diz que está desaparecido

- **Onde**: `apps/mobile/app/animals/[id]/index.tsx:178` (`isOwner ? <LostAlertEntry/> : null`: só o dono vê o aviso do alerta); capturas 40/41 (o Bolinhas visto pelo Rui, sem sinal de que está desaparecido); `alerts.service.ts:378-392` (o fan-out só considera zonas de alerta, não seguidores).
- **Cenário**: quem segue o Bolinhas são, por definição, as pessoas que melhor o reconhecem (vizinhos, amigos, quem o vê no parque). Quando o alerta é criado, nenhuma delas é avisada. Se abrirem o perfil dele, veem fotos fofas e nenhum sinal de alarme. A justificação da rede social é precisamente "a comunidade já está por perto para ajudar" (texto da página inicial), e o código não faz essa ligação.
- **Recomendação**: (1) Uma faixa vermelha "Desaparecido desde … — Ver alerta" no perfil do animal para todos e na grelha/feed onde ele aparece. (2) Notificação `ALERT_FOLLOWED` a todos os seguidores ao criar o alerta (fora do limite de proximidade, porque é um grafo de confiança). (3) Ao marcar ENCONTRADO, notificar os mesmos seguidores e sugerir a publicação de reencontro (já existe `REUNION`).
- **Esforço**: S/M · **Tipo**: decisão do dono

### PROD-13 — A ordem das tabs serve a função secundária: a app abre num feed vazio e o Mapa ocupa uma tab inteira

- **Onde**: `apps/mobile/app/(tabs)/_layout.tsx:42-76` (Início → Mapa → Perdidos → Perfil); captura 01 (primeira abertura sem sessão: ecrã vazio "Inicia sessão para veres o teu feed"); capturas 70-72 (o Mapa, sem chave Google, fica em branco); PLAN §8 decisão 41.
- **Cenário**: a primeira impressão de quem instala a app porque perdeu (ou encontrou) um animal é um feed vazio a pedir login. Os dois botões que importam estão na 3.ª tab. O Mapa é uma tab de primeiro nível que repete "Perto de ti" de Perdidos & Achados, depende de uma chave Google Maps paga e, sem ela, mostra um retângulo bege (e preto no modo escuro, D3).
- **Recomendação**: (a) sem sessão ou sem animais, abrir em Perdidos & Achados; (b) fundir o Mapa em Perdidos & Achados como alternância lista/mapa e libertar a tab; (c) no topo do feed "Perto de ti", um carrossel com os alertas ativos perto. Cada visita social passa a ser também uma visita de alerta.
- **Esforço**: M · **Tipo**: decisão do dono

### PROD-14 — A rede social não tem nenhum ciclo de retenção: zero notificações de gostos, comentários ou seguidores

- **Onde**: `packages/shared/src/enums.ts:58-66` e `schema.prisma:434-442` (`NotificationType` só tem tipos de P&A + `MESSAGE`); capturas 10-15 (feed, detalhe, nova publicação).
- **Cenário**: a função da rede social é manter a app instalada para a zona de alerta chegar a pessoas. Hoje o Rui comenta a foto do Bolinhas e a Ana nunca o sabe até abrir a app e ir à publicação. Sem "X gostou da foto do Bolinhas" nem "Y começou a seguir o Bolinhas", não há motivo para voltar à app. As pessoas desinstalam ou desligam as notificações, e com isso perdem-se também os alertas.
- **Recomendação**: decidir uma de duas. (A) **Investir pouco**: notificações `COMMENT`, `FOLLOW` e um resumo diário de gostos (um por dia, nunca push por gosto), com uma preferência "Notificações sociais" separada das de emergência, para que desligar o social nunca desligue os alertas. (B) **Encolher o social** a perfis de animal + seguir + reencontros e assumir o Patudos como app de P&A com perfis. Manter o social a meio, como está hoje, tem o custo (moderação, CODE-01, CODE-11) sem o benefício.
- **Esforço**: M · **Tipo**: decisão do dono

### PROD-15 — Nada liga ao SIAC: o dono não é lembrado de manter o registo e quem encontra não sabe que o animal tem chip

- **Onde**: não há nenhuma referência a SIAC no código (grep vazio em `apps/` e `packages/`); o alerta público não indica se há microchip (o número é privado, PLAN §2, e bem); a captura 31 mostra o microchip do dono sem qualquer ação associada.
- **Cenário**: em Portugal, a forma mais fiável de um cão voltar a casa é o veterinário, o canil municipal ou a GNR lerem o chip e consultarem o SIAC, que é como as autoridades contactam os donos nos casos noticiados. Isso só funciona se o telefone no SIAC estiver atualizado (o registo do proprietário tem de ser atualizado na mudança de dono). O Patudos sabe que o Bolinhas tem chip e não aproveita isso. Quem vê o alerta também não sabe que basta levar o cão a um veterinário.
- **Recomendação**: (1) No alerta público e no cartaz, um selo "Tem microchip — qualquer veterinário o pode ler" (booleano, nunca o número). (2) Ao criar o alerta e ao guardar o microchip: "Confirma que o teu telefone está atualizado no SIAC", com ligação para siac.vet. (3) Na checklist pós-alerta (PROD-04): "Avisa o canil municipal do teu concelho e o SIAC". O item 3 do backlog trata do lado de quem encontra; este é o lado do dono e não está planeado.
- **Esforço**: S · **Tipo**: decisão do dono

### PROD-16 — As correspondências aparecem por data, não por probabilidade, e sem comparar fotos

- **Onde**: `apps/api/src/matching/matches-query.service.ts:78` (`orderBy: [...cursorOrderBy]`, ou seja `createdAt DESC`); em contraste, `matching.service.ts:148` ordena por `score desc`; captura 55 (64 % de um cão castanho acima de 99 %, para um cão preto e branco).
- **Cenário**: a dona, ansiosa, abre "2 possíveis correspondências" e a primeira é a pior. Com 10 correspondências, a de 99 % pode ficar na segunda página. O cartão também não põe lado a lado a foto do encontrado e a do Bolinhas, que é o que o dono usa para decidir em 1 segundo (o Petco Love Lost assenta toda a experiência na comparação de fotos).
- **Recomendação**: ordenar por `score DESC, createdAt DESC, id DESC` com o cursor nessas colunas. No cartão, mostrar a foto do encontrado ao lado da miniatura do animal do alerta, e esconder as reasons atrás de "porquê?".
- **Esforço**: S · **Tipo**: fix

### PROD-17 — A página da chapa QR convida a partilhar mesmo quando o animal não está perdido, e espalha um link que devia ser privado

- **Onde**: `apps/web/src/app/q/[token]/page.tsx:86-91` (`ShareButtons` sempre visível, `shareUrl = qrPageUrl(token)` na l. 37); `apps/web/src/lib/copy.ts:66` ("Partilha para ajudar {{name}} a voltar para casa"); captura web-qr-mobile (a Mia não está desaparecida e a página pede para a partilhar); PLAN §8 decisão 39 (`noindex`, "URL privado").
- **Cenário**: um vizinho lê a chapa da Mia, que está só a passear no quintal, e vê "Partilha para ajudar Mia a voltar para casa". Publica no Facebook "esta gata está perdida?", o que cria alarme falso e põe num grupo público o link que permite enviar mensagens à dona. A decisão 39 trata este URL como privado, e a página põe-no a circular.
- **Recomendação**: mostrar a partilha só com `activeAlert`, e nesse caso partilhar o `/a/[slug]` do alerta, não o `/q/[token]`.
- **Esforço**: S · **Tipo**: fix

---

## NIT

### PROD-18 — Textos que prometem o que não existe ou soam a formulário

- **Onde / cenário**:
  - `apps/web/src/app/page.tsx:9-11`: "Esta página web serve apenas para partilhar alertas de desaparecidos, **perfis públicos** e páginas de coleiras". O `/p/[slug]` não existe (captura web-animal-*: 404).
  - `packages/shared/src/i18n/pt-PT/animals.ts:215`: "{{name}} está **dado/a como desaparecido/a**" (captura 92). Soa a formulário oficial. O sexo do animal é conhecido (`animal.sex`), por isso pode-se escolher a forma certa ("está desaparecido"/"está desaparecida") ou usar uma frase neutra: "{{name}} desapareceu".
  - QR web "Tens a app Patudos? → Abrir na app" (`q/[token]/page.tsx:79-83`): só `patudos://`, sem alternativa para a loja; sem a app instalada, o toque não faz nada.
- **Recomendação**: retirar "perfis públicos" do texto da página inicial (ou decidir construir o `/p`, ver nota abaixo); usar formas com género ou neutras; acrescentar a ligação para a Play Store como alternativa.
- **Esforço**: S · **Tipo**: fix

### PROD-19 — O formulário "Encontrei um animal" pede atributos antes da foto

- **Onde**: `apps/mobile/src/features/found/FoundForm.tsx:114-176` (espécie → porte → 10 cores → sexo → custódia → fotos); captura 62 (a área das fotos só aparece a 3/4 do ecrã e o mapa fica abaixo da dobra).
- **Cenário**: quem tem um cão assustado à trela tem uma mão livre. Tirar a foto é a ação mais rápida e mais útil (o dono reconhece-o pela foto, não por "Castanho · Médio"). Com 10 chips de cor primeiro, a foto parece opcional, e a captura 55 mostra encontrados sem foto.
- **Recomendação**: começar o formulário pela foto ("Tira uma foto"), depois espécie/porte/cores e o local. Se o dono decidir avançar com a v2 de correspondência por imagem, a foto passa a alimentar também a sugestão de espécie e cores.
- **Esforço**: S · **Tipo**: fix

---

## Notas sobre o que está no backlog (como deve ser desenhado)

- **Contas de organização (item 2)**: o valor para a função principal não está no selo, está nos **canis municipais e associações a publicar os animais que recolhem como encontrados**. É assim que o Petco Love Lost chega aos abrigos. Cada animal recolhido deve entrar no `runForFound` e aparecer como correspondência ao dono. Uma organização sem fluxo rápido de "registar recolhido" (várias fotos, vários animais por dia) é só um perfil.
- **Orientação para quem encontra (item 3)**: deve aparecer também na página web de "Encontrei" (PROD-03) e no `/e/[slug]` (PROD-10), não só depois do formulário na app. O texto deve ser uma ação ("Leva-o ao veterinário mais próximo: lê o chip de graça"), com o mais próximo primeiro e a ligação de telefone.
- **Estatísticas de administração (item 5)**: medir o funil, não só contagens. Acompanhar a mediana do tempo até ao primeiro avistamento, a % de alertas com `HAVE_IT`/`QR_SCAN`, a % de alertas com `notified = 0` (precisa de PROD-04), a % de utilizadores ativos com zona + push ativos e a % de "Encontrei" anónimos sem contacto (PROD-02).
- **Google Sign-In (item 6)**: ajuda o dono em pânico (PROD-05), mas **não** resolve quem encontra: esse fluxo não deve exigir conta nenhuma (PROD-03).
- **`/p/[slug]`**: não constava do backlog e está no PLAN (l. 162). Do ponto de vista de produto, só vale a pena com PROD-12 (faixa "desaparecido") e como destino de partilha de perfis. Sem isso, recomendo retirá-lo do PLAN em vez de o construir.

## Fontes externas consultadas

- [PawBoost — documento da cidade de Amarillo](https://amarillo.gov/home/showpublisheddocument/21007/636856544327500000) e [Hypepotamus](https://www.hypepotamus.com/pawboost/): Rescue Squad, publicação na página local de Facebook, diretório e gráfico com o último local visto.
- [Petco Love Lost (LifeLine)](https://lifelineanimal.org/petco-love-lost/), [Austin Animal Services](https://www.austintexas.gov/lost-a-pet): pesquisa por foto, sem conta, com abrigos parceiros.
- [DECO Proteste — perdeu o animal de estimação](https://www.deco.proteste.pt/familia-consumo/animais-estimacao/noticias/perdeu-animal-estimacao-saiba-que-fazer): grupos de Facebook e sites de divulgação em Portugal.
- [Postal — GNR encontra cão desaparecido](https://postal.pt/nacional/gnr-encontra-cao-desaparecido-ha-6-anos/): leitura do microchip + consulta no SIAC para contactar a dona.
