# Orientação para quem encontra um animal ("Leva-o a um veterinário") — especificação

> Item 3 do backlog (`docs/superpowers/plans/2026-10-26-night-backlog.md`). Branch `feat/found-guidance`.
> Fonte de verdade para as decisões desta funcionalidade. Agentes: lê também `CLAUDE.md`, `PLAN.md` §2, §3, §6, §8
> (decisões 67–101, organizações) e `docs/superpowers/plans/2026-10-30-organizations.md` (R1 `publicOrgWhere`,
> R5 `nearby` por distância, R8 bloqueios).
> Implementação em três fatias, por esta ordem: **A — API**, **B — Web**, **C — Mobile** (§13). Test-first em cada tarefa.

**Objetivo**: quem encontra um animal quer saber o que fazer a seguir. Depois de "Encontrei um animal" na app, e nas
páginas web do alerta (`/a/[slug]`) e da coleira (`/q/[token]`), mostramos **"Leva-o a um veterinário para ler o
microchip"** com os locais mais próximos: organizações verificadas da Patudos (com selo e ligação ao perfil) e
veterinários, abrigos e canis municipais do OpenStreetMap, importados à mão para uma tabela `Place`. O microchip é o
caminho mais curto de volta a casa para um animal sem chapa; a lista tira a dúvida "onde é que há um leitor aqui
perto?".

**Fora de âmbito** (não construir; ficam em `MORNING.md` se alguém os pedir): "Entreguei-o a…" (registar a entrega a
uma organização — "Decisões para ti" 19; o DTO desta especificação já traz `org.publicSlug` e o `id` da organização,
para essa ação se pendurar no mesmo cartão sem mudar o contrato), locais OSM no mapa, horário "aberto agora"
(interpretar `opening_hours`), importação agendada, edição de locais pela equipa, integração com o SIAC, pesquisa de
locais por texto, outras fontes além do OSM (lista oficial de CRO da DGAV, por exemplo).

---

## 1. Decisões (fixadas pelo responsável + refinamentos desta especificação)

Fixadas pelo responsável (não mudar):

- **G1** O que é uma organização pública decide-se **só** em `organizations/org-visibility.ts`
  (`publicOrgSql`/`publicOrgWhere`). As organizações verificadas **nunca** são copiadas para `Place` (sem job de
  sincronização, sem trigger): `GET /places/nearby` junta, num único `$queryRaw` parametrizado em
  `places/places.geo.repository.ts`, as linhas OSM de `Place` em `UNION ALL` com as organizações públicas, ordenadas
  por distância com cursor opaco ao estilo de `org-cursor.ts`. Cada item tem `source: 'OSM' | 'ORG'`; os `ORG`
  trazem a referência pública da organização (slug, nome, logótipo, verificado) para a UI ligar a `/o/[slug]` (web) e
  ao perfil (app). Tipo da organização → `VET` / `SHELTER` / `KENNEL` (associações contam como `SHELTER`).
- **G2** Script de importação **manual** a partir da Overpass API (Portugal, incluindo Açores e Madeira;
  `amenity=veterinary` → `VET`, `amenity=animal_shelter` → `SHELTER`, `KENNEL` quando é claramente um canil
  municipal); nunca em runtime nem no seed; nós + vias + relações com `out center`; upsert por `(osmType, osmId)`;
  apaga o que desapareceu do OSM nesta importação; ignora locais sem nome; guarda morada (`addr:*`), telefone, site e
  `opening_hours` em texto; parser puro com teste unitário sobre uma fixture JSON; `--dry-run`; User-Agent e timeout.
  Documentado em `docs/operacoes.md`.
- **G3** ODbL: qualquer UI que liste locais OSM mostra "© contribuidores do OpenStreetMap" ligado a
  `https://www.openstreetmap.org/copyright` (chave i18n).
- **G4** Locais e organizações verificadas são dados públicos de negócios: o ponto exato pode sair. Parâmetros
  `lat`, `lng`, `radiusKm` (25 por omissão, máx. 50), `kind?`, `cursor`, `limit` (5 por omissão, máx. 20); chamável
  pela web sem sessão (com os cabeçalhos do proxy) e limitado por IP com `PlacesThrottle`; 422 para `lat`/`lng`
  inválidos.
- **G5** Texto da orientação em pt-PT + en no i18n partilhado: título, uma linha de porquê (neutra, sem prometer
  leitura gratuita), lista (mais perto primeiro: nome, tipo, distância, morada, selo nas organizações, "Ligar" se há
  telefone, "Direções"). Sem locais no raio → conselho curto e factual.
- **G6** Onde: app (depois de enviar "Encontrei um animal", também quando o envio ficou na fila offline), web `/a/[slug]`
  ("Se não conseguires falar com o dono", com o ponto público do alerta, depois de "Partilha" — decisão 137) e web `/q/[token]` (local de quem encontra, nunca guardado).
- **G7** Seed com alguns locais **fictícios** (Porto, Lisboa, Amarante); nunca dados OSM reais no seed.
- **G8** RGPD: `Place` não é dado pessoal (negócios); sem impacto no export nem no apagar conta. O telefone de um
  veterinário no OSM é informação pública do negócio.

Refinamentos desta especificação (registados em PLAN.md §8, decisões 102–116):

