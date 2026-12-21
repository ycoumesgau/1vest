# Security on day one

Status: accepted (2026-11-25)

Each answer is a rule of AGENTS.md (section 5) or an issue owed by lot 0.

1. **Secrets** live in Vercel's environment per project, and in GitHub's environment for CI
   jobs that need one. Never in the repository, never printed. Held by secretlint in the fast
   level (its recommended rules, plus patterns for Supabase keys, any JWT and Postgres URLs
   with a password) and by the agent's deny rule on `.env` files.
2. **The database** is reached by `core` only, through the Supabase pooler, with a role of its
   own. Data API closed (stack ADR). Held by the boundary lint and by the enumeration of grants,
   rights and policies in `apps/core/src/domain/db/migrations.db.test.ts`.
3. **Nothing is public by default.** What a demo session spends beyond the screens is capped a day
   per account, uploads now, inference and the CRM when each is built (review holds it), and
   e-mail outside the mailbox a day in all, since the picker opens any persona to anyone
   (`2026-11-29-demo-guards.md`). Anonymous routes are a
   named list (auth ADR); the domain
   API's half is held by `src/api/routes.test.ts`, Payload's half is owed by the API lot. The
   CMS admin
   refuses every anonymous create of a builder, which closes Payload's "create first user"
   screen; held by `Builders.test.ts`. Payload's auth cookie is `Secure` in production and
   accepted from `core`'s own origin only (`csrf`).
4. **Fail closed at boot.** `core` refuses to start without `DATABASE_URL`, `PAYLOAD_SECRET`,
   `CORE_URL`, the sign-in's `AUTH_SECRET` and `PORTAL_KEY` (32 characters at least) and the
   three portals' addresses, each absolute and https (`src/instrumentation.ts`, held by
   `src/boot.test.ts`). A missing mailbox password leaves e-mails in the outbox, unsent, which closes.
5. **Files**: Supabase Storage with no client policy; `core` issues signed URLs of 300 seconds
   on a key it derives, and logs each issue. Uploads through a signed upload token. Owed by
   lot 0.
6. **Untrusted inputs**: every upload is checked by type, size and magic bytes before any
   parser or model sees it. Owed by the first upload.
7. **Outbound requests**: the server fetches only a closed list of hosts (model providers,
   screening, company register, address lookup, the mailbox, Salesforce). Owed by the first
   integration.
8. **Logs** written by `core` hold identifiers, codes and sizes; never a document, an amount, a
   code or a token. The host's request logs keep each request's path, so the tokens of the
   invitation link and of the capture links, which sit in their addresses, are there. A
   calendar feed's token reaches `core` in a header, never in a path; the portal's host keeps
   the feed's address in its request logs (`2026-12-02-calendar-feed.md`).
9. **Provider errors** reach the user as a status and a code from a closed set.
10. **Third-party projections**: what goes to the model, to Salesforce and to screening is a
    whitelisted projection per tool, tested when the tool is written.
11. **Login abuse**: a cap per hashed inbox and per IP, counting successes, set with the
    sign-in mechanism (auth ADR). The CMS admin locks a builder for ten minutes after ten
    failed passwords.
12. **Agents** run under `.claude/settings.json`; no hook bypass (`scripts/hooks/no-verify.mjs`).
13. **Agents may not read** `.env` files (deny rule). No strategy document is in the repository:
    it describes a demonstration platform, and nothing else.
14. **CI** has exactly `contents: read`, no job permission of its own, no
    `pull_request_target` or `workflow_run` trigger, no event text in a shell command, actions
    pinned by commit, named runners. Held by `tests/structure/ci.test.ts`.
15. **Not done yet**: section 0 of AGENTS.md and the lot-0 state list what is owed above.
