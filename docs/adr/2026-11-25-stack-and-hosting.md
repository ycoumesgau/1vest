# Stack and hosting

Status: accepted (2026-11-25)

## Context

The stack was imposed by the product owner (foundations, section 2; build brief, section 1).
The data is fictitious but treated as sensitive, and hosted in the European Union.

## Decision

| Piece                   | Choice                                                                            | Version                            |
| ----------------------- | --------------------------------------------------------------------------------- | ---------------------------------- |
| Runtime                 | Node.js                                                                           | 22.23.5 (`.nvmrc`; `engines` 22.x) |
| Package manager         | pnpm                                                                              | 10.28.0                            |
| Web framework           | Next.js, App Router                                                               | 16.4.6                             |
| UI runtime              | React                                                                             | 19.3.1                             |
| CMS and builders' admin | Payload, Postgres adapter, schema `cms`                                           | 3.94.2                             |
| Database                | Postgres 17 on Supabase, project `1vest`, region `eu-west-3` (Paris)       | 17                                 |
| Domain data access      | Drizzle ORM in `core`, schema `app`                                               | chosen with the schema (data ADR)  |
| AI                      | AI SDK; the model bench chooses; the dictation's Voxtral, Mistral EU and EFTA     | inference ADR (open); dictation ADR |
| Mobile shell            | Expo                                                                              | chosen by the mobile track         |
| Hosting                 | Vercel, team "1vest Demo", one project per web app, functions in `cdg1` (Paris) |                                    |
| Lint and format         | Biome                                                                             | 2.6.9                              |
| Tests                   | Vitest                                                                            | 5.0.1                              |
| Language                | TypeScript                                                                        | 6.0.3                              |

- Every store goes to the EU: database and file storage in Supabase `eu-west-3`; functions in
  Vercel `cdg1`. E-mail leaves through Resend's SMTP relay, from a domain the
  owner verified there (region `eu-west-1`), to the demo mailbox (Outlook.com) and a created
  account's own address, decided by the product owner on 2026-12-01 (`2026-11-26-email-delivery.md`); its metadata stays with both providers, which
  is acceptable for fictitious data and stated here. The dictation's audio is processed by Mistral on its regional endpoint (data centres in
  the EU and EFTA, read on 2026-11-29) and stored nowhere (`2026-11-29-dictation.md`). A push leaves through
  Expo's push service (United States), with a house title, a body without an amount, a fund
  or a document name, and a device token; Expo keeps its receipt a day
  (`2026-12-01-push-delivery.md`). A calendar subscribed to a feed (INV-27, PAR-27) is kept by
  its provider (Google, Apple or Microsoft), possibly outside the EU: its address with its
  secret, and its entries, without an amount; a firm's hold its clients' names. The product
  owner accepted this on 2026-11-29 (`2026-12-02-calendar-feed.md`). Vercel's request logs keep
  the feed's address with the path of each request for a day ([V], read 2026-12-02), the team
  being on Pro (the owner, 2026-12-02, recorded on #439); where is not stated by Vercel ([V],
  read 2026-12-02).
- Deployment: Vercel's Git integration deploys `main` to production. Previews are off: the
  projects have previews disabled, and each app's `vercel.json` skips the build of any branch
  but `main`. The release order (schema first) is held by `core`'s production build, which
  applies the committed migrations before building (`apps/core/scripts/migrate.ts`). The
  portals do not touch the schema.
- Supabase's data API is closed: Row Level Security on for every table, with one policy that
  names `core`'s server role alone (data-and-migrations ADR); the `anon` and `authenticated`
  roles have no grant on `app` and `cms`.

## Reasons

The stack is the owner's. Next 16.4.6 is inside Payload 3.94.2's peer range (`>=16.4.5 <17`),
read from the package on 2026-11-25. TypeScript 6.0.3 is what Payload's own template uses at
that version; 7.0 is newer than Payload's tests. Paris for both the database and the
functions keeps each request in one city. Previews off because they would share the
production database.

## How it is held

- `tests/structure/dependencies.test.ts`: exact versions everywhere, one version per family
  (Next, React, Payload, TypeScript), `save-exact` and `auto-install-peers=false`.
- `tests/structure/deploy.test.ts`: `cdg1` and the main-only build in each `vercel.json`. The
  project settings themselves (previews disabled, Node 22) were set through Vercel's API on
  2026-11-25; no test reads them.
- The closed data API: `apps/core/src/domain/db/migrations.db.test.ts` (row-level security
  with no policy but the server role's, no privilege for PUBLIC or the API roles, after every migration run).
- A provider's residency claim is read from its documentation and dated here; no check sees it
  change.