- **R1 `Place` não tem coluna `source`** (102) — a tabela guarda só importações OSM; as organizações nunca lá
  entram (G1), por isso uma coluna que só pode ter um valor seria ruído e um convite a "sincronizar" organizações
  para lá. `source` existe só na resposta, como literal no SQL (`'OSM'` para `Place`, `'ORG'` para
  `Organization`). Se um dia houver outra fonte importada (ex.: lista de CRO da DGAV), acrescenta-se então um enum
  com `DEFAULT 'OSM'` numa migração. A origem de cada linha fica identificada por `(osmType, osmId)`.
- **R2 Ordem total `(distanceM ASC, source ASC, id ASC)`** (103) — `'ORG' < 'OSM'`, por isso a igual distância a
  organização verificada vem primeiro; `id` desempata dentro da mesma fonte. Cursor opaco
  `places/place-cursor.ts` (base64url de `distanceM|source|id`, precisão dupla completa, como `org-cursor.ts`);
  cursor malformado → 400 `INVALID_CURSOR`. `distanceKm` com uma casa decimal (`metresToKm1`).
- **R3 Um só mapa de tipos** (104) — `ORG_KIND_TO_PLACE_KIND` em `packages/shared`
  (`VET→VET`, `SHELTER→SHELTER`, `ASSOCIATION→SHELTER`, `MUNICIPAL_KENNEL→KENNEL`); o `CASE` SQL do repositório é
  gerado a partir dele (constantes, nunca input) e um teste unitário garante que cobre `ORGANIZATION_KINDS`. O
  filtro `kind` aplica-se ao tipo mapeado (`kind=SHELTER` inclui associações). Na UI, um item `ORG` mostra o tipo
  próprio da organização (`org.kind.ASSOCIATION` = "Associação"), um `OSM` o tipo do local (`places.kind.*`).
- **R4 Sem duplicados óbvios** (105, revisto em 134) — um local OSM a menos de **100 m** de uma organização pública
  que o representa (`ORG_KINDS_HIDING_OSM`: `VET` só por `VET`; `SHELTER` por `SHELTER`/associação ou canil
  municipal; `KENNEL` **só** por canil municipal — uma associação ao lado do canil nunca o esconde) é omitido; só
  contam organizações que entram na própria lista (dentro do raio e do filtro `kind`): a clínica que se verificou na Patudos quase sempre também está no
  OSM, e duas linhas para a mesma porta confundem. A organização ganha (tem selo e perfil). A comparação usa o mesmo
  conjunto de organizações visíveis para quem pede (um utilizador que bloqueou a organização vê a linha OSM).
- **R5 `GET /places/nearby` com `@Public()` + utilizador opcional, não `/public/places/nearby`** (106) — é o padrão
  de `GET /organizations/nearby`: o mesmo endpoint serve a app (com sessão, as organizações bloqueadas em qualquer
  sentido saem — decisão 74) e a web (anónima, com `X-Forwarded-For` + `X-Patudos-Proxy-Secret`, por isso o limite
  conta por visitante). Um `/public/*` separado duplicaria a consulta só para não aplicar bloqueios. `radiusKm`
  inteiro 1–50 (mesma regra de `NEARBY_RADIUS_KM`, por coerência), `limit` 1–20.
- **R6 Os ecrãs de orientação pedem `radiusKm=50`** (107) — a lista é "o mais perto primeiro" e corta em 5, por
  isso o raio é só um teto; no interior, nos Açores e na Madeira o veterinário mais próximo pode estar a 30–40 km, e
  mostrá-lo com a distância é melhor do que um estado vazio. O valor por omissão do endpoint continua 25 (G4).
- **R7 O script vive em `apps/api/src/places/import/`, não em `apps/api/scripts/`** (108) — assim entra no `dist`
  da imagem de produção (`tsconfig.build.json` só compila `src`) e corre no servidor com
  `docker compose exec api node apps/api/dist/places/import/import-osm-places.js`. Nenhum módulo Nest importa
  `places/import/*`: o ficheiro de entrada só é referenciado pelo `package.json` e pela documentação. Localmente:
  `pnpm --filter api places:import -- --dry-run` (precisa do `@patudos/shared` compilado, como o `pnpm dev`).
- **R8 Importação segura** (109) — tudo numa transação: upsert dos encontrados + `DELETE` dos que faltam; aborta
  sem escrever se a resposta trouxer menos de 70 % das linhas OSM atuais (Overpass às vezes devolve resultados
  parciais), a não ser com `--allow-shrink`; só apaga linhas com `osmId > 0` (o seed usa ids negativos, R12).
  Lista `EXCLUDED_OSM_ELEMENTS` no módulo de importação para pedidos de remoção (um veterinário que trabalha em casa
  e pede para sair): a linha é apagada e não volta na importação seguinte.
- **R9 Canil municipal (`KENNEL`)** (110) — `amenity=animal_shelter` com `operator:type` ∈ {`government`,
  `public`}, ou nome/`operator` que case `/\b(canil|gatil)\b.*\b(municipal|intermunicipal)\b|centro de recolha
oficial|\bCRO\b/i`. Tudo o resto de `animal_shelter` é `SHELTER`. Um `amenity=veterinary` é sempre `VET`.
- **R10 App: onde aparece o cartão** (111) — no detalhe do encontrado quando `isMine`, `status = OPEN` e
  `heldAt = null` (se o animal já está numa organização verificada, mandá-lo ao veterinário não faz sentido). Com
  `fresh=1` (acabou de enviar) fica logo abaixo das correspondências imediatas; nas outras visitas fica no fim, depois
  das ações. Usa `report.location` (o dono do encontrado vê o ponto exato). Envio na fila offline: o ecrã "Enviado
  para a fila" mostra o mesmo cartão com o pino do formulário; o título e o porquê não precisam de rede e a lista
  aparece quando a rede volta (a query fica em pausa, estado "Sem rede").
