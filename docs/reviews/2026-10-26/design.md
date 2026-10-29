# Revisão de design (UI/UX) — 26-10-2026

Lente: hierarquia visual, consistência, contraste AA, alvos de toque, letra grande, estados, fluxos de emergência, texto pt-PT e páginas web. Usei como prova as capturas em `…/scratchpad/screens/` (abaixo `S/`) e o código de `apps/mobile/src/theme`, `src/components/ui` e `apps/web/src`.

## Veredicto

A base visual é coerente: há tokens únicos, os botões e os chips têm 44 pt garantidos (`Button` 48, `Chip`/`IconButton` `MIN_TOUCH`), o contraste de **texto** cumpre AA nos dois temas (calculei: `muted` 5,97:1, `primary` 4,88:1, `onPrimary` sobre `primary` 5,18:1, escuro ≥ 5,9:1) e o modo escuro funciona.

Os fluxos de emergência são curtos:

- **Alerta:** 3 toques (animal → "Usar a minha localização" → "Publicar alerta"), com "Agora" já escolhido.
- **Avistamento:** 2 toques.
- **Encontrado:** ~5 toques.

O que falha é a **hierarquia da informação nos momentos críticos**:

- O "está comigo" (`HAVE_IT`) fica perdido entre 49 avistamentos iguais.
- O estado "desaparecido" não aparece no perfil do animal visto pela comunidade.
- Na app, o formulário de quem lê o QR fica abaixo da dobra.
- As ações destrutivas têm o mesmo peso visual que as neutras.
- Os limites dos campos e dos botões secundários têm contraste de 1,3:1.

A web pública não tem marca, ligação à política de privacidade nem saída a partir da home.

Duas notas:

- O botão de engrenagem flutuante no canto superior direito (`S/40-animal-other-rui.png`) é o botão "Tools" do dev client da Expo. Não faz parte da app nem vai para produção, por isso não é um achado.
- O URL `http://192.168.1.125:3001/q/…` em `S/35`/`S/D5` vem do `WEB_URL` de desenvolvimento, não do design. Mesmo assim, não convém imprimir chapas com este build.

Não volto a propor nada sobre a chave do Google Maps (decisão 41): todos os mapas em branco são consequência dela.

---

## BLOCKER

### DES-01 — Um "Está comigo" com telefone tem o mesmo aspeto que um avistamento e fica lá em baixo na lista

- **Onde:** `apps/mobile/app/alerts/[id]/index.tsx:289-306`, `src/features/alerts/SightingRow.tsx:26-33`, `src/notifications/handle-notification.ts:21-24`. Capturas: `S/49-alert-detail-owner-ana-actions.png`, `S/D3-…`.
- **Cenário:**
  - Alguém responde "Tenho este animal" na web. A dona recebe a push `HAVE_IT` e o toque abre `/alerts/:id` **no topo**.
  - Antes de chegar à lista, tem a foto, a ficha, o mapa do percurso e 5 botões.
  - Na lista, o cartão nº 46 "Está comigo · Anónimo · Ligar · +351913000111" usa o mesmo `styles.row`, a mesma borda e o mesmo círculo numerado que os 48 "Visto".
  - Todos os avistamentos são renderizados num `ScrollView` com `.map` (até 500, decisão 33). Em `S/49` o `HAVE_IT` mais recente aparece a ~1800 px do topo.
  - A informação mais acionável do produto ("alguém tem o teu cão e deixou um número") é a mais difícil de encontrar.
- **Recomendação:**
  - Quando há `HAVE_IT` no alerta, mostrar no topo do ecrã da dona um bloco destacado: borda `success`, título "Alguém tem o Bolinhas", nota e botão primário "Ligar". Se houver vários, mostrar só o mais recente e um "ver todos".
  - Na lista, dar ao `HAVE_IT` uma variante visual própria (ícone `hand-left`, fundo tingido).
  - Fazer a push `HAVE_IT` abrir o alerta com `?focus=<sightingId>` e fazer scroll até ele.
- **Esforço:** M · **Tipo:** fix

---

## SHOULD

### DES-02 — O perfil de um animal desaparecido não diz que está desaparecido (e o aviso da dona aparece no fundo)

