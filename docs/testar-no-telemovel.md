# Testar no telemóvel (Samsung Galaxy S24)

Como correr o dev build do Patudos num Galaxy S24 (One UI 6/7) ligado ao Mac, com a API e o MinIO do
`docker compose` do Mac. Para o emulador ver o CLAUDE.md; para CI, deploy e observabilidade ver
[operacoes.md](operacoes.md).

## 1. Depuração USB no S24

1. **Definições → Acerca do telemóvel → Informações de software** → tocar 7 vezes em **Número de compilação**
   (pede o PIN). Aparece **Definições → Opções de programador**.
2. Em **Opções de programador**: ligar **Depuração USB**. (Opcional: **Permanecer ativo** para o ecrã não
   apagar durante os testes.)
3. **Definições → Segurança e privacidade → Bloqueador automático** (Auto Blocker, One UI 6+): desligar, ou pelo
   menos a opção que bloqueia comandos por cabo USB — senão o `adb install` falha sem explicação.
4. Ligar o cabo USB-C ao Mac. No telemóvel aparece **Permitir depuração USB?** com a impressão digital RSA do
   Mac: marcar **Permitir sempre a partir deste computador** → **Permitir**.
5. No Mac:
   ```sh
   adb devices
   # R5CX1234ABC    device        ← pronto
   # R5CX1234ABC    unauthorized  ← aceitar o pedido no telemóvel (desligar e voltar a ligar o cabo se não aparecer)
   ```
   Com o emulador também aberto aparecem os dois; fechar o emulador evita escolher o dispositivo em cada comando
   (ou usar `adb -s <série> …`).

## 2. Rede: o telemóvel tem de chegar à API e ao MinIO do Mac

O telemóvel não conhece o `localhost` do Mac. Duas opções:

### A. Wi-Fi (o Mac e o telemóvel na mesma rede)

1. IP do Mac na rede local: `ipconfig getifaddr en0` (Wi-Fi; `en1` em alguns Macs, ou **Definições do
   Sistema → Rede → Wi-Fi → Detalhes**). Exemplo: `192.168.1.50`.
2. `apps/mobile/.env`:
   ```sh
   EXPO_PUBLIC_API_URL=http://192.168.1.50:3000
   EXPO_PUBLIC_WEB_URL=http://192.168.1.50:3001
   ```
   (`EXPO_PUBLIC_WEB_URL` é a origem da web para as ligações legais do registo e do Perfil; vazia, as ligações
   escondem-se.)
3. `.env` na raiz (o que o `docker compose` lê):
   ```sh
   S3_PUBLIC_ENDPOINT=http://192.168.1.50:9000
   WEB_BASE_URL=http://192.168.1.50:3001
   NEXT_PUBLIC_SITE_URL=http://192.168.1.50:3001
   ```
   e recriar a API e a web com os valores novos: `docker compose up -d --build api web` (o `--build` é preciso
   porque o `NEXT_PUBLIC_SITE_URL` fica embutido na imagem da web). Sem isto as fotos e os uploads apontam para
   `localhost` (que no telemóvel é o próprio telemóvel), e os QR da coleira, os PDF e os links de partilha
   levam a `http://localhost:3001/q/…`, que o telemóvel não abre. O browser do Mac continua a ver tudo, porque o
   IP da rede também é o Mac.
4. **CORS não muda**: só se aplica a browsers (a web em `:3001`); a app não envia `Origin`.
5. **Firewall do macOS** (Definições do Sistema → Rede → Firewall): se estiver ligada, permitir ligações de
   entrada ao Docker Desktop (`com.docker.backend`) e ao Node (Metro). Teste rápido no browser do telemóvel:
   `http://192.168.1.50:3000/health` deve mostrar `{"status":"ok",…}`.
6. Redes de hotel/empresa com isolamento de clientes bloqueiam isto — usar a opção B.

### B. Só USB (sem depender do Wi-Fi)

```sh
adb reverse tcp:3000 tcp:3000   # API
adb reverse tcp:9000 tcp:9000   # MinIO (fotos e uploads)
adb reverse tcp:3001 tcp:3001   # web (páginas /q/<token> dos QR, links de partilha)
adb reverse tcp:8081 tcp:8081   # Metro
```