- **R11 Web: coordenadas de quem visita** (112) — `/a/[slug]`: só alertas `ACTIVE`, renderizado no servidor com o
  ponto **público** do alerta (`lastSeenLocation`, já com desvio), sem pedir nada ao visitante; falhar a lista nunca
  parte a página (mostra título, porquê e o conselho do vazio). `/q/[token]`: o local de quem encontra é
  desconhecido — o botão "Ver veterinários perto de mim" (`navigator.geolocation`, só ao toque; nome próprio, diferente
  do "Usar a minha localização" do mapa do formulário — decisão 137) ou o local que o formulário
  "Encontrei este animal" acabou de enviar (se o visitante marcou um) preenchem a lista. As coordenadas vão do browser
  para o route handler da web por **POST** (nunca num URL, para não ficarem em logs de proxies), são arredondadas a 3
  casas decimais (~110 m) antes de seguir para a API, e nem a web nem a API as guardam (a API já não regista query
  strings — `common/logging.ts`).
- **R12 Seed com `osmId` negativo** (113) — os locais fictícios usam `osmType = NODE` e `osmId` −1…−7 (o OSM nunca
  publica ids negativos; são os dos objetos ainda não gravados nos editores), por isso não colidem com uma importação
  real e a importação nunca os apaga.
- **R13 Atribuição** (114) — a linha "© contribuidores do OpenStreetMap" aparece por baixo da lista sempre que há
  pelo menos um item `OSM` (não aparece numa lista só de organizações, nem no estado vazio). Ligação com
  `rel="noopener noreferrer"` na web e `Linking.openURL` na app.
- **R14 Texto neutro** (115) — o porquê não diz "gratuita" (muitos veterinários não cobram a leitura, mas não é uma
  regra): "Cães, gatos e furões têm microchip obrigatório em Portugal. Um veterinário ou o canil municipal lê-o em
  poucos segundos e contacta o dono através do SIAC." (decisão 137: quem encontra não recebe os dados do dono) Variante para `custody = SEEN_ON_STREET` (app): "Se o conseguires
  recolher em segurança, …". Vazio: "Não encontrámos veterinários nem abrigos até {{km}} km. O centro de recolha
  oficial (canil municipal) da câmara ou a junta de freguesia também te podem ajudar." Sem GNR/SEPNA (é para maus
  tratos, não para animais encontrados).
- **R15 Sem Maestro novo, só extensão** (116) — `found-report.yaml` passa a verificar o cartão (lista **ou** vazio:
  a localização do emulador pode não estar no Porto). A página `/q` cobre-se com Playwright (geolocalização simulada).

---

## 2. Modelo de dados

```prisma
enum PlaceKind { VET SHELTER KENNEL }
enum OsmElementType { NODE WAY RELATION }

/// A veterinary clinic, animal shelter or municipal kennel imported from OpenStreetMap
/// (import-osm-places, run by hand). Public business data (G8). Verified organizations are
/// never stored here (G1): GET /places/nearby merges them at query time.
model Place {
  id           String         @id @default(uuid()) @db.Uuid
  osmType      OsmElementType
  osmId        BigInt         // negative only in the seed (R12)
  kind         PlaceKind
  name         String
  addressText  String?        // formatted from addr:* (or addr:full)
  /// Exact and public. NOT NULL in SQL; written only via places.geo.repository.ts ($queryRaw).
  location     Unsupported("geography(Point,4326)")
  phone        String?        // first valid number of phone / contact:phone
  website      String?        // http(s) only
  openingHours String?        // raw opening_hours text
  importedAt   DateTime       // last import (or seed run) that saw it
  createdAt    DateTime       @default(now())
  updatedAt    DateTime       @updatedAt

  @@unique([osmType, osmId])
  @@index([kind])
}
```

Notas da migração (`pnpm exec prisma migrate dev --name places --create-only`):

- `location` sem `?`: o Prisma deixa de permitir `prisma.place.create/upsert` (campo `Unsupported` obrigatório) — de
  propósito, todas as escritas passam pelo repositório geo. Leituras (`findMany`, `deleteMany`, `count`) continuam.
- Acrescentar à mão `CREATE INDEX "Place_location_gist" ON "Place" USING GIST (location);`.
- **Rever o SQL**: apagar qualquer `DROP INDEX` de índices GiST escritos à mão noutras tabelas
  (`Organization_location_gist`, …) e do índice único parcial `LostAlert_one_active_per_animal`.
- PLAN.md §3: nova secção **Locais** com `Place`.

---

## 3. Contratos partilhados (`packages/shared`)