- **Onde:** `apps/mobile/app/animals/[id]/index.tsx:178` (`LostAlertEntry` só com `isOwner`). Capturas: `S/40-animal-other-rui.png`, `S/41`, `S/31-animal-own-ana-bottom.png`.
- **Cenário:**
  - Rui segue o Bolinhas. Abre o perfil a partir do feed e vê foto, "A seguir", raça, idade… e nenhuma indicação de que o Bolinhas está desaparecido há 30 dias.
  - É o ecrã que a comunidade mais visita e é onde um alerta devia ser impossível de ignorar.
  - Na vista da dona, o aviso "Este animal tem um alerta… Toca para o abrires" está **depois** de toda a ficha (`S/31`).
  - O `/q/[token]` já mostra o aviso e o `AlertCard` (`S/92`). Os dois perfis são incoerentes.
- **Recomendação:**
  - Expor o alerta ativo no DTO público do animal, ou numa consulta à parte.
  - Mostrar, logo abaixo do nome, o selo "Desaparecido" e o `AlertCard` com "Vi este animal", para todos.
  - Para a dona, subir o aviso para o mesmo sítio.
- **Esforço:** M · **Tipo:** fix

### DES-03 — O detalhe do alerta na app esconde os "Sinais distintivos"; a web mostra-os

- **Onde:** `apps/mobile/app/alerts/[id]/index.tsx` (o campo não é lido; `distinctiveMarks` só é usado em `animals/[id]` e `q/[token]`) e `apps/web/src/app/a/[slug]/page.tsx:58`. Capturas: `S/47`, `S/50` vs `S/web-alert-mobile.png`.
- **Cenário:**
  - Na web, quem vê o alerta lê "Mancha branca no peito em forma de coração".
  - Na app (`S/50`), Rui só vê "Cão · Médio · Preto, Branco" e a descrição. Para reconhecer um cão preto e branco na rua, este é o dado mais útil.
  - Os metadados também divergem: a web mostra raça e sexo e a app não.
- **Recomendação:** Acrescentar ao cartão de detalhe as linhas "Sinais distintivos" e raça/sexo, na mesma ordem da web.
- **Esforço:** S · **Tipo:** fix

### DES-04 — Na app, quem lê o QR tem de fazer scroll para chegar ao formulário "Encontrei este animal"

- **Onde:** `apps/mobile/app/q/[token].tsx:82-137`. Capturas: `S/90-qr-public-inapp-rui.png`, `S/91`.
- **Cenário:**
  - Quem lê a coleira tem o animal à frente e quer avisar o dono.
  - O ecrã abre com a foto a toda a largura (~720 px), o nome e a ficha de 4 linhas. O formulário só começa no fundo de `S/90`: o título está visível, os campos ficam abaixo da dobra.
  - A web (`S/web-qr-mobile.png`) mostra o formulário mais cedo.
- **Recomendação:**
  - Pôr o formulário (ou um botão primário fixo "Avisar o dono" que faz scroll até ele) logo a seguir ao nome.
  - Reduzir a foto a ~40 % da altura e passar a ficha para depois do formulário.
- **Esforço:** S · **Tipo:** fix

### DES-05 — A app não tem "Tenho este animal"; só a web tem

- **Onde:** `apps/mobile/app/alerts/[id]/index.tsx:263-280` (as ações de terceiros são "Vi este animal", "Falar com o dono" e "Partilhar"; não há `HAVE_IT` em `app/` nem em `src/` fora da leitura). Capturas: `S/51`, `S/53` vs `S/web-alert-mobile.png` ("Viste-o ou está contigo?").
- **Cenário:**
  - Um utilizador da app tem o Bolinhas nos braços. O formulário "Vi este animal" (`S/53`) não deixa dizer "está comigo" nem deixar um telefone.
  - O avistamento entra na lista como mais um "Visto", e a dona não recebe a push `HAVE_IT` nem o botão "Ligar".
  - A alternativa é o chat, que depende de a dona o abrir (ver DES-08).
- **Recomendação:** No formulário de avistamento, acrescentar o segmento "Vi-o / Está comigo" (como o `SegmentedControl` "Está comigo / Vi-o na rua" do encontrado, `S/62`). Com "Está comigo", mostrar o telefone opcional e enviar `kind=HAVE_IT`.
- **Esforço:** M · **Tipo:** fix

### DES-06 — As ações destrutivas têm o mesmo peso visual que as neutras

