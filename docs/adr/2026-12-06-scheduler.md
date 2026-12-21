# The platform's scheduler

Status: **accepted** (6 December 2026, #332). The key applies the accepted auth ADR's rule for
machines (one service account per kind, its own key, a table in code); the routes, their names and
schedules are a technical contract, decided by the core track under the owner's standing rule of
30 November. It adds `/v1/machine/scheduler/…` to the domain API ADR.

## Context

Three runs were written to be called by "the platform's scheduler" and were called by no one in
production: the outbox's delivery (`deliverPending`, email ADR), whose only caller was the write
that queued a message, so a message whose first try failed waited for another write; the
advisers' daily summaries (PAR-80, `runDailySummaries`), due at the hour each adviser chose; and
the files' daily run (`runFileSchedule`: review dates, escalation, ageing, scheduled screening,
the reminders of owners who do not act, debits whose clearing delay has passed, Claire's
conversations past their retention). The back office starts none of them. The team is on
Vercel Pro, which runs a cron at the minute.

## Decision

- **Vercel's Cron Jobs**, declared in `apps/core/vercel.json`, on the production deployment of
  `core` only (Vercel calls no preview), in UTC:

  | Run | Route | Schedule |
  | --- | --- | --- |
  | The outbox's delivery | `GET /v1/machine/scheduler/outbox` | every 5 minutes |
  | The daily summaries | `GET /v1/machine/scheduler/summaries` | each hour at :00 |
  | The files' daily run | `GET /v1/machine/scheduler/files` | 02:15 UTC (03:15 or 04:15 in Paris) |
  | The votes' start (BO-82, `startScheduledVotes`) | `GET /v1/machine/scheduler/votes` | each hour at :01 |

  The votes' run, added with BO-82 (14 December 2026): a vote opened for a later day starts in
  the first hour of that day in Paris, its weights read again unless a vote was cast, its
  voters told (N17); a second call that hour finds nothing due.

- **The scheduler is the `scheduler` machine** of the auth ADR, as Salesforce is its own
  (`2026-12-01-salesforce-machine.md`): its key is 32 random bytes in base64url, kept as a keyed
  digest in `app.service_account`, refused when revoked. The key is the variable `CRON_SECRET`
  on Vercel `core` (production), the one Vercel itself sends as `Authorization: Bearer …` on
  every cron call: the seed provisions the account's digest from it at each production build.
  One digest is kept per kind, so the database follows the latest build, while Vercel sends the
  value of the deployment serving production (see Consequences). `MACHINE_ROUTES.scheduler` names
  `outbox.deliver`, `summaries.run`, `files.run` and `votes.run`, nothing else; each route opens by its run's
  name in that table (`api/scheduler.ts`).
- **A run that writes acts as the house's administrator** (the oldest active back-office user
  with a live `admin` role), with the machine named on every row in the database
  (`actor_service_kind = 'scheduler'`, source `system`), as an administrator's own run writes,
  so the same checks (`schedule.run`) and the same rows apply. BO-91 shows such a row under the
  administrator's name, as it shows Salesforce's under its account owner's. With no such
  administrator the run does not start: 409 `{ error: 'gate', gate: 'administrator' }`. The
  delivery writes no row of its own (email ADR).
- **Every call the key opens and that returns writes one staff-only row** on the scheduler's account (subject
  `service_account`, no user): `scheduler.outbox_delivered`, `scheduler.summaries_run`,
  `scheduler.files_run` or `scheduler.votes_run`, holding the run's report (counts only), or why it did not start
  (`administrator: 0`, `refused`). A call refused for its key writes nothing, as on every route;
  nor does a run that throws or is cut at `maxDuration` (300 s). The summaries then roll back
  whole. The files' run commits its one transaction first, then screens each file in its own:
  what it committed stays, its messages wait for the outbox's next call, and a cut leaves the
  screening pass open (`finished_at` null). The summaries', the files' and the votes' runs
  deliver what they queued, in the same call.
- The routes the back office may call (`POST /v1/backoffice/outbox/deliver`, `schedule/summaries`,
  `schedule/run`) stay, for an administrator who wants a run now.

## Reasons

- Cron Jobs rather than Vercel's Schedules, which replace them, because Schedules are in beta
  (vercel.com/docs/schedules, read 6 December 2026); a migration keeps the routes.
