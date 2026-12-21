# Attributions: a holding changes firm

Status: accepted (2026-12-05). Issue #575 (lot 8, #148). Screens: D3 v145 and v172
`BO-85-attributions`, `BO-85-changement`, `BO-85-attribuer`, `BO-85-sans-cabinet`, `BO-85-etats`.
Builds `2026-12-01-remuneration.md` (attribution rows, append-only) and
`2026-12-01-retrocession-run.md` (the quarter's run). Who sees the client after a change is the
owner's choice (decision card, 05/12/2026); the shape of the routes is the session's (owner,
30/11, #288).

## Context

BO-85 « Attributions » lets the middle office move a holding to another firm on the client's
written instruction, give a firm to units that came in by transfer, or keep them with no firm.
The remuneration follows the units (foundations 4.5), and an issued statement never changes.

## Decision

- **Routes**, under `/v1/backoffice` (`domain/remuneration/attributions.ts`), for the middle
  office only (`attribution.change`; anyone else 403 or 404, as the policy answers):
  `GET attributions`, `GET attributions/history?holderId&shareClassId`,
  `POST attributions/uploads`, `POST attributions/instruction-reading`,
  `POST attributions/changes`, `POST attributions/without-firm`.
- **Rows stay append-only.** A change closes the open rows of the firm left on the day before
  its effective day and writes the new firm's from that day, with the units and cost they still
  carried. A change never takes effect inside a quarter already issued (`issued_period`). The
  last issued quarter and the agreement are read in the change's transaction, which the global
  register lock (`register/lock.ts`) serializes with the quarter's issue.
- **The client follows her last holding** (owner, 05/12/2026). When her firm carries no open row
  of hers any more and has no advised order of hers still to settle, she becomes the new firm's
  client: `holder.adviser_firm_id` moves, the referent is cleared until the head names one
  (PAR-60), her direct orders' switch goes off as with any change of firm (#253), and she leaves
  her household for one of her own at the new firm. A `holder.firm_changed` line marks the day she
  joined: the new firm reads her switch's lines from then on (`joinedFirmAt`). Her file follows
  her, as every read of a client follows `holder.adviser_firm_id`; the old household's history
  says she left. While her firm still carries a holding of hers, or an order of hers in
  progress, only the rows move.
- **The same rule for every change to a firm.** A transfer given to a firm makes a direct holder,
  or one whose firm carries none of her units, that firm's client. « Sans cabinet » on her last
  holding makes her a direct client, in no household. « Sans cabinet » on a firm whose agreement
  ended moves no client: no instruction of hers asked for it.
- **She moves when the change is recorded**, her instruction signed. The effective day cuts the
  remuneration only: the former firm is paid to the day before, in statements it keeps.
- **The instruction** is a staff-only document of the holder, category
  `adviser_change_instruction`, filed in the same transaction as the change and its timeline
  line (rule 7). The reason typed and its author are read in the holding's history.
- **« Sans cabinet »** on a transfer writes a timeline line and no row: no retrocession is due,
  `resolvedTransfers` takes it out of « À attribuer » and of BO-84's anomalies, and it makes its
  line in « Changements de cabinet » (« Motif seul »). On a holding whose firm has no agreement in
  force, it closes the rows on the later of the last agreement end already come, the last quarter
  issued and the row's start (`closingDay`).
- **A transfer is settled once.** Its id is lower-cased before it is compared or written, and a
  transfer a row already carries (`carriesTransfer`) is refused, as one already settled.
- **A transfer names its giver** (migration 0046): `operation.transfer_kind` (donation,
  succession, sale) and `counterparty_holder_id`, on a transfer only (`operation_transfer_parts`).
  The receiving line names the giver, the giving line (its units negative) the receiver. « À
  attribuer » reads « Donation de …, client de … » from the giver's firm today, or « client en
  direct ». A transfer written before it names none, and its row says only that no firm was named.
  A giving line carries no attribution and is never settled (« Sans cabinet » answers 404): no firm
  is paid on units that left, as `seed.db.test.ts` holds for the seed's givers.
- **The model of the agreement** (PAR-03) is served by `GET /v1/agreement-model`, anonymous but
  for a portal's server only (`PORTAL_KEY`), as the five portal-only routes of the auth ADR's
  named list: the registration runs before any account exists. It takes no input and reads no
  data, so it is fixed, and each instance draws it once per language and year.
- **A quarter's share** counts each day of one firm once (`daysCovered`), whatever its rows
  overlap.

## Reasons

Moving the rows only would leave the new firm paid for a client it cannot see, and the old one
seeing a client who left it: the partner PRD keeps only the statements with the old firm. Moving
the client at the first holding would leave the old firm paid on holdings of a client it no
longer reads; an order in progress is such a holding to come, its units issued in its firm's
name (`payments/centralisation.ts`). « À attribuer » lists no conversion: the ledger has no
conversion operation (`operation_type`), so none can wait; one joins the list when the ledger
records it.

## How it is held

`apps/core/src/domain/remuneration/attributions.db.test.ts` (rights, issued quarter, the client
following or staying, a transfer settled once, the history's reasons), `attributions.test.ts`
(the days), `agreement-model-route.test.ts` and `agreement-pdf.test.ts` (the model's route and
cache), and `access/isolation.db.test.ts` (the matrix names `attribution.change`). BO-84 following
a change is held by `attributions.db.test.ts` through `previewRun`.