Com isto o `localhost` do telemóvel é o do Mac: `EXPO_PUBLIC_API_URL=http://localhost:3000`,
`EXPO_PUBLIC_WEB_URL=http://localhost:3001`,
`S3_PUBLIC_ENDPOINT=http://localhost:9000` e `WEB_BASE_URL`/`NEXT_PUBLIC_SITE_URL=http://localhost:3001` (os
valores por omissão). O `adb reverse` perde-se quando o cabo sai ou o `adb` reinicia, mas não é preciso voltar a
correr os comandos: `pnpm --filter mobile dev` e `pnpm --filter mobile android` arrancam com
`apps/mobile/scripts/usb-ports.mjs`, que repõe as quatro portas em todos os dispositivos ligados (telemóvel e
emulador) a cada 2 s. Sem o Metro a correr: `pnpm --filter mobile usb` (vigia até Ctrl+C) ou
`node apps/mobile/scripts/usb-ports.mjs --once`. Com estes valores o emulador também funciona (o `localhost` dele
passa a ser o do Mac) e a web no browser do Mac vê as fotos.

## 3. Chaves e configuração da app (uma vez)

O dono já tem as instruções para criar cada uma; aqui fica só onde vão.

| O quê                           | Onde                                                                                       |
| ------------------------------- | ------------------------------------------------------------------------------------------ |
| Chave Google Maps (Android)     | `apps/mobile/.env` → `GOOGLE_MAPS_ANDROID_API_KEY=…` (restrita a `pt.patudos.app` + SHA-1) |
| `google-services.json` (FCM)    | `apps/mobile/google-services.json` (fora do git), ou `GOOGLE_SERVICES_JSON=<caminho>`      |
| Projeto EAS (`EXPO_PROJECT_ID`) | `apps/mobile/.env` → `EXPO_PROJECT_ID=…` (secção 5)                                        |
| Entrar com o Google (opcional)  | `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` (app) + `GOOGLE_OAUTH_CLIENT_IDS` (API) — secção 12     |

A restrição da chave do Maps precisa do SHA-1 do certificado que assina o build: para builds locais é o
`debug.keystore` (`cd apps/mobile/android && ./gradlew signingReport` depois do primeiro build); para builds EAS
é o que `eas credentials -p android` mostra. Juntar os dois na mesma chave. Sem chave, o `app.config.ts` usa um
marcador de posição e avisa na consola: o mapa aparece em branco em vez de a app rebentar.

As variáveis `EXPO_PUBLIC_*` e as do `app.config.ts` só entram num build novo ou num Metro reiniciado
(`EXPO_PUBLIC_API_URL`: reiniciar o Metro chega; chave do Maps, `google-services.json` e `EXPO_PROJECT_ID`:
build nativo novo).

## 4. Dev build no telemóvel

### Opção 1 — compilar no Mac (mais rápido depois da primeira vez)

```sh
pnpm install
pnpm --filter mobile android      # expo run:android: compila e instala no dispositivo ligado
```

Com o emulador e o telemóvel ligados, o Expo pergunta qual usar (`pnpm --filter mobile android --device`
mostra a lista). A primeira compilação demora vários minutos (JDK 17+ e Android SDK, como no emulador).
**Depois da Fase 3 e do Sentry é obrigatório um build novo** — um dev build antigo não tem os módulos nativos
(mapas, notificações, NetInfo, Sentry…) e fecha ao abrir esses ecrãs. **O item 6 (Entrar com o Google) pede outro
build novo** (`@react-native-google-signin/google-signin`): um build anterior continua a abrir — o pacote só é
carregado com `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` —, mas o botão do Google só funciona num build feito depois.

### Opção 2 — build na cloud com EAS (sem Android SDK no Mac)

Perfis em `apps/mobile/eas.json`: `development` (dev client, APK interno), `preview` (APK interno, sem dev
client, `EXPO_PUBLIC_API_URL` do ambiente EAS `preview`) e `production` (app bundle para a Play Store; a versão
é gerida pela EAS, `appVersionSource: remote`).

