# BO-82's notice deposited and BO-80's payments sent: class and refunds

Status: accepted (2026-12-01). An amendment of `2026-12-01-fund-events.md`, whose file is full.
The routes and fields are the session's to decide, under the owner's rule of 30 November 2026
(the shape of routes, fields and contracts is decided without him); BO-80's two points were
agreed with `core` on #508. Screens BO-82 « Déposer un document » (D3 v145 `BO-82-annonce`,
`-confirmation`) and BO-80 « À envoyer » (`BO-80-a-envoyer`). Lot 7 (#439).

## Context

BO-82 asks a notice to confirm a distribution or a call, and lets one be given at the
announcement; until the notice generated from a model (step 5), the middle office deposits a
PDF. BO-80 « À envoyer » names the class of a distribution's payment (« …, part A ») and its
filter « Objet » offers « Remboursements », the surplus refunded to its payer.

## Decision

- **A notice deposited** goes from the browser to `core`'s signed URL (as #185), under
  `funds/{fundId}/notices/`, a PDF within the upload size and the daily `uploads` cap, under
  `fund_event.manage`. `core` files it as a generic document of the fund, category
  `event_notice`, **the staff's alone (`staff_only`) and unpublished until an event names it**:
  announcing or confirming with it gives it to the fund's holders (`fund_holders`) and
  publishes it; a notice of one class, to that class's holders alone (#868). The fund's documents and their download follow the visibility, not the
  publication, hence both. A notice of one class is refused to an event of another, or of all
  classes. A key is filed once (`already_filed`).
- **A payment sent** carries a distribution's class (`shareClass`, from its entitlement; `null`
  for a statement or a refund).
- **A surplus refunded** by `refundSurplus` is listed by `object=refund` under « Envoyés » only:
  `status: 'sent'` in the read while the payment keeps `refunded`, with its holder, its order
  (`subscription: { id, reference }`) and who refunded it, from the timeline row
  `payment.surplus_refunded` (`payment.refunded` is the refund of an order's incoming transfers
  on a cancellation). It was sent when it was written (`matchedAt`); the payments sent are
  ordered by `coalesce(sentAt, matchedAt)`, newest first, and paged on it.

## Reasons

- A notice published at its deposit would reach every holder of the fund before any event, and
  stay there when the form is left; foundations 6.5 files it for the holders at the
  confirmation.
- A refund is money the house sent; « Envoyés » is where the middle office looks for it, and it
  is never to send: `refundSurplus` writes it once it left.

## How it is held

- `apps/core/src/domain/events/backoffice-reads.db.test.ts`: the notice's rights (prepare and
  file), type, sizes, cap, key, a second filing; a holder of the fund neither lists nor opens
  it until an announcement or a confirmation names it, then does; a notice of another class
  refused; BO-82's reads beyond an event's facts.
- `apps/core/src/domain/events/outgoing-refund.db.test.ts`: a distribution's class, none for a
  statement, a refund listed as sent and never as to send, paging through payments sent at one
  time.

## Routes

Under `/v1/backoffice`: `POST /fund-events/notice-uploads` (`fundId`, `mimeType`, `sizeBytes`:
a key and a signed URL), `POST /fund-events/notices` (`fundId`, `shareClassId`, `key`,
`title`); `GET /payments/outgoing` gains `object=refund`.

## Consequences

- A notice deposited and left stays the staff's among the fund's documents: no holder reads it.
- An event cancelled after its announcement leaves its notice with the holders, as any
  published document of the fund; the cancellation tells them.
- A refund to a payer other than the holder names the holder; whether it should name the payer
  is asked of D3 on #509.
