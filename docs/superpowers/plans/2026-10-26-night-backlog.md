# Night backlog — 2026-10-26

Driven by `/loop`. Each firing: read this file, take the **first unchecked item**, finish it completely (or mark it
blocked), tick it here, commit, and end the turn. Never redo a ticked item. Owner is asleep: no questions — decide,
record the decision in PLAN.md §8, and list it in `MORNING.md`.

## How to resume in a fresh session (written 2026-10-30, after item 2)

The macOS 26.7.2 update (2026-10-29) wiped Homebrew, the Command Line Tools, Docker Desktop and Java; most are back, some still need workarounds:

- **Docker CLI is not on PATH**: prefix shells with `export PATH="/Applications/Docker.app/Contents/Resources/bin:$PATH"` (or enable the CLI links in Docker Desktop → Settings → Advanced). The dev DB was recreated from the seed.
- **Java for Maestro**: `export JAVA_HOME="$HOME/.gradle/jdks/eclipse_adoptium-17-aarch64-os_x.2/jdk-17.0.14+7/Contents/Home"; export PATH="$JAVA_HOME/bin:$PATH"` (until a JDK 17 is installed).
- **gh** is at `~/.local/bin/gh` (official release, checksum verified), logged in as RafaelFerraz2002. **gitleaks** is missing (the pre-commit skips the secret scan) until `brew install gitleaks`.
- **LAN IP changes**: never edit the `.env` files; start the stack and Metro with env overrides, e.g. `S3_PUBLIC_ENDPOINT=http://localhost:9000 WEB_BASE_URL=http://localhost:3001 NEXT_PUBLIC_SITE_URL=http://localhost:3001 docker compose up -d --build api web` (localhost works for the web and Playwright; use the Mac IP from `ipconfig getifaddr en0` when testing on a phone) and `EXPO_PUBLIC_API_URL=http://<ip>:3000 pnpm --filter mobile dev`.
- **Emulator**: `emulator -avd Pixel_9_Pro_XL_2 -gpu host` (without `-gpu host` it falls back to software rendering under memory pressure and Maestro taps get lost), then `adb reverse tcp:8081 tcp:8081`.
- **Keep the Mac awake**: `caffeinate -ims &`. An idle sleep in the middle of an e2e run shows up as one test hanging ~15 min, then a cascade of 401s.
- **node_modules**: if a binary is "not found" (prisma, vitest), the update deleted package files: `rm -rf node_modules apps/*/node_modules packages/*/node_modules && pnpm install --frozen-lockfile`, then `pnpm --filter api prisma:generate`.
- **Merging**: the owner approved merging PRs once CI is fully green (2026-10-30). Never force-push (the auto-mode classifier blocks it; merge `main` into the branch instead) and do not delete remote branches.
- **Stacked branches**: after a squash merge, merging `main` into the next branch can silently re-add lines the newer branch had deleted (`-X ours` does not catch it). Always re-run typecheck and tests, and diff against the branch's pre-merge tip.
- The web Playwright suite only runs locally after rebuilding the dev api/web containers: `cd apps/web && PLAYWRIGHT_BASE_URL=http://localhost:3001 PLAYWRIGHT_API_URL=http://localhost:3000 pnpm exec playwright test`.

## Ground rules

- Owner authorized: branches, commits, pushes, PRs, and **squash-merging to `main`** once CI is green and the
  review gate (below) has no BLOCKER. Subagents and workflows are authorized (keep each workflow under 10 agents).
- Never: `pnpm db:reset`, force-push, rewrite `main` history, touch `.env`/secrets/`google-services.json`, publish
  anything outside GitHub (stores, social, email), add paid services, or **delete an existing feature** (reviewers
  may propose deletions; they go to `MORNING.md` as owner decisions).
- Follow CLAUDE.md conventions (i18n pt-PT + en, `AppError`, cursor pagination, explicit DTOs, `assertOwner`, e2e
  for foreign access, `StateView`, `MIN_TOUCH`, Conventional Commits). Docs in Portuguese, code in English.
- One feature = one branch `feat/<slug>` off fresh `main` = one PR. Each PR updates PLAN.md (Fase 5 checklist + §8
  decisions) and CLAUDE.md if conventions change.