```sh
cd apps/mobile
npx eas-cli@latest login                 # conta Expo
npx eas-cli@latest init                  # cria o projeto; mostra o projectId
```

O `app.config.ts` é dinâmico, por isso o `eas init` não o consegue escrever: copiar o `projectId` para
`apps/mobile/.env` (`EXPO_PROJECT_ID=…`) e criar a mesma variável nos ambientes EAS:

```sh
npx eas-cli@latest env:create --name EXPO_PROJECT_ID --value <projectId> --environment development --environment preview --environment production --visibility plaintext
npx eas-cli@latest env:create --name GOOGLE_MAPS_ANDROID_API_KEY --value <chave> --environment development --environment preview --environment production --visibility sensitive
npx eas-cli@latest env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment development --environment preview --environment production
npx eas-cli@latest env:create --name EXPO_PUBLIC_API_URL --value https://api.<dominio> --environment preview --environment production --visibility plaintext
npx eas-cli@latest env:create --name EXPO_PUBLIC_WEB_URL --value https://<dominio> --environment preview --environment production --visibility plaintext
```

O build `production` falha sem `EXPO_PUBLIC_WEB_URL` (`app.config.ts`): uma app na loja tem de ligar para a
política de privacidade.

Push (FCM V1): **Firebase → Definições do projeto → Contas de serviço → Gerar nova chave privada** (JSON), e
depois `npx eas-cli@latest credentials -p android` → perfil `development` → **Google Service Account** →
**Manage your Google Service Account Key for Push Notifications (FCM V1)** → carregar o JSON. Sem isto os
tokens registam-se mas a Expo não consegue entregar as notificações.

```sh
npx eas-cli@latest build --profile development --platform android
```

No fim a EAS mostra um link/QR: abrir no telemóvel, descarregar o APK e instalar (autorizar **Instalar apps
desconhecidas** para o browser), ou `adb install <ficheiro>.apk`. O `preview` e o `production` são builds de
release: não aceitam `http://` para a API (tráfego em claro bloqueado no Android) — usar um URL `https://`.

## 5. Metro por USB

```sh
adb reverse tcp:8081 tcp:8081
pnpm --filter mobile dev          # nunca com CI=1 (desliga o watch mode)
```

Abrir o Patudos no telemóvel: o dev launcher mostra `http://localhost:8081` (ou escrever o URL). Assim o
telemóvel chega ao Metro mesmo sem Wi-Fi. Menu de desenvolvimento: abanar o telemóvel.

## 6. Localização num telemóvel real

Não há truques de emulador: a app usa o GPS. O pedido do sistema só aparece depois do cartão de explicação em
pt-PT (feed “Perto de ti”, Perdidos & Achados, formulários com mapa, zona de alertas). Os dados do seed estão no
Porto, em Lisboa e em Amarante; longe deles o “Perto de ti” fica vazio — criar dados próprios perto (um alerta
com um animal teu, um “encontrei”), ou usar uma app de localização simulada escolhida em **Opções de programador →
Selecionar app de localização fictícia**. Para voltar a ver o pedido de permissão: **Definições → Aplicações →
Patudos → Permissões → Localização → Perguntar sempre**.

Os fluxos Maestro (`docs/operacoes.md` §6.3) simulam a localização com `setLocation`, que só funciona no emulador;
no telemóvel correm com `-e MOCK_LOCATION=false` e usam o GPS (o `add-sighting` precisa de estar perto do Porto).

## 7. Notificações push

Pré-requisitos: `EXPO_PROJECT_ID` e `google-services.json` no build (secção 3), credencial FCM V1 na EAS
(secção 4) e `PUSH_ENABLED=true` na API (valor por omissão do compose).

1. Entrar com uma conta do seed — por exemplo `ana.silva@patudos.dev` / `patudos123` (dona do alerta
   “Bolinhas”, no Porto).
2. **Perfil → Zona de alertas**: o ecrã explica o porquê e só depois mostra **Permitir notificações** → pedido do
   sistema → **Permitir**.
3. Nos logs da API aparece o registo do dispositivo:
   ```sh
   docker compose logs -f api | grep 'me/devices'   # POST /v1/me/devices … 201
   ```
