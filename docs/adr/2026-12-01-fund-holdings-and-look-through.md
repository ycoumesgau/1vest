# A fund's holdings, corrected by hand, and a holder's look-through (BO-63, INV-22)

Status: accepted (1 December 2026) by the session of « Claire copilot » (#437, step 2), for the
API shapes, which the owner leaves to the sessions (rule of 30 November). The estimate follows option C, the owner's choice on #437 (13 December
2026): no estimate from a weight on the portfolio's cost. It adds to `2026-11-26-domain-api.md` (nine routes). Three migrations: 0033, a line's
last source page (`source_page_last`, agreed on #485); 0034, a line without a weight (D3 v155,
#521); 0036, who wrote a line's English (`activity_en_by_hand`, #533). The import and the
machine translation follow D3 v151, v157 to v159 and core's notes on #533. The removal of a line added by hand and the basis
of a date added by hand follow D3 v154 and its answer on #485 (2 December 2026).

## Context

BO-63 lists the lines of a fund's latest report and lets the middle office correct one or add
one by hand (D3 v145 `BO-63-participations`, v151 `BO-63-ajouter`, v152 for the pages and the basis,
v154 `BO-63-supprimer-etats` for removing a line added by hand).
INV-22 shows a holder what they hold through their funds, with an estimated exposure (D1 v236
`Transparence`, v241 `TransparenceEtats` for its other states). Claire's
look-through tool (#422) already reads `fund_holding` for the same question. A correction in
BO-63 puts back what the report publishes (rule 9); BO-94's reset re-seeds `fund_holding`.

## Decision

- **Nine routes**, each a service of `apps/core/src/domain/holdings/`:
  - `GET /v1/{audience}/funds/{id}/holdings`: the lines of the fund's latest report date, by
    position, each with when it was imported, its last correction and, for a line added by
    hand, its addition (`{ at, by }` each, from the timeline), plus the fund's documents and the countries
    used, and each report date with its basis. Under `fund.manage` on the house, the right the fund's other edits take: the middle
    office and the administrator (the screen inventory names the middle office; the
    administrator's access is asked on #437's ext-request); 404 for anyone else, as for an
    unknown fund.
  - `PATCH /v1/{audience}/holdings/{id}`: « Corriger », any of `name`, `weightBp`, `sector`,
    `country`, `activity` (`{ fr, en? }` or null), `asOf`, `sourceDocumentId`, `sourcePage`,
    `sourcePageLast`. A line read from a document keeps one: its source cannot be emptied. Its
    date moves only to another report of the fund whose weights are on the line's basis
    (`invalid.asOf.other_basis`), and never before the latest report (`invalid.asOf.before_report`).
    `basis` changes the basis of every weighted line of the line's date, in one write with one
    timeline line per line changed, and only when every line of that date was added by hand
    (409 `wrong_status` `imported` otherwise, when a weighted line would move): an imported date
    keeps its document's basis. A `basis` that moves no weighted line changes nothing. A date
    with no weighted line has no basis to change: there `basis` is the first one, for the
    weight sent with it, whoever added the date's lines (D3 v155).
  - `POST /v1/{audience}/funds/{id}/holdings`: « Ajouter la participation », 201 with the line.
    `name`, `asOf` and `sourceDocumentId` are required: a line added by hand is still read from
    a published document (« Saisie à la main, d'après un document publié »). `weightBp` is
    optional (D3 v155, #521): a line added by hand may hold neither a weight nor an amount, and
    then has no basis; a `basis` sent with it is ignored and not logged. A weight's basis is the
    most common of the weighted lines at that date; at a date with no weighted line, « Le poids
    est une part de » sends `basis` (`nav`, `portfolio_value`, `portfolio_cost`), without which
    the weight is refused (`invalid.weightBp.basis_unknown`). A basis that differs from the date's is refused
    (`invalid.basis.mismatch`), and so is a date before the fund's latest report
    (`invalid.asOf.before_report`, checked first: the latest date is the one shown) or after
    today (`invalid.asOf.future`): a first line at a new date makes it the report every holder's
    INV-22 reads. A tie goes to the first basis in order.
  - `DELETE /v1/{audience}/holdings/{id}`: « Supprimer la ligne », 204, under `fund.manage`.
    Only a line added by hand (409 `wrong_status` `imported` for one read from a report, which
    is corrected, or replaced by importing the report again). The other lines of the date keep
    their weight and basis; the date's last line takes the date with it, and every view goes
    back to the latest date that still has lines. Nothing is sent to anyone; the timeline keeps
    the line (`fund_holding.deleted`, staff only, with every field before), so it cannot be
    undone but by adding it again.
  - `POST /v1/{audience}/funds/{id}/holdings/imports`: « Lire le document » (D3 v151),
    `{ documentId }`, a report of the fund (`annual_report`, `periodic_report`) in PDF, not
    older than the latest date (`invalid.documentId.not_of_fund`, `not_pdf`, `before_report`).
    202 with `{ id, documentId }`; the reading runs after the answer. One reading at a time for
    a fund (409 `wrong_status` `reading`), under the day's `readings` cap (429).
  - `POST …/imports/{reading}/keep`: « Garder les N lignes », only the fund's latest reading,
    read and neither kept nor abandoned (409 `superseded` for an older one, `ended` or `unread`;
    404 for a reading of another fund). The
    lines read replace every line at their date, each replaced line logged
    `fund_holding.deleted` (reason `import`); 200 with `{ kept, asOf }`. The date is the one the
    table states, else the report's own period, published with it (`invalid.asOf.unknown`
    without either), not before the latest date nor after today. Its optional `{ basis }` is the one the person
    checked (D3 v158), else the one read, with its page and words; weights with neither are
    refused (`invalid.basis.unknown`). The import line logs `basis`, `basisRead`, `basisBy`.
  - `POST …/imports/{reading}/abandon`: « Abandonner l'import », 204, the same states as `keep`;
    the lines do not change.
  - `POST /v1/{audience}/holdings/{id}/translation`: « Réessayer la traduction » (D3 v151, 5),
    synchronous, 200 with `{ id, outcome }` (`done`, `failed`, `capped`); 409 `no_activity`,
    `by_hand` or `translated` when there is nothing to translate.
  - `GET /v1/{audience}/holders/{id}/look-through`: INV-22, under `holder.read` through the
    positions read (`listPositions`), so whoever reads the holder's portfolio reads this.
- **Checks, in `core`.** A name of 120 characters at most; a weight an integer of basis points
  from 0 to 10 000, or null (migration 0034 drops `fund_holding_weight_or_amount`; a weight and
  its basis are still both set or both null, `fund_holding_weight_basis`); a sector of 80, a country of 60;
  an activity in French, with its English or without it while the machine translates it (never
  without it when a person wrote it: `fund_holding_activity`, migration 0036), a new text of 120 characters at most in French and 200
  in English (an activity published longer and sent back unchanged is kept), and none on a code
  name; a
  date; a document of this fund; a page from 1 to 2 000, and a last page after the first, which
  it needs (also a check of the table, `fund_holding_source_pages`). A refusal names the field
  (`invalid.name.required`).
- **One write path.** A correction writes only the fields that change, and one staff-only
  timeline line `fund_holding.corrected` with its author and the fields before and after; a
  correction that changes nothing writes nothing. An addition writes `fund_holding.added`, which
  is what marks a line as added by hand; a deletion writes `fund_holding.deleted`. A
  weight given to a line that had none takes the basis of its report's other lines, or, at a
  date with no weighted line, the `basis` sent with it; clearing a weight clears its basis. A line without a weight gives no exposure in the estimate.
- **The import of a report (D3 v151).** No new table: a reading is three staff-only lines of the
  fund's timeline (`subscription.document_read` with a reading id, which the `readings` cap
  counts; `fund_holding.read` with the lines read; `fund_holding.imported` or
  `fund_holding.import_abandoned`). The reading sends the report alone, inline, to the reading's
  model (`apps/core/src/reading/holdings.ts`), which gives each line as printed: what the
  report does not print stays null, a weight outside 0 to 100 % or a page outside 1 to 2 000 is
  dropped, a doubt is one of six codes, and the table is read to 60 lines. A reading that has
  not answered after three minutes (`IMPORT_RUNNING_MS`) reads as nothing read. `keep` and
  `abandon` run under the register's lock and read the reading's state inside it, so two
  concurrent calls leave one outcome. `GET …/holdings` serves the waiting reading (`reading`,
  `empty` or `read` with its lines) and what keeping replaces (`count`, `importedAt`,
  `corrected`, `correctedNames`, `added`, `retouchedNames`, `documentId`); a kept report's documents carry
  `keptAt`; the reading's `basis` as `{ basis, page, text }` (none without page and words).
  For D3 v157: the account's `readings`; `activityEnBy`, the last person who
  wrote an English; each date's `basisRead`, its latest import's `basisRead`, else a basis cleared
  from an imported line's weight that no person gave.
- **The machine translation of an activity (D3 v145, v151, 5).** `activity_en_by_hand` says a
  person wrote the English: the machine never overwrites it. A French changed under a machine
  English drops that English in the write's transaction; an English sent emptied hands it back
  to the machine (D3 v157). After the answer, the route asks the reading's model
  for the published French alone (`apps/core/src/reading/translation.ts`), outside any
  transaction, and saves the English only if the French has not changed meanwhile. Each call
  writes one staff-only `fund_holding.translated` line (`done`, `failed`, `capped`), which the
  `translations` cap counts (100 a day, #489). A line waits (`translation: running`) until its
  call ends, or five minutes (`TRANSLATION_RUNNING_MS`, the function's `maxDuration`); then it
  reads `failed`. Every reader outside BO-63 (INV-31, Claire's fund tools) gets the French where the English is missing.
- **The estimate.** A line's exposure is its weight times the value of the holder's position at
  its latest NAV, when the weight is a share of the fund's net assets (`nav`) or of its
  portfolio's value (`portfolio_value`). A share of the portfolio's cost (`portfolio_cost`,
  Founders Club) is not a value: its line keeps its weight and reads « Non estimée »
  (D1 v241; option C, the owner's choice on #437, 13 December 2026; `ESTIMATED_BASES`).
  Claire's tool reads the same function
  (`estimateCents`), so the page and Claire give one figure. Lines are grouped by name, case aside, across funds, and sorted by exposure,
  the lines without one last.
- **Coverage.** A held fund with no line says whether its sectors are published and the date
  of its latest report.
- **A source is given only when it may be read.** The look-through gives a line's document id
  only when the session's `document.read` allows it; the page then links « Rapport au … ».

## Consequences

- BO-63 lives at `/fonds/{id}/participations` in the back office; its way back leads to « Fonds
  et VL » until BO-61 is built (#493).
- BO-63's import is a page of its own, `/fonds/{id}/participations/import`, whose step is the
  one `core` holds; it reads `core` again every few seconds while the reading runs.
- D3 v157 to v159's states are built; what they do not draw is asked on #534 (7 to 12).
