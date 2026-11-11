# Lançamento na Play Store — Patudos

Guia para pôr o Patudos num **teste fechado** na Google Play e, depois, em produção. Tudo o que aqui se afirma
sobre dados vem do inventário de dados (`docs/superpowers/plans/2026-10-30-launch-pack.md` §2) e foi conferido no
código (evidência `ficheiro:linha` em cada resposta). Nada sai do repositório: a submissão, os formulários da Play
Console e as contas são feitos pelo responsável (§8).

As páginas legais vivem em `apps/web/src/lib/legal/{privacy,terms}.ts` (texto) e são servidas em `/privacidade` e
`/termos`. Enquanto `LEGAL_DRAFT` (`apps/web/src/lib/legal/status.ts`) for `true` mostram a faixa "Rascunho — rever
com jurista antes de publicar" e ficam `noindex` — **não submeter à Play nesse estado** (§8, ponto 11).

---

## 1. Antes de começar

O que tem de existir antes de abrir a Play Console:

- [ ] **Conta de programador Google Play** — pessoal ou de organização. Uma conta pessoal criada depois de
      13/11/2023 tem de fazer o teste fechado de §7 antes de poder publicar em produção.
- [ ] **Domínio e web em produção** (`https://<WEB_HOST>`) com `/privacidade` e `/termos` já **sem** rascunho
      (`LEGAL_DRAFT = false`, marcadores preenchidos — §8).
- [ ] **API em produção** atrás do Caddy com HTTPS (`docker-compose.prod.yml:11`, `docker/Caddyfile`), e o
      `S3_PUBLIC_ENDPOINT` de produção também em `https://`.
- [ ] **Build `production` (AAB)** do EAS (`apps/mobile/eas.json`, perfil `production`, `buildType: app-bundle`)
      com, no ambiente EAS `production`:
  - `EXPO_PUBLIC_API_URL` (`https://…`; o `app.config.ts` falha o build `production` com `http://` — decisão 231);
  - `EXPO_PUBLIC_WEB_URL` (`https://<WEB_HOST>`; sem ela as ligações legais da app escondem-se — a
    fatia C faz o `app.config.ts` falhar o build `production` sem ela, decisão 187);
  - `EXPO_PUBLIC_SENTRY_DSN` (opcional; ver §8, ponto 13);
  - `GOOGLE_MAPS_ANDROID_API_KEY` restrita ao pacote `pt.patudos.app` **e** ao SHA-1 do certificado de
    **assinatura da Play** (Play Console → Integridade da app), não só ao da chave de upload — senão os mapas
    ficam em branco nas instalações vindas da loja;
  - `google-services.json` de produção (`GOOGLE_SERVICES_JSON` como ficheiro secreto do EAS) e `EXPO_PROJECT_ID`;
  - `WEB_HOST` (App Link da coleira, `app.config.ts:15`);
  - `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` (o ID do cliente **Web** do Google; só se "Continuar com o Google" for
    lançado — ver o ponto seguinte).
- [ ] **Entrar com o Google** (opcional; `docs/testar-no-telemovel.md` §12): no mesmo projeto Google Cloud, o ecrã
      de consentimento OAuth **publicado em produção** (em "Testing" só os utilizadores de teste entram), um cliente
      OAuth **Android** para cada SHA-1 — chave de upload **e** chave de assinatura da Play (Play Console →
      Integridade da app) — senão quem instala pela loja recebe "Não foi possível entrar com o Google"
      (`DEVELOPER_ERROR`) com o botão à vista; o ID do cliente Web em `GOOGLE_OAUTH_CLIENT_IDS` no `.env.prod` e em
      `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` no ambiente EAS `production`; a API tem de chegar a `www.googleapis.com`
      (certificados). Confirmar com `curl https://<API>/v1/auth/providers` → `{"google":true}`. Sem Google, deixar as
      duas variáveis vazias **e** tirar "OAuth" do Data safety (§5).
- [ ] **Primeiro administrador** promovido na BD de produção (`docs/operacoes.md` §3, "Preparar o servidor", passo 8)
      — sem ele ninguém aprova organizações nem modera denúncias durante o teste fechado.
- [ ] **Conta de revisão** criada na API de produção (§4) — a app pede login para quase tudo.
- [ ] **Locais OSM importados em produção** (`docs/operacoes.md` §10: `--dry-run` primeiro, depois a importação) —
      sem isso "Encontra os veterinários, abrigos e canis mais próximos" da ficha mostra uma lista vazia (no
      lançamento não há organizações verificadas). Confirmar `GET /v1/places/nearby` no Porto, em Lisboa e em Faro, e
      pôr a reimportação no calendário (de poucos em poucos meses).

---

## 2. Ficha da loja