4. Provocar uma notificação: um avistamento no alerta da Ana feito por outra conta do seed (Rui), a partir do
   Mac (com a API em `localhost:3000`):
   ```sh
   API=http://localhost:3000
   TOKEN=$(curl -s "$API/v1/auth/login" -H 'content-type: application/json' \
     -d '{"email":"rui.costa@patudos.dev","password":"patudos123"}' \
     | node -pe 'JSON.parse(require("fs").readFileSync(0)).tokens.accessToken')
   ALERT=$(curl -s "$API/v1/alerts/nearby?lat=41.1579&lng=-8.6291&radiusKm=10" \
     | node -pe 'JSON.parse(require("fs").readFileSync(0)).items.find((a) => a.animal.name === "Bolinhas").id')
   curl -s "$API/v1/alerts/$ALERT/sightings" -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
     -d "{\"seenAt\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"location\":{\"lat\":41.16,\"lng\":-8.62},\"note\":\"Teste de push\"}"
   ```
   Chega uma notificação “avistamento” ao telemóvel (também com a app fechada); tocar nela abre o alerta. Se
   não chegar: o inbox (sino) tem a notificação? Então o problema é a entrega (credencial FCM V1, token, modo de
   poupança de bateria da Samsung — **Definições → Bateria → Limites de utilização em segundo plano**: tirar o
   Patudos das apps em suspensão).

## 8. Checklist da Fase 3 no telemóvel

- [ ] **Alerta em ≤ 30 s**: Perdidos → **Desapareceu o meu animal** → animal pré-escolhido, “agora”, posição
      atual → **Publicar alerta**; cronometrar desde o toque no separador.
- [ ] **Trilho no mapa**: no alerta “Bolinhas” (com avistamentos), marcadores numerados por ordem (1 = mais
      antigo) ligados por uma linha; “Abrir no mapa” abre o Google Maps.
- [ ] **Encontrei + correspondências imediatas**: **Encontrei um animal** → espécie/porte/cor/sexo/situação, uma
      foto da câmara → **Registar** → o ecrã do encontrado abre com os alertas parecidos (ou “Ainda não há
      alertas parecidos…”).
- [ ] **Chat com polling**: num alerta de outra pessoa **Falar com o dono** (ou, no encontrado, **Falar com quem o
      encontrou**); responder da outra conta (a web não tem chat — usar o emulador com outra conta ou `curl`); a
      mensagem aparece em poucos segundos com a conversa aberta e chega por push com a app em segundo plano.
- [ ] **Mapa com clusters**: separador Mapa no Porto — clusters que se desfazem ao aproximar; filtros; com o mapa
      muito afastado aparece “Aproxima o mapa para veres o que há nesta zona.”
- [ ] **Zona guardada**: Perfil → Zona de alertas → mover o marcador, raio, **Guardar zona** → o marcador salta
      para o ponto guardado (~200 m ao lado) com a nota de privacidade.
- [ ] **Inbox e deep links**: sino → tocar numa notificação de cada tipo (avistamento, correspondência, mensagem,
      alerta perto) abre o ecrã certo; o contador de não lidas desce.
- [ ] **Outbox offline**: modo de voo → criar um alerta (ou avistamento/encontrado) → aviso “Sem rede: fica
      guardado…” e contador de envios pendentes → desligar o modo de voo → o envio sai sozinho (contador a zero,
      o alerta aparece em “Os meus alertas”, sem duplicados).
- [ ] **Sentry** (se `EXPO_PUBLIC_SENTRY_DSN` estiver definido): um erro JS forçado aparece no projeto
      `patudos-mobile`.

## 9. Checklist da Fase 4 no telemóvel (coleira QR)

