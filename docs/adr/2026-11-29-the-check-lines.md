# BO-21: the fourteen lines of the check, « vu », and « Valider » held by them

Status: accepted (2026-11-29) for the routes and their shape, which the owner approved on
29 November 2026 (« Oui, toutes », the writes the portals asked of core, in the shapes they
propose: the back office's `GET subscriptions/{id}/checks` and
`POST subscriptions/{id}/checks/{n}/seen { comment }`, #138, #182). Lines 3, 10 and 12 complete,
as the owner chose on 29 November 2026 at 22:46 (Paris), « Tout compléter avant »: the next
dealing date, the acceptance of the concentration alert stored by core, the PEP status and the
beneficial owner on INV-50's card (D1 v171). Proposed, for the owner to change: the shapes
core gives them (the alert's route and read, `dealing`, a person's beneficial owner); how each line is computed and the three
parameters' defaults, the session's reading of BO-21 and D3 v92 (`BO-21-controle`, `-regarder`,
`-hors-parcours`); and how core holds « Valider » by them: the 409
`gate: checks` on `check` and on a takeover forward, a « vu » bound to its basis, a check
withdrawn when its lines open again.

## Context

BO-21 lists fourteen checks of a retail order, each with its source and its result when it is
not met: blocking, to look at, or information. A line to look at is ticked by the middle office
with an optional comment; a blocking line is never ticked. « Valider la souscription » is
available once no line blocks and every line to look at is ticked. Until this lot `check` only
refused while an order's requirement was open, and the back office drew the lines without data.

## Decision

- **The lines are computed on each read**, from the order, its fund and class, its signature,
  its suitability evidence, its readings and the holder's current file; none is stored. Each
  line is `{ n, code, result, params, seen }`: `result` `ok`, `look`, `block` or `info`; `code`
  names what the line found, for the back office's sentence; `params` are raw values, amounts
  in cents, fees in basis points, times in ISO 8601, for the screen to format.
- **« Vu » is a staff-only line of the timeline**, `subscription.check_seen { line, comment,
  basis }`, written by the middle office (`subscription.check`, back-office audience) while the
  order is `under_review`, on a line to look at only, the comment at most 1,000 characters. The
  basis is a hash of the line as shown (`code`, `result`, `params`) and of the order's amount,
  account and signature: a « vu » holds while both say the same, and the line is to see again
  once either changes. An order checked whose lines open again before its approval (a file
  cleared later) has its check withdrawn, `subscription.check_reopened { lines, checkedBy }`,
  staff only. A takeover forward to `approved` or after is refused the same way: a step back
  from `approved` keeps the check, and the lines may have changed under it. The latest
  « vu » of a line stands. No migration.
- **`check` is refused with 409 `{ error: 'gate', gate: 'checks' }`** while a line blocks or a
  line to look at is not seen, after the open requirements' refusal. The subscription's
  `actions` still lists `check`: the back office makes « Valider » available from the lines,
  and counts the tab's points from them; core refuses an early `check`.
- **Who reads**: the back office's staff who read the order. The portals get 404. An LP team's
  order is 400 `{ channel: 'institutional' }`: BO-22's lines are not built.
- **The lines**:
  1. The amount: the class's minimum on its basis, the fund's floor; none blocks.
  2. The class open to the holder (both: `2026-12-02-share-class-eligibility.md`).
  3. The fund `open`, open to subscriptions, and its subscription period not over when the
     calendar gives an end; with the next dealing of the fund's rule (`params.nextDealing`, the
     instant, and `dealingDate`, the day), where its documents set one: VCE 3, Thursday at noon,
     Paris time (regulation, 9.1), the seed's `dealingCalendar.rule`. Noon itself is that week's;
     public holidays are not counted (`payments/calendar.ts`). A fund with no rule in the seed:
     `open_no_rule`, no date.
  4. The KID opened, and each document given to the signatory (`given`; the form too) read
     before the signature (D3 row 25). `orderAt` is given, not compared: the adviser enters the
     order before the client can open the KID. `regulationEdition`, the month of the
     regulation's `publishedAt` (the edition it prints). A paper form: `ok`, `paper`.
  5. The six groups accepted; a paper form carries its declarations: `ok`, `paper`.
  6. The signature gate: method, time and signatory, or the paper form.
  7. Advised: the adviser's attestation with its report. Direct: the latest test appropriate,
     or its warning acknowledged; for an ELTIF, its express consent and its suitability
     statement filed (`params.statement`).
  8. Advised: the fee within the class's cap; direct: the house's. With `class`.
  9. Always to look at, as D3 draws it: the account's holder against the holder's, the
     method, a debit's mandate; for a file reader, `iban` and `documentId` (the latest bank
     statement header not refused), and `ribHolder`, `ribIban`, its RIB reading (`rib_read`,
     #218).
  10. To look at above 10 % of the top of the declared financial investments' band (INV-52,
      rule 7, as the investor's alert reads it; BO-94). A band with no top (`over_…`) passes.
      Above it, `accepted` (`acceptedAt`, for the amount signed), `paper` (the form's own
      warning, INV-53 group 1), or `not_accepted` (no acceptance of the amount signed: an order
      over only since, or an older one): all look, since a signed order can no longer be accepted.
  11. To look at above 10 % of the bottom of the same band, the least the holder declared (rule
      8). D3, which wins over BO-21 and rule 8 (« declared wealth »), draws it on the « patrimoine
      financier déclaré » (`BO-21-regarder`, `-refus`, `-hors-parcours`). A band whose bottom is
      0 looks; one not declared looks, for 10 and 11. `band`, `base`: for a file reader only.
  12. Blocking while a block INV-50's card shows the holder (identity, contact, wealth and
      source of funds, tax residence, bank details with an account, since D1 v171 PEP status
      and beneficial owner) was entered for them (by the adviser, or by the back office but PEP)
      and is not confirmed. `count`, `kinds`: the blocks the session reads (PEP: compliance).
      A paper order's holder confirms on D1's `ConfirmerPapier` (#197), by `blocks/{id}/confirm`.
  13. To look at when the suitability block changed (a version after the first: a first answer
      is no change) within 30 days before the order was opened, or since (foundations 8.4, point
      4, « shortly before »: a month, a parameter like the other delays of BO-94).
  14. Information: an ELTIF's withdrawal period, its end and its days; otherwise `not_eltif`.
- **Three house parameters** (BO-94, the administrator's): `subscriptions.concentration_percent`
  (10), `subscriptions.wealth_share_percent` (10), `subscriptions.suitability_recent_days` (30),
  seeded; a percent from 1 to 100, days from 1 to 3,650. The second and third have no value in the
  PRD (rule 8 asks for a parameter; foundations 8.4 says « shortly before »): proposed.
- **The concentration alert** (INV-52, rule 7): `POST subscriptions/{id}/concentration
  { amount, threshold?, base? }`, the holder's own session only (never on behalf), before the
  signature; 400 `{ amount: 'changed' }` or `{ concentration: 'changed' }` when what the screen
  sends is no longer the order's alert, `{ concentration: 'not_over' }` with no alert. It
  writes `subscription.concentration_accepted { amount, basis }` once, a history line every
  party reads (no column); `basis`, a hash of the band's top and the threshold, is never served.
  The read carries `concentration { threshold, band, base, declaredAt, over, accepted } | null`,
  band, top and date for a reader of the file only, `accepted` while it covers the amount and,
  before the signature, the basis. Core refuses the code and the signature, 400
  `{ concentration: 'not_accepted' }`, while the order is over and not accepted.
- **The next dealing on the subscription's read** (INV-52, `order.cut_off`; INV-34, INV-57):
  `dealing { cutOff, dealingDate, rule } | null`, while the order lives and line 3 is open.
- **A person's beneficial owner** is a `beneficial_owners` block `{ ownAccount: true }` (D1
  v171: « Vous-même, pour votre propre compte »); a company's stays `{ owners: [{ personId,
  percentageBp }] }`; the PEP status `pep_status { isPep, closeToPep }`. Client 1 declared both.
- **The signatory's path in the services** (`readAndSign`, for the tests and the demo's
  checkpoints) confirms INV-50's blocks first, as the portal's « Tout est exact » does, one call
  of `blocks/{id}/confirm` per block. The checkpoints mark every line to look at seen
  (`seeAll`) before `check`, as the middle office does one by one.

## Reasons

- Computed, not stored: a line follows the order and the file as they stand, so a correction is
  seen at once; a stored result would need every write to keep it true.
- A « vu » bound to what the line said: the middle office ticked what it saw, and a changed
  account or amount is not covered by an earlier look.
- Line 9 always looks: D3 shows it so on every order, the piece in a side panel.
- Lines 10 and 11 read the bands as INV-52 reads them for the investor (the top) and, for the
  middle office, as the least the holder declared (the bottom).
- Line 12 counts what the holder can confirm on a drawn screen: since D1 v171, INV-50's card
  and `ConfirmerPapier` show the PEP status and the beneficial owner.
- The alert accepted before the signature, held by core: rule 7 says the investor accepts to go
  on, and a right is held on the server. Line 10 still looks once accepted, as D3 draws it.

## Consequences

- The back office (#138) shows each line's sentence from `code` and `params`, formats them, and
  shows 409 `gate: checks` on « Valider »; the label of `subscription.check_reopened` is
  added in `packages/i18n`. Its thread is told.
- An order signed on paper for a holder whose data the adviser entered blocks on line 12 until
  the holder confirms it, on D1 v171's `ConfirmerPapier` (#197, the investor portal's).
- The investor portal (#137) shows the gauge from `concentration`, sends the acceptance before
  the code, and adds the two rows to INV-50's card; until it does, an order over the threshold
  is not signed online. Client 1 declared both herself (« Déclaré par vous »). Its thread is
  told.
- The other retail funds get a dealing date once their documents are in the seed: #200.
- Not built: BO-22's lines.

## How it is held

`subscriptions/concentration.db.test.ts` (the alert read, the band to the file's readers, at 10 %, written once, for its amount, the code and
the signature held, asked again after a change, the holder's alone, paper; the next dealing,
none without a rule or once ended), `subscriptions/dealing.test.ts` (Thursday at noon, Paris time, at noon
itself, across midnight and a change of offset), `subscriptions/checks.db.test.ts` (the fourteen lines of a signed order; « Valider » held until
line 9 is seen, who saw it and why, staff only; a line seen again once it changes; lines 10 and
11 above their thresholds, at 10 %, with no band and with no top; line 13; a check withdrawn,
and a takeover forward held; line 14 of an ELTIF; lines 1, 2, 3 and 8
blocking; line 12 on a paper form; lines 4 to 6 before the signature; a KID opened after it;
an LP team's order; who reads and ticks; line 9's piece), `subscriptions/direct.db.test.ts` (line 7 of an
ELTIF, its statement), `api/scenario-sa.db.test.ts` (S-A
through the routes: INV-50, the lines, the gate, « vu »).