Limites da Play: nome ≤ 30 caracteres, descrição curta ≤ 80, descrição completa ≤ 4000. Contagens feitas com
`node -e 'console.log([...texto].length)'` a 30-10-2026; recontar se o texto mudar.

### 2.1 Português (pt-PT) — idioma por omissão

**Nome** (27): `Patudos: Perdidos e Achados`

**Descrição curta** (78): `Alertas de animais perdidos perto de ti, coleira QR e a rede dos teus patudos.`

**Descrição completa** (1858):

```text
Um animal perdeu-se? Cria um alerta em segundos, partilha a página no WhatsApp e no Facebook e avisa quem usa o Patudos perto de ti — quem o vir pode ajudar mesmo sem a app.

PERDEU-SE UM ANIMAL
• Cria um alerta em poucos toques: a ficha do animal (fotografias, raça, cores, sinais particulares) já vem preenchida.
• Quem tem a zona de alertas ligada perto do local recebe uma notificação.
• Cada alerta tem uma página para partilhar no WhatsApp e no Facebook, onde qualquer pessoa pode dizer "Vi este animal", mesmo sem a app.
• Vê os avistamentos no mapa, com o trilho do animal.
• Fala com quem o viu ou o tem pelo chat, sem mostrar o teu número.
• Imprime um cartaz A4 com código QR que leva à página do alerta.

ENCONTRASTE UM ANIMAL
• Regista-o e vê logo os alertas de animais desaparecidos que podem corresponder.
• Encontra os veterinários, abrigos e canis mais próximos para lerem o microchip.

COLEIRA COM CÓDIGO QR
• Gera o código QR da coleira e imprime-o ou manda gravá-lo numa chapa. Quem encontrar o teu animal lê o código com a câmara do telemóvel e avisa-te, sem precisar da app e sem o teu número ficar à vista.

NO DIA A DIA
• Um perfil para cada animal, com fotografias.
• Feed "Perto de ti" com os animais da tua zona.
• Boletim de saúde: vacinas, desparasitações, consultas, medicação e peso, com lembretes das próximas datas.

ORGANIZAÇÕES VERIFICADAS
• Associações, abrigos, canis municipais e veterinários com selo Verificado e página própria.

A TUA PRIVACIDADE
• A tua zona de alertas nunca é pública.
• Avistamentos e animais encontrados aparecem com a localização aproximada.
• O microchip nunca é público; o teu email e o teu telefone só aparecem no chat se escolheres partilhá-los.
• As fotografias perdem os metadados, incluindo o GPS, ao serem enviadas.
• Exporta os teus dados ou apaga a conta na própria app.

Sem anúncios.
```

### 2.2 Inglês (en-GB e en-US)

Publicar o mesmo texto como **en-GB e en-US** (Play Console → Traduções): a Play trata-as como línguas diferentes e
muitos telemóveis de estrangeiros em Portugal estão em en-US — só com en-GB podem ver a ficha pt-PT. Confirmar na
pré-visualização da Play Console.

**Nome** (26): `Patudos: Lost & Found pets`

**Descrição curta** (76): `Lost pet alerts near you, QR collar tags and a social network for your pets.`

**Descrição completa** (1745):

```text
Lost your pet? Create an alert in seconds, share its page on WhatsApp and Facebook and notify Patudos users nearby — anyone who sees your pet can help, even without the app.

YOUR PET IS MISSING
• Create an alert in a few taps: your pet's profile (photos, breed, colours, distinctive marks) is already filled in.
• People with an alert zone near the spot get a notification.
• Every alert has a page to share on WhatsApp and Facebook, where anyone can say "I saw this pet", even without the app.
• See sightings on the map, with your pet's trail.
• Chat with whoever saw or has your pet, without showing your phone number.
• Print an A4 poster with a QR code that opens the alert page.

YOU FOUND A PET
• Report it and instantly see the missing-pet alerts that may match.
• Find the nearest vets, shelters and municipal kennels to read the microchip.

QR COLLAR TAG
• Generate a QR code for the collar and print it or have it engraved on a tag. Whoever finds your pet scans it with their phone camera and lets you know, no app needed and without your number on show.

EVERY DAY
• A profile for each pet, with photos.
• A "Near you" feed with the pets around you.
• Health booklet: vaccines, deworming, vet visits, medication and weight, with reminders for upcoming dates.

VERIFIED ORGANISATIONS
• Associations, shelters, municipal kennels and vets with a Verified badge and their own page.

YOUR PRIVACY
• Your alert zone is never public.
• Sightings and found pets are shown at an approximate location.
• Your pet's microchip is never public; your email and phone only appear in a chat if you choose to share them.
• Photos lose their metadata, including GPS, when uploaded.
• Export your data or delete your account right in the app.

No ads.
```

