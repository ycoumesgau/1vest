# Repository shape and surfaces

Status: accepted (2026-11-25)

## Context

A demonstration platform with three audiences and their own sign-in rules (investors and LP
teams, wealth advisers, 1vest staff), one domain, and a mobile shell (foundations, section 2).
Sensitive data in kind (identity, tax, bank details, due diligence), fictitious in content.

## Decision

- A pnpm monorepo with four deployables in `apps/`: `core`, `investor`, `partner`,
  `backoffice`. The mobile shell lives in `mobile/`, outside the workspace, with its own
  lockfile (Expo pins its own React); it is created by the mobile track. The video assistant's
  worker lives in `agents/video-assistant/`, outside the workspace too, with its own lockfile and
  its own `pnpm-workspace.yaml`, and is deployed to LiveKit Cloud, not Vercel
  (`2026-12-01-video-assistant.md`, amended on 1 December 2026 with the owner's approval,
  https://github.com/ycoumesgau/1vest/issues/374#issuecomment-7309101664).
- `core` is the only app that holds the database credentials and the CMS. It owns every write
  to the domain and serves the API under `/v1`. Payload's admin under `/admin` is for the
  product team (texts, pages, inspection); it is not the 1vest back office.
- The three portals reach the domain through the `core` API only, from their server side, with
  the caller's session. A browser never calls the database or Supabase.
- A shared package is born from a second consumer. At kickoff: `packages/i18n` (default texts,
  read by the four apps). Expected next: the API client and the UI kit, both with three
  consumers from their first line.
- Environments: local, and production released from `main`. No staging: the demo has one
  audience and a reset. Branches are proven by CI, not by a deployed preview.
- No public site.

## Reasons

Four deployables with separate audiences is the playbook's trigger for a monorepo; a boundary
that must hold (no portal near the database) is physical when the driver is absent from the
portal's dependencies. Expo outside the workspace avoids two React versions in one tree. The video worker is deployed
apart, by another host, and carries native dependencies (the voice activity model) the web apps
must not carry.

## How it is held

- `tests/structure/boundaries.test.ts`: the four apps exist, `apps/mobile` does not, no manifest
  but core's names the CMS, a Postgres driver, an ORM or a Supabase client.
- The `noRestrictedImports` rule of `biome.json` on the portals and packages, with a test that
  feeds it each forbidden import and sees it fail.
- The second-consumer rule for packages is not checked: review holds it.