- **Onde:** `apps/mobile/src/components/ui/Button.tsx:7` (só `primary | secondary`), `app/alerts/[id]/index.tsx:253-258`, `app/animals/[id]/qr.tsx:118-122`, `app/animals/[id]/index.tsx:515`. Capturas: `S/49` ("Cancelar alerta"), `S/35` ("Regenerar código"), `S/31` ("Editar" | "Eliminar").
- **Cenário:**
  - "Regenerar código" invalida todas as chapas já impressas (decisão 37). Aparece logo por baixo do botão primário, com o mesmo estilo branco de "Partilhar".
  - "Eliminar" o animal fica lado a lado com "Editar", com o mesmo tamanho.
  - "Cancelar alerta" fica a seguir a "Partilhar", e é fácil confundi-lo com "fechar" ou "voltar".
  - As folhas de confirmação já usam `colors.danger`, mas o botão que as abre não dá nenhum sinal.
- **Recomendação:**
  - Criar `variant="danger"` no `Button`: texto e borda `colors.danger`, fundo `surface`.
  - Usá-lo nestes três botões e separá-los das outras ações (espaço ou secção "Zona de perigo"). "Eliminar" não deve ficar ao lado de "Editar".
- **Esforço:** S · **Tipo:** fix

### DES-07 — Os limites dos campos, dos chips e dos botões secundários falham o contraste não-textual AA (1,24–1,4:1)

- **Onde:** `apps/mobile/src/theme/index.ts:25` (`border: '#EADFD5'`) e `:38` (`'#3A2F28'`); o comentário da linha 15 só cobre texto. Usado em `TextField`, `Chip`, `Button` secundário e `Switch` desligado. Capturas: `S/06-login.png`, `S/07-register.png`, `S/44`, `S/D2`.
- **Cenário:**
  - Calculei os contrastes: `#EADFD5` sobre `#FFFFFF` dá 1,31:1 e sobre `#FFF7ED` dá 1,24:1. No escuro, `#3A2F28` sobre `#241C17` dá 1,29:1.
  - O WCAG 1.4.11 pede 3:1 para os limites de componentes. Em `S/06`, os campos Email e Palavra-passe quase não se distinguem do fundo creme.
  - Os chips "Mia"/"Bolinhas" (`S/44`) e o "Encontrei um animal" (`S/42`) parecem cartões, não controlos.
- **Recomendação:**
  - Criar o token `borderStrong` para controlos (≥ 3:1, p. ex. `#A8968A` no claro e `#7C6A5D` no escuro) e usá-lo em `TextField`, `TextArea`, `Chip` não selecionado, `Button` secundário e `trackColor.false`.
  - Manter `border` só para separadores e cartões.
- **Esforço:** S · **Tipo:** fix

### DES-08 — Para chegar às mensagens é preciso ir a Perfil → Mensagens, e não há nenhum contador de por ler

- **Onde:** `apps/mobile/app/(tabs)/profile.tsx:130-132` (o único `router.push('/chat')` da app). Capturas: `S/20-profile-ana.png` vs `S/82-chat-list-ana.png`.
- **Cenário:**
  - Rui escreve à Ana "acho que vi o Bolinhas perto do Parque da Cidade" (`S/81`).
  - A Ana tem 2 mensagens por ler (`S/82`), mas o separador Perfil e a linha "Mensagens" (`S/20`) não mostram nenhum indicador.
  - Sem push (FCM por configurar), a dona só descobre a mensagem se for por acaso a Perfil → Mensagens.
  - O sino do Início mostra "68", mas o chat não tem nada equivalente.
- **Recomendação:**
  - Mostrar a soma dos `unreadCount` das conversas num selo na linha "Mensagens" e no ícone do separador Perfil.
  - **Decisão do dono:** dar ao chat um separador próprio, ou um ícone no cabeçalho ao lado do sino.
- **Esforço:** M · **Tipo:** fix (o selo); decisão do dono (o separador)

### DES-09 — Correspondências: descartar só com toque longo, sem sinal de que o cartão abre, e 64 % com o mesmo aspeto que 99 %

- **Onde:** `apps/mobile/src/features/matches/MatchCard.tsx:91` (`onLongPress`), `:115` (o selo é sempre `colors.primary`) e `app/alerts/[id]/matches.tsx:69`. Captura: `S/55-alert-matches-owner-ana.png`.
- **Cenário:**
  - Os cartões não têm chevron nem botão: nada indica que abrem o registo.
  - "Não é o meu animal" só existe como toque longo (ou ação de acessibilidade), e ninguém o descobre sozinho.
  - Os selos "64 %" e "99 %" são iguais e o de 64 % vem primeiro (a ordenação é um problema de lógica, mas a UI não ajuda a compensá-lo).
  - Os motivos têm todos o mesmo chip neutro, e "30 dias depois" parece tão positivo como "cores iguais".
