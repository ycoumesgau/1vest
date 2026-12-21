# Dependencies and upgrades

Status: accepted (2026-11-25)

## Decision

- Every dependency is pinned to an exact version; `.npmrc` sets `save-exact=true` and
  `auto-install-peers=false`, so a missing peer fails at install, not at the host's build.
- One version per framework family across the workspace (Next, React, Payload and every
  `@payloadcms/*`, TypeScript), and within each install outside it, which follows its own
  platform (Expo pins the React its React Native ships). Exact pins and `save-exact` hold there
  too (`tests/structure/dependencies.test.ts`).
- One lockfile for the workspace (`pnpm-lock.yaml`), installed frozen in CI. The mobile shell
  and the video assistant's worker (`agents/video-assistant/`) each have their own, pinned the
  same way; rule 12's test does not reach the worker's manifest yet (asked by an `ext-request`
  issue).
- An upgrade is its own pull request, one family at a time, with its changelog read and the
  peer ranges of its neighbours checked (Payload declares the Next versions it supports).
- No update bot for now. CI actions are pinned by commit, with the tag in a comment.
- Generated files (Payload types and import map, the domain schema snapshot) are regenerated
  in CI and compared once their generator runs in CI (lot 0).

## How it is held

`tests/structure/dependencies.test.ts`. The generated-file comparison is owed by lot 0.
