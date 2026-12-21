# The app's push, from the outbox through Expo

Status: accepted (2026-12-01, the core track, on issue #392 of the mobile track)

## Context

The investor app tells its user what happened or what is expected of them (investor PRD 11.2,
rules 3 and 4; foundations 12.1). A push is a message of the outbox (AGENTS.md rule 7),
written with the business change by `notify` (`write/index.ts`), one row per live device with
a token, when the user's preference for the category and the push channel is on
(`2026-11-30-account-settings.md`). The devices and their tokens are decided in
`2026-12-01-app-device.md`. Until now the push rows were held.

## Decision

- **Expo's push service** sends them (`apps/core/src/push/expo.ts`): `POST /--/api/v2/push/send`
  and `/getReceipts` on `exp.host`, with `EXPO_ACCESS_TOKEN` (Vercel `core`, production).
  Without the token, a push is held, as an e-mail is without a transport. Expo is free for
  pushes: no cost, so no line of `CAPS`; a daily cap still holds a loop (below).
- **What it says** (rule 9, foundations 12): its title is the house's, its body the in-app line
  of its notice (`portal.notif.<code>`, `push.title`, `push.grouped`), texts without a
  placeholder, so never an amount, a fund or a document name. `data.path` is the notice's
  path in `core`'s terms, which the investor app maps to its own route (`/` when it is not
  one, and for a grouped push); the shell opens it after its lock. The badge is the number of
  actions « Ce qui vous attend » lists (INV-10), counted by `reads/expected.ts` over every
  holder the user acts for. Expo's request times out after ten seconds, a thrown error.
- **No push at night**: between `push.quiet_hours` (a house parameter, `{ from: 21, to: 8 }`,
  Paris time) a push is put off to the end of the night, not counted as an attempt (outbox
  status `deferred` in the run's report; the row stays `pending` with its `not_before`). It
  leaves at the first delivery run after it: the next write's (`after()`) or the scheduler's,
  every five minutes (`2026-12-06-scheduler.md`).
- **Reminders, once a day by default**: `push.reminders`, a house parameter, `daily` (the
  default) or `each`. Daily: a reminder (N12) for a device that already had one today waits
  for the next morning (`deferred`, at the end of the quiet hours past Paris midnight); the
  reminders of one device due in the same run leave as one push, « 3 actions vous
  attendent », the others `sent` with the provider id `grouped:<row>`. The run hands the
  deliverer its claimed batch, so only rows the run holds are grouped; a row another run
  already sent is skipped (`grouped`, no attempt). `each`: one push per reminder.
- **A daily cap per user**, `demo.pushes_per_day` (50 by default, set in the CMS: `2026-11-29-demo-guards.md`), counted
  on the pushes Expo took since midnight in Paris, over all of the user's devices; past it, `failed` with
  `daily_cap`. It holds a loop, not a cost, so a reset (BO-94) gives it back.
- **A demo profile's phone**: a persona is one account for every visitor, so its push goes only
  to a device seen within 24 hours (`DEMO_DEVICE_HOURS`); otherwise `failed` with
  `demo_device_away`. A visitor's phone stops hearing of other demos once theirs is over.
- **Expo's answers**: `DeviceNotRegistered`, on the ticket or on its receipt, drops the device's
  token (the app was removed, or its permission withdrawn), only the token the push went to;
  `MessageRateExceeded` is tried again as a thrown error is; any other error fails the row
  (`expo_<error>`), never retried.
- **Receipts without touching a sent row**: a sent message is append-only (migration 0001), so
  the provider id carries what the receipt needs, `expo:<ticket>:<tag>`, the tag the first 16
  hexadecimal characters of the token's SHA-256, never the token. After each delivery run of
  `deliverOutbox` (never in a test's run), `readPushReceipts` asks the receipts of pushes sent between 15 minutes and a day before
  (Expo keeps them a day), whose device still holds that token, once per process.

## Consequences

- Not run: a push of the night arrives in the morning only when something is written after
  8 h, and a daily reminder deferred to the morning the same; the scheduler (STATE, next 0)
  makes that a minute.
- A receipt may be asked again by another function instance; dropping a token twice changes
  nothing.
- Expo's access token is set by the owner on Vercel `core` once this is merged; until then
  every push is held.

## How it is held

- `apps/core/src/domain/outbox/push.db.test.ts`: the message and its badge (one more when an
  order awaits the investor), the English text, no push at night, the reminders grouped per
  device or deferred to the morning or sent each, two runs racing, the cap per user, another
  user's device, a demo profile's phone away, `DeviceNotRegistered` on the
  ticket and on the receipt (a newer token kept), a retry, no receipt without a ticket id.
- `apps/core/src/domain/outbox/push.test.ts`: every `portal.notif.*` line in both languages
  holds no placeholder nor digit; the path; the quiet hours.
- `apps/core/src/push/expo.test.ts`: the requests to Expo and the token from the environment.
- `apps/core/src/email/wiring.test.ts`: the push deliverer built with the token, a push row
  routed with its batch, the receipts read after a run and a failure of theirs survived.