- Definition of done per PR: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`, `pnpm --filter web test`
  green locally; relevant Maestro flows pass on the emulator; CI green on GitHub.
- If the same failure survives 3 fix attempts: stop that item, mark it `[!] blocked: <reason>`, move on.
- Running log of everything (merged PRs, decisions, open questions, reviewer verdicts) in
  `docs/reviews/2026-10-26/MORNING.md`, updated at the end of every item.

## Review gate (run on every feature PR before merging)

Four reviewer subagents in parallel, each given the PR diff + relevant files, each writing findings as
`BLOCKER | SHOULD | NIT` with file:line and a concrete failure scenario:

1. **Product** — does this help reunite animals or keep people installed? Anything confusing, missing or worth cutting?
2. **Code quality** — conventions above, tests that actually test, duplication, security (authz, PII leaks in DTOs, RGPD export/delete coverage).
3. **Design** — screenshots from the emulator (Maestro `takeScreenshot` / `adb exec-out screencap -p`) and web (Playwright); consistency with `src/theme`, contrast AA, touch targets, empty/loading/error states, pt-PT copy.
4. **Logic** — business rules and flows: state transitions, edge cases (blocked users, deleted accounts, resolved alerts, offline replay, time zones), does the behaviour make sense to a real owner/finder.

Fix every BLOCKER (re-run that reviewer to confirm), fix SHOULDs that are cheap, put the rest in `MORNING.md`.

## Items

- [x] **0. Setup** — `docker compose up -d --build` (check ports 3000/3001/5432/9000 are free; another stack, Firefly III, also runs on this Mac — don't touch it), `pnpm db:deploy`, `pnpm seed`; start the emulator `Pixel_9_Pro_XL_2` and Metro (`pnpm --filter mobile dev`, never `CI=1`) in the background; confirm the 5 Maestro flows pass. Create `docs/reviews/2026-10-26/MORNING.md`.
- [x] **1. Full-app audit** — the 4 reviewers above, but over the whole app (not a diff): read PLAN.md, CLAUDE.md, the code, and screenshots of every mobile screen and web page. Product reviewer may web-search competitors (e.g. Petco Love Lost, PawBoost, Portuguese Facebook lost-pet groups) and must be harsh — "it's fine" is not a finding. Output one file each: `docs/reviews/2026-10-26/{product,code,design,logic}.md`. Then triage: a PR `fix: audit findings` with the safe, contained fixes (bugs, a11y, copy, tests); feature cuts, big redesigns and product pivots go to `MORNING.md` as owner decisions.
- [x] **2. Organization accounts (shelters, associations, vets, municipal kennels)** — `User.accountType` (PERSONAL|ORGANIZATION) + `Organization` profile (kind, name, public address/location, phone, website, opening hours text); an org requests verification, ADMIN approves/rejects in the admin screen; verified badge on the org's posts and found reports; public org page on the web `/o/[slug]`; orgs appear on the map as a separate layer. An org's location is public (it is a business) — personal users' rules unchanged.
- [x] **3. Found-animal guidance** — after "Encontrei um animal" (and on `/q/[token]` and `/a/[slug]` web pages) show "Leva-o a um veterinário para ler o microchip (SIAC)" with the nearest verified orgs + places. `Place` table (VET|SHELTER|KENNEL, name, location, address, source OSM|ORG) with a one-off import script from OpenStreetMap Overpass for Portugal (`amenity=veterinary`, `amenity=animal_shelter`; ODbL attribution in the UI), run manually — not at runtime. Endpoint `GET /places/nearby`.
- [x] **4. Health booklet** — per animal, owner-only: vaccines, deworming (internal/external), vet visits, medication, weight; next-due date per entry; daily `@nestjs/schedule` job sends a reminder push (respect notification prefs, one push per animal per day max). Included in `GET /me/export`, deleted with the animal/account. Mobile: "Saúde" tab on the animal screen, add/edit entry, upcoming list. Never visible to anyone else.
- [ ] **5. Launch pack** — web pages `/privacidade` and `/termos` (pt-PT, RGPD: data collected, purposes, legal bases, retention, rights, contact; marked at the top "rascunho — rever com jurista"), linked from the app (register screen + profile) and the web footer; `docs/lancamento.md` with Play Store listing text (pt-PT + en), the Data Safety form answers derived from the actual code, screenshot list, and the closed-testing checklist. Admin stats endpoint + screen: alerts created, sightings per alert, % found, median time to FOUND, active alert zones — counts only, no third-party analytics.
- [ ] **6. Google Sign-In** — API `POST /auth/google` verifying the ID token (google-auth-library, audience from env), linking via `AuthIdentity` (existing email → link only if Google says the email is verified); disabled cleanly when `GOOGLE_OAUTH_*` env is unset (button hidden). Mobile button with the official Google sign-in library via `expo install`. Owner will add client IDs later — unit/e2e tests with a mocked verifier. If it adds a native module, rebuild the dev client on the emulator and note in `MORNING.md` that the S24 build must be rebuilt too.
- [ ] **7. Wrap-up** — re-run the 4 reviewers over the whole app once more (short, only new findings), update PLAN.md (Fase 5 ✅ items), CLAUDE.md, and finish `MORNING.md`: what merged (PR links), every decision taken, owner questions, what's blocked, and what to test on the S24. Then stop the loop.
