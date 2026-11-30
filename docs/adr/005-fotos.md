# ADR-005: Fotos: bucket privado, processamento e sem metadados

- **Estado:** Aceite
- **Data:** 2026-09-25 (revisto no #55, 11-11-2026)
- **Ticket:** [#87](https://github.com/RafaelFerraz2002/patudos/issues/87)
- **Origem:** registado a posteriori a partir do [`PLAN.md`](../../PLAN.md) §1 («Ficheiros») e das decisões 4, 12, 13, 210 e 276 do §8.

## Contexto

As fotos de animais, publicações, avistamentos e logótipos chegam do telemóvel com metadados (EXIF), que muitas vezes incluem a localização de casa. Os ficheiros vivem num armazenamento compatível com S3 (ADR-001). Até ao #55, apagar uma publicação ou um animal deixava as fotos acessíveis pelo URL (lacuna G14, decisão 210).

## Opções consideradas

- **Upload pré-assinado direto para um bucket público**: rejeitado, porque o original com EXIF ficava acessível (decisão 4).

## Decisão

- **Dois buckets:** `incoming` (privado) e `public`.
  1. A app pede `POST /v1/uploads` e recebe um URL pré-assinado de PUT para o `incoming` (5 minutos, tamanho máximo 15 MB).
  2. `POST /v1/uploads/:id/complete`: a API lê o original, aplica a orientação, volta a codificar **sem metadados** em 3 variantes WebP (320, 1080 e 2048) no `public` e apaga o original.
- **Só variantes processadas são alguma vez públicas.** O tamanho e o formato reais verificam-se no `complete`, não na assinatura (decisões 12 e 13).
- Os URLs assinados e públicos usam o endpoint que o telemóvel alcança (`S3_PUBLIC_ENDPOINT`), separado do interno (decisão 12).
- **Fotos apagadas com o conteúdo** (decisão 276):
  - quem desliga fotos de conteúdo chama `PhotoCleanupService.deleteIfUnreferenced(ids)` depois do commit, nunca `photo.delete` direto;
  - um job noturno (`PhotoCleanupCron`, 04:00 de Lisboa) apaga as fotos sem ligação criadas há mais de 7 dias, incluindo originais no `incoming`;
  - "ligada" define-se num só sítio (`PHOTO_LINKS`), e um teste compara-o com o schema.

## Consequências

- Nenhum EXIF chega a quem vê uma foto, e o original não fica guardado.
- Um tipo novo de conteúdo com fotos tem de entrar em `PHOTO_LINKS`, senão as suas fotos são apagadas ao fim de 7 dias.
- **Risco conhecido, não aceite:** a linha `Photo` apaga-se antes dos ficheiros; se o armazenamento falhar nesse momento, os ficheiros ficam no bucket público sem nova tentativa. A corrigir no [#93](https://github.com/RafaelFerraz2002/patudos/issues/93).
- **Risco aceite:** como o tamanho só se verifica depois do PUT, podem chegar uploads grandes que são descartados; o rate limit de uploads por utilizador limita-o (decisão 13).
