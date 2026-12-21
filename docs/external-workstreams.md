# External workstreams

How a session works on this repository when it has the repository and nothing else: no
access to the project's conversations, memory, shared files or design canvases. Such a
workstream has its own issue, which holds its whole brief (what is already decided, the files
it owns, what it must ask of others, the secrets it needs and when it is done), and its own
branch. A file two workstreams may touch (a portal's shell, the seed) is read with
`node scripts/overlap.mjs` before it is edited.

## 1. What to read

In this order: `AGENTS.md` (the contract; it binds here as everywhere), this file, the issue
of the workstream, then what the issue names. The product is in `docs/prd/` (foundations,
the screen inventory, the three PRDs, the build plan), the decisions in `docs/adr/`, the
wording rules in `docs/brand/onevest-brand-guide.md`, the traps in `docs/pitfalls/`. The
design canvases are not in the repository: the issue of the workstream describes the frames it
builds.

## 2. The rules that matter most here

Most are in `AGENTS.md` or an ADR, which this list does not replace; the ones that are not
say whose rule they are. What no check holds, review holds.

- **Branches** start with `ext/` (this file's rule). One workstream, one branch in work at a time;
  the lots of a step are commits on it (`AGENTS.md`, section 6), and its pull request opens
  when the step is finished. The next step starts a new branch from `main`, as soon as the
  previous pull request is queued. Push often. Before editing a file you do not own,
  `node scripts/overlap.mjs`.
- **Pull request size** (the owner's, 16 December 2026): `docs/agents/pull-request-size.md`.
  A design answer that arrives in pieces is built on the same branch; the pull request opens
  when the `needs-design` request is built, or three hours after its first piece if that
  part stands on its own.
- **Verify**: `node scripts/verify.mjs` before every push (the pre-push hook runs it),
  `node scripts/verify.mjs --full` before a pull request (it needs `TEST_DATABASE_URL`, a
  Postgres 17; say so in the pull request if it could not run, and let CI run it). No
  `--no-verify`, no skipped test, no exemption. A new check is believed only once seen red.
- **Merging**: the session merges its own pull request by the merge queue, once `Verify` is
  green and the reviewers' findings are fixed: `gh api -X PUT
  repos/ycoumesgau/1vest/pulls/N/ccr/auto_merge -f merge_method=squash`, then it
  watches until merged; a dropped entry is fixed and queued again. Never update a branch to
  chase `main`, only on a conflict. `node scripts/risk-tier.mjs` gives the tier; tier 2 adds a
  second fresh review and « Tier 2 » atop the body.
- **Review**: `reviewer-conformity` on every lot, `reviewer-risk` on code and tooling,
  `reviewer-prototype` on a screen (`.claude/agents/`), with fresh context, two rounds at most.
- **Decisions** go in an ADR, one per file, current text only. `AGENTS.md`, section 6, holds
  the closed list of what is asked before the code. The **technical shape** of a contract
  (route paths, field names, schemas with no product stake) is decided by the session and
  written in its ADR and pull request (the owner, 30 November 2026; #288). Everything else on
  the list, and whatever touches the user's experience or the product, is asked of the owner
  before its code: once, on the workstream's issue, with a recommendation; go on with what does
  not depend on the answer.
- **Texts**: no text for the user in code; every text is a key of `packages/i18n`, French and
  English (rule 1). Every workstream may **add** keys to `packages/i18n` (new keys only, never
  a change to an existing one). A folder outside the workspace (`mobile/`, `agents/`) reads
  them through a copy generated from `packages/i18n` by a script of its own, never written by
  hand; how is the workstream's decision, in its ADR. Business terms keep their French label
  beside the code name. English in the repository.
- **Design**: the prototype wins over the PRD, the PRD over the code. Use the kit
  (`packages/ui`: the design system and its React components); never restyle it locally. On
  the web, **never a native `<select>`** (the owner's rule of 30 November 2026, held by
  review): the kit's `Select` (a combobox), `Combobox` past 15 options. A native app keeps its
  platform's own pickers.
- **Data**: fund data only as the seed holds it, **never a value added on screen** (empty when
  the seed has none), but what rule 9 marks; people, firms and funds invented (rule 9); a visibly fictitious IBAN; no e-mail to a real person but a created
  account's own; an e-mail never holds an amount, a holding or an
  attachment, a push never an amount, a fund or a document name.
- **Paid features**: each one takes an entry of `CAPS` (`apps/core/src/domain/demo/caps.ts`),
  a daily cap per account; past it the API answers 429 `{ error: 'daily_cap', feature }`.
- **Secrets** live in the deployment platform for production (rule 2) and, for development
  only, in the variables of the cloud environment the sessions run in (this file's rule);
  never in the repository, never printed, never in an issue or a pull request. secretlint
  knows the patterns of Supabase, Mistral, Brevo and Resend keys, JWTs and Postgres URLs, and
  an assignment of `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `RUNWAYML_API_SECRET`,
  `DEEPGRAM_API_KEY`, `CARTESIA_API_KEY`, `EXPO_ACCESS_TOKEN`, `EXPO_TOKEN` or `VIDEO_WORKER_SECRET` to a literal; not the key formats
  of LiveKit, Runway or Expo found without their variable: review holds them (#399). Production runs on Vercel,
  team « 1vest Demo », one project per app (`1vest-core`, `-investor`, `-partner`,
  `-backoffice`). A variable may be set on the project **or shared by the team**: before
  saying one is missing, ask the owner to look at both, or check its effect in production.

- **Checks of code outside the workspace.** Code in `mobile/`, `agents/` or `integrations/`
  brings its own checks (types, lint, tests, Apex tests) in one command of its folder.
  `scripts/outside-checks.mjs` declares the folders the fast level of `verify.mjs` runs on
  every push, and CI with it: each folder installed from its lockfile, frozen, then its whole
  check. Today it declares `mobile/` (`npm ci`, `npm run check`) and
  `agents/video-assistant/` (`pnpm install --frozen-lockfile`, `pnpm run check`). A folder it
  does not declare is named in its output and checked by nothing: ask its entry by an
  `ext-request` issue (a tier-2 change of `scripts/`), and name your folder's command and its
  result in the pull request meanwhile. Rule 12's test reads the manifests outside the
  workspace too (`mobile/`, `agents/*`, `integrations/*`): exact versions everywhere, one
  version per framework family within each install (the workspace is one, each such folder
  another), and `save-exact=true` in each folder's `.npmrc`.
- **Tier 2.** A pull request that touches a file of tier 2 (`node scripts/risk-tier.mjs`
  names it from `risk-tiers.json`: any `package.json`, `.npmrc`, `pnpm-workspace.yaml` or lockfile, at any depth; anything under `auth/`, `access/` or
  `migrations/`, an authentication ADR…) gets a second
  fresh review and « Tier 2 » atop its body.
- **Memory of the work**: `docs/plans/active/<workstream>/STATE.md` (where it stands, replaced
  each time) and one lot file per lot, written once (`docs/plans/README.md`). A finished
  workstream's plans leave the repository.

## 3. Out of bounds

- **No migration** of the database, no change to `apps/core/src/domain/db/**`, unless the
  workstream's issue grants it. Then: one migration per pull
  request, generated by `pnpm --filter @1vest/core db:generate` from the `main` of the
  day, queued and renumbered as rule 10 of `docs/agents/pull-request-size.md` says; never edit
  a merged one (rule 8); tier 2, with the second review.
  A new table or column that no accepted decision already holds is a data schema, on the
  closed list of `AGENTS.md`: propose it on the workstream's issue to the owner before its
  code. Rights and the isolation matrix (`apps/core/src/domain/access/**`) stay the core
  track's.
- **No shared file of `core` or of a portal** that other tracks are working on: services,
  routes, rights, the seed, `caps.ts`, `packages/ui`, existing screens. The exceptions are the
  ones the workstream's issue names, file by file. New files in a folder the issue gives are
  yours.
- **No screen that is not drawn.** At the start of a workstream or of a run of screens, read
  each screen against the PRD and the frames, and ask every undrawn screen or state you are
  sure of in one issue labelled `needs-design` and `ext` (`docs/agents/critical-path.md`);
  a screen whose behaviour is not settled is asked later, never early. Code the rest
  meanwhile, and keep what is undrawn hidden. Never invent it.
- No change to `AGENTS.md`, `.claude/`, `scripts/`, CI, `docs/prd/` or `docs/brand/`: propose
  it in an issue. One exception (#661): a route your pull request creates gets its entry in
  `scripts/accessibility.mjs`, its address in `scripts/accessibility-investor.mjs` for the
  investor portal, and the count of `tests/structure/accessibility.test.ts`, which require
  them. Add-only, nothing else in those files, and the pull request names each entry.

## 4. Asking

- **A change of `core` or of a portal** (a route, a field, a rights rule, a `CAPS` entry, a
  mounting point): an issue labelled `ext-request` and `ext`, one per need, with the contract
  you propose and what it unblocks. The core track builds it, or answers on the issue that the
  workstream may build it in the files it names. Work on what does not depend on it meanwhile.
- **A missing design** (screens, states, or components the kit lacks): one issue labelled
  `needs-design` and `ext` per batch, listing each screen or component, its states, the
  frames nearest to it and what it blocks. The project has the design canvas completed by its design session
  and, for a component, the design system and then the kit (`packages/ui`) updated; the issue
  is answered by a comment on it with the canvas version and the frame's description, or with
  the kit's pull request once merged; that comment closes the loop. Then pull `main` and build
  on it. Code what does not depend on it meanwhile.
- **A question for the owner, an account or a key to provide**: a comment on the workstream's
  issue, assigned to the owner, with your recommendation and what it blocks.
- **Progress**: a comment on the workstream's issue at each merged step (what runs, what was
  tested, what was not and why, with its date).

The project's core track reads the issues labelled `ext-request` and `needs-design`, and
answers on them.