- Every five minutes for the outbox, not every hour as #332 first said, because a failed try
  comes back after 2 then 4 minutes (`backoffMinutes`) and a sign-in code lives ten minutes.
  About 290 calls a day, each a short function and one row in the chain; what they cost on the
  Pro plan was not measured (6 December 2026, core track).
- `CRON_SECRET` as the machine's key rather than a second variable, because Vercel sends only
  that one, and two variables meant to hold one value can drift.
- As the administrator, rather than a run with no user, because the runs' services read their
  writer's user in many places (tasks, notices, screening); Salesforce's precedent names the
  machine beside a user the same way.
- Each run is safe to call twice and to miss once, as Vercel's delivery is at least once and
  best effort: the outbox claims with `SKIP LOCKED` and a lease; a summary is queued once a day
  under the register's lock; the files' run is one transaction under the register's lock, then
  the screening, file by file; each of its steps acts on what is due (a second call on the same
  night finds nothing, held by test; after a pass stopped at the night's ceiling, a second call
  shares that ceiling and asks nothing more). A summary hour missed is not sent later that day.

## Consequences

- The owner sets `CRON_SECRET` on Vercel `core`, production, sensitive (#789; 43 characters:
  `openssl rand -base64 32 | tr '+/' '-_' | tr -d '='`), then a production build provisions it;
  the build log says `seed: service account scheduler: created`. Until then every cron call
  answers 401 and nothing runs, as today. Rotation: change it and build; revocation:
  `revoked_at`, as for every machine. A value of another form (Vercel suggests "at least 16
  characters") makes the build print `invalid`, and every call answers 401.
- The key and the deployment can differ, and then every call answers 401 with no row written:
  between the seed of a build with a new `CRON_SECRET` and its promotion (minutes), after a
  build that fails once the seed has run, and after an Instant Rollback to a deployment built
  with an older value, until the next build. Vercel's Cron Jobs tab shows the 401s. Keeping the
  previous digest valid would change the schema: not done.
- Between two BO-94 resets, the demo's files move on their own each night: reviews due,
  escalation, debits cleared, screening on its schedule, and reminders (N11, N12) to the demo
  mailbox and, for an account created by sign-up, to its own address, under the day's cap
  (guards ADR). On the seed as of 6 December 2026 the first night moves no file; a year on
  (2028-01-10), it moves 2 files to update, escalates 9, ages 1 block and screens 19. The
  screening pass finds the seed's runs older than 30 days from the first night: 19 files, 25
  queries (measured on 7 December 2026), then none for 30 days.
- The nightly screening goes through the platform's provider: `runScheduled` takes a
  `provider`, the live provider in production (`2026-12-06-live-screening.md`), each night under its own
  ceiling, `screening.live_queries_per_night`, beside the day's and the total's. It
  is asked outside any transaction, file by file, each file written in its own (pull request
  781): a slow provider holds no lock; one that stops answering stops the pass, the failure is
  kept, and the files left wait for the next night. Each subject is cut at 30 s
  (`PROVIDER_TIMEOUT_MS`), the live provider's at 8 s: the night's 30 queries stay under the
  call's 300 s.
- About 360 rows a day in the chain from the scheduler (330, and 24 for the votes), each under
  the register's lock; a
  Salesforce read of the chain (1,000 rows at most per call) reads them too.

## How it is held

- `apps/core/src/api/scheduler-routes.db.test.ts`: the key (`CRON_SECRET`, none, unknown,
  a session's, Salesforce's, revoked), a run taken out of the table, each run's effect and call
  row, the machine named beside the administrator, the oldest of two live administrators then
  the next once its role is revoked, a second summaries call and a second files call that do
  nothing, no administrator. `scheduler-refused.db.test.ts`: a run refused after its
  administrator was chosen writes its row.
- `tests/structure/deploy.test.ts`: a cron for each scheduler route and only those, by GET,
  each route opening its own run, on `core` alone (a portal's only cron is its keep-warm call,
  `2026-12-14-keep-warm.md`), the outbox every five minutes, the summaries
  and the votes each hour, the files at 02:15 UTC.
- `apps/core/src/api/routes.test.ts`: the routes refuse an anonymous call.
