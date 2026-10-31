# Entrar com o Google (API, app, privacidade) — especificação

> Item 6 do backlog (`docs/superpowers/plans/2026-10-26-night-backlog.md`). Branch `feat/google-sign-in`.
> Fonte de verdade para as decisões desta funcionalidade. Agentes: lê também `CLAUDE.md`, `PLAN.md` §2, §3, §6, §8
> (decisões 42/43 — refresh e limites —, 45 — apagar conta —, 54 — suspensão —, 181 — perfil guardado —, 186 —
> aceitação dos termos —, 200 — Sentry da app —, 232 — o Google tem de gravar a versão dos termos — e 233–254, desta
> especificação), `docs/superpowers/plans/2026-10-30-launch-pack.md` §2 (inventário de dados) e `docs/lancamento.md` §5.
> Implementação em três fatias, por esta ordem: **A — API + shared**, **B — Mobile**, **C — Web (política) +
> documentação** (§11). Test-first em cada tarefa.

**Objetivo**: quem tem uma conta Google entra no Patudos com um toque em "Continuar com o Google", sem criar
palavra-passe. Três peças:

1. **API** — `POST /v1/auth/google { idToken, termsVersion?, locale? }` verifica o ID token do Google
   (`google-auth-library`, audiência vinda do ambiente) e devolve o mesmo que o login. Liga-se a contas existentes
   pelo email **só** quando o Google é autoritativo para esse email; cria contas novas com aceitação dos termos.
   Sem `GOOGLE_OAUTH_CLIENT_IDS` fica desligado de forma limpa (e o cliente Google nunca é criado).
2. **Contas sem palavra-passe** — `User.passwordHash` passa a anulável; login com palavra-passe, apagar conta e
   recuperar palavra-passe continuam a funcionar para todos. Apagar a conta na app continua possível (exigência da
   Play) confirmando com o Google.
3. **App** — botão "Continuar com o Google" no login e no registo (biblioteca
   `@react-native-google-signin/google-signin`, módulo nativo → recompilar o dev build), passo de aceitação dos
   termos para contas novas, mapeamento de erros, terminar sessão também no Google. O botão só aparece com
   `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` **e** com a API a dizer que o Google está ligado.

O responsável cria os clientes OAuth depois (§12). Até lá tudo fica desligado e **os testes nunca falam com o
Google**: a API recebe um verificador falso (unitários e e2e) e a app um módulo simulado (Jest).

**Fora de âmbito** (não construir; ficam em `MORNING.md` como propostas): desligar a conta Google ("unlink" — não é
trivial: uma conta só-Google tinha de definir antes uma palavra-passe, e pede endpoint, ecrã e e2e próprios), ligar
o Google a partir do Perfil com sessão iniciada, Sign in with Apple, entrar com o Google no site (a web só tem
páginas públicas), notificação na app "ligámos a tua conta Google" (o email entrou com a decisão 265), importar a fotografia do Google, sincronizar o
email quando muda no Google, o módulo pago "Universal Sign In" (Credential Manager / One Tap), iOS (o plugin fica
preparado, §6.2), reaceitação dos termos.

---

## 1. Decisões (fixadas pelo responsável + refinamentos desta especificação)

Fixadas pelo responsável (não mudar):

- **G1** `POST /v1/auth/google { idToken, termsVersion?, locale? }` → a mesma resposta do login (`{ user, tokens }`),
  `AuthThrottle()`. O verificador é uma interface injetável (`GoogleIdTokenVerifier.verify(idToken)`); a
  implementação real usa `google-auth-library` com `audience` = os IDs de cliente do ambiente (separados por
  vírgulas). Unitários e e2e injetam um verificador falso. Token inválido/expirado, audiência errada ou emissor
  errado → 401 com código estável.
- **G2** Desligado de forma limpa: sem `GOOGLE_OAUTH_CLIENT_IDS` (documentado em `apps/api/.env.example`) o
  `POST /auth/google` responde um erro estável `GOOGLE_SIGN_IN_DISABLED` e a API nunca instancia o cliente Google.
  A app esconde o botão sem `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` (`apps/mobile/.env.example`).
- **G3** Ligação: (a) existe `AuthIdentity(GOOGLE, sub)` → entra esse utilizador (mesmas verificações de estado do
  login); (b) senão, existe um utilizador com o mesmo email (sem distinguir maiúsculas, como a normalização atual)
  → liga **só** se o Google disser que o email está verificado; caso contrário 409 com código estável e mensagem
  pt-PT a pedir que entre com a palavra-passe; (c) senão, conta nova: exige `termsVersion` ∈ `LEGAL_VERSIONS`
  (422 `TERMS_REQUIRED` quando falta, para a app mostrar a aceitação e repetir), grava
  `termsAcceptedAt`/`termsVersion`, `displayName` do nome Google (recurso: parte local do email), sem foto do
  Google, `locale` do pedido ou por omissão. Contas ORGANIZATION/ADMIN também se ligam. Uma identidade Google por
  utilizador.
- **G4** Contas só-Google não têm palavra-passe: `User.passwordHash` anulável (migração) e auditoria de todas as
  leituras. Apagar a conta tem de continuar possível na app. "Esqueci-me da palavra-passe" deixa uma conta
  só-Google definir uma palavra-passe. Desligar o Google fica fora de âmbito (não é trivial — ver acima).
- **G5** App: `pnpm --filter mobile exec expo install @react-native-google-signin/google-signin`, plugin no
  `app.config.ts`, botão "Continuar com o Google" no login e no registo segundo as regras de marca do Google
  (≥ `MIN_TOUCH`, i18n pt-PT + en), conta nova mostra a frase dos termos (`termsNote` + `LegalLinks`) antes de
  enviar `termsVersion`, mapeamento de cada código, `signOut` também termina a sessão Google. Módulo nativo →
  recompilar o dev build no `emulator-5554`; a app abre e o Maestro passa **sem** o ID de cliente (botão
  escondido).
- **G6** Privacidade: inventário (pacote de lançamento §2), `apps/web/src/lib/legal/privacy.ts` e Data safety
  (`docs/lancamento.md` §5) atualizados; o export inclui as contas ligadas (sem tokens); apagar a conta apaga a
  identidade (cascata — verificado: `AuthIdentity.user` tem `onDelete: Cascade`, `schema.prisma:141`).

Refinamentos desta especificação (registados em PLAN.md §8, decisões 233–254):

- **R1 Verificador como fornecedor anulável** (233) — token de injeção `GOOGLE_ID_TOKEN_VERIFIER`
  (`auth/google/google-id-token.verifier.ts`) com o tipo `GoogleIdTokenVerifier | null`. A fábrica lê
  `GOOGLE_OAUTH_CLIENT_IDS`: lista vazia → `null` (desligado; `OAuth2Client` nunca é construído); senão
  `new GoogleAuthLibraryVerifier(clientIds)`. Interface:

  ```ts
  export interface GoogleClaims {
    sub: string; // identificador estável da conta Google — a chave da ligação
    email: string; // normalizado (trim + minúsculas), como normalizeEmail
    emailVerified: boolean; // email_verified === true; ausente → false
    hostedDomain: string | null; // hd (Google Workspace); nunca guardado
    name: string | null;
  }
  export interface GoogleIdTokenVerifier {
    /** Lança AppError 401 INVALID_GOOGLE_TOKEN para qualquer token que não passe. */
    verify(idToken: string): Promise<GoogleClaims>;
  }
  ```

  Sem `picture` (não importamos a foto — minimização). O serviço injeta com `@Inject(GOOGLE_ID_TOKEN_VERIFIER)`
  (um símbolo, não `import type`: o DI precisa do valor). Os e2e substituem o fornecedor (§9.2).