Nota: as páginas legais só existem em pt-PT (a versão inglesa está fora de âmbito); a ficha inglesa aponta para a
mesma política.

### 2.3 O que cada frase promete (para não mudar o texto sem mudar o código)

| Frase                                                | Onde está no código                                                                                                                                   |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ficha pré-preenchida no alerta                       | `apps/mobile/app/alerts/new.tsx` (a partir do animal); PLAN §7 Fase 3                                                                                 |
| Notificação a quem tem zona perto                    | `notifications/notifications.service.ts` (push por proximidade), `AlertZone` (`AlertZone` (`schema.prisma`))                                          |
| "Vi este animal" sem app                             | `apps/web/src/app/a/[slug]`, `PublicService.reportSighting`/`reportHaveIt`                                                                            |
| Partilhar no WhatsApp e Facebook                     | `apps/web/src/components/ShareButtons.tsx`                                                                                                            |
| Chat sem mostrar o número                            | partilha por conversa desligada por omissão (`schema.prisma`, `Conversation.*Shares*`)                                                                |
| Cartaz A4 com QR                                     | módulo `apps/api/src/pdf`                                                                                                                             |
| Correspondências imediatas ao registar um encontrado | `runForFound` síncrono (PLAN §8, decisões 20–33)                                                                                                      |
| Veterinários, abrigos e canis mais próximos          | módulo `apps/api/src/places`                                                                                                                          |
| Coleira QR sem app                                   | `apps/web/src/app/q/[token]`                                                                                                                          |
| Zona nunca pública; locais aproximados               | `AlertZoneService.put` (`fuzzDeterministic`), `FoundService.create` (`fuzzLatLng`)                                                                    |
| Fotografias sem metadados                            | `processImage` (`media/image-processor.ts`) (sharp sem `withMetadata`)                                                                                |
| Exportar e apagar a conta na app                     | `users/me.controller.ts` (`DELETE /me`, confirmado com a palavra-passe ou com o Google em `auth/auth.service.ts` `confirmIdentity`; `GET /me/export`) |
| Sem anúncios                                         | nenhum SDK de publicidade em `apps/mobile/package.json`                                                                                               |

Nunca escrever "os dados ficam na UE": as notificações passam pela Expo (EUA) e pelo FCM da Google, e o SDK do
Google Maps fala com a Google (decisão 188).

### 2.4 Restantes campos

- **Categoria**: **Estilo de vida** (proposta; "Social" é a alternativa). **Etiquetas**: animais de estimação.
- **Email de suporte**: `[EMAIL DE SUPORTE]`. **Site**: `https://<WEB_HOST>`.
- **Política de privacidade**: `https://<WEB_HOST>/privacidade`.
- **Ícone** 512×512 (a partir de `apps/mobile/assets/images/icon.png`, sem transparência) e **gráfico de destaque**
  1024×500 (`[GRÁFICO DE DESTAQUE]`, a fazer).

---

## 3. Classificação de conteúdo (questionário IARC)

| Pergunta                                         | Resposta                                                                                            |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Categoria                                        | Rede social / comunicação                                                                           |
| Violência, sexo, linguagem, drogas, jogo         | Não                                                                                                 |
| Os utilizadores interagem ou trocam conteúdo?    | **Sim** — chat entre utilizadores, publicações, comentários                                         |
| Partilha a localização do utilizador com outros? | **Sim** — o último local visto de um alerta ativo é público (`LostAlert.lastSeenLocation`; PLAN §2) |
| Compras digitais                                 | Não                                                                                                 |
| Moderação do conteúdo gerado                     | Denúncias, bloqueios, ocultação e suspensão (`ReportsService.resolve`)                              |

Esperado: classificação baixa, com os descritores "Os utilizadores interagem" e "Partilha a localização".

---

## 4. Público-alvo e conteúdo da app (Play Console → Política → Conteúdo da app)

| Secção                      | Resposta                                                                                                                                                                                                    |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Público-alvo                | **16 e mais** (proposta; `[IDADE MÍNIMA]` nos termos — decisão 202). Não se dirige a crianças.                                                                                                              |
| Anúncios                    | **Não contém anúncios**                                                                                                                                                                                     |
| Acesso à app                | **Algumas funcionalidades exigem login** → criar a `[CONTA DE REVISÃO]` em produção como diz a nota abaixo, e pôr email + palavra-passe + instruções ("Perfil → …") no formulário. Não usar contas do seed. |
| App de notícias             | Não                                                                                                                                                                                                         |
| App governamental           | Não                                                                                                                                                                                                         |
| Funcionalidades financeiras | Nenhuma (a recompensa de um alerta é um número mostrado, sem pagamentos — `LostAlert.rewardCents`)                                                                                                          |
| Apps de saúde               | Sem funcionalidades de saúde **humana**; o boletim é veterinário. Confirmar no formulário que nenhuma categoria se aplica.                                                                                  |
| Permissões sensíveis        | Sem localização em segundo plano (só `locationWhenInUsePermission`, `app.config.ts:62-68`); sem SMS/chamadas; fotos: ver §7 (decisão 203).                                                                  |
| Política de famílias        | Não aplicável (não se dirige a crianças)                                                                                                                                                                    |

