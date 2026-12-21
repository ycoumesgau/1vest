# The reads the three portals asked of core for S-A

Status: proposed by the core session of lot 1 (issues #136 to #139, 2026-11-29). These are reads
only: no table and no write, and no answer that existed changes, except that a list of orders,
an order, a holder and a holder's timeline carry more fields (for staff, her requests'
lines), and every timeline line and a holder's document its author's side, and that a run of a
centralisation on a date that is
not a day of the calendar answers 400 where it failed in the database. Ticket #139 sets these
reads as additions to the accepted contract of the domain API; a new write, a new table or a
changed contract goes to the owner first. They take the form of the domain API decision
(`2026-11-26-domain-api.md`) and follow `2026-11-29-screen-reads.md`. The rules below are the
session's reading, written for the owner to accept or change.

## Context

The partner portal (#136) has no list of the firm's clients (PAR-20) and no history of a client
(PAR-21 « Activité »). The back office (#138) has no preview of a centralisation or list of its
runs (BO-81), and nothing that tells the last restore of the demonstration (BO-94). Every list
of orders (PAR-30, BO-20, INV-33) and the investor's adviser card (INV-10) would need a call per
row to name what they show.

## Decision

- **`GET /v1/{audience}/holders`**: the holders the session reads, as the domain API decision
  lists every resource ("the same for holders"), in the lines of PAR-20.
  - One line per holder: in P0 a client in their own name is a household of one (partner PRD,
    foundations open point 20). Its name, its kind, its referent adviser, its current file when
    the session reads it (status, the day it was approved, next review, what falls due first and
    when, overdue), whom it
    waits on, its value at the latest NAV (euros, with the currency and the NAV's date) and the
    funds it holds.
  - In the partner portal, `?scope=mine|firm` as the dashboard, with the same default and the
    same `mine`. Elsewhere every holder the session reads.
  - Whom it waits on (`awaiting`), the first that applies:
    - `me`: an order in progress the session owns (`owns`), or a request to the adviser by name
      to the session or to no one (an investor: a request to the client);
    - `adviser`: another adviser, who owns an order by name or is asked by name; an order that
      waits on the adviser and that the session does not own;
    - `client`: an order owned by the client by name or that waits on the client (7.1), a
      request to the client, or a file marked to update or restricted;
    - `onevest`: an order owned by the staff or that waits on the house, or a file submitted or
      in review;
    - else `null`. A draft is to finish, not awaited (PAR-10). An order is counted only once the
      session reads it.
  - Filters: `?q=` any part of the name or birth name, without case or accents (100 characters
    at most); `?fileStatus=` a status of the file; `?awaiting=me|adviser|client|onevest|none`;
    `?referentId=`; `?fundId=`. The answer counts the lines in scope and those that match.
  - « Overdue » is a file to update or restricted, or a due date before today in Paris.
  - Ordered by last name (`fr` collation), a page at a time; the cursor is the sort key and the
    id of the last line. The lines are built for the scope, then filtered: the scope is one
    firm's book, and the house's is a few dozen holders in the demonstration.
  - Holders are narrowed by `holderScope`, then each holder, order and request on an order is
    checked by `authorize` before it counts. A file, and a request on a file, count where the
    session reads the holder's files by the list's condition (`holderScope` on `file.read`, the
    same rows as `authorize`): a line tells a file's status and dates, not the file, so the list
    writes no staff read in the register.
  - The referent's e-mail is the adviser's sign-in address, an alias of the demo mailbox: INV-10
    draws a way to write to the adviser, and the data hold no other address.
- **`GET /v1/{audience}/holders/{id}/timeline`** (PAR-21 « Activité »).
  - For a holder the session reads (else 404): the lines of each of its files, every version,
    and of each of its orders, newest first, paged by time and id. Each line names its subject
    (a file and its version, or an order with its reference, fund and share class `{ id, code,
    isin } | null`, PAR-21 « VCE 3, part A », #204, which the owner approved on 30 November
    2026), who acted and on whose behalf, with that holder's name. For staff, also every line
    of her requests « Être mis en relation », closed ones included, read with the right on the
    holder (BO-31 « Historique »; `2026-11-30-adviser-introduction.md`).
  - A file or an order is read through the timeline of that subject, so its rules hold: a
    subject the session cannot read gives no line; outside the back office, only the lines the
    client sees, and a reason only where it is shared; the lines only compliance reads, to
    compliance. A staff read of a file's history is traced on the file, as for its own history:
    the back office writes one `staff.read` line per file version and per read, which the
    next read of the history shows.
- **Every timeline line carries `actorSide`** (`investor`, `partner`, `staff`, or `null` for
  a line no user wrote), from the audience of its author's account (#235): the investor portal
  tells « Annulée par votre conseiller » from « Annulée par 1vest » whoever of the firm acted.
  An account has one audience and signs in only to it, so its side is the writing session's.
  The daily schedule writes as the administrator: `staff`. A line with no author, which no
  writer of an order or a file leaves today, has none. A holder's document, likewise, carries
  `uploadedBySide`, the side of the account that filed it (#240: « Déposée par votre
  conseiller »), a side only; `null` for a piece no account filed.
- **`GET /v1/{audience}/subscriptions`**: `?holderId=` keeps one holder's orders (400 if not
  an id). Each row of the list, and the read of one order, carry `holderName`, `fund`
  (`id`, `name`, `shortName`), `shareClass` (`id`, `code`, `isin`), `adviser` and `firm`
  (`id`, `name`). They are read once for a page: five queries, whatever its length.
- **`GET /v1/{audience}/holders/{id}`** carries `referent` (`id`, `name`, `email`, the
  adviser's sign-in address) and `adviserFirm` (`id`, `name`, `city`). The data hold no title,
  phone or colour for an adviser or a firm (#176). For the partner audience, `person` also
  carries `email` and `phone`, typed at the client's creation (PAR-24 « Coordonnées »); the
  firm's advisers already read them in the contact block. So does the person herself (INV-42
  [P]): her account's address and her sign-up's mobile, before her contact block is saved.
- **`GET /v1/backoffice/centralisations/preview?shareClassId=&cutOffDate=`** (BO-81 « Aperçu »).
  - What `centralise` would do now, written nowhere: the funded orders of the class, each
    `ready`, `withdrawal_period` (an ELTIF whose withdrawal still runs, with its end) or `held`
    (with the hard gate that holds it), its holder's name and amount; for a ready one, the
    units at that date's NAV and the remainder, computed as the run computes them
    (`unitsFor`: units rounded down to the class's decimals, the remainder in cents rounded half
    up); and the totals of the ready ones, with the currency.
  - The right is checked before the query: a session refused learns nothing of it. A cut-off
    date that is not a day of the calendar answers 400, here and in the run (`isDay`).
  - A day with no NAV answers `blocking: ['no_published_nav']` and no unit, as the run refuses.
  - The run takes every funded order of the class, whatever the date of its payment, and the
    preview does the same: the owner kept that rule on 29 November 2026 (#175; BO-81 0.20).
- **`GET /v1/backoffice/centralisations`** (« Lancements passés »): the runs, newest first,
  paged, with their date, author, fund, class, cut-off date, NAV and totals (orders, amount,
  currency and units, read from the lines each run wrote).
- **`GET /v1/backoffice/demo`** (BO-94): `lastRestore`, the last reset or checkpoint with its
  date, its author and the checkpoint's key, or `null` after the first seed of a deployment. A
  restore replaces the whole state, its own timeline line first, so the line read is the last.
  BO-94 draws the reset; a checkpoint is a restore too, so it is told the same way.
- The two back-office reads are refused as their run is: by `authorize` on `centralisation.run`
  and on `demo.reset`, with the same status.

## Reasons

- `awaiting` puts the session first: « Action attendue de : Moi » is the filter an adviser works
  from, so what the session itself must do wins. Another adviser comes before the client, as the
  firm scope must tell that a colleague holds the next step; 1vest comes last, since the house's
  steps run without the client or the adviser.
- A colleague counts as `adviser`, not `me`: counting a colleague's order as mine would send the
  adviser to an order they cannot act on.
- « Today » is the day in Paris for the clients list and the dashboard: the house's dates are
  Paris dates, and a UTC day would tell a file as due an hour or two late, or not overdue
  after midnight in Paris.
- The list is filtered in memory: its scope is one firm's book, or the house's few dozen holders
  in the demonstration, and the lines need `authorize` for each order and request, which SQL
  does not hold. A larger book would need the checks in SQL.
- The order is by last name: the PAR-20 canvas lists the clients that way.
- BO-94 tells the last checkpoint as well as the last reset: each replaces the whole state, so
  each is « the last restore » the screen tells.
- The remainder is rounded half up to the cent: it is what is paid back to the client in cents.
  This is a [V] point of BO-81, to confirm with 1vest's middle office.
- The list writes no staff read, and the history does: a list tells a status, a history tells
  what happened on the file, which is the file's own content.
- The preview mirrors the run: a preview that differs from its run would mislead. Neither
  checks « funded before the cut-off »: the published NAVs of the demonstration predate its
  payments, and the owner kept that rule (#175).

## How it is held

- The isolation matrix ("the reads of the adviser's client screens"): for every user of the
  fixture, the holders list, its lines the holders read (a partner's firm scope exactly those,
  `mine` by hand), a file only where it is read; a history iff `holder.read`, telling exactly
  the orders and files of that holder the session reads, and a line only staff read to the back
  office only; one holder's orders exactly those it reads.
- `reads/clients.db.test.ts` on the seed and its own test holders: Camille Vasseur's line, whom
  each holder waits on, overdue, the filters and the paging; her history as each audience reads
  it; the names of her orders.
- `reads/actor-side.db.test.ts`: each line's side as the client, the adviser and the staff
  read it and the holder's history gives it, a cancellation by the firm's administrator the
  firm's, a line with no author none; `files/reviews.db.test.ts`, the schedule's lines `staff`.
- `documents/received.db.test.ts`: a holder's document's side as the client reads it, the
  adviser's in the app too, a piece no account filed none; `api/answers.db.test.ts`, the
  upload's answer, from the session's side (an account has one audience).
- `demo/checkpoints.db.test.ts`: the preview of the funded checkpoint against the run that
  follows, the runs listed, a day with no NAV, and the refusals; `demo/demo.db.test.ts`: the
  last restore. S-A walks the new routes and their refusals of a bad query.
