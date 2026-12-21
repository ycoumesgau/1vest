# An account's own settings: sessions, preferences, notifications, sign-in address

Status: accepted (2026-11-30). The shapes, the table `email_change` and the columns are the
session's to decide: the coordinator's instructions of 30 November for the core of lot 3 (a
form of fields is a technical contract left to the tracks; a schema on the closed list is
proposed and decided by the track). The two guards on a demo profile and the code that leaves
to a new address: the coordinator's answer of 18:33 UTC, « les deux propositions prolongent les
garde-fous de #160 déjà validés par Yoann ». Screens INV-100 and INV-103 (D1 v219, the demo
profile's states in v224), foundations section 12 (N15).

## Context

INV-103 lists the open sessions and devices, the language, the appearance, the detailed view
of the portfolio, and a switch per notification category and channel. INV-100 changes the
sign-in address. The core had the session and device rows, `notification_preference`, and
`notify()`, but no route an investor could call, and the address could not change. A demo
profile is an account of the seed: the picker opens it to every visitor, or its codes go to the
demo mailbox (`2026-11-29-demo-guards.md`). `domain/account/demo-profile.ts` decides it: an
account born of the sign-up is not one; a profile of the picker is one, though the seed's story
records its invitation; an account with no `auth.account_created` line is one. An account born
of an invitation (E2 to E4) is its holder's own, with every setting below; its codes stay in the
demo mailbox, as all its e-mail does.

## Decision

- **Sessions** (`domain/account/sessions.ts`). `GET me/sessions` lists the caller's live
  sessions (not revoked, not past their end, not idle past the house parameter), the caller's
  marked `current`, with `demoProfile`. `kind` is `app` when the user agent carries
  `OnevestDemoApp/` and its version, the marker the mobile shell adds to its web view's agent; `web` otherwise.
  `device` is read from the agent. `city` is `null`: placing an address needs a geolocation
  provider, a vendor on the closed list, not chosen. `biometrics` is `null` on the web; on the
  app, the flag of the session's own device (new column `session.device_id`, set when the portal's
  server registers the shell's device), false without one. `DELETE me/sessions/{id}` ends one (404
  when it is not the caller's or not live); `POST me/sessions/actions/sign-out-others` ends the
  rest. Each end is a timeline row `auth.session_closed`, staff only.
- **A demo profile sees its own session only** and ends no other: its other sessions are other
  visitors'. `sign-out-others` answers 409 `demo_profile` (D1 v224 removes the button).
- **Preferences**: `locale`, `appearance` (`light`, `dark`, `auto`, kept on the account so it
  follows the person) and `detailedPortfolio`, two columns of `app.user`. `GET` adds
  `demoProfile`; `GET me` carries `user.appearance` too, for a portal to draw its first page in
  the person's theme. `PATCH` takes any of the three; an unknown key, an empty body or a session
  acting on behalf of a holder is refused. A change is a timeline row, staff only. A demo
  profile's preferences change for every visitor, as any state of a persona does.
- **Notification switches.** The seven rows of INV-103 group the categories `notify()` writes
  (`domain/account/categories.ts`): « Demandes de nos équipes » takes the requests and the
  file's notices (approved, to update), both written by the back office about the client;
  « Vos souscriptions » takes the payments of an order. A switch is on until switched off, by
  channel, e-mail and push. `security` is locked on (N15): a `PUT` on it answers 400
  `locked`. The adviser's are below; the staff's are another screen.
- **A new sign-in address** (`domain/account/email-change.ts`). A demo profile answers 409
  `demo_profile` (D1 v224 hides the link). A code of six digits goes to the new address: ten minutes, three tries, then spent;
  a new ask ends the earlier ones. Three asks an hour per account and three per inbox,
  whichever accounts ask, counted by the sign-in's `inboxKey` (a `+tag` or a Gmail dot is the
  same inbox, column `email_change.inbox_hash`) under that inbox's lock. An outside address must be plain, and is refused at once when the
  day's outside cap is reached (429 `daily_cap`). An address another account of the audience
  holds answers 409 `email_taken`, at the ask and again at the confirmation. The code is a
  digest in the table and travels sealed in the outbox (`signature-code`, mode
  `email_change`); it leaves the demo mailbox only to the address asked (guards ADR). Once
  confirmed, the account's other sessions end, each with its `auth.session_closed` line (`by:
  email_change`), and its sign-in codes not used are spent; another account's are untouched.
  The person's contact address in the file is not changed: it is a block of INV-100 that
  reopens the file.
- **An adviser's settings** (PAR-80 and PAR-11, D2 v144; amended 2026-11-30 for lot 3, #301).
  Sessions and the sign-in address are the same routes. Preferences add `contactPhone` and
  `contactEmail` (columns of `app.user`), the details the adviser's clients see on « Votre
  conseiller »: validated, a blank clears, refused to any other audience (400), absent from an
  investor's answer. A change is a timeline row that names the fields, never the details typed.
  The client's « Votre conseiller » reads the contact address in place of the sign-in one, and the
  phone; the back office reads the sign-in address and no phone, as before (demo guards). For an adviser, the read adds `account`: the sign-in address, the firm, its
  town and the caller's role, and `head` (the name of the firm's first active `firm_admin`, or
  `self`, or null): who can change the firm's details.
- **The adviser's categories** are six, mapped by notice code (`PARTNER_CATEGORIES`): the
  investor's groups do not match D2's table. Two channels each: `in_app` (« Dans l'espace ») and
  `email`. `security` is locked on. `GET` and `PUT me/notification-preferences` answer the
  adviser's table; `{ dailySummaryHour }` alone sets it or, with null, stops it. `in_app` off
  writes no notification line at all (nothing in the bell, nothing in the list); the e-mail
  follows its own switch. `listNotifications` names, on an adviser's line, its category, the
  client (only within `holderScope`) and the fund.
- **The daily summary.** Column `app.user.daily_summary_hour`, one of 7, 8, 12, 18 (a CHECK).
  `GET me/summary` answers the counts as the e-mail would leave now. `POST schedule/summaries`
  (right `schedule.run`, an administrator's) runs it now; the platform's scheduler runs it each
  hour (`2026-12-06-scheduler.md`): each adviser due this hour of a working day in Paris gets one
  `summary` e-mail in the outbox, at most once a day in Paris (an hour moved from 18 to 7 still sends the next morning's), written in one transaction with its
  timeline row `user.daily_summary_queued` (staff only). The e-mail holds counts only, never an
  amount, a client, a fund or a document (rule 9).
- **A document not yet opened.** PAR-50's « Nouveau » reads `openedAt`, which `getFund`
  answers on each document (`openedAtOf`, from `document_access`, #327).

## Consequences

- The mobile shell adds `OnevestDemoApp/<version>` to its web view's user agent (#310, the
  mobile track); a session without it reads `web`. The shell's device is registered and made
  the session's by `POST /v1/investor/me/devices` (`2026-12-01-app-device.md`); until it is, an
  app session's `biometrics` is false.
- A new category of `notify()` needs its group, or no switch reaches it: held by a test.

- No scheduler calls `POST schedule/summaries` yet: until one does, no summary leaves.

## How it is held

`domain/account/account.db.test.ts`, `domain/account/adviser-account.db.test.ts` and
`api/account-routes.db.test.ts`.