- **Recomendação:**
  - Pôr um chevron e uma linha de ações em cada cartão: "Ver" (primário) e "Não é este" (secundário).
  - Dar ao selo uma escala de cor: ≥ 85 % `success`, 60–84 % `primary`, abaixo disso `muted`.
  - Estilo atenuado para os motivos fracos (distância e tempo grandes).
- **Esforço:** S · **Tipo:** fix

### DES-10 — O formulário de alerta deixa escolher um animal que já tem alerta ativo; o erro só aparece no fim

- **Onde:** `apps/mobile/src/features/alerts/AlertForm.tsx:113-114` (chips sem estado). Erro `ALERT_ALREADY_ACTIVE` em `packages/shared/src/i18n/pt-PT/lost-found.ts:82`. Captura: `S/44-alert-new-ana.png`.
- **Cenário:**
  - Em pânico, a dona escolhe "Bolinhas", marca o local, escreve a descrição e toca em "Publicar alerta".
  - Só então lê "Este animal já tem um alerta ativo", sem ligação para ele.
- **Recomendação:**
  - Com `useMyAlerts('ACTIVE')`, que já existe, mostrar o chip desse animal desativado com a legenda "Já tem alerta ativo · Abrir" (que leva ao alerta).
  - Se só houver um animal elegível, deixá-lo já escolhido.
- **Esforço:** S · **Tipo:** fix

### DES-11 — Mapa: abre com Portugal inteiro e o aviso "Aproxima o mapa"; os filtros ocupam um terço do ecrã e as cores não batem com a legenda

- **Onde:** `apps/mobile/src/features/map/MapTab.tsx:36,52` (`PORTUGAL_REGION`, 6°; a API aceita no máximo 2°, decisão 28), `src/features/map/type-color.ts:8` (ALERT = `primary`), `MapFilters.tsx:29-68`. Capturas: `S/70-map-ana.png`, `S/72`.
- **Cenário:**
  - Sem autorização de localização, o primeiro estado do separador é sempre um mapa sem marcadores com "Aproxima o mapa para veres o que há nesta zona" (independente da chave em falta).
  - Os chips selecionados são todos laranja, enquanto a legenda usa laranja, verde e cinzento: o utilizador tem de ligar os dois à mão.
  - Os chips, a legenda e o aviso ocupam ~34 % da altura útil (até y≈628 de 1850 em `S/70`).
  - "Desaparecido" é **vermelho** (`danger`) nos cartões e na web, mas **laranja** (`primary`) nos marcadores do mapa.
- **Recomendação:**
  - Abrir o mapa centrado na zona de alerta do utilizador, se existir, ou na última região vista. Se não houver nenhuma, usar a cidade da zona com delta 0,1.
  - Pintar cada chip de tipo com a sua cor (ponto de cor no chip) e retirar a legenda.
  - Juntar os filtros numa só linha que se desliza ou num botão "Filtros".
  - Usar `danger` para ALERT no mapa.
- **Esforço:** M · **Tipo:** fix

### DES-12 — Com letra a 1,3, a data é cortada e os botões de meia largura partem; o FAB tapa "Ver publicação"

- **Onde:** `apps/mobile/src/features/alerts/AlertCard.tsx:77` (`numberOfLines={1}` na linha "Visto pela última vez"), `app/alerts/[id]/index.tsx:238-250` (linha de 2 botões), `app/(tabs)/index.tsx:187-193` (FAB `right/bottom: 16`). Capturas: `S/F1`, `S/F2`, `S/F3`, `S/10`.
- **Cenário:**
  - **Data (`S/F1`):** "Visto pela última vez: 26 de se…" corta exatamente a informação que distingue um alerta de ontem de um de há um mês.
  - **Botões (`S/F2`):** "Cartaz para imprimir" passa a duas linhas, encostadas às margens.
  - **FAB (`S/10`, `S/12`, `S/F3`):** o "+" de 56 pt fica por cima do "Ver publicação" (que está alinhado à direita) e, em `S/10`, do menu "…" do post seguinte. O `paddingBottom` do `PostList` só ajuda no fim da lista.