- **R2 Desligado = 404 `GOOGLE_SIGN_IN_DISABLED`; capacidade em `GET /v1/auth/providers`** (234) — 404 e não 503:
  não é uma falha passageira, é a configuração deste servidor; a app trata 5xx como transitório (decisão 43) e o
  filtro global manda 5xx ao Sentry, o que encheria o Sentry de "erros" por uma configuração. Para a app não mostrar
  um botão morto (build com o ID de cliente contra uma API sem ele), a opção mais barata e robusta é um endpoint
  público `GET /v1/auth/providers` → `{ google: boolean }` (`verifier !== null`), com
  `Cache-Control: public, max-age=300` e `RefreshThrottle()` (abre-se com a app, muitos utilizadores atrás do mesmo
  IP — a razão da decisão 43). A app pede-o com `staleTime` de 1 h e só mostra o botão com a variável **e**
  `google === true`; a carregar, sem rede ou com erro → escondido (entrar com o Google precisa de rede de qualquer
  forma). Rede de segurança: uma resposta `GOOGLE_SIGN_IN_DISABLED` invalida a consulta e esconde o botão.
  Alternativa rejeitada: sem endpoint, descobrir pelo primeiro 404 — o botão aparecia e falhava no primeiro toque.
- **R3 Audiência = ID(s) de cliente Web** (235) — com o módulo gratuito, o token pedido com
  `webClientId` tem `aud` = ID do cliente Web e `azp` = ID do cliente Android; os clientes Android só têm de
  existir no mesmo projeto Google Cloud (pacote + SHA-1) e **não** entram no ambiente
  ([documentação da biblioteca](https://react-native-google-signin.github.io/docs/setting-up/get-config-file)).
  `GOOGLE_OAUTH_CLIENT_IDS` aceita vários (um futuro cliente iOS); o `env.ts` valida cada um com
  `/^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/` (o arranque falha com um valor que não é um ID de cliente,
  p. ex. um segredo colado por engano). Vazio ou ausente = desligado.
- **R4 Erros do token sem eco** (236) — qualquer exceção do `verifyIdToken` → `AppError('INVALID_GOOGLE_TOKEN',
401, 'Invalid Google token')`, sempre a mesma mensagem: algumas mensagens da `google-auth-library` incluem o
  próprio token (p. ex. "Wrong number of segments in token: …"), por isso nunca vão para a resposta nem para os
  logs (só `err.name` em `debug`). Payload sem `sub` ou sem `email` → o mesmo 401. A verificação é local: a
  biblioteca valida assinatura, `aud`, `iss` (`accounts.google.com` ou `https://accounts.google.com`) e `exp`
  ([Google, "Verify the Google ID token"](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token))
  com os certificados públicos do Google, obtidos de `www.googleapis.com` e guardados em cache pela biblioteca. O
  servidor não envia dados pessoais ao Google.
- **R5 Ligar a conta existente só quando o Google é autoritativo para o email** (237) — mais estrito do que G3, como
  manda o próprio Google: o email só identifica a pessoa se acabar em `@gmail.com`/`@googlemail.com`, ou se
  `email_verified` for verdadeiro **e** houver `hd` (conta Google Workspace); uma conta Google pessoal criada com um
  email de outro domínio pode ter o email verificado há anos e já não o controlar. Regra pura
  `isGoogleEmailAuthoritative(claims)` no shared: `emailVerified && (gmail || hostedDomain)`. Não autoritativo →
  409 `GOOGLE_LINK_REQUIRES_PASSWORD` (a app mostra em pt-PT "Já existe uma conta Patudos com este email. Entra
  com a tua palavra-passe; se não a souberes, usa 'Esqueci-me da palavra-passe'."). Consequência aceite: quem tem
  conta com `ana@empresa.pt` e uma conta Google pessoal com esse email continua a entrar com a palavra-passe
  (ligar a partir do Perfil fica fora de âmbito). As mensagens da API ficam em inglês, como todas; o texto pt-PT
  vem do i18n pelo código (`CLAUDE.md`). **Ao ligar** (revisão, decisão 265): o registo nunca verifica o email, por
  isso a palavra-passe de uma conta encontrada pelo email pode ser de quem registou o endereço de outra pessoa
  (_pre-account hijacking_). Na mesma transação da ligação: `passwordHash = null`, códigos de recuperação abertos
  usados, todas as sessões terminadas (`TokenService.revokeAllForUser`: refresh tokens revogados e
  `User.tokenVersion` incrementado, por isso os access tokens já emitidos dão 401 logo — decisão 269) e os
  `Device` da conta apagados; depois da resposta, um email ao dono
  da caixa explica que a palavra-passe foi removida e como definir outra ("Esqueci-me da palavra-passe").
- **R6 Conta nova exige email verificado; o email da conta não segue o Google** (238) — `emailVerified` falso numa
  conta nova → 403 `GOOGLE_EMAIL_UNVERIFIED` (raro: o Google verifica o email ao criar a conta). Um email verificado
  mas não autoritativo pode criar conta (não há conta para tomar). Depois de criada, a chave é
  `AuthIdentity.subject`; se o email mudar no Google, `User.email` não muda (não há edição de email na app). Se
  mais tarde outra pessoa controlar esse email, o "Esqueci-me da palavra-passe" por email é o mecanismo que já
  vale para todas as contas.
- **R7 Uma identidade Google por utilizador, sem substituição automática** (239) — `@@unique([userId, provider])`
  na `AuthIdentity` (além do `@@unique([provider, subject])` que já existe). O utilizador encontrado pelo email
  que já tem outro `sub` Google → 409 `GOOGLE_ACCOUNT_CONFLICT` ("Esta conta Patudos já está ligada a outra conta
  Google."). Nunca se troca o `sub` sem a pessoa pedir.
- **R8 Ordem das verificações; corridas** (240) — por esta ordem: (1) Google desligado → 404; (2) verificar o
  token → 401; (3) identidade existe → utilizador; (4) senão utilizador pelo email → R7 → R5 → ligar; (5) senão
  R6 → `termsVersion` em falta → 422 `TERMS_REQUIRED` → criar. Antes de emitir tokens **e antes de escrever a
  ligação**, `SUSPENDED` → 403 `ACCOUNT_SUSPENDED` (uma conta suspensa nunca ganha uma identidade). Não há estado
  "apagada": uma conta apagada já não existe e o mesmo `sub` cria uma conta nova. `termsVersion` numa conta que já
  existe é ignorado (não substitui a aceitação gravada nem preenche um `null` antigo — reaceitação fora de âmbito);
  `termsVersion` presente mas fora de `LEGAL_VERSIONS` → 422 `VALIDATION_ERROR` (o DTO, como no registo). Sucesso
  é sempre 200 (como o login), também ao criar. Corridas (dois toques, ou alguém a registar o mesmo email ao mesmo
  tempo): a ligação e a criação correm numa transação; um `P2002` (`provider+subject`, `userId+provider` ou
  `email`) faz **uma** nova resolução desde o passo 3 — o segundo pedido acaba no caminho (a) ou (b).
- **R9 Nome a partir do Google** (241) — `displayNameFromGoogle(name, email)` puro no shared: o `name` com espaços
  colapsados e `trim`, cortado a 60 caracteres por pontos de código (sem partir um emoji); se ficar com < 2
  caracteres, a parte local do email antes de `+`, cortada a 60; se ainda tiver < 2, `"Patudo"`. A pessoa muda-o
  em "Editar perfil". `given_name`/`family_name` não são usados. **Revisão (decisão 267)**: `POST /auth/google`
  aceita `displayName?` (2–60, `trim`), usado só ao criar a conta — o registo envia o "Nome" escrito, se for
  válido; o cartão do login mostra "Vais aparecer como {{name}}. Podes mudar o nome em Editar perfil.".
- **R10 `passwordHash` anulável; o login com palavra-passe falha igual** (242) — migração
  `ALTER TABLE "User" ALTER COLUMN "passwordHash" DROP NOT NULL`. Auditoria (todas as leituras e escritas em
  `apps/api`): `auth.service.ts:73` (login) passa a `if (!user || !user.passwordHash || !(await verify(…)))` →
  `INVALID_CREDENTIALS` com o mesmo corpo de um email desconhecido (responde tão depressa como um email
  desconhecido, que já hoje não calcula hash — nenhum oráculo novo); `me.controller.ts:57-59` (`DELETE /me`,
  R11); `auth.service.ts:179-187` (reset: só escreve — funciona com `null` e a conta passa a ter os dois métodos);
  `prisma/seed.ts` (só escreve); `test/privacy.e2e-spec.ts:166` (continua a exigir que `"passwordHash"` nunca
  aparece). Não existe endpoint de mudar a palavra-passe (só a recuperação por código), por isso nada mais a
  mudar. `PasswordService.verify` não muda de assinatura. A app mostra por baixo do erro de credenciais, só com o
  botão Google visível, a dica estática "Criaste a conta com o Google? Usa 'Continuar com o Google'." (não revela
  nada: aparece sempre).
- **R11 `DELETE /me` com `{ password }` ou `{ googleIdToken }`** (243) — exatamente um dos dois (nenhum ou os
  dois → 422 `VALIDATION_ERROR`). `password` numa conta sem hash → 401 `WRONG_PASSWORD` (igual a uma errada).
  `googleIdToken`: Google desligado → 404 `GOOGLE_SIGN_IN_DISABLED`; token inválido → 401 `INVALID_GOOGLE_TOKEN`;
  `sub` diferente da identidade Google do utilizador (ou sem identidade) → 401 `GOOGLE_ACCOUNT_MISMATCH`. Mantém o
  `AccountDeleteThrottle`. Recomendado em vez do código por email porque reaproveita o verificador e o gesto que a
  pessoa acabou de usar para entrar, não precisa de tabela, modelo de email nem dois ecrãs novos, e funciona logo.
  Sem exigência de `iat` recente: o token vale 1 h e só é aceite com o access token da própria conta. Se o Google
  for desligado depois de haver contas só-Google: "Esqueci-me da palavra-passe" → definir palavra-passe → apagar,
  ou o pedido por email de `/privacidade#apagar-conta` (a política diz isso).
- **R12 `PrivateUser.authMethods`** (244) — `('PASSWORD' | 'GOOGLE')[]` no `GET /me` e nas respostas de auth
  (`PASSWORD` se `passwordHash` não for `null`; `GOOGLE` se houver identidade): o ecrã de apagar conta escolhe por
  aqui. `privateInclude` passa a incluir `identities: { select: { provider: true } }`. Na app, o
  `storedUserSchema` (`src/auth/user-storage.ts`) dá `['PASSWORD']` por omissão (um perfil guardado antes desta
  versão era sempre de uma conta com palavra-passe — padrão da decisão 181). `AUTH_METHODS` no shared.
- **R13 Export com o `sub`, sem tokens** (245) — `user.linkedAccounts` passa de `{ provider, createdAt }` a
  `{ provider, subject, createdAt }`: o `sub` é um dado que guardamos sobre a pessoa (art. 15.º). Não guardamos
  tokens do Google (nem ID token, nem access/refresh token — não pedimos `offlineAccess`). O `sub` nunca aparece
  noutra resposta (nem no `GET /me`).
- **R14 App: módulo gratuito "Original", carregado só quando é preciso** (246) — o módulo pago "Universal Sign In"
  (Credential Manager) fica fora; o gratuito usa o SDK legado Google Sign-In para Android, "deprecated but remains
  functional" ([biblioteca](https://react-native-google-signin.github.io/docs/original)) — risco em PLAN §9. Tudo
  passa por `src/features/auth/google.ts`: `googleWebClientId()` (variável válida ou `null`),
  `signInWithGoogle()` → `{ idToken, email } | null` (`null` = cancelado), `signOutOfGoogle()`,
  `revokeGoogleAccess()`. O pacote nativo é importado com `await import(…)` dentro das funções e só com a variável
  definida: um dev build anterior sem o módulo (o S24 até ser recompilado) não rebenta ao arrancar.
  `GoogleSignin.configure({ webClientId })` uma vez; sem `offlineAccess`, sem `scopes` extra (só `openid email
profile` por omissão); `hasPlayServices({ showPlayServicesUpdateDialog: true })` antes do `signIn`.
- **R15 Plugin condicional; o Android não precisa dele** (247) — lido no código do plugin (v17,
  `plugin/build/withGoogleSignIn.js`): sem opções segue o caminho Firebase (aplica o plugin `google-services` e
  espera `GoogleService-Info.plist` no iOS); com opções exige `iosUrlScheme` e lança sem ele. No Android o módulo
  liga-se por autolinking e o login só precisa do `webClientId` (sem `google-services.json` — esse continua a ser
  só do FCM, opcional). Por isso: `['@react-native-google-signin/google-signin', { iosUrlScheme }]` nos `plugins`
  só quando `GOOGLE_IOS_URL_SCHEME` estiver definido (preparado para iOS), com um comentário a dizer porquê. A
  recompilação confirma que o Android funciona sem ele (§11, passo 7).
- **R16 Botão próprio conforme as regras de marca** (248) — o `GoogleSigninButton` nativo do pacote gratuito mostra
  o texto do sistema ("Sign in") com tamanhos fixos e o `GoogleLogoButton` é pago; as regras permitem um botão
  próprio ([Google, "Sign in with Google Branding Guidelines"](https://developers.google.com/identity/branding-guidelines)).
  `components/ui/GoogleSignInButton.tsx` (`testID="google-sign-in"`): "G" oficial a cores (PNG 20 dp @1x/2x/3x tirado
  do pacote oficial de recursos do Google, `assets/images/google-g.png`, nunca recolorido nem monocromático), texto
  `auth.google.button` = "Continuar com o Google" / "Continue with Google"; cores do Google segundo o tema da app —
  claro: fundo `#FFFFFF`, contorno 1 px `#747775`, texto `#1F1F1F`; escuro: `#131314`, `#8E918F`, `#E3E3E3` (tokens
  `googleButton*` em `src/theme`, exceção documentada aos tokens da marca Patudos); margens 12 / 10 / 12; altura 48
  (≥ `MIN_TOUCH`), largura total, o mesmo raio do `Button`; letra do sistema em peso médio (a Google Sans não é
  incluída); `accessibilityRole="button"`, `accessibilityLabel` = o texto, o "G" decorativo escondido do leitor de
  ecrã; estado a carregar com `ActivityIndicator` e `disabled`. **Revisão (decisão 268)**: forma de pílula
  (raio = altura/2) e texto 14/20 em peso médio (especificação Android da Google); só para entrar — apagar a conta
  usa um `Button` de perigo. Posição: **no topo** do login e do registo, seguido do separador "ou"
  (`auth.google.or`) e do formulário (o caminho de um toque à vista com o teclado fechado).
- **R17 Conta nova sem sair do ecrã; o token nunca vai para a navegação** (249) — no **login**, `TERMS_REQUIRED`
  troca o formulário por um cartão: título "Criar conta com o Google", "Ainda não há uma conta Patudos para
  {{email}}." (o email do resultado do Google, no telemóvel), `auth.register.termsNote` + `LegalLinks`, botões
  "Criar conta" (repete o pedido com o mesmo `idToken` + `termsVersion: LEGAL_VERSION` + `locale`) e "Cancelar"
  (chama `signOutOfGoogle` e volta ao formulário). O `idToken` fica no estado do componente — nunca em parâmetros
  de rota (as migalhas de navegação do Sentry levam `from`/`to`, decisão 222). No **registo**, a frase dos termos
  fica logo por cima do botão do Google (a primeira ação do ecrã; sem Google, por cima de "Criar conta"): o Google
  envia logo `termsVersion` (numa conta que já existe é ignorado, R8). Revisão (268): com o cartão aberto o título
  do ecrã é "Criar conta com o Google"; um `INVALID_GOOGLE_TOKEN` no "Criar conta" (token com mais de 1 h) fecha o
  cartão e mostra o erro no formulário.
- **R18 Terminar sessão e apagar a conta também no Google** (250) — `useSession.signOut` chama
  `signOutOfGoogle()` em melhor esforço (sem ele o próximo "Continuar com o Google" reentrava na mesma conta sem
  mostrar a escolha de conta); falhas ignoradas e nada é chamado sem a variável. Depois de apagar a conta com
  sucesso, `revokeGoogleAccess()` (retira a autorização do Patudos na conta Google) antes do `signOut`.
  **Revisão (decisão 268)**: `signInWithGoogle` faz `GoogleSignin.signOut()` antes de `signIn()` (o SDK legado
  devolvia a última conta sem mostrar a escolha, e quem recebia um 409 ficava preso nessa conta; antes de apagar a
  conta a escolha passa a ser o passo deliberado); o `signOut` da sessão só toca no Google quando
  `authMethods` inclui `GOOGLE`; o `revokeGoogleAccess()` corre depois de qualquer apagamento de uma conta com
  Google (também com a palavra-passe), limitado a 3 s.
- **R19 Mapeamento de erros na app** (251) — códigos novos em `AUTH_ERROR_CODES` → `auth.errors.<CODE>` pelo
  `errorMessageKey` que já existe; `TERMS_REQUIRED` não é erro (abre o cartão de R17); `GOOGLE_SIGN_IN_DISABLED`
  mostra a mensagem e invalida `['auth', 'providers']`. Erros nativos (`statusCodes` da biblioteca): cancelado →
  nada; `IN_PROGRESS` → ignorado; `PLAY_SERVICES_NOT_AVAILABLE` → `auth.google.playServices`; qualquer outro (p. ex.
  `DEVELOPER_ERROR`, SHA-1 ou cliente mal configurado) → `auth.google.failed` + `console.warn` com o código (sem
  token). Tabela completa em §2.2.
- **R20 Privacidade: nenhum tipo de dado novo, um método de conta novo** (252) — guardamos só `AuthIdentity`
  (`provider`, `subject`, `createdAt`), o email e o nome (que já existiam); o Google é **responsável independente**
  pela autenticação que faz (sabe que a pessoa entrou no Patudos); o servidor não lhe envia nada. Data safety: os
  tipos "Endereço de email", "Nome" e "IDs de utilizador" já estão declarados; muda o método de criação de conta
  (+ OAuth / "Iniciar sessão com o Google"). Detalhe em §8.
- **R21 Sem "desligar" neste item** (253; o aviso de ligação entrou com a decisão 265) — o email "a tua conta foi
  ligada ao Google; a palavra-passe anterior foi removida" é enviado ao ligar (R5). O "desligar" (que exige primeiro
  uma palavra-passe ou outro método) fica como proposta em `MORNING.md`.
- **R22 Testes sem Google: verificador falso que lê as claims do próprio token** (254) — `test/fake-google.ts`:
  `googleToken(claims)` devolve `fake.<base64url(JSON)>`; o `FakeGoogleVerifier` decodifica e devolve as claims, e
  lança o 401 de R4 com `fake.invalid` ou qualquer coisa que não decodifique. `createTestApp(override?)` ganha um
  parâmetro opcional `(builder: TestingModuleBuilder) => TestingModuleBuilder` para o
  `.overrideProvider(GOOGLE_ID_TOKEN_VERIFIER).useValue(new FakeGoogleVerifier())`. A verificação real (audiência,
  emissor, validade, assinatura) é testada em unitários com a `google-auth-library` verdadeira e certificados
  gerados no teste (§9.1). O seed não muda (uma conta só-Google do seed não podia entrar sem um `sub` real).

---

## 2. Contrato

### 2.1 Rotas (prefixo `/v1`)

| Rota                    | Auth         | Corpo                                                                                                                        | Sucesso                                                         | Limite                     |
| ----------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | -------------------------- |
| `POST /auth/google`     | pública      | `{ idToken: string (20–4096), termsVersion?: LegalVersion, locale?: Locale, displayName?: string (2–60; só ao criar, 267) }` | 200 `AuthResponseDto` (`{ user, tokens }`, `user.authMethods`)  | `AuthThrottle` (10/min/IP) |
| `GET /auth/providers`   | pública      | —                                                                                                                            | 200 `{ google: boolean }`, `Cache-Control: public, max-age=300` | `RefreshThrottle`          |
| `DELETE /me` (alterada) | access token | `{ password: string }` **ou** `{ googleIdToken: string (20–4096) }`                                                          | 204                                                             | `AccountDeleteThrottle`    |
| `GET /me` (alterada)    | access token | —                                                                                                                            | `PrivateUserDto` + `authMethods`                                | —                          |
| `GET /me/export`        | access token | —                                                                                                                            | `user.linkedAccounts: [{ provider, subject, createdAt }]`       | —                          |

O `AuthController` tem `@AuthThrottle()` na classe; `providers` sobrepõe com `@RefreshThrottle()`, como o
`refresh`/`logout`.

### 2.2 Códigos de erro (`AUTH_ERROR_CODES` += 7)

| Código                          | HTTP | Quando                                                                     | Texto da app (pt-PT, `auth.errors.*`)                                                                                              |
| ------------------------------- | ---- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `GOOGLE_SIGN_IN_DISABLED`       | 404  | `GOOGLE_OAUTH_CLIENT_IDS` vazio (`/auth/google` e `DELETE /me` com Google) | "Entrar com o Google não está disponível de momento."                                                                              |
| `INVALID_GOOGLE_TOKEN`          | 401  | assinatura, `aud`, `iss`, `exp`, formato, sem `sub`/`email`                | "Não foi possível confirmar a tua conta Google. Tenta outra vez."                                                                  |
| `TERMS_REQUIRED`                | 422  | conta nova sem `termsVersion`                                              | — (abre o cartão de aceitação, R17)                                                                                                |
| `GOOGLE_LINK_REQUIRES_PASSWORD` | 409  | email de uma conta existente e Google não autoritativo (R5)                | "Já existe uma conta Patudos com este email. Entra com a tua palavra-passe; se não a souberes, usa 'Esqueci-me da palavra-passe'." |
| `GOOGLE_EMAIL_UNVERIFIED`       | 403  | conta nova com `email_verified` falso (R6)                                 | "A tua conta Google não tem o email confirmado. Confirma-o no Google ou cria conta com email e palavra-passe."                     |
| `GOOGLE_ACCOUNT_CONFLICT`       | 409  | a conta do email já está ligada a outro `sub` (R7)                         | "Esta conta Patudos já está ligada a outra conta Google."                                                                          |
| `GOOGLE_ACCOUNT_MISMATCH`       | 401  | `DELETE /me` com um token de outra conta Google (R11)                      | "Essa não é a conta Google ligada a esta conta Patudos."                                                                           |

Mantêm-se: `ACCOUNT_SUSPENDED` (403), `INVALID_CREDENTIALS` (401, também com `passwordHash` nulo), `WRONG_PASSWORD`
(401), `VALIDATION_ERROR` (422). Todos com a forma `{ statusCode, code, message, details? }` do filtro global.

---

## 3. Modelo de dados

Uma migração (`<data>_google_sign_in`):

```sql
ALTER TABLE "User" ALTER COLUMN "passwordHash" DROP NOT NULL;
CREATE UNIQUE INDEX "AuthIdentity_userId_provider_key" ON "AuthIdentity"("userId", "provider");
```

`schema.prisma`: `passwordHash String?` com o comentário "Null = account without a password (Google only,
decision 242); set by the password reset."; `AuthIdentity` com `@@unique([userId, provider])` e o comentário
"Google sign-in identities (decisions 233–254); `subject` = the Google `sub`, never shown outside the export." no
lugar de "Prepared … (not MVP)"; o comentário de `User.termsAcceptedAt` deixa de dizer "item 6" no futuro. O
enum `AuthProvider` mantém `APPLE`. Correr `scripts/check-migration-drift.sh`. A cascata do `DELETE /me` já
apaga a `AuthIdentity` (`onDelete: Cascade`); o e2e confirma (§9.2).

---

## 4. Shared (`packages/shared`)

- `src/api/auth.ts`: `googleSignInBodySchema` (`idToken: z.string().min(20).max(4096)`, `termsVersion:
z.enum(LEGAL_VERSIONS).optional()`, `locale: z.enum(LOCALES).optional()`), `authProvidersSchema`
  (`{ google: z.boolean() }`), `deleteMeBodySchema` (`z.union` de `{ password }` e `{ googleIdToken }`, cada um
  `.strict()`), `AUTH_METHODS = ['PASSWORD', 'GOOGLE'] as const`, os 7 códigos de §2.2.
- `privateUserSchema` += `authMethods: z.array(z.enum(AUTH_METHODS))` (o teste de contrato OpenAPI ↔ zod apanha a
  diferença).
- `src/google.ts` (puro, exportado): `isGoogleEmailAuthoritative({ email, emailVerified, hostedDomain })` (R5) e
  `displayNameFromGoogle(name, email)` (R9). A API usa os dois; a app não.
- i18n `auth.google.*`, `auth.errors.*` (§7). Paridade testada pelo teste que já existe.

---

## 5. API

### 5.1 Ficheiros

`apps/api/src/auth/google/`:

- `google-id-token.verifier.ts` — `GoogleClaims`, `GoogleIdTokenVerifier`, `GOOGLE_ID_TOKEN_VERIFIER`,
  `GoogleAuthLibraryVerifier` (`new OAuth2Client()` uma vez no construtor; `verify` chama
  `client.verifyIdToken({ idToken, audience: clientIds })`, mapeia `getPayload()` para `GoogleClaims` e converte
  tudo o que lançar em R4) e `googleVerifierProvider` (fábrica com `ConfigService`, R1).
- `google-sign-in.ts` — **decisão pura** `decideGoogleSignIn({ claims, byIdentity, byEmail, termsVersion })` →
  `{ kind: 'login', userId } | { kind: 'link', userId } | { kind: 'create' } | { kind: 'error', code }` (passos 3–5
  de R8, sem estado nem Prisma), à imagem do `org-state.ts`. O serviço trata do estado `SUSPENDED` (precisa da
  linha) antes de `login`/`link`.
- `auth.service.ts` += `signInWithGoogle(dto)`: verificador `null` → 404; `verify` → claims; lê a identidade
  (`authIdentity.findUnique({ provider_subject })` com o utilizador e `privateInclude`) e, sem ela, o utilizador
  pelo email (com `identities`); `decideGoogleSignIn`; executa numa transação (`link` = criar `AuthIdentity`;
  `create` = criar `User` com `passwordHash: null`, `displayName: displayNameFromGoogle(…)`, `locale: dto.locale ??
'pt-PT'`, `termsAcceptedAt: new Date()`, `termsVersion`, e a `AuthIdentity` no mesmo `create` aninhado);
  `P2002` → uma nova resolução (R8); por fim `tokens.issue(user)` e `toPrivateDto`.
- `auth.service.ts:73` — R10. `auth.controller.ts` += `google` e `providers`. `dto/auth.dto.ts` +=
  `GoogleSignInDto`, `AuthProvidersDto`. `auth.module.ts` += `googleVerifierProvider` (exportado: o
  `MeController` também o usa).
- `users/me.controller.ts` — `DELETE /me` segundo R11 (a verificação passa para um método
  `UsersService.confirmDeletion(userId, dto)` ou `AuthService.confirmIdentity`, para o controller ficar fino).
  `users/dto/user.dto.ts`: `DeleteMeDto` com os dois campos opcionais e a regra "exatamente um" (validador próprio
  ou verificação no serviço → 422 `VALIDATION_ERROR` com `details: [{ field: 'password', constraints:
['exactlyOne'] }]`); `PrivateUserDto.authMethods`.
- `users/users.service.ts` — `privateInclude` += `identities`; `toPrivateDto` += `authMethods`; export += `subject`.
- `config/env.ts` — `GOOGLE_OAUTH_CLIENT_IDS` (o `csv` que já existe + `.pipe` com a regex de R3, comentário).

### 5.2 Ambiente

- `apps/api/.env.example`:
  ```
  # --- Google sign-in (optional) ---
  # Comma-separated OAuth client IDs accepted as the ID token audience: the WEB client ID the app passes as
  # webClientId (Android client IDs only need to exist in the same Google Cloud project). Empty = POST /auth/google
  # answers 404 GOOGLE_SIGN_IN_DISABLED, GET /auth/providers says google:false and no Google client is created.
  GOOGLE_OAUTH_CLIENT_IDS=
  ```
- `docker-compose.yml` (api): `GOOGLE_OAUTH_CLIENT_IDS: ${GOOGLE_OAUTH_CLIENT_IDS:-}`; o mesmo em
  `docker-compose.prod.yml` e `.env.prod.example` (com o comentário).
- `test/e2e-env.ts`: `GOOGLE_OAUTH_CLIENT_IDS: ''` explícito (um `.env` de quem programa nunca o liga nos e2e).
- `docs/operacoes.md`: a API precisa de saída HTTPS para `www.googleapis.com` (certificados) quando o Google está
  ligado; o segredo não é segredo (IDs de cliente são públicos), mas mudá-lo exige reiniciar a API.

---

## 6. Mobile

### 6.1 Dependência e build

- `pnpm --filter mobile exec expo install @react-native-google-signin/google-signin` (versão alinhada com o SDK 57;
  à data, 17.x, peer `expo >= 52`).
- `apps/mobile/.env.example`:
  ```
  # Optional: Google sign-in. The WEB OAuth client ID (…apps.googleusercontent.com) from the Google Cloud project
  # that also has the Android client (package pt.patudos.app + the SHA-1 of the signing certificate). Empty = the
  # "Continuar com o Google" button is hidden. Read at runtime (Metro restart), but the first use needs a dev build
  # made after @react-native-google-signin/google-signin was added. The API must have GOOGLE_OAUTH_CLIENT_IDS too.
  EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=
  # Optional, iOS only (not built today): com.googleusercontent.apps.<id> from the iOS client.
  # GOOGLE_IOS_URL_SCHEME=
  ```
- `app.config.ts`: plugin condicional (R15). Com `EAS_BUILD_PROFILE=production` e sem
  `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` → só `console.warn` (o Google é opcional; a política não depende dele).
- Recompilar no `emulator-5554` (`pnpm --filter mobile android`) e confirmar: a app abre, o botão não aparece sem
  a variável, os fluxos Maestro passam. `MORNING.md`: "o dev build do S24 tem de ser recompilado (módulo nativo
  novo)". `CLAUDE.md` acrescenta o pacote à lista de módulos nativos.

### 6.2 Ficheiros

- `src/features/auth/google.ts` (R14) e `src/api/auth.ts` (`authApi.google(body)`, `authApi.providers()`,
  `meApi.delete(body: DeleteMeBody)` em vez de `(password)`).
- `src/features/auth/use-google-sign-in.ts` — `useAuthProviders()` (`['auth', 'providers']`, `staleTime` 1 h,
  `retry: false`), `useGoogleAvailable()` (`googleWebClientId() !== null && providers.data?.google === true`),
  `useGoogleSignIn()` (mutação: `signInWithGoogle` → `null` = cancelado; senão `authApi.google` → `useStartSession`
  como o login/registo; devolve um estado `{ needsTerms: { idToken, email } }` com `TERMS_REQUIRED`).
- `components/ui/GoogleSignInButton.tsx` (R16) + `assets/images/google-g{,@2x,@3x}.png`.
- `features/auth/GoogleTermsCard.tsx` (R17: frase, `LegalLinks`, "Criar conta", "Cancelar").
- `app/(auth)/login.tsx` e `register.tsx`: separador "ou" + botão (só com `useGoogleAvailable()`); erro do Google
  no mesmo `Notice` do formulário; dica de R10 por baixo do erro `INVALID_CREDENTIALS`. Depois do sucesso,
  `goToProfile(router, redirect)` como o login.
- `app/profile/delete-account.tsx`: com `PASSWORD` em `authMethods`, o formulário atual; sem ele e com `GOOGLE`, o
  texto `auth.deleteAccount.googleBody` + `GoogleSignInButton` com o rótulo `auth.deleteAccount.confirmWithGoogle`
  (`testID="delete-account-google"`) → `signInWithGoogle` → `DELETE /me { googleIdToken }` (o guarda do outbox
  mantém-se); com os dois métodos, o formulário + a ligação "Confirmar com o Google em vez disso". Sem o Google
  disponível numa conta só-Google: `Notice` com `auth.deleteAccount.googleUnavailable` e a ligação para
  `legalUrl('deleteAccount')`. No sucesso: R18.
- `src/auth/session-store.ts` (R18), `src/auth/user-storage.ts` (R12),
  `features/auth/error-message.ts` (`fieldForError`: `GOOGLE_ACCOUNT_MISMATCH` não é de campo).

---

## 7. i18n (`packages/shared/src/i18n/{pt-PT,en}/auth.ts`)

`auth.google.button` "Continuar com o Google" / "Continue with Google"; `auth.google.or` "ou" / "or";
`auth.google.newAccountTitle` "Criar conta com o Google" / "Create an account with Google";
`auth.google.newAccountBody` "Ainda não há uma conta Patudos para {{email}}." / "There is no Patudos account for
{{email}} yet."; `auth.google.create` "Criar conta" / "Create account"; `auth.google.cancel` "Cancelar" / "Cancel";
`auth.google.playServices` "Os serviços do Google Play não estão disponíveis neste telemóvel." / "Google Play
services are not available on this phone."; `auth.google.failed` "Não foi possível entrar com o Google. Tenta outra
vez." / "Could not sign in with Google. Please try again."; `auth.login.googleHint` "Criaste a conta com o Google?
Usa 'Continuar com o Google'." / "Did you sign up with Google? Use 'Continue with Google'.";
`auth.deleteAccount.googleBody` "Para confirmar, escolhe a conta Google ligada ao Patudos." / "To confirm, choose
the Google account linked to Patudos."; `auth.deleteAccount.confirmWithGoogle` "Confirmar com o Google e apagar" /
"Confirm with Google and delete"; `auth.deleteAccount.useGoogleInstead` "Confirmar com o Google em vez disso" /
"Confirm with Google instead"; `auth.deleteAccount.googleUnavailable` "Entrar com o Google está desligado. Define
uma palavra-passe em 'Esqueci-me da palavra-passe' ou pede o apagamento pelo email da política de privacidade." /
equivalente en; `auth.errors.<código>` para os 6 códigos de §2.2 que têm texto.

---

## 8. Privacidade

### 8.1 Inventário (`docs/superpowers/plans/2026-10-30-launch-pack.md` §2)

- §2.2 **Conta**: a linha "Contas Google/Apple — `AuthIdentity` · preparado, não usado" passa a **"Conta Google
  ligada — `AuthIdentity.provider`, `subject` (o `sub` do Google), `createdAt`"** · quem vê: o próprio (export) ·
  finalidade: entrar com o Google · (b) · enquanto a conta existir (cascata) · terceiros: Google (responsável
  independente pela autenticação) · evidência `schema.prisma` + `auth/google/`. A linha do email acrescenta "ou
  vindo do Google ao criar a conta com o Google"; a do nome "pode vir do Google (editável)"; a do hash da palavra-passe
  "nulo em contas só-Google".
- §2.3 **Subcontratantes e terceiros**: nova linha "Google — Iniciar sessão com o Google (SDK Google Sign-In na
  app; Google Identity)" · recebe: o que a pessoa faz no ecrã de contas do Google, a identificação do Patudos
  (cliente OAuth) e os dados do telemóvel que o SDK dos Google Play Services usa · quando: só quando a pessoa toca
  em "Continuar com o Google" ou confirma o apagamento com o Google · papel: responsável independente · nota: o
  servidor do Patudos só descarrega os certificados públicos do Google; nunca lhe envia dados. E o que o Patudos
  recebe do Google: `sub`, email, se está verificado, `hd` (não guardado) e nome (§2.2).
- §2.4 sem lacunas novas (a identidade apaga-se com a conta; não há tokens a reter).

### 8.2 Política (`apps/web/src/lib/legal/privacy.ts`)

- `apagar-conta`: "Confirmas com a tua palavra-passe **ou, se entraste com o Google, com a tua conta Google**"; a
  lista do que é apagado ganha "a ligação à tua conta Google"; uma frase: "Apagar a conta Patudos não apaga a tua
  conta Google; podes retirar o acesso do Patudos em myaccount.google.com/connections" (ligação direta).
- `dados` → tabela Conta: linha "Conta Google ligada (se usares 'Continuar com o Google')" — "Identificador da tua
  conta Google, para te reconhecer quando entras. Recebemos também o email, a indicação de que o Google o confirmou,
  o nome e, em contas Google Workspace, o domínio da organização (…não guardado). O token do Google traz ainda o
  endereço da tua fotografia de perfil, que não usamos nem guardamos. Não temos acesso a mais nada da tua conta
  Google." (revisão CODE-5/PROD-7: o token traz `picture`, `given_name`, `family_name` e `hd`) · contrato ·
  enquanto a conta existir. Na linha da palavra-passe: "Se entraste só com o Google, não há palavra-passe. Se
  ligares o Google a uma conta que já tinha palavra-passe, apagamos essa palavra-passe, terminamos as outras
  sessões e avisamos-te por email…" (decisão 265); a linha do email e a do `[FORNECEDOR DE EMAIL]` ganham o aviso
  de ligação ao Google.
- `partilha`: o Google como serviço de início de sessão, responsável independente, com ligação para a
  [Política de Privacidade da Google](https://policies.google.com/privacy); `transferencias`: o Google já está na
  frase das transferências (mesmo `[MECANISMO DE TRANSFERÊNCIA]`).
- `legal.test.ts`: a secção `partilha` nomeia "Iniciar sessão com o Google" (ou equivalente fixado no teste).
  O texto muda → **versão nova** em `LEGAL_VERSIONS` só quando o rascunho já tiver saído (decisão 226); enquanto
  `LEGAL_DRAFT` for verdadeiro e a versão for de rascunho, mantém-se `2026-10-30`.

### 8.3 Data safety (`docs/lancamento.md` §5)

- §5.1 "Métodos de criação de conta": **Nome de utilizador e palavra-passe** + **OAuth** ("Iniciar sessão com o
  Google"), evidência `auth/auth.service.ts` (`signInWithGoogle`). Tirar a nota "Acrescentar Google quando o item 6
  entrar".
- §5.2: sem tipos novos — "Endereço de email", "Nome" e "IDs de utilizador" já declarados; acrescentar à coluna
  "O que é" de "IDs de utilizador": "e o identificador da conta Google ligada". Nota nova: o SDK Google Sign-In
  (Google Play services auth) tem a sua própria divulgação; **TODO do responsável** confirmar na documentação da
  Google se declara recolha própria (§12, 7) — a pesquisa feita a 30-10-2026 só encontrou a divulgação dos SDKs base
  dos Play services, que não recolhem dados.
- §2.3 da ficha ("o que cada frase promete"): se a ficha mencionar contas, juntar "ou com o Google".

### 8.4 PLAN.md §2

Nova linha da tabela: "Conta Google | `AuthIdentity(GOOGLE, sub)`; sem tokens do Google | nunca (só export)". E o
parágrafo "Apagar conta": `DELETE /v1/me` com password **ou** confirmação Google (decisão 243).

---

## 9. Testes (test-first)

### 9.1 Shared e API unitários (Vitest)

- **Shared** `google.test.ts`: `isGoogleEmailAuthoritative` — gmail verificado → sim; `googlemail.com` → sim;
  gmail **não** verificado → não; Workspace (`hd`) verificado → sim; `hd` sem verificação → não; outro domínio
  verificado sem `hd` → não; maiúsculas no domínio. `displayNameFromGoogle` — nome normal; espaços colapsados;
  71 caracteres → 60; emoji no corte não fica partido; `null`/`" "` → parte local; `a+tag@x.pt` → recurso
  `"Patudo"`; `ana.silva+pets@gmail.com` sem nome → `ana.silva`. `auth.test.ts`: `googleSignInBodySchema`,
  `deleteMeBodySchema` (os dois / nenhum → falha).
- **`google-sign-in.spec.ts`** (decisão pura, sem Prisma): identidade existe → `login` (mesmo com email diferente
  e não verificado); email existe + autoritativo → `link`; + não autoritativo → `GOOGLE_LINK_REQUIRES_PASSWORD`;
  email existe já com outro `sub` → `GOOGLE_ACCOUNT_CONFLICT` (antes de R5); ninguém + não verificado →
  `GOOGLE_EMAIL_UNVERIFIED`; ninguém + sem `termsVersion` → `TERMS_REQUIRED`; ninguém + termos → `create`.
- **`google-id-token.verifier.spec.ts`** (a `google-auth-library` verdadeira, sem rede): gerar um par RSA no teste
  (`node:crypto`), assinar JWT RS256 com `kid` (o `jsonwebtoken` que já vem com `@nestjs/jwt`) e
  `vi.spyOn(OAuth2Client.prototype, 'getFederatedSignonCertsAsync')` a devolver esse certificado; um `fetch`/rede
  real faz o teste falhar. Casos: válido → `GoogleClaims` mapeadas (email normalizado, `email_verified` ausente →
  `false`, `hd` → `hostedDomain`); `aud` errada → 401 `INVALID_GOOGLE_TOKEN`; `aud` = segundo ID da lista → passa;
  `iss` errado → 401; expirado → 401; assinatura de outra chave → 401; `abc` (formato) → 401 e a mensagem do erro
  **não contém** o token; sem `email` → 401.
- **Fábrica**: `[]` → `null` e o construtor de `OAuth2Client` (espiado com `vi.mock`) nunca é chamado; com IDs →
  instância. `env.ts`: um valor que não é ID de cliente faz falhar a validação.
- **`auth.service.spec.ts`** (verificador falso, Prisma simulado como nos outros unitários): verificador `null` →
  404; `P2002` na criação → segunda resolução acaba em `login`; suspenso no caminho `link` → 403 e nenhuma escrita;
  `termsVersion` ignorado numa conta existente.

### 9.2 API e2e — `test/auth-google.e2e-spec.ts` (app com `FakeGoogleVerifier`, R22)

1. **Conta nova**: sem `termsVersion` → 422 `TERMS_REQUIRED` e nenhum `User` criado; com `termsVersion` válido →
   200, `user.authMethods = ['GOOGLE']`, `displayName` do nome, `locale` do pedido, BD com `passwordHash` nulo,
   `termsAcceptedAt` ≈ agora, `termsVersion`, `AuthIdentity(GOOGLE, sub)`; o access token funciona em `GET /me`.
2. **Termos**: `termsVersion: '1999-01-01'` → 422 `VALIDATION_ERROR` com `field: 'termsVersion'`.
3. **Identidade existente**: o mesmo `sub` outra vez (sem `termsVersion`, email diferente no token) → 200, o mesmo
   `user.id`, sem segunda identidade, email da conta inalterado.
4. **Ligar email verificado**: `registerUser` com `x@gmail.com`; token com `X@Gmail.com` verificado → 200 mesmo
   id, `authMethods = ['GOOGLE']`. Workspace (`empresa.pt` + `hd`) verificado → liga. Depois de ligar (265): a
   palavra-passe antiga dá `INVALID_CREDENTIALS`, o refresh token antigo 401, o access token antigo 401 em
   `GET /me` e em `POST /me/devices` (269), nenhum `Device` nem código de recuperação aberto, a nova sessão
   funciona e chega o email do aviso.
5. **Recusar email não verificado**: gmail com `emailVerified: false` → 409 `GOOGLE_LINK_REQUIRES_PASSWORD`, nenhuma
   `AuthIdentity`; `ana@empresa.pt` verificado sem `hd` → 409 igual.
6. **Conta nova com email não verificado** → 403 `GOOGLE_EMAIL_UNVERIFIED`.
7. **Conflito**: conta ligada ao `sub` A; token com `sub` B e o mesmo email → 409 `GOOGLE_ACCOUNT_CONFLICT`.
8. **Suspenso**: pela identidade → 403 `ACCOUNT_SUSPENDED` sem tokens; pelo email (conta suspensa ainda não
   ligada) → 403 e nenhuma `AuthIdentity` escrita.
9. **Organização/admin**: `createTestOrganization` e `makeAdmin` → ligam e entram (200, `accountType`/`role`
   mantidos).
10. **Token errado**: `fake.invalid` → 401 `INVALID_GOOGLE_TOKEN`; corpo sem `idToken` ou com 10 caracteres → 422.
11. **Providers**: `GET /auth/providers` → `{ google: true }` e o cabeçalho `Cache-Control`.
12. **Apagar conta só-Google**: corpo vazio → 422; os dois campos → 422; `{ password: 'qualquer' }` → 401
    `WRONG_PASSWORD`; `googleIdToken` de outro `sub` → 401 `GOOGLE_ACCOUNT_MISMATCH`; `fake.invalid` → 401
    `INVALID_GOOGLE_TOKEN`; o certo → 204, o `User` e as `AuthIdentity` desse `userId` desapareceram (cascata) e o
    mesmo `sub` depois cria uma conta **nova** (precisa outra vez de `TERMS_REQUIRED`).
13. **Apagar conta com os dois métodos**: com a palavra-passe → 204; noutra conta, com o Google → 204.
14. **Login com hash nulo**: email da conta só-Google + qualquer palavra-passe → 401 com corpo **igual** ao de um
    email desconhecido (`INVALID_CREDENTIALS`, mesma mensagem).
15. **Recuperar palavra-passe** numa conta só-Google: `forgot` → código no Mailpit → `reset` → login com a
    palavra-passe nova funciona; `GET /me` → `authMethods = ['PASSWORD', 'GOOGLE']`.
16. **Refresh** de uma sessão Google → 200 (nada muda no `TokenService` por causa do Google; a versão de sessão
    da decisão 269 vale para todas as sessões).
17. **Export**: `user.linkedAccounts = [{ provider: 'GOOGLE', subject, createdAt }]`, sem `token`/`idToken` em lado
    nenhum do JSON.

Com a app **sem** override (Google desligado) — em `auth.e2e-spec.ts`: `POST /auth/google` → 404
`GOOGLE_SIGN_IN_DISABLED`; `GET /auth/providers` → `{ google: false }`; `DELETE /me { googleIdToken }` numa conta
só-Google criada por Prisma → 404 `GOOGLE_SIGN_IN_DISABLED` e a conta continua lá. `me.e2e-spec.ts`: `GET /me` tem
`authMethods = ['PASSWORD']`. `privacy.e2e-spec.ts`: `"subject"` nunca aparece em respostas públicas nem no
`GET /me`. `contract.e2e-spec.ts`: `POST /auth/google` ↔ `authResponseSchema`, `GET /auth/providers` ↔
`authProvidersSchema`, `privateUserSchema` com `authMethods`. `auth-rate-limit.e2e-spec.ts`: o `/auth/google`
conta no balde do `AuthThrottle` (com o limite baixo do ficheiro).

### 9.3 Mobile (Jest/RNTL; `jest.mock('@/features/auth/google')`, nunca o pacote nativo)

- `features/auth/google.test.ts` — sem variável: `googleWebClientId() === null` e `signInWithGoogle` nem importa
  o pacote (o mock do pacote nunca é chamado); valor sem `.apps.googleusercontent.com` → `null`; `type:
'cancelled'` → `null`; `PLAY_SERVICES_NOT_AVAILABLE` e `DEVELOPER_ERROR` → erros distintos; `configure` chamado
  uma vez com `{ webClientId }` e sem `offlineAccess`.
- `components/ui/GoogleSignInButton.test.tsx` — texto, `accessibilityRole`, altura ≥ `MIN_TOUCH`, cores do tema
  claro e escuro, `disabled` a carregar.
- `features/auth/LoginScreen.test.tsx` — **botão escondido sem a variável**; escondido com `providers.google =
false` e enquanto carrega; visível com os dois; tocar → `POST /v1/auth/google` com `idToken` e `locale`;
  cancelado → nenhum pedido nem erro; **`TERMS_REQUIRED` → cartão com o email, a frase e as `LegalLinks`**;
  "Criar conta" repete com `termsVersion: LEGAL_VERSION`; "Cancelar" volta ao formulário e chama
  `signOutOfGoogle`; **mapeamento**: cada código de §2.2 mostra o texto certo; `GOOGLE_SIGN_IN_DISABLED` esconde o
  botão; `INVALID_CREDENTIALS` com o Google visível mostra a dica de R10.
- `features/auth/RegisterScreen.test.tsx` (existe) — o Google envia logo `termsVersion`; escondido sem a variável.
- `features/auth/error-message.test.ts` — os códigos novos → `auth.errors.<CODE>`.
- `auth/session-store.test.ts` — `signOut` chama `signOutOfGoogle` e não falha quando ele rejeita.
- `auth/user-storage.test.ts` — um perfil guardado sem `authMethods` lê-se com `['PASSWORD']`.
- `features/profile/DeleteAccount.test.tsx` — conta com palavra-passe: formulário; só-Google: botão
  `delete-account-google` → `DELETE /v1/me` com `{ googleIdToken }` → `revokeGoogleAccess` + `signOut`; só-Google
  sem o Google disponível: aviso + ligação de apagamento.

### 9.4 Maestro e dispositivo

`apps/mobile/.maestro/login.yaml` ganha `assertNotVisible: { id: "google-sign-in" }` (o emulador corre sem
`EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`). Os 7 fluxos passam no dev build recompilado. Sem clientes OAuth não há teste
real do toque no Google — fica na checklist do responsável (§12, 6) e em `docs/testar-no-telemovel.md`.

---

## 10. Documentação a atualizar

- **PLAN.md**: §2 (linha "Conta Google" e "Apagar conta", §8.4); §3 — `User.passwordHash?` (nulo = só Google),
  `AuthIdentity` "Google sign-in; `@@unique([provider, subject])` e `([userId, provider])`" em vez de "preparado,
  não usado"; §6 — Auth: `POST /auth/google`, `GET /auth/providers`; Me: `DELETE /me` com password ou
  `googleIdToken`; §7 — entrada "Fase 5 — Entrar com o Google (especificação:
  `docs/superpowers/plans/2026-10-30-google-sign-in.md`)" com as fatias A–C; §8 — decisões 233–254 e as que
  surgirem a partir de 255; §9 — risco "o módulo gratuito usa o SDK legado Google Sign-In para Android (descontinuado
  mas a funcionar); migrar para Credential Manager (módulo pago Universal Sign In ou módulo próprio) sem mudar a API,
  que continua a receber um ID token".
- **CLAUDE.md**: API — "Google (item 6): `POST /auth/google` com o verificador injetável
  `GOOGLE_ID_TOKEN_VERIFIER` (`auth/google/`; `null` sem `GOOGLE_OAUTH_CLIENT_IDS` → 404
  `GOOGLE_SIGN_IN_DISABLED`; `GET /auth/providers`), decisão pura em `google-sign-in.ts`, ligação por email só com
  `isGoogleEmailAuthoritative` (shared); `User.passwordHash` pode ser `null` — nunca assumir palavra-passe;
  `DELETE /me` aceita `{ password }` ou `{ googleIdToken }`; nos e2e `createTestApp(override)` com
  `FakeGoogleVerifier` (`test/fake-google.ts`), nunca o Google". Mobile — "Google: só por
  `features/auth/google.ts` (importa o pacote nativo de forma preguiçosa, só com `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`);
  botão `GoogleSignInButton` só com `useGoogleAvailable()`; o `idToken` nunca vai para parâmetros de rota". Lista de
  módulos nativos do "Dev build depois da Fase 3" += `@react-native-google-signin/google-signin`.
- `apps/api/.env.example`, `apps/mobile/.env.example`, `.env.prod.example`, compose (§5.2, §6.1);
  `docs/operacoes.md` (variável, saída para `www.googleapis.com`); `docs/testar-no-telemovel.md` (recompilar;
  SHA-1 do `debug.keystore` para o cliente Android; testar entrar, conta nova com termos, ligar a conta da Ana se
  o email dela fosse Gmail — no seed não é, por isso testar com uma conta própria —, terminar sessão e escolher
  outra conta, apagar conta só-Google); `docs/reviews/2026-10-26/MORNING.md` (S24 a recompilar, TODOs de §12,
  propostas de R21).

---

## 11. Ordem de implementação

### Fatia A — API + shared

1. Shared: códigos, schemas, `authMethods`, `google.ts` (+ testes), i18n de todas as fatias.
   Commit `feat(shared): google sign-in contracts`.
2. Schema + migração (`passwordHash` anulável, `@@unique([userId, provider])`) + drift; login com hash nulo,
   `authMethods`, export com `subject`; e2e `auth`/`me`/`privacy`/contrato.
   Commit `feat(api): allow accounts without a password`.
3. `google-auth-library` (`pnpm --filter api add google-auth-library`), verificador real + fábrica + `env.ts` +
   unitários; decisão pura + unitários; `signInWithGoogle`, `GET /auth/providers`; `createTestApp(override)`,
   `fake-google.ts`, `auth-google.e2e-spec.ts` 1–11, 14–17. Commit `feat(api): google sign-in endpoint`.
4. `DELETE /me` com `googleIdToken` (R11) + e2e 12–13 e o 404 desligado. Commit
   `feat(api): confirm account deletion with google`. Verde: `pnpm lint`, `pnpm typecheck`, `pnpm test`,
   `pnpm test:e2e`, drift; reconstruir `api` no compose + `pnpm db:deploy`; `curl /v1/auth/providers` →
   `{"google":false}`.

### Fatia B — Mobile

5. `expo install` do pacote, `app.config.ts` (R15), `.env.example`, `google.ts`, `GoogleSignInButton` + logótipo,
   `use-google-sign-in.ts`, login e registo com o cartão dos termos; Jest. Commit
   `feat(mobile): continue with google on login and register`.
6. Apagar conta com o Google, `signOut`/`revokeAccess`, `user-storage`; Jest. Commit
   `feat(mobile): delete a google-only account`.
7. Recompilar o dev build no `emulator-5554` (`pnpm --filter mobile android`, `JAVA_HOME` do JDK 17; Metro já a
   correr — nunca com `CI=1`), abrir a app, Maestro 7/7 com `login.yaml` a verificar o botão escondido; Metro uma
   vez para as rotas tipadas antes do `pnpm --filter mobile typecheck`. Verde: `pnpm --filter mobile test`,
   `typecheck`, Maestro.

### Fatia C — Web (política) + documentação

8. `privacy.ts` (§8.2) + `legal.test.ts`; inventário (§8.1), `docs/lancamento.md` (§8.3), PLAN.md, CLAUDE.md,
   `docs/operacoes.md`, `docs/testar-no-telemovel.md`, `MORNING.md`. Commit `docs: google sign-in privacy and
guides`. Verde: `pnpm --filter web test`, `pnpm format:check`.

---

## 12. TODOs do responsável

1. **Projeto Google Cloud** (pode ser o do Firebase do FCM): ecrã de consentimento OAuth "Externo" com o nome
   Patudos, logótipo, email de suporte, domínio da app e o URL de `/privacidade`; âmbitos só `openid`, `email`,
   `profile` (não sensíveis); publicar em produção (em "teste" só entram os utilizadores de teste listados).
2. **Cliente OAuth Web** → o ID vai para `GOOGLE_OAUTH_CLIENT_IDS` (API: `apps/api/.env`, `.env.prod`) e para
   `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` (`apps/mobile/.env` e ambiente EAS `preview`/`production`). O segredo do
   cliente Web **não** é usado nem guardado em lado nenhum.
3. **Clientes OAuth Android** (pacote `pt.patudos.app`), um por SHA-1: o `debug.keystore` local
   (`cd apps/mobile/android && ./gradlew signingReport` ou `keytool -list -v -keystore app/debug.keystore
-storepass android`), as credenciais EAS se usar builds EAS (`eas credentials`) e a **chave de assinatura de
   apps da Play** (Play Console → Configuração → Assinatura de apps; pode haver mais de um certificado). Sem o
   SHA-1 certo o Google responde `DEVELOPER_ERROR` e a app mostra "Não foi possível entrar com o Google".
4. Definir as variáveis, reiniciar a API (compose) e o Metro.
5. **Recompilar o dev build do S24** (módulo nativo novo; `docs/testar-no-telemovel.md`) — o build atual não tem o
   módulo; sem a variável continua a abrir, mas o botão nunca aparece.
6. Testar no S24: conta nova (termos), entrar de novo, ligar a uma conta existente com email Gmail, recusa com
   email não autoritativo, terminar sessão e escolher outra conta, apagar uma conta só-Google.
7. Data safety: método de conta "OAuth"; confirmar na documentação da Google se o SDK Google Sign-In
   (`play-services-auth`) declara recolha própria; o jurista revê o texto novo da política (§8.2).
8. Decidir mais tarde (propostas em `MORNING.md`): "desligar o Google"
   e "ligar a partir do Perfil"; migração para Credential Manager (Universal Sign In pago ou módulo próprio); iOS
   (cliente iOS + `GOOGLE_IOS_URL_SCHEME`).