Antes de começar: o QR, o PDF da chapa e o link partilhado usam `WEB_BASE_URL` (API) e a web usa
`NEXT_PUBLIC_SITE_URL`; por omissão são `http://localhost:3001`, que a câmara do telemóvel não consegue abrir.
Em Wi-Fi, pôr no `.env` da raiz `WEB_BASE_URL=http://<IP-do-Mac>:3001` e
`NEXT_PUBLIC_SITE_URL=http://<IP-do-Mac>:3001` e correr `docker compose up -d --build api web` (secção 2.A);
só por USB, manter `localhost` e correr `adb reverse tcp:3001 tcp:3001` (secção 2.B). Os QR gerados antes da
mudança continuam a apontar para o endereço antigo — voltar a abrir **Coleira QR** para gerar o PNG/PDF novo.

- [ ] **Chapa QR**: num animal teu, **Coleira QR** → aparece o PNG e o URL; **Partilhar/Imprimir chapa (PDF)** abre
      a folha de partilha do Android (como o cartaz da Fase 3).
- [ ] **Ler o código**: mostra o PNG noutro ecrã (outro telemóvel, o portátil, ou a chapa impressa) e aponta a
      câmara do S24 para ele — o Android reconhece o QR e sugere abrir o link; toca para abrir `/q/<token>` no
      browser (funciona sem a app instalada).
- [ ] **"Encontrei este animal"**: na página do browser, preenche a mensagem (e opcionalmente o telefone e a
      localização) e submete — mensagem de agradecimento; no telemóvel do dono (com a app aberta ou em segundo
      plano) chega uma notificação push "Alguém leu o QR de `<nome>`".
- [ ] **Inbox e deep link**: no telemóvel do dono, tocar nessa notificação (sino ou push) abre diretamente o ecrã
      **Coleira QR** desse animal, com a leitura no topo da lista.
- [ ] **Regenerar código**: no ecrã **Coleira QR**, **Regenerar código** → confirmar no aviso (código antigo deixa
      de funcionar) → voltar a apontar a câmara para o QR/chapa antigos (ou abrir o URL antigo guardado) dá 404 de
      imediato; o novo PNG/PDF já tem o URL novo.

`apps/mobile/.maestro/qr.yaml` cobre o primeiro ponto (abrir **Coleira QR** de Bolinhas, ver o PNG e o URL,
tocar em **Partilhar/Imprimir chapa (PDF)**, ver a folha de partilha do Android e voltar). Passou no emulador
(Pixel 9 Pro XL, 27/09/2026); no S24 corre com `-e METRO_URL=… -e MOCK_LOCATION=false` (`docs/operacoes.md` §6.3).

## 10. Checklist do boletim de saúde no telemóvel

Com `pnpm seed` acabado de correr e sessão da Ana (`ana.silva@patudos.dev`):

- [ ] **Separador Saúde**: Perfil → **Bolinhas** → **Saúde**. Em **Próximos** aparece o Milbemax "Em atraso há 10
      dias" (contorno e texto vermelhos) e a Raiva "Amanhã"; o peso "12,4 kg · …" e "antes 12,1 kg"; o histórico
      filtra por tipo (**Desparasitação** mostra só o Milbemax).
- [ ] **Adicionar uma vacina com próxima data**: **Adicionar registo** → **Vacina** → título → **Daqui a 1 mês**
      (a linha "Próximo: …" mostra a data) → **Guardar**. Com a permissão de notificações por decidir aparece a
      folha "Queres que te lembremos quando chegar a data?". O registo aparece no histórico e em **Perfil →
      Próximos cuidados → Ver todos**.
- [ ] **Peso com vírgula**: **Adicionar registo** → **Peso** → "4,35" → **Guardar**; "12,345" mostra "Usa no
      máximo 2 casas decimais." sem enviar.
- [ ] **Registar como feito**: em **Próximos cuidados**, **Registar como feito** no Milbemax abre o formulário com
      o tipo, o título, a data de hoje e a próxima com o mesmo intervalo; ao guardar, o Milbemax sai de "Em atraso".
- [ ] **Apagar**: tocar no registo novo → **Apagar registo** (vermelho, no fim) → **Apagar** no cartão de
      confirmação; desaparece do histórico e dos próximos. Apagar a vacina que fechou uma série volta a pôr a
      anterior nos próximos.
- [ ] **Lembretes**: em **Próximos cuidados** desligar **Lembretes de saúde**; no separador Saúde a linha passa a
      "Lembretes: desligados". Voltar a ligar.