- **Recomendação:**
  - Deixar a data ir até 2 linhas, ou usar o formato curto "Visto há 30 dias".
  - Empilhar os botões quando `fontScale > 1.2` (`useWindowDimensions().fontScale`).
  - Tornar todo o cartão do post tocável e retirar "Ver publicação" do canto direito, ou esconder o FAB enquanto se faz scroll para baixo.
- **Esforço:** S · **Tipo:** fix

### DES-13 — Web `/a`: "Vi este animal" e "Tenho este animal" não parecem clicáveis e pesam menos do que "Partilhar"; o mapa vira uma mancha

- **Onde:** `apps/web/src/app/globals.css:287-291` (`.disclosure summary { display: flex }` tira o marcador nativo do `<details>`), `components/SightingForm.tsx:82`, `HaveItForm.tsx:136`, `AlertMap*`. Capturas: `S/web-alert-mobile.png`, `S/web-alert-desktop.png`.
- **Cenário:**
  - Quem chega por WhatsApp vê dois cartões brancos com texto a negrito, sem seta e sem aspeto de botão.
  - Logo abaixo, "Partilhar no WhatsApp" e "Partilhar no Facebook" são botões laranja cheios. A ação mais útil (dizer que viu ou que tem o animal) é a que menos se vê.
  - No mapa, 20 círculos de 300 m com preenchimento opaco sobrepõem-se num borrão que esconde as ruas. Com dados reais concentrados, o resultado é o mesmo.
- **Recomendação:**
  - Pôr um chevron que roda no `summary` (`::after`). "Tenho este animal" como botão primário e "Vi este animal" como secundário. Os botões de partilha passam a secundários.
  - No mapa: preenchimento ≤ 0,12, só o contorno, e os círculos mais antigos mais ténues (ou pontos numerados como na app).
- **Esforço:** S · **Tipo:** fix

### DES-14 — Web pública sem marca, sem ligação à política de privacidade e com a home sem saída

- **Onde:** `apps/web/src/app/layout.tsx:17-21` (sem cabeçalho nem rodapé), `app/page.tsx`, `app/not-found.tsx`. Não há "privacidade" em nenhum texto da web nem da app. Capturas: `S/web-home-mobile.png`, `S/web-404-desktop.png`, `S/web-qr-mobile.png`, `S/web-animal-*.png`.
- **Cenário:**
  - Um desconhecido lê a coleira e cai numa página sem logótipo, sem domínio reconhecível e sem rodapé, que lhe pede o telefone e a localização. Não há nenhuma ligação a política de privacidade ou a contacto do responsável (RGPD, art. 13.º). O mesmo acontece no registo da app (`S/07`), que só diz "Os teus dados ficam na UE".
  - A home (`S/web-home-mobile.png`) fala de "perfis públicos", mas `/p/[slug]` dá 404 (`S/web-animal-*`). Também não tem ligações para as lojas nem para nenhuma página.
  - O botão "Abrir na app" (`/q`) aparece a todos, e sem a app instalada o `patudos://` não faz nada.
- **Recomendação:**
  - **Decisão do dono:** pequeno cabeçalho com logótipo, e rodapé com "Privacidade", "Contacto" e ligações às lojas, em todas as páginas web e no registo.
  - Escrever o texto da política de privacidade.
  - Retirar "perfis públicos" do texto da home até `/p` existir.
  - Mostrar "Abrir na app" só em Android/iOS e com a página das lojas como alternativa.
- **Esforço:** M · **Tipo:** decisão do dono

---

## NIT

### DES-15 — O peso do título do cabeçalho muda conforme a pilha de navegação

- **Onde:** `apps/mobile/app/_layout.tsx:78` (`<Stack>` sem `screenOptions`) vs `app/alerts/_layout.tsx:14`, `found/_layout.tsx:14`, `chat/_layout.tsx:14` (`fontWeight: '700'`). Capturas: `S/35` "Coleira QR", `S/90` "Mia" e `S/27` "Notificações" (normal) vs `S/47` "Bolinhas" e `S/60` (negrito).
- **Cenário:** Os ecrãs de `animals/`, `profile/`, `posts/`, `q/`, `notifications` e `admin` herdam o peso por omissão do header; os de alertas, encontrados e chat usam 700.
- **Recomendação:** Passar `screenOptions` com `headerTitleStyle: { fontWeight: '700' }`, `headerStyle` e `contentStyle` ao `<Stack>` da raiz, num objeto partilhado pelos 4 layouts.
- **Esforço:** S · **Tipo:** fix

