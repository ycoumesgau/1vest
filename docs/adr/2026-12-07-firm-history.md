# BO-51 « Historique »: a partner firm's lines of the register, and their export

Status: accepted (2026-12-07). The shape of routes and fields is the session's to decide (the
owner's rule of 30 November, restated in the project's instructions). What the tab shows is
drawn in D3 v201 `BO-51-historique`, `-lignes`, `-etats`, `-390`; what « Exporter » holds is the
owner's choice of 7 December 2026 (« Ses lignes, avec les empreintes »). Issue #572 step 3e,
#851. It completes `2026-12-06-backoffice-firms.md`, which left « Historique » open.

## Decision

- **Who reads.** BO-51's readers: sales, the middle office and the administrator. Every other
  caller, and an id that is not an adviser firm, reads 404, as the record does. The lines of
  the firm's remuneration (statements, attestations, the agreement's suspension) are served
  only with `retrocession.read`; without it, their kinds are not offered either.
- **`GET /v1/backoffice/firms/:id/history`**: the firm's lines, newest first, 25 a page.
  - Query: `kind` (`agreement`, `statements`, `attestations`, `advisers`, `clients`,
    `suspension`, `profile`), `by` (`onevest`, `firm`, `auto`), `period` (`12m` by default,
    `30d`, `all`), `q` (from 2 characters, accents and case ignored, on the words a reader
    reads), `locale` (`fr` by default, `en`: the language `q` searches), `page` (from 1). An
    unknown value is a field error.
  - Answer: `items` (each line with its `action`, `occurredAt`, `timed`, `actor`, `detail`,
    `source`), `total` (the lines kept by the period, filters and search), `inPeriod`, `all`, `openedOn`, `lastOn`, `kinds`
    (those the reader may filter on), `page`, `perPage`.
  - A line is an entry of the register whose subject is the firm, one of its statements, an
    invitation to its team, one of its households, or a holder moved to or from it
    (`holder.firm_changed`, BO-85). Two lines are derived and recorded by no one, by
    « Automatique »: the day a version of the agreement comes into force (no hour), and a
    statement resumed by what lifted its hold (`after.lifted`).
  - A line keeps the amount before tax; a statement paid or repriced also carries
    `amountWithTax`. A repricing follows the firm's change of VAT regime: « Automatique »,
    whoever changed it. A firm's person acting for a client carries `forClient` (D3 v202).
  - A draft of the yearly attestation is the firm's: its saves are never served, and a draft
    version of the agreement is no version.
  - `openedOn` is the earliest of the agreement's first day, its rates' first day and the
    firm's creation day (Paris).
- **The words of a line live in `packages/i18n`** (`firm-history-words.ts`), with the
  derived lines' builder (`derivedLine`): the tab and the workbook say the same thing in the
  same language, as `bands.ts` and `of-firm.ts` already do for their own screens. The search
  runs on those words, so it finds what the reader reads.
- **`GET /v1/backoffice/firms/:id/history/export`** (`?locale=en`): an `.xlsx` of every line of
  the firm the reader is served since its opening (without `retrocession.read`, no statement
  or attestation), whatever the tab filters, oldest first. The integrity sheet says so.
  - Sheet « Historique »: the tab's columns, then « Détail » and « Rôle », then the register's
    number, hash, previous hash and hashed content; a derived line has none of the four.
  - Sheet « Intégrité »: the whole chain checked, and the register's last number and hash on
    the day of the export, labelled as the register's: the firm's lines are not consecutive,
    and only the export of the whole register (BO-91) proves that none is missing.
  - The export is an entry of the register, `register.firm_history_exported` (`firmId`, line
    count, last number and hash, whether broken), staff only. It is a `GET` that writes, as
    BO-91's export is; the back office calls it from a `POST` that checks the origin.
- **No migration.** The tab reads `timeline_event` and the tables it names.

## Consequences

- Sales and the middle office read, in the export, the hashed content of the firm's lines: the
  register's raw `before` and `after`, which the tab only words. It is the evidence the owner
  asked for; it holds nothing the tab's readers may not see.
- The export ignores the filters: a filtered file would contradict its integrity sheet.
- A new action on a firm needs its words in `firm-history-words.ts`; a test fails on an action
  with no key or an empty event.

## Not decided here

- « Contrôler par sondage »'s lines (step 3d) and a suspension's lift (no writer yet).