- [ ] **Push `HEALTH_REMINDER`**: a pipeta da Mia vence "amanhã" depois do `pnpm seed`, por isso às 09:00
      (Lisboa) do dia seguinte chega a push "Mia: cuidados de saúde" com "Desparasitação externa (Pipeta
      antiparasitária) — hoje". Tocar na push (ou na linha do sino) abre a Mia no separador **Saúde**.
- [ ] **Lembretes em pausa**: a Raiva do Bolinhas também vence "amanhã", mas o Bolinhas tem o alerta ATIVO do seed
      — não chega push (decisão 175); o separador Saúde do Bolinhas diz "Lembretes em pausa enquanto o alerta de
      desaparecimento de Bolinhas estiver ativo…" e, em **Próximos cuidados**, as linhas dele dizem "Lembretes em
      pausa: alerta de desaparecimento ativo". Não há comando para disparar o job à mão (o
      comportamento está coberto pelo e2e `health-reminders`).

`apps/mobile/.maestro/health.yaml` cobre os dois primeiros pontos e o apagar (cria "Leptospirose Maestro" e
apaga-a no fim, por isso é repetível sem limpar a BD). Passou no emulador (Pixel 9 Pro XL, 30/10/2026).

## 11. Checklist do pacote de lançamento no telemóvel

Com `EXPO_PUBLIC_WEB_URL` definido (§2) e o Metro reiniciado:

- [ ] **Registo**: por baixo da password, "Ao criar conta aceitas os Termos de utilização e a Política de
      privacidade. Podes apagar a conta a qualquer momento." e as ligações **Termos de utilização** e **Política de
      privacidade**; cada uma abre o browser em `/termos` / `/privacidade` (faixa "Rascunho — rever com jurista").
- [ ] **Perfil sem sessão**: as mesmas duas ligações por baixo de **Iniciar sessão** / **Criar conta**.
- [ ] **Perfil com sessão**: **Política de privacidade** e **Termos de utilização** depois de **Bloqueados**, com o
      ícone de abrir fora; com o TalkBack, "Abre no navegador".
- [ ] **Sem `EXPO_PUBLIC_WEB_URL`**: a frase do registo fica, as ligações desaparecem (registo e Perfil).
- [ ] **Estatísticas** (Ana, ADMIN): Perfil → **Estatísticas** (antes de **Moderação**) → 30 dias por omissão;
      **7 dias** e **90 dias** mudam a linha "De … a … (dias de Lisboa)" e os números; "—" onde não há dados; puxar para
      atualizar. Com o Rui (USER) a entrada não aparece.

`apps/mobile/.maestro/admin-stats.yaml` cobre as estatísticas.

## 12. Entrar com o Google

Desligado até haver clientes OAuth (o botão "Continuar com o Google" fica escondido no login e no registo). Para o
ligar:

1. **Google Cloud** (pode ser o projeto do Firebase do FCM): ecrã de consentimento OAuth "Externo" com o nome
   Patudos, email de suporte e o URL de `/privacidade`; âmbitos só `openid`, `email`, `profile`. Em "teste" só
   entram os utilizadores de teste listados — junta a tua conta Google, ou publica.
2. **Cliente OAuth Web** → o ID (`…apps.googleusercontent.com`) é a audiência que a API aceita. O segredo do
   cliente não é usado em lado nenhum.
3. **Cliente OAuth Android** (pacote `pt.patudos.app`) com o SHA-1 do certificado que assina o build: para um
   dev build local é o `debug.keystore` (`cd apps/mobile/android && ./gradlew signingReport`, variante `debug`,
   ou `keytool -list -v -keystore apps/mobile/android/app/debug.keystore -storepass android`); para EAS,
   `eas credentials -p android`; para a Play, a chave de assinatura de apps (Play Console). Um cliente por SHA-1.
   Sem o SHA-1 certo o Google responde `DEVELOPER_ERROR` e a app mostra "Não foi possível entrar com o Google".
   O cliente Android **não** entra em nenhuma variável — só tem de existir no mesmo projeto.
