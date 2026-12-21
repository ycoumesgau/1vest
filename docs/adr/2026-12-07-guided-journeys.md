# The guided journeys in `core`: the visitor mark, the runs, the kept e-mails

Status: accepted (2026-12-07, issue #824, step G1 of `docs/prd/50-demo-guidance.md`). The four
points on sign-in (open point 7, A to D below) were accepted by the owner as proposed on
7 December 2026, and the caps per visitor in a free visit (open point 11) chosen by him the same
day; the rest is technical (delegation of 30 November 2026). Amended by
`2026-12-15-soft-reset-and-countdown.md`. Amends `2026-11-25-auth-and-access.md`, `2026-11-26-email-delivery.md`,
`2026-11-29-demo-guards.md`, `2026-11-29-portal-sign-in.md` and `2026-12-02-redemption-run.md`.

## Context

The PRD lets several visitors play the same journey on the same shared profile, over several
days, without deleting anything (6.2, 6.3), keeps the e-mails of a journey file for a mailbox
inside the demonstration instead of sending them (section 5), counts the caps per visitor during
a journey under a ceiling per day over all visitors (6.7, owner's answer 2), and puts the reset
behind a presenter's code (6.5). Seen deployed (7 December 2026): a demo profile opens with no
code; another visitor's order shows in the adviser's board.

## Decision

**The visitor mark.** A random UUID (122 random bits), cookie `iv_visitor`, given by the portals'
proxy (`packages/portal/src/visitor.ts`, `apps/*/src/proxy.ts`) on the first page served without
one: `HttpOnly`, `Secure`, `SameSite=Lax`, 13 months (396 days, the CNIL's longest for such a
cookie), on `Domain=1vest.app` on its hosts and host-only elsewhere (point C); a malformed
value is no mark. The portal forwards it in `x-visitor`, with the run the guide plays
(`iv_journey_run`, `x-journey-run`) and the switch DL-13 (`iv_visitor_others`, host-only as every
cookie but the mark, so it holds on the application where it was set; `x-visitor-others: 1`), all
believed only with `PORTAL_KEY` (`api/visitor.ts`); a run is kept only
when the visitor holds it and it is in progress. `app.visitor` keeps the journeys done, and
each entry a journey was finished from, once each (`J1:adviser`, for DL-12's thread), and the
video seen. The mark is no right: no access function reads it.

**The request's context.** The session routes, the demonstration layer's routes and the three
sign-in routes run inside an async context (`domain/db/context.ts`); every transaction copies it
into `app.visitor` and `app.run` (`set_config(…, true)`, transaction-local, safe through the
transaction pooler). Marked columns default to `nullif(current_setting('app.visitor', true),
'')::uuid`, so no insert site changes and none can forget it. The seed, the reset, a job and a
call without a portal carry none.

**What carries the mark.** `visitor_id` on `holder`, `app_user`, `subscription`,
`redemption_request`, `redemption_run`, `household`, `adviser_introduction`, `contact_request`,
`meeting_pack`, `task`, `outbox_message` and `sign_in_code`, set once at insert. The timeline's
form is hashed by the register, so its rows are not marked: an after-insert trigger writes
`app.visitor_action` (event, visitor, action, time) when `app.visitor` is set.

**The display filter.** `domain/demo/visitors.ts`: `visible(marks)`, `visibleHolder`,
`visibleSubscription`, `visibleTask` (the task's mark and those of its order, file, payment and
request « Être mis en relation »), `visibleSubject` (a notification) and `visibleEvent` (an
activity line). A row is kept when each mark is null or one the visitor sees: their own, and the
marks of the visitors they share a run in progress with (6.3, read once per request; a row is
marked by its writer, not its run, so an ended run gives each their own lists back). The switch,
no request, or a session of an account a visitor created (sign-up, invitation: it sees
its own rows on any device) filters nothing. The same condition serves a list and its total.
Filtered: the clients, the orders, the dashboard and its activity, the work queue and the menu's
counts, the bell, the file reviews, the updates due, the calendar, the firm's tabs and BO-51's
counts, the households, the requests « Être mis en relation », BO-92, the screening runs, the
payments to send, the fund's clients, BO-83 and PAR-50's estimate. Never filtered: a detail (one
holder's orders,
redemptions, calendar or runs included), an export, the register, the audit log, BO-81 (a fund's
history of batches, read as the register) and BO-90 (the staff accounts are the seed's).

**Batches** (owner's answer 6). A centralisation of subscriptions and its preview take the rows
the visitor sees. A redemption run is one per fund, day and visitor (unique on the mark, null for
the seed's; J5's apart, `2026-12-08-journey-redemptions.md`), so each visitor centralises the
seed's requests and their own; BO-83 lists the runs the visitor sees, a companion finds the same
run. A fund's quarter cap (foundations 6.6) is read on the requests the visitor sees paid.

**Runs.** `app.journey_run` (journey `J1`-`J10` or `X1`-`X8`, entry, visitor, state, step 1-12,
the file's holder, the client's alias `…+parcours-<hex>@`, the share token's
digest) and `app.journey_run_member`. Routes under `/v1/demo/` (portals only, with the mark, 404
otherwise): `journeys` (the offered catalogue with this visitor's progress and J8/J9's
availability, `capped` past a ceiling, `full` once the day's prepared starts are spent, entries' `step` and `path`, `journeys.ts`), `runs` (list; start an offered
entry, else 404), `runs/{id}` (the run, its steps, `validated`, `ahead`, its `file`; a step to the next or
`ahead`, else `not_done`; end, abandon), `runs/{id}/pieces/{kind}`
(a sample piece), `runs/{id}/share`, `runs/join`, `progress`, `progress/video`. `/parcours/catalogue` only reads. `/parcours/*` routes
that open a profile take a posted form checked by `Origin`, another application by a 307. J8 and J9: one open run (partial unique index), which
every start joins, ended and read as `2026-12-08-group-journeys.md` decides; a joiner who leaves
leaves the group, a starter who leaves hands the run to the first joiner; once ended, `409 played`
until the reset (owner's answer 1). A start of `PREPARED` makes its file (J2's adviser, J3: the
visitor does) in the run's transaction, under its marks: a client of `reserve.ts`, by the services (`prepare.ts`).

**Kept e-mails.** Outbox status `kept` and `journey_run_id`, set by a before-insert trigger when
the recipient is a run's client address, or `app.run` is set and the recipient is no account of
the sign-up (its own e-mails leave, PRD 5.7): never claimed by the delivery. A push written under
a run is kept too.

**The demonstration mailbox.** `GET /v1/demo/mailbox` and `/{id}`: the e-mails of the runs the
visitor holds, and in a free visit the ones their own requests wrote (owner's answer 4); never an
address outside the mailbox, a sign-up's account or code (but at a held run's client address: J3
played with it, PRD 5.7), another visitor's run. A sign-in code shows only for a held run's client
(point A) or, in a free visit, an account the visitor's own request created (answer 4), never for
a profile of the seed. Rendered by `composeEmail`, the code unsealed at that read only.

**A mark never leaves `core`.** Every JSON answer of those routes drops `visitorId` wherever a
read spread a row (`withoutMarks`): whoever holds a mark reads that visitor's mailbox.

**Caps.** A request with a mark on a demo profile counts the five features with a ceiling per
visitor (`visitor_action`), in a run (answer 2) or a free visit (the owner's card of 7 December
2026, « Oui, comme en parcours »); any other request, and the features with no ceiling
(translations, resyncs, contact requests), per account as before, since a new mark is free. A
ceiling per day over all visitors (`demo.<feature>_ceiling_per_day`, set in the CMS) counts
every use: assistant 400, video 6, readings 300, meeting packs 100, uploads 300; the video share
is 2. Both carried through a reset by `demo.carried_today`.

**The presenter's code.** `DEMO_PRESENTER_CODE` on `core`, 12 characters at least; without it
the full reset, the one gesture it guards (2026-12-15), is refused (`code: not_set`). Compared
in constant time, counted under a lock: three wrong codes from a mark lock that browser for 15
minutes, ten from an address lock that address, so one browser's mistakes do not lock the room;
with no mark, three per address (`app.presenter_attempt`, kept by the reset). `POST
/v1/{audience}/demo/presenter` checks it and answers what the gesture would erase; BO-94 asks it
first, keeps it 10 minutes in an HttpOnly cookie of its own path, sends it again with the
gesture. The reset runs with no mark, whoever asks; it keeps `app.visitor`, the attempts and the
carried caps, and erases the runs.

**Sign-in, the owner's four points** (accepted as proposed):

- **A.** The mailbox opens the codes of a run's accounts to whoever holds the run. Risk: whoever
  holds the run signs in as its invented client; nothing else.
- **B.** « Jouer ce dossier à plusieurs » is a capability: a 256-bit token, stored as a digest,
  valid until the run ends or the reset; asked again, a new token replaces it.
- **C.** The mark is a cookie on `Domain=1vest.app`, where every other cookie stays host-only.
  Risk: every subdomain receives it, and could set one it knows; the `vercel.app` addresses keep
  one mark per application.
- **D.** With a mark, 20 codes and 60 profile openings an hour per visitor, the IP's limits ten
  times higher (200, 600); without one, the IP's as before (20, 60).

## Reasons

- A setting read by column defaults rather than a value at each insert: a forgotten insert site
  would put a visitor's file in every other visitor's lists.
- A filter in each list rather than row security: a detail must still open.
- A redemption run per visitor: unique per fund and day, a shared run would leave the others'
  requests behind.
- Keeping by trigger, so that none of the paths that write the outbox can send a run's e-mail.
- Consent (PRD point 8, [V]): the build session reads the mark as exempt, serving only what the
  visitor asks for and a limit of free use (art. 82 of the French data protection act, CNIL
  guidelines on cookies); no audience measurement, no third party; D0 v123's sentence tells it.

## Limits

A position, a holding's value and a fund's totals are sums, not filtered: in a free visit, units
another visitor issued to a seed client count in what that client holds. A distribution of J8
reaches every holder (6.6), hence J8 follows J9's rule. A shared profile's assistant
conversations are shared. The mark is no identity: a client that sends a new one each time gets
the address's limits ten times higher and a share of each capped feature, bounded
by the day's ceilings, which it can spend for everyone; ten marks from a room's address lock the
presenter for 15 minutes. J8 and J9 make every player a companion: their lists and kept
e-mails are shared. Starts of `PREPARED`: 20 per mark, 400 in all per Paris day (CMS caps,
`start-cap.ts`), rechecked under the lock, then `429`; new marks spend the 400. Pieces are
stored under the lock, with a timeout.

## How it is held

`domain/demo/visitors.db.test.ts` (marks, the filter on lists, the bell, BO-92, totals, the queue
and a batch, a run per visitor, filtered sessions, runs, companions and the link's end, J9's end,
kept e-mails and BO-92's line, the mailbox and its codes, caps and ceilings, the presenter's
lock, the reset), `api/visitor-routes.db.test.ts` (codes per visitor, the layer's doors, no mark
in an answer), `api/portal-foundation.db.test.ts` (profiles per visitor), `api/visitor.test.ts`,
`packages/portal/src/visitor.test.ts` (the cookie, what is forwarded), `api/routes.test.ts` (the
anonymous list), `domain/db/migrations.db.test.ts`. G3: `steps.test.ts`, the portal's `guide/*.test.ts*`;
`demo/*.db.test.ts`, `reserve.test.ts`, `visitor-routes.db.test.ts` (pieces).