- `enums.ts`: `PLACE_KINDS = ['VET','SHELTER','KENNEL']`, `PLACE_SOURCES = ['OSM','ORG']`.
- `api/places.ts` (novo):
  - `PLACES_RADIUS_KM = { min: 1, max: 50, default: 25 }`, `PLACES_LIMIT = { default: 5, max: 20 }`,
    `PLACES_GUIDANCE_RADIUS_KM = 50` (R6), `OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright'`.
  - `ORG_KIND_TO_PLACE_KIND` (R3) e `ORG_KINDS_HIDING_OSM` / `orgHidesOsmPlace(orgKind, osmKind)` (R4, decisão 134).
  - `nearbyPlacesQuerySchema` — `lat` [-90, 90], `lng` [-180, 180], `radiusKm` inteiro, `kind?`, `cursor?`, `limit`.
  - `placeOrgRefSchema = orgRefSchema.extend({ id: z.uuid(), logo: photoSchema.nullable(), verified: z.literal(true) })`.
  - `nearbyPlaceSchema` — `id` (do `Place` ou da `Organization`), `source`, `kind` (`PlaceKind` mapeado), `name`,
    `addressText` (nulo só em `OSM`), `location {lat,lng}`, `phone` (nulo só em `OSM`), `website`, `openingHours`,
    `distanceKm`, `org: placeOrgRefSchema.nullable()` (não nulo **só** em `ORG`; `superRefine` garante-o). Sem
    `osmId`/`osmType` (detalhe de importação), sem `userId`, `nif`, email da conta ou estado da organização.
  - `nearbyPlacePageSchema = cursorPageSchema(nearbyPlaceSchema)`.
- Sem códigos de erro novos: validação → 422 `VALIDATION_ERROR`; cursor → 400 `INVALID_CURSOR`; limite → 429.

---

## 4. Endpoints (prefixo `/v1`; módulo Nest `places`; controller fino)

| Método e caminho                                        | Auth                                                | Pedido → resposta           | Erros                                                                                                                                             |
| ------------------------------------------------------- | --------------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /places/nearby?lat&lng&radiusKm&kind&cursor&limit` | `@Public` (+ utilizador opcional), `PlacesThrottle` | → `NearbyPlacePageDto` (R2) | 422 (`lat`/`lng` em falta ou fora do intervalo, `radiusKm` não inteiro ou fora de 1–50, `limit` > 20, `kind` inválido), 400 `INVALID_CURSOR`, 429 |

Implementação:

- `places/places.geo.repository.ts`:
  - `nearby({ point, radiusKm, kind, hiddenUserIds, cursor, take })` — **um** `$queryRaw`:

    ```sql
    WITH q AS (SELECT <ponto> AS geog),
    orgs AS (                       -- só publicOrgSql('o'): nenhum outro critério de visibilidade
      SELECT o.id, <CASE o.kind … gerado de ORG_KIND_TO_PLACE_KIND> AS kind, o.location
      FROM "Organization" o
      WHERE <publicOrgSql('o')> AND o.location IS NOT NULL
        AND o."userId"::text <> ALL(<hiddenUserIds>::text[])
        AND <dentro do raio> AND <filtro kind no tipo mapeado>   -- 134
    ),
    hits AS (
      SELECT 'ORG'::text AS source, orgs.id, orgs.kind, orgs.location FROM orgs
      UNION ALL
      SELECT 'OSM', p.id, p.kind::text, p.location FROM "Place" p
      WHERE NOT EXISTS (SELECT 1 FROM orgs WHERE <orgs.kind representa p.kind> AND ST_DWithin(orgs.location, p.location, 100))
    ),
    d AS (
      SELECT source, id, kind, ST_Distance(location, q.geog) AS "distanceM",
             ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
      FROM hits, q
      WHERE ST_DWithin(location, q.geog, <radiusKm*1000>) <AND kind = $kind>
    )
    SELECT * FROM d WHERE TRUE <AND ("distanceM", source, id) > ($d, $s, $id)>
    ORDER BY "distanceM" ASC, source ASC, id ASC
    LIMIT <take>
    ```

    Tudo parametrizado (`Prisma.sql`); `Prisma.raw` só para o alias constante de `publicOrgSql` e para o `CASE`
    gerado de constantes.

  - `upsertOsm(tx, rows, importedAt)` — `INSERT … ON CONFLICT ("osmType","osmId") DO UPDATE` em lotes de 500;
    `deleteMissing(tx, keep: {osmType, osmId}[])` — só `osmId > 0` (R8); usados pelo script e pelo seed.
- `places/places.service.ts`: decodifica o cursor, pede `limit + 1`, carrega as linhas `Place` da página
  (`findMany` por id) e as organizações por `OrganizationsService.publicSummariesByIds(ids)` (novo, exportado pelo
  `OrganizationsModule`; usa `orgInclude` + o mapper de sempre, para logótipo, telefone e morada saírem iguais ao
  perfil), mantém a ordem do SQL e devolve `nextCursor` só se houve `limit + 1` linhas.
- `places/places.controller.ts` (`@ApiTags('places')`, `@Public()`, `@OptionalUser()`), `places/dto/places.dto.ts`
  (`NearbyPlacesQueryDto` próprio — não estende `NearbyFeedQueryDto`, porque o raio e o `limit` por omissão são
  outros — e `NearbyPlaceDto`/`NearbyPlacePageDto` explícitos), `places/place-cursor.ts`, `places/places.module.ts`
  (importa `OrganizationsModule` e `BlocksModule`).
- PLAN.md §6: nova linha **Locais** com `GET /places/nearby`; em **Web**, o route handler `/api/places/nearby`.

---

## 5. Rate limits (`common/throttle.ts`; `config/env.ts`; `.env.example`; `test/e2e-env.ts` a `100000`)

- `PlacesThrottle()` = `perMinute('THROTTLE_PLACES_LIMIT', 30)` — por utilizador com sessão, por IP sem sessão (o
  `AppThrottlerGuard` já decide); com a web à frente, por visitante (cabeçalhos do proxy). Uma visita a `/a/[slug]`
  gasta um pedido; a app guarda a resposta 10 min.

---

## 6. Importação OSM (`apps/api/src/places/import/`)

Ficheiros:

- `osm-parser.ts` (**puro**, sem I/O): `parseOverpass(json): { rows: ParsedPlace[]; skipped: Record<Reason, number> }`
  - `element.type` → `OsmElementType`; ponto = `lat/lon` (nó) ou `center` (via/relação); sem ponto → `skipped.noPoint`.
  - `tags.name` (trim, ≤ 120) obrigatório → senão `skipped.unnamed`.
  - Tipo: `amenity=veterinary` → `VET`; `amenity=animal_shelter` → `KENNEL` pela regra R9 (também `CROA` e
    "Centro de Recolha Animal"), senão `SHELTER`. Um abrigo cujo `animal_shelter=*` só lista animais que não são de
    companhia (`wildlife`, `bird`, `horse`, …) sai com `skipped.notPets` (PLAN §8, decisão 133).
  - Uma resposta com erro no `remark` é recusada no próprio `parseOverpass` (rede e `--file`).
  - `formatAddress(tags)`: `addr:full` se existir; senão `"<addr:street>, <addr:housenumber>, <addr:postcode>