4. **API**: `GOOGLE_OAUTH_CLIENT_IDS=<ID do cliente Web>` em `apps/api/.env` (ou no `.env` da raiz para o
   compose) e recriar a API (`docker compose up -d api`). `curl localhost:3000/v1/auth/providers` →
   `{"google":true}`.
5. **App**: `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=<o mesmo ID Web>` em `apps/mobile/.env` e reiniciar o Metro (um
   build feito depois do item 6; §4). O `google-services.json` não é preciso para isto (continua a ser só do
   FCM).

Checklist (com uma conta Google tua — as contas do seed não têm email Gmail, por isso não dá para testar a
ligação com a Ana):

- [ ] **Conta nova**: Iniciar sessão → **Continuar com o Google** → escolher a conta → cartão "Criar conta com o
      Google" com o teu email, "Vais aparecer como …", a frase dos termos e as ligações → **Criar conta** → Perfil
      com o nome do Google. O botão do Google está no topo, antes do formulário.
      **Cancelar** volta ao formulário e, no toque seguinte, o Google mostra outra vez a escolha de conta.
- [ ] **Registo**: em Criar conta, **Continuar com o Google** (no topo, com a frase dos termos por cima) cria logo a
      conta; com o "Nome" preenchido, a conta fica com esse nome em vez do do Google.
- [ ] **Entrar outra vez**: terminar sessão → **Continuar com o Google** mostra a escolha de conta (a app também
      sai do Google) → entra na mesma conta, sem cartão.
- [ ] **Ligar a uma conta existente**: registar-se primeiro com email + palavra-passe usando um endereço
      `@gmail.com` teu; depois **Continuar com o Google** com essa conta entra na mesma conta (Perfil igual), chega
      ao Mailpit o email "a tua conta passou a entrar com o Google" e a palavra-passe antiga deixa de entrar
      (decisão 265; "Esqueci-me da palavra-passe" define outra). Com um email de outro domínio numa conta Google
      pessoal aparece "Já existe uma conta Patudos com este email…"; tocar outra vez mostra a escolha de conta
      (dá para escolher outra).
- [ ] **Palavra-passe errada** com o botão visível: por baixo do erro, 'Já entraste com o Google? Usa
      "Continuar com o Google".'
- [ ] **Apagar uma conta só-Google**: Perfil → Apagar conta → "Para confirmar, escolhe a conta Google ligada ao
      Patudos." → **Confirmar com o Google e apagar** (botão vermelho) → a escolha de conta aparece sempre (é o
      passo deliberado) → escolher a mesma conta → conta apagada e o Patudos sai das apps com acesso em
      myaccount.google.com/connections. Escolher outra conta Google dá "Essa não é a conta Google ligada a esta conta
      Patudos." (e não gasta duas tentativas do limite de 5/h). Em modo de avião o ecrã mostra "Não foi possível
      confirmar se podes usar o Google…" com **Tentar novamente**, nunca "está desligado".
- [ ] **Desligado**: sem a variável na app, ou com a API sem `GOOGLE_OAUTH_CLIENT_IDS`, o botão não aparece.

`apps/mobile/.maestro/login.yaml` verifica que o botão está escondido no build sem a variável.

## 13. Limitações conhecidas

- **Miniaturas nos marcadores (Android)**: imagens remotas em marcadores com `tracksViewChanges={false}` muitas
  vezes não aparecem; a foto só aparece no cartão em baixo (PLAN.md §9).
- **Zona regravada**: o ponto guardado já vem deslocado ~200 m; gravar outra vez sem mexer no marcador mantém o
  ponto guardado (não desloca de novo). Só um marcador movido ou “Usar a minha localização” nesta sessão envia um
  ponto novo (PLAN.md §8, decisão 29).
- **Push em dev builds**: sem `EXPO_PROJECT_ID`/`google-services.json` a push fica desligada em silêncio (um
  `console.warn`); as notificações continuam no inbox.
- **Fotos com `S3_PUBLIC_ENDPOINT` da rede local**: se o IP do Mac mudar (outra rede, DHCP), as fotos já
  enviadas continuam a funcionar (os URLs são construídos na resposta), mas é preciso atualizar o `.env` e
  recriar a API.
