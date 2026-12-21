# Fund events: capital calls, distributions and assemblies (BO-82)

Status: accepted (2026-12-01). The schema is the owner's, confirmed on 28 November 2026 (issue
74: « le schéma des événements … confirmé tel que proposé », foundations 6.5); its shape, the
routes and the rules below are the session's to decide, under the owner's rule of 30 November
2026 (the shape of routes, fields and contracts is decided without him). Screens BO-82 and BO-80
« Paiements à envoyer » (D3 v140, frames.md 98 and 106 to 112); foundations 4.2, 6.5, 7.5, 12.1
(N17, E10), 14. Lot 7 (#147).

## Context

A capital call, a distribution or an assembly exists only once 1vest announces it: the
application never computes or estimates one (BO-82). The middle office enters it, confirms its
amount, and pays it or marks it held; each holder concerned sees it in their calendar and
reads what they pay or receive. Nothing held an event or what a holder is owed by one.

## Decision

- **`fund_event`**: the fund, one share class or none (every class), the kind
  (`fund_event_kind`: `capital_call`, `distribution`, `assembly`), the status
  (`fund_event_status`: `announced`, `confirmed`, `paid`, `held`, `cancelled`), the day it was
  announced and the day it falls due (always a day, as D1 and D3 draw it: foundations 6.5, open
  point 12, a reading [P] under the design freeze), the amount, the notice (a generic document of the fund, published and not kept for
  the staff), `example` (invented by the seed), its author, and when it was
  confirmed, closed or cancelled (by whom, why). Checks keep the amount to its kind, a confirmed
  or paid event with its amount and its time, an assembly with neither, each kind to its
  statuses, `closed_at` exactly on `paid` and `held`, and a cancellation whole.
- **The amount** is euros per unit for a distribution (`per_unit`, `numeric(18,6)` as a NAV) and
  basis points of each commitment for a call (`commitment_share`, 1 to 10 000). A call is made by
  tranches on a fund with commitments only (D3's examples, foundations 14), on the whole fund,
  since a commitment is to a fund, not to a class: announcing one on a fund with no commitment,
  or on one class, is refused. Its transfer only: every institutional order pays by transfer
  (foundations 9), so a call has no direct debit.
- **`event_entitlement`**: what one holder pays or receives for a confirmed event, its amount in
  cents and the operation once paid. Per unit: the units held in a class on the day of the
  confirmation, split by `origin` (open point 24 b): `direct`, those her direct orders bought and
  still hold (redemptions take them first, as `access/firm-units.ts` counts them), and `advised`,
  the rest; each part rounded on its own units. A call: one per commitment (`commitment_id`,
  `commitment_amount`), since a holder may commit twice to a fund (foundations 4.2 and 6.5 say
  one per holder: this split is a reading [P]). One per event, holder, class, origin and
  commitment (`NULLS NOT DISTINCT`); one payment per entitlement.
- **Rounding.** Units × euros per unit, and a commitment × basis points, in integers, rounded to
  the nearest cent, half up (`perUnitCents`, `shareCents`). An entitlement of zero is not made.
- **Announcing** is for a day to come, never a past one: a past event is history, not a
  calendar entry. An id that is no id is `unknown`, never an error of the database.
- **Confirming** asks for the notice (BO-82, « To confirm »: the one given or the one announced;
  generated from a template is a later step), locks `position` and `commitment` in share mode,
  computes the entitlements, and creates one payment per entitlement (`payment.entitlement_id`,
  foundations 6.5): a call's transfer expected (`incoming`, by transfer only, as every
  institutional order pays, foundations 9, to an IBAN of its own, visibly fictitious, built as a
  subscription's), a distribution's payment to send (`outgoing`). A call that would pass a
  commitment, counting what is called and what the fund's other confirmed calls still expect of
  it, is refused (`above_commitment`); so is an amount that reaches no holder. The notice is
  filed as a personal copy in each holder's documents (source `fund_event`), attached to her
  direct subscription when all her lines are direct, so that the firm reads it only when she
  shows her direct orders, as it reads that order (open point 24 b). A copy names its event
  (`fund_event_id`, #660: `2026-12-03-notice-event.md`). A preview
  (`GET …/preview`) computes the same without writing.
- **Paying.** A call is paid once each of its transfers is matched: `POST /payments/{id}/receive`
  simulates the holder's transfer for the amount expected (BO-80 « Simuler un virement reçu »);
  that commitment's called amount and a `capital_call` operation follow, on the class its order
  subscribed (the fund's first class for a commitment entered without one), with the units bought
  at the NAV in force that day, rounded down; BO-62 keeps that NAV (#596). A distribution is paid
  once each payment is sent: one by one from BO-80 (`POST /payments/{id}/send`, « Simuler
  l'envoi ») or all at once (`POST /fund-events/{id}/pay`, « Payer la distribution »); each
  writes a `distribution` operation of no units, one per holder and class whatever the origin
  of the units (the reads give its amount per unit from the units held, a firm its share). An
  operation is dated the day its money moved, sent or matched, not the event's day.
- **`payment_status` gains `sent`**, with `payment.sent_at`: an outgoing payment once it left (a
  distribution, a redemption, a statement paid). It is held to `outgoing` by a check.
- **An assembly** has no amount and ends `held` (« Marquer comme tenue »), once its day has come
  (D3: « La date est passée »; before, `not_yet`).
- **Cancelling** asks a reason and is allowed while no payment has moved: its payments, all
  still expected, are cancelled. Once one transfer is received or one payment sent, it is
  refused (`payments_moved`). BO-82 allows it « tant qu'elle n'est pas payée » but draws no state
  for money already moved; the design freeze has a lot code « la lecture la plus prudente »
  where a question stays open, and this is it: nothing is refunded or recalled. A cancelled
  event is not reopened.
- **Telling.** Announcing, confirming and cancelling send N17 (category `calendar`, which
  INV-103's « Calendrier de vos fonds » now governs; E10; a push) to the users with a grant on
  each holder or its group (not a grant on one subscription, which reads no calendar), opening
  `/portefeuille/calendrier`, and to its adviser, or its firm's members when it has none, opening
  `/agenda`, for a holder whose stake the firm reads (open point 24 a): a commitment, an
  `advised` entitlement, or units or a `direct` entitlement of a holder who shows her direct
  orders. What leaves names no amount, no fund and no
  document (rule 9). E10 is a template of the CMS beside E5 to E9 (`notice.E10`, and
  `notice.E10.partner` in an adviser's words), with N19's redemptions to come.
- **Rights.** `fund_event.manage`, on the house, for the middle office alone; it covers the
  reads of BO-82 and BO-80 « Paiements à envoyer » (a statement's row too: BO-84's data, read here by the same
  middle office) and the two simulations; sending a statement's adds `retrocession.run`.
- **Reads.** The list filters by fund, kind, status and « Paiement en retard » (a confirmed
  event past its day with a payment still expected), and counts holders, payments open and late.
  One event lists its lines, or for an assembly the holders convoked and whether each was told.
  « Qui verra l'échéance » counts holders, advisers and firms. `GET /payments/outgoing` is paged
  as every list of the domain API (`limit`, `cursor`), an amendment of
  `2026-11-25-domain-api.md`, whose file is full.
- **The seed** holds eight events, each `example`, in each state D3 draws (BO-82-echeances,
  frames.md 49), at D3's days counted from its canvas's (12/11/2026) and moved to the day the
  seed runs (foundations 14 [D]): CIP 10's distribution of 50 €, confirmed, due in 22 days, its
  payments to send; CI 2018's to confirm, its amount unknown; CI 2019's, 25 €, announced; IP
  2020's, cancelled; Scale-up IV's call of 10 %, late by seven days, and its assembly past, to mark
  held; VDL VIII's call of 10 % confirmed (its past: `2026-12-02-institutional-seed.md`);
  Climate Transition' assembly held. D3 draws CI 2019's paid: on a published fund, its operations
  would put a distribution no report publishes into portfolios (rule 9), so it stays
  announced.

## Reasons

- Integers to the cent, never a float: a holding of millions of units at six decimals per unit
  passes a float's exact cents; half up is how a cent is rounded everywhere else here.
- Payments at the confirmation follow foundations 6.5 and BO-82's second step, while D3's frame
  109 says « Payer la distribution » creates them; both are kept: 6.5 makes them, so BO-80 lists them as
  D3 draws it (frame 98, « Simuler l'envoi » per row), and « Payer la distribution » sends what is
  left; the event is paid by the last one.
- Counting the calls still expected keeps `commitment_called_not_above` from refusing a matched
  transfer later.
- The notice as a personal copy reaches each holder's documents by the reads they already have,
  with no new right.

## How it is held

- `apps/core/src/domain/events/service.db.test.ts`: rights, each refusal, each step, the
  payments and operations, the commitment, N17 and its e-mail, the reads, and the schema's
  checks (each one named by the insert it refuses), the split by origin, the copy a firm does
  not read, two commitments of one holder, the cancellation refused once money moved.
- `apps/core/src/domain/events/amounts.test.ts`: the rounding.
- `apps/core/src/domain/events/outgoing.db.test.ts`: a statement's payment listed, sent, paid.
- `apps/core/src/domain/seed/seed.db.test.ts`: every seeded event is an example and fits its
  fund, in each state, dated from the day of the seed; a confirmed one has its entitlements and
  payments, a paid call its matched transfers and operations.
- `apps/core/src/domain/db/migrations.db.test.ts`: the migration replays with no drift.

## Routes

Under `/v1/backoffice`: `GET|POST /fund-events` (`?when=coming|past`, `fundId`, `kind`,
`status`, `late=true`, paged),
`GET /fund-events/audience`, `GET /fund-events/{id}`, `GET /fund-events/{id}/preview`
(`?perUnit=` or `?commitmentShareBp=`), `POST /fund-events/{id}/confirm|pay|hold|cancel`,
`GET /payments/outgoing` (`?status=expected|sent`, `object=distribution|retro_statement`, paged),
`POST /payments/{id}/send|receive`.

## Consequences

- An event entered during a demonstration is real for the demonstration: not `example`.
- A statement approved (BO-84) is listed in `GET /payments/outgoing` beside a distribution
  (#430; `object`), due the day it was approved (no rule sets a later one, a reading [P]), and
  `send` pays it by `payStatement`, the same path as « Payer ».
- A late call is read from its due date: nothing reminds the holder yet.
- A cancelled event leaves the copies of its notice in the holders' documents, as what was
  sent to them; the event itself reads « Annulée ».
- A call's transfer is received for its amount only; BO-80's other cases (a wrong amount,
  another payer, an amount typed) on a call are a later step of lot 7. The seed's confirmed
  events carry no notice until the generated one exists.
- What the investor and the adviser read (INV-25, INV-27, PAR-27): `2026-12-01-calendar-reads.md`.
  Redemptions (INV-26, BO-83), the figures of 4.4 and the notice generated when no document is attached (screen inventory,
  « Notice of a capital call or of a distribution », P1) are later steps of lot 7.

## Not decided here

- Resolutions and the weighted vote of an assembly (P2).
