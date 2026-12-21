# AGENTS.md — 1vest Demo

The working contract of this repository, loaded in every agent session (`CLAUDE.md` imports
it). It holds rules and reflexes only, and each rule names the check that enforces it; a rule
no check enforces says so. Rules proper to one part of the code live in `.claude/rules/`,
loaded when a matching file is read. Stories live in `docs/plans/`, decisions in `docs/adr/`,
measured traps in `docs/pitfalls/`. Sizes are capped by `scripts/agent-memory-check.mjs`.

## 0. Current state

Replaced, never extended (25 lines at most).

- Phase: the demo is finished and in stand-by (16 December 2026); deferred tooling #1343-#1346.
- Vercel ("1vest Demo", `cdg1`): `core` builds, migrates and seeds against Supabase; the
  portals sign in through `core`; the domain API under `/v1/{audience}` has one write path.
- Schemas `app` and Payload's `cms`, with their migrations and tests; the seed and its reset.
- Sign-in by e-mail codes or demo profiles, server sessions, rights per request (isolation
  matrix), #160's guards on outside e-mail, the upload cap and masking.
- The kit `packages/ui` (D0 (v98) copied and hashed, D1 to D3's components, a gallery).

## 1. The product

A demonstration platform for subscribing to private-market funds, on a fictitious fund
manager, its fictitious funds and fictitious clients (a created account's e-mail address
excepted). Three audiences on one shared core: investors (retail, and LP teams
in an institutional mode that appears from their rights), wealth advisers and their firms, and
the fund manager's staff (sales, middle office, compliance, administrators). An adviser starts
a subscription, the client completes and signs, the back office checks and approves, a
simulated payment is matched, centralisation issues the units, and every party sees the status
it owns. Surfaces: `core` (API and the builders' CMS), `investor`, `partner`, `backoffice`, and
a mobile shell. Nothing is sold; no real order, payment or KYC decision, and no e-mail to a real
person but a created account's (rule 9). Out of scope: life insurance, joint holders, minors,
US persons, real payments, a qualified e-signature (foundations, section 15).

## 2. Where authority lives

- `docs/prd/`: what the product must do. Its principles and its frozen decisions are binding:
  if an implementation pushes against one, stop and ask (section 6, "Decisions").
- `docs/adr/`: technical decisions, one per file, current text only. An accepted decision
  binds; a proposed one is context; an open one carries the rule by which it will be decided,
  and is never decided early.
- This file wins over a plan. A plan never changes a rule: it proposes the change here.
- `docs/brand/onevest-brand-guide.md`: tone, wording and regulatory rules of every text.
- Design: the "1vest" design system and the prototypes of passes D0 to D3, made as design
  canvases in the project. The prototype wins over the specification, the specification over
  the code. A screen with no prototype is not coded (closed list, section 6).

## 3. Stack

| Piece | Choice | ADR |
| --- | --- | --- |
| Runtime, packages | Node 22.23.5, pnpm 10.28.0, exact pins | `2026-11-25-dependencies.md` |
| Web | Next.js 16.4.6, React 19.3.1, TypeScript 6.0.3 | `2026-11-25-stack-and-hosting.md` |
| CMS | Payload 3.94.2 in `core`, schema `cms` | same |
| Domain data | Postgres 17 on Supabase `eu-west-3`, Drizzle in `core`, schema `app` | `2026-11-25-data-and-migrations.md` |
| Hosting | Vercel, one project per app, functions in `cdg1`, `main` deploys | `2026-11-25-stack-and-hosting.md` |
| Sign-in | e-mail code, server sessions, rights per request | `2026-11-25-auth-and-access.md` |
| E-mail | Resend (SMTP) to the demo mailbox, by the outbox; a created account's own at its address; a journey's kept | `2026-11-26-email-delivery.md`, `2026-12-07-guided-journeys.md` |
| Inference | AI SDK; assistant: Gemini 3.8 Flash (Vertex EU), else Mistral Large 4; dictation: Voxtral; reading: Mistral Small 4 | `2026-11-25-inference.md`, `2026-11-29-dictation.md`, `2026-11-30-paper-form-from-the-adviser.md` |
| Screening | OpenSanctions (production); SIRENE/RNE | `2026-12-06-live-screening.md`, `2026-12-06-company-register.md` |
| Fund videos | Vimeo's player | `2026-11-30-fund-facts.md` |
| Lint, tests | Biome 2.6.9, Vitest 5.0.1 with happy-dom 20.14.6, secretlint | `2026-11-25-security-day-one.md` |

Every store is in the EU (Paris) but the mailbox, Resend's and Brevo's logs, and a subscribed
calendar's feed, kept by its provider (`2026-12-02-calendar-feed.md`) ([V]). An upgrade of a
pinned framework is a tested change, its own pull request.

## 4. Structure

| Path | Role |
| --- | --- |
| `apps/core` | Holds the database credentials and Payload. Domain in `src/domain`, API under `/v1`, CMS admin under `/admin`, the CMS connector under `/mcp` and `/oauth` |
| `apps/investor`, `apps/partner`, `apps/backoffice` | Portals. Call `core` from their server with the caller's session; no database, no CMS |
| `packages/i18n` | Default texts in French and English, by key |
| `packages/ui` | The UI kit: design system D0 copied as published, its components as React, the gallery (`gallery/`) |
| `packages/portal` | The portals' client of `core` (from their server), sign-in routes, menus, shells, dictation |
| `mobile/` | Expo shell, outside the workspace (mobile track) |
| `agents/video-assistant` | The video assistant's LiveKit worker, outside the workspace (`2026-12-01-video-assistant.md`) |
| `tests/structure` | Tests of the repository itself |

A package is born from a second consumer, not before (not checked: review holds it).

## 5. Rules

1. **No text for the user is hard-coded.** Every text is a key, French by default, English
   beside it. Check: Biome `noJsxLiterals`, and `tests/structure/i18n.test.ts` (every key in
   both languages). Strings passed as props are not caught yet.
2. **Secrets live in the deployment platform**, never in the repository; a token is never
   printed. Check: secretlint in the fast level (providers' keys, by format or by variable;
   any JWT; Postgres URLs with a password), and `.claude/settings.json`, which denies an agent's
   file reads of `.env` files. Neither stops a shell command from printing a value.
3. **A check is never bypassed**: no `--no-verify`, no skipped test, no exemption added to
   make a push pass. Check: `scripts/hooks/no-verify.mjs`; CI is the authority.
4. **An exception to a rule carries an expiry date.** Past it, the test turns red. Without a
   date it does not exist. Check: `tests/accessibility/known.json` (31 days).
5. **Only `core` reaches the database and the CMS.** Check: `noRestrictedImports` in
   `biome.json` and `tests/structure/boundaries.test.ts`.
6. **Rights are enforced on the server, per request**, from membership and grant rows; the
   host name never decides a right (foundations, section 2). How sign-in and access functions
   are built is decided in `docs/adr/2026-11-25-auth-and-access.md`. Check:
   `apps/core/src/domain/access/isolation.db.test.ts` (full level),
   `apps/core/src/api/routes.test.ts` (the domain API's anonymous list),
   `apps/core/src/mcp/routes.test.ts` (the CMS connector's) and
   `apps/core/src/cms/anonymous.test.ts` (what Payload serves an anonymous caller).
7. **One write path:** every domain write goes through `core`'s services, which write the
   timeline row and the outbox row in the same transaction. Check:
   `tests/structure/write-path.test.ts` (only `src/domain` writes the tables) and
   `apps/core/src/api/scenario-sa.db.test.ts` (the same transaction, by `xmin`, on the steps
   of S-A), full level.
8. **Committed migrations only, never edited once merged;** the timeline is append-only.
   Check: `apps/core/src/domain/db/migrations.db.test.ts` (replay, drift, closed schemas,
   triggers), full level; the migration script refuses a database whose applied domain
   migrations differ from the committed files, so an edit is caught at the production build,
   not before. Payload's chain keeps no hash: an edit to it is held by review only.
9. **Invented people, funds and companies only.** No real person or firm as a client, but the
   address of an account created by sign-up, which alone gets e-mail outside the demo mailbox,
   under the day's cap, and is masked in the back office (`docs/adr/2026-11-29-demo-guards.md`);
   a visibly fictitious IBAN; no real manager, fund or portfolio company: a fund's documents are
   models `core` renders (`documents/fund-document.ts`), and its figures are the seed's data
   set, kept as seeded but the seed's coming events and a fund's video, marked « Exemple de
   démonstration » (foundations 14), a simulated institutional fund's NAVs and past, source
   `simulated` and marked on screen, BO-61/62's edits until BO-94's reset, a J5 run's typed NAV
   and a J8 run's distribution, marked. An e-mail never holds an amount, a holding or an attachment, nor a
   push an amount, a fund or document name (foundations 12).
   Check: `apps/core/src/domain/seed/seed.db.test.ts` for the seed's addresses, IBANs,
   events' mark, `apps/core/src/domain/reads/screens.db.test.ts` for a NAV's source,
   `apps/core/src/domain/payments/expected.test.ts` for an order's IBAN and its mandate's
   creditor, `apps/core/src/domain/demo/redemption.db.test.ts` for that NAV and
   `group.db.test.ts` beside it for J8's, the tests the guards ADR names for what leaves, the
   caps and the masking; the rest is held by review.
10. **The repository describes a demonstration platform, and nothing else:** no strategy or
    business document, no real manager, client or mandate. Not checked: review holds it.
11. **English in the repository** (code, contract, decisions, plans); French and English in the
    interface. Business terms keep their French label beside the code name. Not checked:
    review holds it.
12. **Exact versions, one per framework family.** Check: `tests/structure/dependencies.test.ts`.

## 6. Method

- **Verify before pushing.** `node scripts/verify.mjs` runs the fast level and names what it
  does not cover; the pre-push hook runs it. `node scripts/verify.mjs --full` runs before a
  pull request opens. CI runs the same command, in shards: it confirms, it does not discover.
  A red found in CI that the session could have seen is a defect of the session.
- **One task, one session; one branch per pull request** (`docs/agents/pull-request-size.md`:
  none under 150 hand-written lines, 200 to 1,500 the target, design pieces and fixes grouped,
  one migration queued at a time). A task of several pull requests keeps its session. Lots of
  a request are commits on one branch; the next may start from `main` while one is queued.
  Push a branch often: other sessions learn what you touch. Open the pull request when the
  work is finished; push to it only a grouped fix. Not checked: review holds it.
- **Other sessions are working here too.** `node scripts/overlap.mjs` lists the live branches
  that changed the files you changed; the pre-push hook prints it. Read their diff before you
  edit a shared file, or split the work. Do not add to a file every branch appends to: write
  a file of your own.
- **The care a change needs is computed**, not felt: `node scripts/risk-tier.mjs`. Tier 0
  (pages and images under `docs/`, README files) merges on green CI and one review. Tier 2
  is what binds the project (the checks, CI, this contract, instructions for agents, the
  product requirements) and authentication, tenancy, billing, migrations. The script names
  the files that call for a second review pass.
- **The session merges its own pull request by the merge queue** (merging ADR): findings
  fixed, `gh api -X PUT repos/ycoumesgau/1vest/pulls/N/ccr/auto_merge -f
  merge_method=squash`, then it watches until merged; dropped, it is fixed and queued again.
  Never update a branch to chase `main`, only on a conflict. Tier 2 adds a fresh second pass
  and "Tier 2" atop the body.
- **Measured traps** in `docs/pitfalls/`: assert membership as a boolean (Vitest);
  in happy-dom, blur an inert element and render again after a widening. Held by review.
- **Token economy** (`docs/agents/token-economy.md`): model and effort named at every launch,
  chosen by the reasoning, not the domain; effort down once only the merge is awaited; no
  re-run of what passed. Check: `tests/structure/agents.test.ts` (agent files); the rest, review.
- **A check is believed only after it was seen red.** A pull request names the mutation that
  turned each new check red. After a mutation that stayed green, find which other check
  caught the case, or write the one that does.
- **Decisions.** Decide what is yours; write it and why in the pull request, one line.
  Ask before the code when the point is on the closed list: a data schema with a
  product stake (a migration); authentication, payment, tenant isolation; a new provider or
  vendor; a price; a screen or flow with no design; an expense; building less than specified.
  A contract's shape is yours unless it changes a screen or a product rule. An answer after the
  code is too late to be free.
- **Design requests stay off the critical path** (`docs/agents/critical-path.md`): once a
  run of screens is analysed against the PRD and the frames, every undrawn state goes into
  one `needs-design` issue; not before it is settled. Build the rest meanwhile; an undrawn
  state stays hidden, and no button ends in an error. Not checked: review holds it.
- **A specification is built as written.** Shipping a simpler version "for now" is not a
  session's decision: say what blocks, propose, and let the owner choose.
- **Review with fresh context**, two rounds at most. `reviewer-conformity` reads every lot
  against the request and the decisions; `reviewer-risk` reads code and tooling, and replays a
  mutation of its own. From the first designed screen, the `prototype-review` module adds
  `reviewer-prototype`, which compares a screen with its design. Give
  them the request word for word, the pull request body and the diff, never the story of the
  session. Check each finding before acting on it; record the ones you reject, with the
  reason, in a comment of the pull request. A lot that touches authentication, tenancy,
  billing or a migration gets a second pass by someone who did not write it.
- **Where to write.** A story: the plan of its workstream, one file per lot, written once. A
  state: `STATE.md` of the workstream, and section 0 here, both replaced. A measured trap:
  one file in `docs/pitfalls/`, plus one line here or in a path rule if it changes conduct. A
  decision: an ADR. A question or an owed action: an issue.
- **What did not run is said**, with its date and its owner. A limit of the instrument is
  never written as a rule of the project.

## 7. Commands

| Command | Purpose |
| --- | --- |
| `node scripts/verify.mjs` | The fast level: what every push needs |
| `node scripts/verify.mjs --full` | Everything CI runs (needs `TEST_DATABASE_URL`) |
| `node scripts/agent-memory-check.mjs` | The size and content of what agents load |
| `node scripts/overlap.mjs` | The live branches that touch the files you changed |
| `node scripts/risk-tier.mjs` | The tier of this change, from the files it touches |
| `pnpm install` | Install the workspace (frozen in CI) |
| `pnpm --filter @1vest/core migrate` | Both migration chains, as `MIGRATION_DATABASE_URL`, else `DATABASE_URL` |
| `pnpm --filter @1vest/core seed [-- --reset]` | The seed, or a reset then the seed, locally |
| `pnpm --filter @1vest/core db:generate` | A domain migration from the Drizzle schema |
| `pnpm --filter @1vest/<app> dev` | Dev server of one app (`core` on port 3000) |
| `pnpm exec biome check --write .` | Format and fix lint |
| `pnpm exec vitest run --project structure` | The structure tests |
| `pnpm --filter @1vest/core generate:importmap` | Payload's admin import map |
