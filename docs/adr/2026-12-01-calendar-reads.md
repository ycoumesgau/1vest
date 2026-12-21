# The calendar's reads: what a holder, an LP team and a firm see dated

Status: accepted (2026-12-01). The routes and fields are the session's to decide, under the
owner's rule of 30 November 2026 (the shape of routes, fields and contracts is decided without
him). Screens INV-27, INV-25, INV-10 « Prochaines échéances » (D1 v236 `Calendrier`,
`CalendrierMois`, `MCalendrier`, `CalendrierInstit`, `Echeance`, `EcheanceRecue`,
`EcheanceAnnoncee`, `EcheanceAppel`; v239 `EcheanceAnnulee`, `EcheanceAppelRetard`,
`EcheanceAppelPaye`), PAR-27, PAR-10, PAR-25; foundations 7.5; open point 24. Lot 7 (#439).

## Context

Every dated line already lives somewhere: an event in `fund_event`, what a holder is owed in
`event_entitlement` and `payment`, a redemption in `redemption_request`, the next review of a file
in the file (`2026-12-01-fund-events.md`, `2026-11-30-redemption-request.md`). The investor and
the adviser need them as one calendar, and one event read for one holder.

## Decision

- **Computed on read, nothing stored**: `domain/events/calendar.ts` reads the lines of the holders
  the session reads, and one event for one holder.
- **Routes**, under `/v1/investor` and `/v1/partner`: `GET /calendar` (`from`, `to`, `holderId`,
  `fundId`, `kind`; on the firm's side `scope=mine|all` and `adviserId`; paged by `cursor` and
  `limit`): fund events, a redemption once its centralisation day is set, the next update of an
  approved file. `GET /calendar/{id}` (`holderId` when the session reads several): one event for
  one holder, with its lines, its commitment, its payments, the holder's units and the copy of its
  notice. The back office has neither (404).
- **No amount before it is fixed**: an announced or cancelled event and an assembly carry none,
  even with a per-unit amount typed (« Montant à confirmer »: nothing is computed ahead). A
  confirmed one sums the holder's entitlements; its lines and payments are shown only then.
- **A firm** never reads a direct line of a client who does not show her direct orders (its
  entitlements, units, notice copy; open point 24, as `firm-units.ts` holds it).
- **For a firm only**, each line carries `holder.gender` (`female`, `male`, from her civility;
  `null` for a company or no civility) for « suivie par » / « suivi par », and `restricted` (her
  current file is restricted, PAR-27-etats 5: no list of funds). The investor's lines carry
  `null` and `false`.
- **A call's commitment** is its committed amount, called before (the transfers matched, this
  call's left out) and with it (its own amount once confirmed). Its tranche is its rank among the
  fund's calls not cancelled; « first » is a distribution with no earlier one in the fund.
  « Called before » is the holder's matched transfers but this call's, so a later call already
  paid counts in it: the total stays true, and calls are paid in order. A commitment is only
  born of an institutional order (`confirm_commitment`), so a firm never reads one on a direct
  order; the calendar relies on that and does not filter commitments by channel.
- **An entity with no date** (`pending`, the unfiltered first page of an LP team only): one the
  team reads, with no fund date, and an institutional order still to sign that the session reads.
- **A call's payment** shows, beside its dedicated IBAN, a BIC as visibly fictitious as the IBAN
  (`DEMOFRPPXXX`, rule 9): no fund's real BIC is stored.
- **Late** is the portal's reading, not a status: a call to pay past its day in Paris.

## Reasons

- A stored calendar would copy what the event, the entitlement and the request already hold, and
  could drift from them; a holder's dates are few, so reading them is cheap.
- « Rien n'est calculé ni estimé » (D1 `EcheanceAnnoncee`) and foundations 7.5 show an amount
  only once 1vest confirms it.

## How it is held

- `apps/core/src/domain/events/calendar.db.test.ts`: what a holder, an LP team and a firm read of
  the calendar and of one event, through the event's life, and what each is refused.
- `apps/investor/src/lib/calendar.test.ts`: a line's words, its address, the order, « En retard ».

## Consequences

- A redemption is listed once its centralisation day is set. A firm lists those it prepared
  (`adviser_firm_id`, as PAR-21 and PAR-25 read them, #562), never one she asked herself (#439,
  2 December 2026); PAR-27's « Type d'échéance » offers it.
- The calendar feed (#101) reads the same lines.