<addr:city|addr:place|addr:suburb>"` sem partes vazias (≤ 200); nulo se não houver rua nem localidade.
  - Telefone: primeiro valor de `phone` ou `contact:phone` (separados por `;`), sem espaços, aceite se casar
    `^\+?[0-9]{9,15}$`; 9 dígitos começados por 2 ou 9 ganham `+351`. Senão nulo.
  - Site: `website` ou `contact:website`, só `isHttpUrl` e ≤ 200. `opening_hours` tal como vem (≤ 500).
  - Duplicados `(type, id)` na mesma resposta ficam uma vez; `EXCLUDED_OSM_ELEMENTS` (R8) saem com `skipped.excluded`.
- `overpass.ts`: a consulta e o `fetch`.

  ```
  [out:json][timeout:180];
  area["ISO3166-1"="PT"][admin_level=2]->.pt;
  ( nwr["amenity"="veterinary"](area.pt); nwr["amenity"="animal_shelter"](area.pt); );
  out center tags;
  ```

  `POST` `application/x-www-form-urlencoded` (`data=…`) para `OVERPASS_URL` (por omissão
  `https://overpass-api.de/api/interpreter`), `User-Agent: Patudos-places-import/1.0
(+https://github.com/RafaelFerraz2002/patudos)`, `AbortSignal.timeout(240_000)`; uma nova tentativa depois de 60 s
  em 429/504, depois desiste com erro claro.

- `import-plan.ts` (**puro**): `planImport(existingCount, parsed, { allowShrink })` → `{ ok, reason? }` (R8, limiar 70 %)
  e o resumo por tipo e por região (continente / Madeira / Açores por caixa de coordenadas) para o relatório.
- `import-osm-places.ts` (entrada): lê `DATABASE_URL` do ambiente (`process.loadEnvFile('.env')` em `try/catch`
  quando corre localmente), cria um `PrismaClient` com `PrismaPg` (sem Nest), descarrega, faz o parse, imprime o
  resumo (`parsed`, `skipped` por motivo, por tipo, por região; **aviso** se Açores ou Madeira ficarem a 0) e, sem
  `--dry-run`, escreve numa transação (`upsertOsm` + `deleteMissing`). Flags: `--dry-run`, `--allow-shrink`,
  `--file <overpass.json>` (usa uma resposta guardada em vez da rede, útil para repetir sem carregar a Overpass).
  Código de saída ≠ 0 em qualquer falha.
- `package.json` da API: `"places:import": "nest build && node dist/places/import/import-osm-places.js"`.
- `docs/operacoes.md`: nova secção **10. Locais OSM (importação manual)** — quando correr (antes do lançamento e,
  depois, de poucos em poucos meses), local e produção (`docker compose exec api node
apps/api/dist/places/import/import-osm-places.js --dry-run` primeiro), o que o resumo deve mostrar (ordem de
  grandeza: milhares de veterinários, centenas de abrigos), `--allow-shrink`, pedidos de remoção
  (`EXCLUDED_OSM_ELEMENTS`), política de uso da Overpass (uma consulta, fora de horas), e a licença ODbL (a
  atribuição na UI é obrigatória, G3). CLAUDE.md: linha na tabela de comandos.

---

## 7. Web (`apps/web`; o browser nunca fala com a API; textos só da web em `src/lib/copy.ts`)

- `src/lib/places.ts`: `getNearbyPlaces(point, ip)` → `apiGet('/v1/places/nearby?lat&lng&radiusKm=50&limit=5',
nearbyPlacePageSchema, { ip })`; devolve `null` em qualquer erro (registado com `console.warn`, sem coordenadas),
  R11. `roundPlaceCoord(n)` (3 casas, `@patudos/shared`, decisão 138), `directionsHref(point)`
  (`https://www.google.com/maps/dir/?api=1&destination=lat,lng`, o mesmo do `/o` — decisão 136), `formatDistanceKm(km)` (`Intl.NumberFormat('pt-PT')`, "1,2 km").
- `src/app/api/places/nearby/route.ts` — `POST` com `{ lat, lng }` (zod, `latLngSchema`) → 422 como os outros
  formulários; arredonda (R11) e chama a API com `proxyHeaders(visitorIp(request.headers))`; devolve a página
  validada; 429/422 da API passam tal como vêm; `Cache-Control: no-store`. Sem honeypot (é uma leitura).