**Conta de revisão sem enganar ninguém.** Um alerta ativo em produção envia push a quem tem uma zona de alertas a
cobrir o ponto ("<nome> desapareceu a 2 km de ti") e aparece no mapa, na página `/a` e no feed — um alerta falso
viola os próprios termos (`conduta`). Por isso:

- o animal chama-se **"Demo — não é real"** e a descrição diz que é uma conta de revisão da Google Play;
- o último local visto fica **no mar, a mais de 25 km da costa** (o raio máximo de uma zona é 20 km), para nenhuma
  zona o cobrir e não aparecer nos mapas de quem procura em terra;
- a conversa faz-se com uma segunda conta de demonstração (um avistamento dela no mesmo alerta), nunca com
  utilizadores reais;
- mesmo no mar o alerta continua visível a quem arrastar o mapa até lá, na lista de alertas perto de quem está na
  costa, e pode gerar correspondências com encontrados: **criá-lo só quando a revisão começa**;
- depois da revisão, **cancelar o alerta** (Alerta → Cancelar) e voltar a criá-lo só para a revisão seguinte.

---

## 5. Segurança dos dados (Data safety)

Fonte das definições: [Google Play, "Provide information for Google Play's Data safety section"](https://support.google.com/googleplay/android-developer/answer/10787469)
(consultado a 30-10-2026). Para a Play, **recolher** = transmitir para fora do telemóvel; **partilhar** = transferir
para terceiros, **exceto** subcontratantes (agem por nossa conta), ações iniciadas pelo utilizador em que ele espera a
partilha (publicar, mostrar o telefone no chat) e obrigações legais. Por isso Expo, FCM, Sentry, alojamento e SMTP
**não** contam como partilha, e o que o próprio publica também não.

### 5.1 Perguntas gerais

| Pergunta                                                                                    | Resposta                                                                                                                                                                                                                                                                  | Evidência                                                                                                           |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| A app recolhe ou partilha algum dos tipos de dados obrigatórios?                            | **Sim**                                                                                                                                                                                                                                                                   | §5.2                                                                                                                |
| Todos os dados recolhidos são encriptados em trânsito?                                      | **Sim** — API, fotos e web atrás do Caddy com HTTPS; push pela Expo em HTTPS. **Confirmar** que `EXPO_PUBLIC_API_URL` e `S3_PUBLIC_ENDPOINT` de produção são `https://`                                                                                                   | `docker-compose.prod.yml:9-26`; `PushService` (`notifications/push.service.ts`) (`expo-server-sdk`)                 |
| Métodos de criação de conta                                                                 | **Nome de utilizador e palavra-passe** (email + palavra-passe) e **OAuth** ("Iniciar sessão com o Google"; só aparece com `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` na app e `GOOGLE_OAUTH_CLIENT_IDS` na API — declarar "OAuth" só se o build de produção o tiver ligado, §1)   | `auth/auth.service.ts` (`register`, `signInWithGoogle`)                                                             |
| URL para pedir o apagamento da conta                                                        | `https://<WEB_HOST>/privacidade#apagar-conta` — secção destacada que nomeia "Patudos", explica o caminho na app, o pedido por email sem app, o que é apagado e o que fica ([requisitos da Play](https://support.google.com/googleplay/android-developer/answer/13327111)) | `apps/web/src/lib/legal/privacy.ts` (secção `apagar-conta`); `UsersService.deleteAccount`                           |
| Os utilizadores podem pedir que alguns ou todos os dados sejam apagados sem apagar a conta? | **Sim** — na app (publicações, comentários, animais com alertas e boletim, registos do boletim, organização, zona de alertas) e, para o resto, pelo mesmo URL/email                                                                                                       | `PostsService.remove`, `AnimalsService.remove`, `HealthBookletController.remove`, `MyOrganizationController.remove` |
| Revisão de segurança independente                                                           | Não                                                                                                                                                                                                                                                                       | —                                                                                                                   |
| Compromisso com a Política de famílias                                                      | Não aplicável                                                                                                                                                                                                                                                             | —                                                                                                                   |

### 5.2 Tipos de dados

Colunas: **Recolhido** · **Partilhado** · **Efémero** (só em memória para responder ao pedido) · **Obrigatório ou
opcional** (opcional = a pessoa pode usar a app sem fornecer) · **Finalidades** (as da Play: Funcionalidade da app,
Análise, Comunicações do programador, Publicidade ou marketing, Prevenção de fraude/segurança/conformidade,
Personalização, Gestão da conta).

| Categoria → tipo                                             | Recolhido | Partilhado | Efémero | Obrig./opc. | Finalidades                                   | O que é, no Patudos                                                                                                                                                                                   | Evidência                                                                                                                                           |
| ------------------------------------------------------------ | --------- | ---------- | ------- | ----------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Localização → **Aproximada**                                 | Sim       | Não        | Não     | Opcional    | Funcionalidade                                | zona de alertas (já deslocada), local das publicações (já deslocado)                                                                                                                                  | `AlertZone` (`schema.prisma`); `AlertZoneService.put`; `PostsService.storedLocation`                                                                |
| Localização → **Precisa**                                    | Sim       | Não        | Não     | Opcional    | Funcionalidade                                | último local visto do alerta, avistamentos, animais encontrados, "Encontrei" da coleira; GPS para "Perto de ti"/mapa (não guardado)                                                                   | `LostAlert.lastSeenLocation`, `Sighting.location`, `FoundReport.location`, `QrScan.location`; `useApproxLocation` (`features/feed/use-location.ts`) |
| Info pessoal → **Nome**                                      | Sim       | Não        | Não     | Obrigatório | Gestão da conta, Funcionalidade               | nome a mostrar (público)                                                                                                                                                                              | `User.displayName`                                                                                                                                  |
| Info pessoal → **Endereço de email**                         | Sim       | Não        | Não     | Obrigatório | Gestão da conta                               | login, recuperação da palavra-passe                                                                                                                                                                   | `User.email`; `MailService.sendPasswordResetCode`                                                                                                   |
| Info pessoal → **IDs de utilizador**                         | Sim       | Não        | Não     | Obrigatório | Gestão da conta, Funcionalidade               | id da conta (gerado no servidor; a Play conta "account ID" como User ID — declarado por prudência) e o identificador da conta Google ligada (`AuthIdentity.subject`, só com "Continuar com o Google") | `User.id`; `AuthIdentity`                                                                                                                           |
| Info pessoal → **Número de telefone**                        | Sim       | Não        | Não     | Opcional    | Funcionalidade                                | telefone do perfil, telefone em "Tenho este animal" e na coleira                                                                                                                                      | `User.phone`; `PublicService.reportHaveIt`                                                                                                          |
| Info pessoal → **Morada**                                    | Sim       | Não        | Não     | Opcional    | Funcionalidade                                | morada e localização de organizações (públicas quando verificadas)                                                                                                                                    | `Organization.addressText` e `location`                                                                                                             |
| Info pessoal → **Outras informações**                        | Sim       | Não        | Não     | Opcional    | Prevenção de fraude, segurança e conformidade | NIF de organizações                                                                                                                                                                                   | `Organization.nif`                                                                                                                                  |
| Fotos e vídeos → **Fotos**                                   | Sim       | Não        | Não     | Opcional    | Funcionalidade                                | fotografias de perfil, animais, publicações, alertas, encontrados (sem EXIF)                                                                                                                          | `Photo` (`schema.prisma`); `processImage` (`media/image-processor.ts`)                                                                              |
| Mensagens → **Outras mensagens na app**                      | Sim       | Não        | Não     | Opcional    | Funcionalidade                                | chat                                                                                                                                                                                                  | `Message` (`schema.prisma`)                                                                                                                         |
| Atividade na app → **Outro conteúdo gerado pelo utilizador** | Sim       | Não        | Não     | Opcional    | Funcionalidade                                | publicações, comentários, alertas, avistamentos, notas, boletim de saúde, denúncias, descrição da organização                                                                                         | `Post`, `Comment`, `LostAlert`, `HealthEntry`, `Report` (`schema.prisma`)                                                                           |
| Atividade na app → **Outras ações**                          | Sim       | Não        | Não     | Opcional    | Funcionalidade                                | gostos, seguir, bloquear                                                                                                                                                                              | `Like`, `Follow`, `Block` (`schema.prisma`)                                                                                                         |
| Atividade na app → **Interações com a app**                  | Sim       | Não        | Não     | Obrigatório | Análise                                       | só pelo SDK do Google Maps ("map interaction events", segundo a divulgação da Google); o Patudos não recolhe                                                                                          | [divulgação do Maps SDK](https://developers.google.com/maps/documentation/android-sdk/play-data-disclosure)                                         |
| Info e desempenho → **Registos de falhas**                   | Sim       | Não        | Não     | Obrigatório | Análise                                       | Sentry (se houver DSN) e falhas do SDK do Google Maps                                                                                                                                                 | `apps/mobile/app/_layout.tsx:28`; divulgação do Maps SDK                                                                                            |
| Info e desempenho → **Diagnóstico**                          | Sim       | Não        | Não     | Obrigatório | Análise                                       | contexto do erro no Sentry (modelo, SO, versão), metadados de pedidos do Maps SDK                                                                                                                     | idem                                                                                                                                                |
| IDs do dispositivo ou outros                                 | Sim       | Não        | Não     | Obrigatório | Funcionalidade, Análise                       | token de push da Expo (só com notificações autorizadas) e identificador pseudónimo do Maps SDK                                                                                                        | `Device.expoPushToken`; divulgação do Maps SDK                                                                                                      |

**Não recolhidos**: informações financeiras (a recompensa é um valor do alerta, não dados de pagamento),
saúde e fitness (o boletim é do **animal**), raça e etnia, crenças, orientação sexual, emails/SMS do utilizador,
vídeos, áudio, ficheiros e documentos, calendário, contactos, histórico de pesquisa na app, apps instaladas,
histórico de navegação, outros dados de desempenho. Não há SDK de analítica, publicidade ou atribuição
(`apps/mobile/package.json`, `apps/web/package.json`).

Notas:

- A localização precisa não é "efémera" no conjunto: a do feed e do mapa é (vai na query e não é guardada —
  `serializeRequest` (`common/logging.ts`) corta a query dos logs), mas a dos formulários fica guardada.
- O Sentry da app só envia migalhas de navegação e de pedidos **sem query string** depois da decisão 200
  (`src/lib/sentry-scrub.ts`, fatia C). Sem isso, as migalhas `fetch` levam `lat`/`lng` e as `touch` levam nomes —
  ver §8, ponto 19.
- Se o Sentry ficar desligado em produção, os registos de falhas e o diagnóstico continuam declarados por causa do
  SDK do Google Maps.
- "Continuar com o Google" não acrescenta tipos de dados: o email, o nome e os IDs de utilizador já estão declarados
  (decisão 252). O Patudos não guarda tokens do Google nem a fotografia (o endereço dela vem no token e é descartado), e o servidor não envia dados à Google (só
  descarrega os certificados públicos). O SDK Google Sign-In (Google Play services auth) tem a sua própria divulgação:
  **TODO do responsável** confirmar na documentação da Google se declara recolha própria (§8, ponto 24) — a pesquisa
  de 30-10-2026 só encontrou a divulgação dos SDKs base dos Play services, que não recolhem dados.

---

## 6. Capturas de ecrã

Telemóvel: 2 a 8 capturas; para a app poder aparecer em destaque, pelo menos 4 com ≥ 1080 px no lado menor.
Build `preview` contra uma API com o seed (local ou de staging) — **nunca** a de produção, onde os alertas de
demonstração notificariam pessoas reais (§4); barra de estado limpa (modo demo do
Android: `adb shell settings put global sysui_demo_allowed 1` e os comandos `com.android.systemui.demo`);
fotografias de animais **reais e com direitos** (`[FOTOS PARA AS CAPTURAS]`) — o seed só tem patas geradas.

1. Mapa do Porto com alertas, encontrados e organizações (Rui).
2. Alerta do Bolinhas com o trilho de avistamentos (Ana).
3. "Dar como desaparecido" pré-preenchido (Ana).
4. "Encontrei um animal" → correspondências imediatas + veterinários perto (Rui).
5. Feed "Perto de ti" (Joana).
6. Ficha do Bolinhas com o separador Saúde e "Próximos cuidados" (Ana).
7. Coleira QR (Ana).
8. Chat com o aviso de burlas (Ana ↔ Rui).

Tablets de 7" e 10": opcional. A app não tem layout de tablet (`supportsTablet: false` no iOS); não pedir destaque
em tablets.

---

## 7. Teste fechado

Regra atual ([Google Play, "App testing requirements for new personal developer accounts"](https://support.google.com/googleplay/android-developer/answer/14151465),
consultado a 30-10-2026): contas **pessoais** criadas depois de **13 de novembro de 2023** têm de correr um teste
fechado com **pelo menos 12 testadores inscritos sem interrupção durante pelo menos 14 dias** antes de pedir acesso à
produção. Quem se inscreve, testa menos de 14 dias e sai não conta; quem sai e volta recomeça a contagem (os 14 dias
têm de ser seguidos). O pedido de acesso à produção pergunta: como correu o recrutamento e o envolvimento dos
testadores, o resumo do feedback e como foi recolhido, o público-alvo e o valor da app, a estimativa de instalações
no primeiro ano, o que mudou por causa do teste e porque é que a app está pronta.

Nível de API alvo: apps novas e atualizações têm de ter `targetSdkVersion` ≥ **36** (Android 16) desde
31-08-2026 ([requisitos de API alvo](https://developer.android.com/google/play/requirements/target-sdk)). O
React Native do SDK 57 já usa `targetSdk = "36"` (`node_modules/react-native/gradle/libs.versions.toml:4`) —
confirmar no AAB.

Checklist:

- [ ] Lista de emails num Grupo Google com **≥ 15 pessoas** (margem para quem desiste) com telemóvel Android.
- [ ] Faixa "Teste fechado" criada na Play Console, com o Grupo Google como testadores e país Portugal.
- [ ] AAB `production` (`eas build -p android --profile production`) com as variáveis de §1.
- [ ] No AAB/APK: `targetSdkVersion` 36 e as permissões (`aapt2 dump permissions` ou `bundletool dump manifest`):
      **sem** `ACCESS_BACKGROUND_LOCATION`; `READ_MEDIA_IMAGES`/`READ_MEDIA_VIDEO` só se a decisão 203 não as
      conseguir tirar — nesse caso, preencher a declaração "Photo and video permissions" da Play.
      O dev build já não as traz (decisão 221); `CAMERA` e `RECORD_AUDIO` estão bloqueadas no `app.config.ts`
      (decisão 230) — confirmar que também não aparecem no AAB.
- [ ] Ficha (§2), classificação (§3), público-alvo e conteúdo da app (§4), Data safety (§5) e acesso à app (§4)
      preenchidos; política de privacidade publicada e sem rascunho.
- [ ] Enviar o link de inscrição do teste aos testadores, com um guião: os fluxos de
      [docs/testar-no-telemovel.md](testar-no-telemovel.md) (criar conta, animal, alerta, avistamento pela web,
      encontrado, chat, coleira QR, boletim, apagar conta) e onde mandar feedback.
- [ ] Registar o **dia 1** (o 12.º testador inscrito) e o **dia 15**; não remover testadores durante o período.
- [ ] Recolher feedback (formulário próprio ou email) e guardar notas do que mudou — o pedido de produção pergunta.
- [ ] Ao fim dos 14 dias: pedir acesso à produção (Painel → "Aplicar para produção").

---

## 8. TODOs do responsável

Marcadores das páginas legais (`LEGAL_PLACEHOLDERS`, `apps/web/src/lib/legal/placeholders.ts`; um teste garante que
a lista coincide com o texto):

1. [ ] `[NOME DO RESPONSÁVEL]` — pessoa ou empresa responsável pelo tratamento.
2. [ ] `[NIF DO RESPONSÁVEL]`.
3. [ ] `[MORADA DO RESPONSÁVEL]`.
4. [ ] `[EMAIL DE PRIVACIDADE]` — também o endereço dos pedidos de apagamento (decisão 185).
5. [ ] `[EMAIL DE CONTACTO]` (geral, contestação de moderação) e `[EMAIL DE SUPORTE]` (ficha da Play) — podem ser o
       mesmo.
6. [ ] `[EPD OU NÃO APLICÁVEL]` — encarregado de proteção de dados.
7. [ ] `[FORNECEDOR DE ALOJAMENTO]`, `[FORNECEDOR DE ARMAZENAMENTO]`, `[FORNECEDOR DE EMAIL]`,
       `[FORNECEDOR DA CÓPIA EXTERNA]` — com os acordos de subcontratação (DPA) assinados. Com MinIO no mesmo VPS, o
       fornecedor de armazenamento é o de alojamento.
8. [ ] `[MECANISMO DE TRANSFERÊNCIA]` — Expo e Google (lacuna G12: Quadro de Privacidade de Dados UE-EUA ou
       cláusulas contratuais-tipo, conforme os termos de cada um).
9. [ ] `[IDADE MÍNIMA]` — proposta 16 (decisão 202).
10. [ ] `[COMO SE AVISAM ALTERAÇÕES]`, `[LIMITAÇÃO DE RESPONSABILIDADE — JURISTA]`, `[FORO]`, `[ENTIDADE RAL]`.
11. [ ] `[PRAZO DA CÓPIA EXTERNA]` — prazo de expiração do bucket de `BACKUP_S3_URI` (proposta: 14 dias, com uma
        regra de ciclo de vida no bucket — lacuna G9).
12. [ ] `[PRAZO DO SENTRY]` — prazo de retenção do plano Sentry (lacuna G11). `[REGIÃO DO SENTRY]` — a região
        da organização Sentry, vista em Settings → Organization (decisão 225): na UE, "ficam na região de dados da
        União Europeia do Sentry"; nos EUA, "são tratados nos Estados Unidos" + o mecanismo de transferência.

Fora das páginas:

13. [ ] Revisão jurídica das duas páginas (fundamentos do inventário incluídos; caixa de aceitação no registo sim ou
        não — decisão 186) e depois `LEGAL_DRAFT = false` **com uma versão nova**: acrescentar a data do texto final a
        `LEGAL_VERSIONS` e pô-la em `LEGAL_VERSION` (`packages/shared/src/legal.ts`), para as contas do teste fechado
        (que aceitaram o rascunho, `2026-10-30`) não ficarem com a mesma versão que as de produção. O `legal.test.ts`
        falha se `LEGAL_DRAFT = false` com marcadores por preencher ou com a versão do rascunho (decisão 226). Publicar
        a **API primeiro**, depois a web e só então o build da app: uma app que manda uma versão que a API ainda não
        conhece recebe 422 no registo. O URL tem de estar público e sem rascunho **antes** de submeter.
14. [ ] Decidir as lacunas G1–G13 (especificação §2.4) e atualizar a secção `conservacao` da política com o que
        for implementado.
15. [x] **Lacuna G14 — fotografias de conteúdo apagado** (feito no #55): apagar uma publicação, um animal (ou as suas
        fotos), a fotografia de perfil, o logótipo ou um avistamento apaga a linha `Photo` e os ficheiros quando já
        não está ligada a mais nada (`PhotoCleanupService.deleteIfUnreferenced`, `media/photo-links.ts`), e o
        `PhotoCleanupCron` das 04:00 apaga as não ligadas há mais de 7 dias (envios nunca usados e originais no
        `incoming`). A política (`conservacao`, `apagar-conta`) já o diz.
16. [ ] **Configuração que a política dá como feita** (sem isto o texto fica falso): logs com no máximo 14 dias
        **por idade** (`journald` com `MaxRetentionSec`, `docs/operacoes.md` §8 — G9; uma rotação só por tamanho não
        cumpre o prazo); backups no servidor com
        `BACKUP_RETENTION_DAYS=14`; HTTPS em todos os URLs de produção; Sentry na **região UE** com "Prevent Storing
        of IP Addresses" ligado nos três projetos (G11) — ou desligar o Sentry e tirá-lo da política e do Data
        safety.
17. [ ] Chave Google Maps de produção restrita ao pacote e ao SHA-1 da assinatura da Play; `google-services.json` e
        `EXPO_PROJECT_ID` de produção; `EXPO_PUBLIC_WEB_URL` e `WEB_HOST` no ambiente EAS `production`. Com
        "Continuar com o Google": ecrã de consentimento publicado, clientes Android para o SHA-1 de upload e o da
        assinatura da Play, `GOOGLE_OAUTH_CLIENT_IDS` no `.env.prod`, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` no EAS
        `production` e `curl …/v1/auth/providers` → `{"google":true}` (§1).
18. [ ] Conta de programador Google Play, `[CONTA DE REVISÃO]` em produção, 12+ testadores durante 14 dias seguidos.
19. [ ] **Decisão 200 (Sentry da app sem query strings nem migalhas de toque/consola) tem de estar em `main`** antes
        de ligar o `EXPO_PUBLIC_SENTRY_DSN` em produção: a política diz que o Sentry não recebe localização nem
        nomes.
20. [ ] Fotografias reais (com direitos) para as capturas (`[FOTOS PARA AS CAPTURAS]`), gráfico de destaque
        1024×500 (`[GRÁFICO DE DESTAQUE]`), rever os textos da ficha.
21. [ ] Confirmar as respostas do Data safety ligadas ao SDK do Google Maps contra a divulgação atual da Google.
22. [ ] Pedir ao jurista que avalie o Regulamento dos Serviços Digitais (DSA) para a moderação: hoje a conta
        suspensa só vê "Esta conta está suspensa" ao iniciar sessão, sem o motivo, e quem denuncia não é avisado da
        decisão.
23. [ ] Fluxo de reaceitação dos termos quando `LEGAL_VERSION` mudar (fora de âmbito do pacote de lançamento). Até
        lá, cada mudança do texto = versão nova (mesma ordem de publicação do ponto 13); a web só serve o texto
        atual, por isso guardar no repositório (o histórico do git chega) o texto de cada versão publicada.
24. [ ] **Entrar com o Google** (`docs/superpowers/plans/2026-10-30-google-sign-in.md` §12): no Data safety, método
        de conta "OAuth"; confirmar se o SDK Google Sign-In (`play-services-auth`) declara recolha própria; o jurista
        revê o texto novo da política (`apagar-conta`, `dados`, `partilha`, `transferencias`), incluindo o que o
        token do Google traz e não guardamos (fotografia, domínio Workspace) e a palavra-passe apagada ao ligar
        (decisão 265).
