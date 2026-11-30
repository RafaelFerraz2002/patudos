# ADR-004: Privacidade da localização

- **Estado:** Aceite
- **Data:** 2026-09-25 (revisto na Fase 3, 26-09-2026, na auditoria de 26-10-2026 e em 30-10-2026)
- **Ticket:** [#87](https://github.com/RafaelFerraz2002/patudos/issues/87)
- **Origem:** registado a posteriori a partir do [`PLAN.md`](../../PLAN.md) §2 e §5, e das decisões 1, 2, 3, 15, 20, 21, 29, 44, 50, 125, 127, 129 e 223 do §8.

## Contexto

O Patudos vive de localizações: a zona onde cada pessoa quer receber alertas, onde um animal foi visto pela última vez, onde foi encontrado, onde foi tirada uma publicação. Muitas destas posições são a casa de alguém: do dono, de quem encontrou, de quem publica. Um desvio mal feito revela a morada; por exemplo, gravar várias vezes e fazer a média dos pontos deslocados (decisão 1).

## Opções consideradas

- **Desvio aleatório a cada gravação** (zona de alerta e publicações): rejeitado, porque a média de vários pontos deslocados revela a morada (decisões 1 e 44).
- **`radiusKm` decimal no "Perto de ti"**: rejeitado, porque deixava medir cada ponto por pesquisa binária (decisão 44).
- **"Última vez visto" aproximado**: rejeitado; fica exato por ser um requisito explícito, com aviso no formulário (decisão 3).
- **Mostrar um alerta encontrado com o ponto exato e a recompensa**: rejeitado; deixava para sempre o mapa centrado na casa do dono (decisão 50).

## Decisão

- **O desvio aplica-se na escrita, nunca na leitura.** É **determinístico** onde o mesmo ponto se volta a gravar (zona de alerta e publicações) e aleatório, uma vez por registo, nos avistamentos e encontrados:
  - zona de alerta: desvio de ~200 m tirado de um hash do utilizador com um segredo (`GEO_FUZZ_SECRET`) e arredondado a uma grelha de 100 m; nunca é pública (decisão 20). Regravar sem mexer no marcador não volta a deslocar o ponto (decisão 29);
  - publicações: o ponto exato nunca chega à BD; guarda-se um ponto deslocado por autor e por célula de 500 m, e o público só vê a distância arredondada ao km, com raio em km inteiros (decisões 15 e 44; a 44 substitui o desvio aleatório e os 0,1 km originais da 15);
  - avistamentos e encontrados: guardam o par exato/público (`location` + `publicLocation`), com um desvio aleatório de 100–300 m aplicado uma vez na escrita; cada registo é escrito uma vez, por isso não há pontos do mesmo registo para fazer a média (decisão 21).
- **Quem vê o ponto exato**, por tipo de dado (§2):
  - avistamento: só o dono do alerta;
  - encontrado: quem o reportou e o dono de um alerta ativo com correspondência, depois de quem encontrou responder no chat (decisões 2 e 21);
  - "última vez visto": público e exato, com aviso no formulário (decisão 3);
  - alerta encontrado: continua visível só para leitura, sem o ponto exato nem a recompensa (decisão 50).
- **Os pedidos de locais por perto também são cortados**: levam o ponto arredondado a 3 casas decimais (~110 m), no browser e na app, e os registos de erro não guardam o ponto (decisões 125, 127 e 129).
- **Os parâmetros do desvio vivem num só sítio** (`packages/shared/src/location-privacy.ts`); os testes verificam os limites, e a política de privacidade tem de dizer esses números (decisão 223).

## Consequências

- A tabela do §2 do `PLAN.md` é o mapa do que se guarda e do que é público em cada campo; as funções de desvio estão em `common/geo.ts`.
- Os pontos deslocados ficam na BD tal como foram escritos: mudar os parâmetros não corrige registos antigos.
- O "última vez visto" exato é um risco aceite e assumido, mitigado pelo aviso no formulário e por deixar de ser mostrado quando o alerta é dado como encontrado (decisão 50).