- `src/components/FoundGuidance.tsx` (client): props `initial?: NearbyPlacePage | null`, `point?: MapPoint | null`
  (quando muda, pede a lista), `origin` (`lastSeen` | `sent`: o título da lista diz de onde são as distâncias; depois
  do botão passa a "Mais perto de ti" — decisão 137), `showLocateButton`. Estados: inicial (título + porquê + botão
  "Ver veterinários perto de mim"), a localizar, a carregar, lista, vazio (R14), erro de localização ("Não conseguimos saber onde estás.
  Verifica a permissão de localização do browser."), erro da API ("Não foi possível carregar os locais." +
  "Tentar outra vez"). Cada item: nome (+ `VerifiedBadge` e ligação a `/o/<slug>` em `ORG`), tipo, distância,
  morada, horário (uma linha, se houver; o `opening_hours` do OSM em palavras pt-PT ou escondido — decisão 135), o
  número de telefone escrito e "Ligar" (`tel:`) se há telefone, "Direções" (`target="_blank"`,
  `rel="noopener noreferrer"`). Por cima da lista, "Liga antes de ires…" (135). Lista em `<ol>` (a ordem importa); região com `aria-live="polite"`. Atribuição (R13)
  por baixo. Botões ≥ 44 px, contraste com os tokens de `globals.css`.
- `/a/[slug]` (`page.tsx`): só com `active`; secção "Se não conseguires falar com o dono" (`copy.alert.guidanceTitle`)
  depois do bloco "Ajuda" **e de "Partilhar"** (decisão 137), com `getNearbyPlaces(alert.lastSeenLocation, ip)` no
  servidor e `<FoundGuidance initial={…} origin="lastSeen" showLocateButton />` (o botão refaz a lista com a posição do visitante).
- `/q/[token]` (`page.tsx`): novo client component `QrFinder` que envolve `QrFoundForm` e `FoundGuidance`
  (`showLocateButton`, sem `initial`). `HaveItForm` ganha `onSent?(location: MapPoint | null)`, chamado no
  `onSuccess` **antes** de limpar o local; com um local enviado, `FoundGuidance` recebe-o em `point` e carrega
  sozinho. A secção fica a seguir ao formulário, com o título "Se não conseguires falar com o dono"
  (`copy.qr.guidanceTitle`).
- Sem mudanças nos metadados nem nas imagens OG.

---

## 8. Mobile (`apps/mobile`; TanStack Query; `MIN_TOUCH`; `accessibilityLabel`; textos do i18n)

- `src/api/places.ts` (cliente via `apiFetch`) e `src/features/places/queries.ts`: `useNearbyPlaces(point, enabled)`
  — `GET /places/nearby?radiusKm=50&limit=5`, chave `['places','nearby', lat.toFixed(3), lng.toFixed(3)]`,
  `staleTime` 10 min; o cartão passa `enabled = useIsOnline()` (NetInfo, `src/offline/use-online.ts` — o
  `onlineManager` do TanStack não está ligado no React Native, decisão 139).
- `src/features/places/FoundGuidanceCard.tsx` (`testID="found-guidance"`): título (`accessibilityRole="header"`),
  porquê (variante por `custody`, R14), e o corpo por estado — a carregar (`ActivityIndicator` com
  `accessibilityLabel`, padrão do `ImmediateMatches`), sem rede e sem dados (`places.guidance.offline`), erro
  (texto + "Tentar outra vez"), vazio (`testID="found-guidance-empty"`, R14), lista (`testID="found-guidance-list"`).
  Linha: nome (`UserName` não serve — não é um `PublicUser`; usar `VerifiedBadge variant="compact"` ao lado do nome
  em `ORG`), tipo, distância ("1,2 km", `Intl.NumberFormat(i18n.language)`), morada, horário (até 3 linhas, o OSM em
  palavras do idioma — decisão 135); "Liga antes de ires…" por cima; só os 3 primeiros e "Ver mais locais (N)"
  (decisão 140); botões
  "Ligar" (`tel:`, só com telefone) e "Direções" (`openDirections` de `features/organizations/links.ts`); em `ORG`
  a linha toda abre `/organizations/[slug]`. Atribuição (R13) como ligação de texto com `MIN_TOUCH` de altura.
  Cores só dos tokens de `src/theme` (`verified` no selo).
- `app/found/[id]/index.tsx`: o cartão segundo R10.
- `src/features/found/FoundForm.tsx`: no ramo `queued`, entre o `Notice` e o botão "Voltar", o cartão com
  `pin.pin` e `values.custody` (o pino é obrigatório no formulário, por isso existe sempre).
- Sem pedidos de localização novos: a app usa sempre um ponto que já tem.

---

## 9. i18n (`packages/shared/src/i18n/{pt-PT,en}/places.ts`, novo domínio; paridade testada)