### DES-16 — Texto: barras de género, data repetida, contagem redundante, telefone sem formatação

- **Onde:** `packages/shared/src/i18n/pt-PT/animals.ts:72,125,215`, `apps/web/src/lib/copy.ts:56-57`, `app/alerts/[id]/index.tsx:109-110`, `src/features/alerts/SightingRow.tsx:62`. Capturas: `S/92`, `S/31`, `S/web-qr-*`, `S/47`, `S/50`, `S/35`, `S/36`, `S/49`.
- **Cenário:**
  - **Género:** "Bolinhas está dado/a como desaparecido/a" (`S/92`), "Dono/a: Ana Silva" e "Esterilizado/a", quando o sexo do animal já é conhecido ("Macho").
  - **Data repetida:** "26 de setembro · 26/09/2026, 02:13" (`S/47`).
  - **Contagem redundante:** "Leituras · 2 leituras" (`S/35`).
  - **Telefone:** "+351913000111" sem espaços e com rótulos diferentes, "Ligar · …" (`S/49`) e "Ligar para …" (`S/36`).
  - O registo tu é consistente e "palavra-passe" está certo em todo o lado.
- **Recomendação:**
  - Usar `context: animal.sex` do i18next (`_male`/`_female`). Por exemplo, "O Bolinhas está dado como desaparecido", com "Desaparecida" para fêmeas também no selo.
  - Na data, mostrar o relativo e a hora, "há 30 dias · 26/09, 02:13".
  - "Leituras (2)".
  - Formatar o telefone como `+351 913 000 111` e usar sempre "Ligar para …".
- **Esforço:** S · **Tipo:** fix

### DES-17 — Correspondências de um registo alheio mostram o estado "sem rede"

- **Onde:** `apps/mobile/app/found/[id]/matches.tsx:48-55`. Captura: `S/66-found-matches-other-ana.png`.
- **Cenário:** Um 403/404 aparece com a nuvem riscada e "Tentar novamente", que nunca vai resultar.
- **Recomendação:** Para `ApiClientError` 403/404, mostrar `StateView` "Só quem registou o animal vê as correspondências" com o ícone de cadeado e sem botão de repetir. Esconder também a entrada para este ecrã a quem não é dono.
- **Esforço:** S · **Tipo:** fix

### DES-18 — Interruptor da zona de alertas com bola verde-azulada; mapas sem estilo escuro

- **Onde:** `apps/mobile/src/features/zone/AlertZoneScreen.tsx:164-172` (falta `thumbColor`, que os outros 3 `Switch` têm). Nenhum `customMapStyle` no repositório. Capturas: `S/24`, `S/D3`.
- **Cenário:**
  - Em `S/24`, o interruptor "Ativar alertas" tem a calha laranja e a bola teal do Android por omissão.
  - Em modo escuro, os `MapView` não têm estilo escuro: com chave, o mapa vai aparecer claro dentro de um ecrã escuro (não dá para verificar sem chave; `S/D3` está preto por falta dela).
- **Recomendação:**
  - Pôr `thumbColor={colors.surface}` neste `Switch`, ou criar um componente `Toggle` partilhado.
  - Passar `customMapStyle` escuro quando `scheme === 'dark'`.
- **Esforço:** S · **Tipo:** fix

### DES-19 — Web: fotos da galeria com alturas diferentes e desalinhadas da coluna

- **Onde:** `apps/web/src/app/globals.css:148-175` (`height: auto`, `max-height: 420px`, `margin: 0 -16px`). Capturas: `S/web-qr-mobile.png`, `S/web-qr-desktop.png`, `S/web-alert-desktop.png`.
- **Cenário:**
  - No `/q` da Mia, a segunda foto (vertical) é mais alta do que a primeira e deixa um vazio por baixo da primeira.
  - No desktop, a faixa começa 8–16 px à esquerda do texto e é cortada a meio da segunda foto, sem indicação de que se pode deslizar.
- **Recomendação:**
  - Pôr `aspect-ratio: 4/3` (ou 1/1) com `object-fit: cover` em todas as fotos.
  - A partir de 600 px, sem margem negativa, usar uma grelha de 2–3 colunas em vez de uma faixa deslizante.
- **Esforço:** S · **Tipo:** fix
