# A redemption request, and its read for INV-23

Status: accepted (2026-11-30). The table and the read are the session's to decide: the
coordinator's ask of 30 November for the core of lot 3 (« il n'existe aucune table de demande de
rachat, alors qu'INV-23 doit montrer les « Demandes de rachat » … Prends ce schéma et la lecture
associée »), under the owner's rule of 30 November, 12:46 UTC: the shape of routes, fields and
contracts is decided without him, and he validates only the experience, a product decision or a
structuring technical choice. The statuses are foundations 7.5's, the screens D1's. Screens INV-23
(D1 v220 `DocOperations`, its first line « Demande reçue ») and INV-26; foundations 7.5.

## Context

INV-23 lists a holder's operations, and a redemption asked shows there before any unit leaves:
« Demande reçue » until the centralisation. Nothing held a request: `operation` records what
was executed. Asking, confirming, cancelling and executing a redemption are lot 7's (#147,
INV-26 and BO-83).

## Decision

- **`redemption_request`**: the holder, the share class, how it was asked (`kind`: `units`, or
  `amount` with the units as an estimate), the units in the class's smallest fraction or the
  amount in minor units, the currency, who entered it (the holder, or the adviser who prepared
  it) and when, when the holder confirmed it, the day of its centralisation once known, and its
  cancellation (when, by whom). Checks keep each kind with a figure above zero (a NULL figure
  refused too, by `COALESCE`), a confirmation on every status but `draft` and
  `awaiting_confirmation` (a request cancelled before it was confirmed has none), and a
  cancellation whole. Lot 7 adds `draft` (`2026-12-02-redemption-run.md`).
- **Its status** is foundations 7.5's, an enum `redemption_status`: `awaiting_confirmation`,
  `requested` (« Demande reçue »), `centralised`, `cancelled`, `executed`, `partly_executed`,
  `not_executed`. Lot 7 adds what an execution needs (the units served, the amount paid, the
  NAV) and the `operation` it writes; why a request is served in part is derived, not stored
  (`2026-12-02-redemption-run.md`).
- **`GET holders/{id}/redemption-requests`** answers `{ items, next }`, newest first, by
  cursor as every list: each request with its fund and class (code, `unitDecimals`) and
  `cutOffDate`, the day of the centralisation it is taken into, which INV-26 shows beside
  « Demande reçue » (foundations 7.5); null on a draft and on one awaiting her confirmation. It is served to the holder's own sessions and
  to the back office (`holder.read`), a draft excepted. Since lot 7 (#562, D2 v153 `PAR-21-rachat`),
  a firm reads the requests it prepared, its drafts included, and never one she asked herself:
  what it reads of her direct units follows her switch (#253). Since #739 (D1 v272, D2 v180),
  each line also says what INV-21 and PAR-25 write of it, all of it already in its detail:
  `preparedBy`, `estimatedScaled` (a request by amount until its execution, capped as the
  detail's), `operationId`, `executedAt`, `servedScaled`, `paidAmount`, `paymentBy`, `paidAt`.
- **The seed** holds the request of D1's example: Camille Vasseur, 50 units of VCE 3 A prepared
  by Julien Abadie on 26/11/2026 and confirmed on 27/11/2026, `requested`.

## Consequences

- INV-23's read of operations (`GET holders/{id}/operations`, its exports and the PDF
  statement) lists her requests received or centralised as lines of type `redemption`,
  `requestId` the request's id, its status `redemption_requested` (« Demande reçue ») or
  `redemption_centralised` (« En attente de la valeur de la part », 7.5), its units when asked
  in units and no amount before its execution; one still to confirm is not received yet. The
  line carries the status only, as D1 v220 draws it; the date of the centralisation is the
  request's (above). The line is dated by its receipt, her confirmation, not by the day her
  adviser prepared it (lot 7). A firm reads none there. It amends
  `2026-11-30-operations-and-bank-account.md`.

## How it is held

`domain/reads/redemptions.db.test.ts` (the read, its paging, and one refused row per check),
`domain/reads/operations.db.test.ts` (her lines only, none to confirm, none by amount with an
amount, none to a firm).