`places.kind.{VET,SHELTER,KENNEL}` ("Veterinário", "Abrigo", "Canil municipal") ·
`places.guidance.title` ("Leva-o a um veterinário para ler o microchip" / "Take it to a vet to read the
microchip") · `places.guidance.{why,whySeenOnStreet,callFirst,listTitle,listTitleLastSeen,listTitleNearYou,
listTitleSentPoint,showMore,loading,offline,error,retry,empty,findNearMe,locating,locationDenied,call,callA11y,
directions,directionsA11y,openOrgHint,distance}` · `places.hours.{days.{Mo…Su,PH},open24h,allDay,closed}` ·
`places.attribution` ("© contribuidores do OpenStreetMap" / "© OpenStreetMap contributors"). Os rótulos de
acessibilidade levam o nome do local ("Ligar para {{name}}", "Direções para {{name}}"). Web: `copy.ts` →
`alert.guidanceTitle` e `qr.guidanceTitle` ("Se não conseguires falar com o dono").

---

## 10. Seed (`apps/api/prisma/data/seed-places.ts`; nomes **obviamente fictícios**, nunca dados OSM)

| osmId | Nome                                        | Tipo      | Local                                       |
| ----- | ------------------------------------------- | --------- | ------------------------------------------- |
| −1    | Clínica Veterinária Exemplo da Boavista     | `VET`     | Porto, "Avenida do Exemplo, 300"            |
| −2    | Hospital Veterinário Fictício do Bonfim     | `VET`     | Porto, "Rua Inventada, 12"                  |
| −3    | Abrigo Imaginário de Gaia                   | `SHELTER` | Vila Nova de Gaia, "Travessa do Exemplo, 5" |
| −4    | Clínica Veterinária Exemplo de Alvalade     | `VET`     | Lisboa, "Rua Fictícia, 40"                  |
| −5    | Centro de Recolha Oficial de Exemplo        | `KENNEL`  | Lisboa (Loures), sem telefone               |
| −6    | Consultório Veterinário Exemplo de Amarante | `VET`     | Amarante, "Rua do Exemplo, 8"               |
| −7    | Gatil Associativo Imaginário de Amarante    | `SHELTER` | Amarante, sem morada nem telefone           |

- Telefones `+351 200 000 1XX`, sites `https://example.org/...`, horário em texto (`Mo-Fr 09:00-19:00`). Todos a
  mais de 100 m das organizações do seed (para não serem omitidos por R4). `seedPlaces()` usa
  `PlacesGeoRepository.upsertOsm`, idempotente. Linha no `CLAUDE.md` (contas de seed).

---

## 11. Testes (test-first)

**Unitários (Vitest, API)**: `osm-parser.spec.ts` sobre `src/places/import/__fixtures__/overpass-sample.json`
(escrita à mão com nomes inventados: nó veterinário, via com `center`, relação abrigo, "Canil Municipal de …" →
`KENNEL`, `operator:type=government` → `KENNEL`, sem nome, sem ponto, duplicado, excluído, `addr:full`, morada
parcial, telefone com dois números e com 9 dígitos, site `ftp:`); `import-plan.spec.ts` (limiar de encolhimento,
`--allow-shrink`, regiões); `place-cursor.spec.ts` (ida e volta, precisão, `source` inválido, malformado → 400);
`PlacesThrottle` lido do ambiente.
**Unitários (shared)**: `ORG_KIND_TO_PLACE_KIND` cobre `ORGANIZATION_KINDS`; `orgHidesOsmPlace`; `nearbyPlaceSchema`
(`org` obrigatório só em `ORG`).

**API e2e** — `test/places.e2e-spec.ts` (fixtures inseridas pelo `PlacesGeoRepository` numa zona sem outros testes,
ex. Bragança, raio pequeno):

1. Anónimo → 200; junta `OSM` e `ORG` por distância; `distanceKm` com uma casa; item `ORG` com `org` (slug, nome,
   logótipo, `verified: true`) e item `OSM` com `org = null`.
2. Desempate: local `VET` no mesmo ponto de uma associação verificada → os dois aparecem, `ORG` primeiro.
3. Duplicados (R4): `VET` OSM a 50 m de uma organização `VET` verificada → omitido; a 150 m → presente; a 50 m de
   uma organização `PENDING` → presente; `KENNEL` OSM a 50 m de uma associação → presente; `SHELTER` OSM a 50 m de
   um canil municipal → omitido; com `kind=SHELTER` o canil municipal já não o esconde; o gémeo fora do raio também não.
4. Cursor: `limit=2` até ao fim sem repetições nem buracos; cursor malformado → 400 `INVALID_CURSOR`.
5. Visibilidade: organizações `PENDING`, `REJECTED` e `VERIFIED` com utilizador suspenso ficam de fora; bloqueio
   (qualquer sentido) → fora para quem tem sessão e visível para anónimos.
6. `kind=SHELTER` inclui associações e abrigos OSM, não canis; `kind=KENNEL` inclui `MUNICIPAL_KENNEL`.
7. Raio: um local a 30 km sai por omissão (25) e entra com `radiusKm=50`.
8. 422: `lat=91`, sem `lng`, `radiusKm=51`, `radiusKm=1.5`, `limit=21`, `kind=ZOO`.
9. Limite: app própria com `THROTTLE_PLACES_LIMIT` baixo (padrão de `public-rate-limit.e2e-spec.ts`) → 429 por IP;
   com o segredo do proxy, dois `X-Forwarded-For` diferentes contam em separado.

**Privacidade** — `test/privacy.e2e-spec.ts`: `userId`, `nif`, email da conta e `verificationStatus` nunca aparecem
em `/places/nearby`. **Contrato** — `test/contract.e2e-spec.ts`: `nearbyPlacePageSchema`.

