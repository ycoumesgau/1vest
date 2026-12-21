# A redemption's centralisation and execution

Status: accepted (2026-12-02). The schema is the session's to decide: the owner's « OK » on #74
covers lot 7's redemptions, and his rule of 30 November leaves the shape of tables, fields and routes to the session when they carry no
product stake. What they hold is drawn (the draft: D2) or written (the cap: 6.6, 5 % of the net assets); which net assets are entered is
the owner's (#439). The rules are foundations 6.6 and 7.5, VCE 3's article 10
(J5: `2026-12-08-journey-redemptions.md`); the screens are D1 v236 (`Rachat*`, `PositionRachat`), D2 v153 (`PAR-21-rachat*`) and D3 v145
(`BO-83-*`). It extends `2026-11-30-redemption-request.md`.

## Context

`redemption_request` holds a request until it is centralised; its ADR left to lot 7 what an
execution needs. BO-83 centralises a fund's requests of a month at once, may serve them under a
cap with a reason, then executes them at a NAV: the run has steps and a cap of its own, which no
single request can carry.

## Decision

- **`redemption_run`**: one centralisation of one fund (`fund_id`, `centralisation_date`,
  unique together and per visitor: guided-journeys ADR; J5's apart). Its status, an enum
  `redemption_run_status`, is `preparing`, then
  `centralised`, then `executed`; a run is not undone in the application. The cap (« Activer le
  plafond ») is `cap_ratio_bp`, the share of every request served, in basis points, with its
  reason (« Motif »), who set it and when, all four or none; it is set and removed while the
  run is `preparing`. `centralised_by`/`_at` and `executed_by`/`_at` record each step, and
  `nav_date` the NAV the run is executed at. Checks keep the cap whole and in 0 to 10 000, and
  the steps in order.
- **`adviser_firm_id`** on `redemption_request` (#562, the core track's answer): the firm
  whose adviser prepared it (PAR-21), kept as it was that day rather than read from today's
  memberships; null when she asked herself. Such a request takes the firm's units, one she asked
  takes her direct units first (#262). Only a prepared request is `awaiting_confirmation`
  (check `redemption_request_prepared`): one she asks is confirmed by asking.
- **A status `draft`** before `awaiting_confirmation`: PAR-21 saves the adviser's request as it is
  entered (« Enregistré à 11:02 », « Reprendre plus tard ») and sends it with « Envoyer à la
  cliente ». Only a firm drafts; the client and every list of hers never see a draft, and no
  run takes one. The checks name it as `status::text`: a value added to an enum cannot be used
  in the transaction that adds it, and the migrations run in one.
- **`redemption_request`** gains `reference` (« RACH-2026-00007 », unique; the screens name a
  request by it), `run_id` and `served_scaled` (the units the run serves it, all of them or its
  share under the cap, set together; for a request by amount, an estimate until its execution), `paid_amount`, `nav_id` and `operation_id` (the
  ledger line of type `redemption` its execution writes, unique) and `executed_at`. Checks: a
  request is `centralised` or executed exactly when a run took it; `executed` and
  `partly_executed` carry their line, amount and NAV (J5's:
  its own ADR), `not_executed` none; every executed status has its `executed_at`.
- **The link to the ledger lives on the request** (`operation_id`), not on `operation` as #562
  first proposed: there a check holds that an executed request has its line and amount,
  and the ledger keeps no column only one of its types fills.
- **`all_units`** on `redemption_request` (« Tout racheter », D1 `Rachat`, D3 « Toutes ses
  parts »): asked in units, every unit of her origin that no open request holds; check
  `redemption_request_all_units` keeps it to a request in units.
- **`fund_net_assets`**: a fund's net assets as published (`as_of`, `amount` in cents, its
  `source`), one row per fund and date, positive; the cap reads the latest. Only a published
  figure is entered (rule 9, #238): with none, or no `redemption_cap_bp`, the cap is
  unavailable (`cap: 'unavailable'`). VCE 3's `redemption_cap_bp` is 500, read in its rules
  (20 October 2026, articles 6, 10.1.2 and 10.3, as foundations 6.6 reads them); its net
  assets are not in the seed until the owner names the published figure (#439).
- **References** are numbered per calendar year, `RACH-{year}-{five digits}`, the next after
  the year's highest, under an advisory lock of the year; the unique index holds it.
- **Who withdraws**: she cancels a request she has not confirmed, or one received, until 5 pm on
  the day of its centralisation (6.6: « by the holder, before centralisation »); the firm only
  its draft, which she never saw. Once sent, PAR-21 draws no withdrawal by the firm.
- **Her code (#563)**: she asks a request, or confirms one her adviser prepared, with a code
  sent by e-mail, as an order's: six digits, ten minutes, three attempts, five an hour, the
  existing code e-mail (« Votre code de signature »), or Face ID in the app (#439). `signature_code` gains
  `holder_id` and the purpose `redemption` (`(purpose = 'redemption') = (holder_id IS NOT
  NULL)`); a new code spends the holder's earlier ones. The code is sealed for its act: the
  prepared request's id, or her request as she fills it in (class, kind and figure), so a code
  for 50 units never confirms 60, nor a request of another holder of the same user. The
  right (`redemption.request`) is checked when the code is sent and again when it is used.
- **Why a request is served in part or not at all** is not stored: the run's cap below 100 %,
  else the units of its origin found at the execution. The read serves it (`outcome.reason`:
  `cap` or `units_held`), with the share; the « Motif » to staff only.

## The figures (D1, D2, D3)

- **Units for an amount**: the most units whose value at the last NAV does not exceed the
  amount, to the class's fraction (the class's `redemption_rounding` `down`, VCE 3 article 10.1.2:
  « arrondie si besoin à la fraction inférieure »; D1 `RachatMontant`: 8 000,00 € at 166,40 € →
  48,076 parts); `up` and `nearest` when a fund's rules say so; never more than the units
  held. A value is units × NAV to the nearest cent, half up. A class whose rules give no
  rounding takes no request by amount (`amount: 'no_rounding'`), in units only, until the owner
  settles open point 18 (asked on #439).
- **The cap**: the room is the fund's `redemption_cap_bp` (5 % for VCE 3) of the last
  published net assets less what the fund executed in
  the calendar quarter; when the requests ask more, each is served the same share,
  `floor(room × 10 000 / asked)` basis points, its units rounded down to the fraction (D3
  `BO-83-plafond`: 74,15 %, 120 → 88,980 and 315,412 → 233,877 parts). The unserved part is not
  carried over (6.6): a request served nothing is `not_executed`, one served in part
  `partly_executed`. The share is fixed at the centralisation, on the last NAV published that
  day, and told then in units (D3 `BO-83-plafond` shows « 88,980 parts » before 5 pm). A request
  in units is served those units at the NAV that follows; when that NAV is higher, what is paid
  can pass the room by the change of price, and is not taken back. A request by amount is served
  its share of the amount, turned into units at the NAV of execution (#439: « the units are
  computed on the NAV of execution »): the units told at the centralisation are an estimate.
  The room counts the runs centralised in the quarter, by their centralisation date.
- **Served in part** (`servedInPart`): under the cap, or with fewer units than it was owed; by
  amount, what it is owed is the most units its share pays, the fund's rounding aside, so an
  amount rounded up then clipped by its last fraction is paid in full and `executed`. One
  clipped by what its origin holds is `partly_executed`, not « all the units » of 6.6, which
  speaks of an amount above the value of every unit she holds.
- **At the execution**, a request never takes more than its origin holds (#262, #562): one her
  firm prepared, the firm's units; one she asked, her direct units; the requests before it in
  the run already left. A request by amount clipped that way is `partly_executed`.
- **The dates** (not J5's): a request received in a month (Paris) is taken by the run of the last business
  day of the following month, 5 pm; « Dernier jour pour demander » is the month's last day;
  execution is at the first NAV after the centralisation, payment within a month of it
  (`domain/redemptions/compute.ts`; weekends only, no public holidays, as
  `payments/calendar.ts`).

## Consequences

- Executing a run writes, per request served, the `operation` (units out, amount paid, the
  NAV), the position, the outgoing `payment` linked by `operation_id`, the request's status, the
  timeline row and N19, in one transaction (rule 7).
- INV-23's lines keep their shape: a request shows as received or centralised until its
  execution, then as its ledger line. Its date becomes its receipt (her confirmation), not its
  preparation (`reads/operations.ts`).
- The outgoing `payment` of an execution is listed in BO-80 « Paiements à envoyer » (object
  `redemption`, D3 v153: « Un rachat exécuté … ajoute ici son paiement »), due a month after its
  NAV, and sent by « Simuler l'envoi » (`payments/{id}/send`).
- N19 tells her users of a request centralised or executed, and the firm's advisers when the
  firm prepared it while she is still its client: a firm reads only the requests it prepared,
  so it is not told of one she asked herself, even while she shows her direct orders.
- « Compte crédité »: the whole IBAN to whoever reads her file (`file.read`: she, the middle
  office), its end to everyone else (the firm, as the frames draw; a viewer of the holder).
  « Annuler ma demande » is offered to her signatories alone.
- A firm reads her position beside a request, and the terms of a new one, as it reads her
  units elsewhere (`access/firm-units.ts`): without her direct units while she hides them.
- The walks that take her direct units first (`access/firm-units.ts`, `reads/positions.ts`, the
  retrocession's ledger, `remuneration/compute.ts`) count against them only a redemption she
  asked; one her adviser's firm prepared takes the firm's units (#562).
- A firm reads the requests it prepared, its drafts included, never one she asked herself; she
  and the back office read every request but a draft (`reads/redemptions.ts`,
  `redemptions/reads.ts`).
- The routes, under `/v1/{audience}`: `holders/{id}/redemption-requests` (GET; POST, the firm's
  draft), `holders/{id}/redemption-terms`, `redemption-requests/{id}` (GET, PATCH a draft) with
  `send` and `cancel`, `funds/{id}/redemptions` (BO-83), `redemption-runs` (the preview),
  `redemption-runs/cap` (PUT, DELETE), `redemption-runs/centralise`,
  `redemption-runs/{id}/execute`; hers: `holders/{id}/redemption-code` (POST, the code),
  `holders/{id}/redemption-requests` (POST with `code` or a proof, her own) and
  `redemption-requests/{id}/confirm` (the same, prepared for her).
- BO-62 refuses to correct a NAV a redemption was executed at (`nav_used`, D3
  `BO-83-execution`), as one a centralisation used.
- N1 for a request her adviser prepared reads « Une demande de rachat a été préparée pour
  vous » : a notice's text is looked up by its code and subject first
  (`portal.notif.N1.redemption_request`), then by its code (#561), in the bell, INV-11, PAR-11
  and the push.

## How it is held

`domain/redemptions/redemptions.db.test.ts` (one refused row per clause of each check, each
seen red by removing it from the migration; the services, the run, a test per origin of #562),
`domain/redemptions/reads.db.test.ts` (the frames' figures read), `domain/redemptions/compute.test.ts`
(the frames' figures), `api/redemption-routes.db.test.ts` (the routes).
