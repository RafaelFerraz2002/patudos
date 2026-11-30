# ADR-003: Autenticação e limites de pedidos

- **Estado:** Aceite
- **Data:** 2026-09-25 (revisto na auditoria de 26-10-2026 e na Fase 5, 31-10-2026)
- **Ticket:** [#87](https://github.com/RafaelFerraz2002/patudos/issues/87)
- **Origem:** registado a posteriori a partir do [`PLAN.md`](../../PLAN.md) §1 («Auth», «Rate limiting», «Emails») e §9, e das decisões 19, 31, 42, 43, 233, 237–240, 242, 257, 258, 265, 266, 269 e 270 do §8.

## Contexto

As contas guardam dados de animais, localizações e conversas. A app móvel usa redes móveis instáveis e muitas vezes atrás de IPs partilhados (CGNAT das operadoras, Wi-Fi de uma escola). A partir da Fase 5 também se entra com o Google. Os endpoints anónimos da web precisam de proteção contra abuso.

## Opções consideradas

- **Recuperação da palavra-passe por deep link**: rejeitada; usa-se um código de 6 dígitos por email, mais simples no telemóvel (§1).
- **Confiar no `X-Forwarded-For` com `trust proxy`** (`TRUST_PROXY`): substituído, porque qualquer um escolhia o seu balde de rate limit com um `X-Forwarded-For` rodado (decisão 31).
- **Responder 401 a um refresh repetido depois de uma resposta perdida**: rejeitado, porque terminava a sessão e revogava a família na mesma (decisão 42).
- **Revogar só os refresh tokens ao terminar todas as sessões**: rejeitado, porque o access token e os dispositivos de push continuavam a funcionar (decisões 269 e 270).

## Decisão

**Sessões**

- Palavras-passe com argon2id; access JWT de 15 minutos; refresh token opaco (32 bytes, guardado com hash) e rotativo, com `familyId`: reutilizar um refresh já usado revoga a família toda. A app guarda-os em `expo-secure-store`.
- A rotação é atómica: de dois refreshes simultâneos com o mesmo token só um ganha. Um token reapresentado dentro da janela de tolerância (`REFRESH_REUSE_GRACE_SECONDS`) e com o sucessor ainda por usar reemite tokens (200); com o sucessor já usado conta como reutilização e revoga a família (decisão 42).
- A app só termina a sessão quando o refresh responde 401 ou 403; 408, 429, 5xx e falhas de rede são transitórios (decisão 43).
- **Terminar todas as sessões** (repor a palavra-passe, ligar o Google, suspender) passa sempre por `TokenService.revokeAllForUser(userId, tx?)`: incrementa `User.tokenVersion` (claim `tv`, que invalida os access tokens), revoga os refresh tokens e apaga os dispositivos de push (decisões 269 e 270).

**Entrar com o Google**

- `POST /auth/google` verifica o ID token do Google; o verificador é um fornecedor anulável, e sem `GOOGLE_OAUTH_CLIENT_IDS` a funcionalidade fica desligada (decisão 233).
- Liga a uma conta existente só quando o Google é autoritativo para o email; uma conta nova exige email verificado; uma só identidade Google por utilizador, sem substituição automática (decisões 237–240).
- Ligar o Google apaga a palavra-passe que o Patudos nunca verificou, termina todas as sessões e avisa o dono por email, contra o _pre-account hijacking_ (decisão 265, que substitui a 257 no ligar). Contas só-Google não têm `passwordHash`; o login com palavra-passe falha igual a um email desconhecido (decisão 242).
- Certificados do Google indisponíveis dão 503, não 401 (decisão 266).

**Limites de pedidos**

- `@nestjs/throttler` em memória (chega para uma instância), com perfis por rota (`common/throttle.ts`, limites em `THROTTLE_*_LIMIT`, lidos do ambiente na definição da classe, decisão 19). Cada balde é **por utilizador** autenticado ou **por IP** anónimo.
- O refresh e o logout têm um limite próprio, mais alto, por causa dos IPs partilhados (decisão 43); `/auth/google` tem o limite do login, num balde próprio (decisão 258).
- O IP do cliente é o do socket. O primeiro `X-Forwarded-For` só é aceite quando o pedido traz o segredo partilhado `PROXY_SHARED_SECRET`, que a web envia (decisão 31).

## Consequências

- Uma sessão roubada termina-se num só sítio, e o mesmo caminho serve a reposição, a ligação ao Google e a suspensão.
- Os limites por utilizador não penalizam quem partilha um IP público.
- **Riscos aceites:** o rate limiting em memória só vale com uma instância da API; o `ThrottlerGuard` também conta pedidos rejeitados (§9, decisão 19).
- O login com a Apple não existe: só o valor no enum.