**Web (Vitest)**: route handler (corpo inválido → 422; encaminha coordenadas arredondadas e os cabeçalhos do proxy;
429 da API passa), `getNearbyPlaces` (erro → `null`), `placeHours`, `formatDistanceKm`, `directionsHref`, e
`HaveItForm` chama `onSent` com o local enviado (antes de o limpar).
**Playwright**: `e2e/alert-page.spec.ts` — o alerta ativo do Porto do seed mostra "Se não conseguires falar com o dono", o título,
pelo menos um local, uma ligação `/o/associacao-patas-de-exemplo` com "Verificado" e a atribuição com `href` para
`/copyright`; um alerta ENCONTRADO não tem a secção. `e2e/qr.spec.ts` — com `geolocation` simulada no Porto e a
permissão dada, "Ver veterinários perto de mim" mostra a lista; sem permissão mostra o erro de localização.

**Mobile (Jest/RNTL)**: `FoundGuidanceCard` (a carregar, lista com `ORG` + `OSM`, só `ORG` sem atribuição, vazio,
erro + tentar outra vez, em pausa sem rede, variante `SEEN_ON_STREET`, "Ligar" escondido sem telefone, rótulos de
acessibilidade com o nome, toque num `ORG` abre o perfil), `useNearbyPlaces` (chave arredondada), `FoundForm` em
fila mostra o cartão, detalhe do encontrado (cartão só para o dono, `OPEN`, sem `heldAt`; posição com `fresh`).
**Maestro**: `found-report.yaml` (R15) — depois do `found-status-badge`, `scroll-to-id` até `found-guidance`,
`assertVisible` do título e `found-guidance-list` **ou** `found-guidance-empty` (mesmo padrão das correspondências).

---

## 12. Documentação a atualizar no fim de cada fatia

- PLAN.md §3 (secção **Locais**: `Place`), §6 (`GET /places/nearby`; web `/api/places/nearby` e as secções novas de
  `/a` e `/q`), §7 Fase 5 — nova entrada "Orientação para quem encontra (veterinário/microchip)" com as três
  fatias, §8 (decisões 102–116 já escritas por esta especificação; acrescentar as que surgirem a partir de 117).
- `CLAUDE.md`:
  - Tabela de comandos: `pnpm --filter api places:import` — "importa veterinários/abrigos do OSM (manual; `--dry-run`
    primeiro; operacoes.md §10)".
  - API: "Locais (item 3): `places` — `Place` só guarda importações OSM (sem `source`); `GET /places/nearby`
    junta-lhes as organizações públicas num só `$queryRaw` (`places.geo.repository.ts`, `publicOrgSql`), por
    `(distância, source, id)` com `place-cursor.ts`; organizações nunca são copiadas para `Place`. Importação em
    `places/import/` (parser puro), nunca em runtime nem no seed. `PlacesThrottle()`."
  - Mobile: "Orientação `FoundGuidanceCard` (`features/places`) no detalhe do encontrado do dono e no envio em fila;
    atribuição OSM sempre que há itens `OSM`."
  - Web: "`FoundGuidance` em `/a` (servidor, ponto público do alerta) e `/q` (`QrFinder`); coordenadas do visitante
    só por `POST /api/places/nearby`, arredondadas, nunca guardadas."
  - Contas de seed: mencionar os locais fictícios (`osmId` negativo).
- `docs/operacoes.md` §10 (§6 desta especificação); `apps/api/.env.example` (`THROTTLE_PLACES_LIMIT`, `OVERPASS_URL`).

---

## 13. Ordem de implementação

### Fatia A — API (+ shared, seed, script)

1. Shared: enums, `api/places.ts`, mapa de tipos, i18n `places` (todas as chaves das três fatias, para a paridade
   passar já). Commit `feat(shared): place contracts and guidance copy`.
2. Schema + migração (rever SQL, GiST) + `pnpm db:deploy`. Commit `feat(api): place schema`.
3. Módulo `places`: `place-cursor.ts`, `places.geo.repository.ts`, serviço, controller, DTOs, `PlacesThrottle`,
   `OrganizationsService.publicSummariesByIds`. e2e 1–9, privacidade, contrato.
   Commit `feat(api): nearby places merged with verified organizations`.
4. Importação: parser + plano + Overpass + entrada + `places:import`; unitários; uma execução `--dry-run` real
   (anotar no relatório os totais por tipo e região) — **não** escrever na BD de dev com dados reais se isso tornar
   o Playwright/Maestro não determinísticos; preferir `--dry-run`. Commit `feat(api): manual OpenStreetMap places import`.
5. Seed + `operacoes.md` §10 + `CLAUDE.md`/PLAN.md. Commit `feat(api): seed fictional places`.
   Verde: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`; reconstruir `api` no compose,
   `pnpm db:deploy` + `pnpm seed`.

### Fatia B — Web

6. `lib/places.ts`, route handler, `FoundGuidance`, `onSent` no `HaveItForm`, `QrFinder`, secções em `/a` e `/q`;
   Vitest e Playwright. Commit `feat(web): found-animal guidance on alert and collar pages`.
   Verde: `pnpm --filter web test`, Playwright contra os contentores reconstruídos.

### Fatia C — Mobile

7. Cliente + hook + `FoundGuidanceCard` + detalhe do encontrado + ramo em fila do `FoundForm`; Jest.
   Commit `feat(mobile): found-animal guidance card`.
8. `found-report.yaml` + Maestro no emulador (capturas do cartão no relatório). Commit `test(mobile): assert the
guidance after a found report`. Verde: `pnpm --filter mobile test`, `typecheck`, Maestro 5/5; PLAN.md §7 marcado.
