# The evidence of the origin of the funds, read on its drop and given its origin at « Enregistrer »

Status: **accepted** (30 November 2026). The engine is the owner's (« Mistral, comme la
dictée », `2026-11-30-paper-form-from-the-adviser.md`). The shapes are the core track's: the
owner's standing rule of 30 November leaves the form of routes and contracts to the session,
and he validates the experience and the structuring choices only. They answer the partner
portal's asks on #239, built on D2 PAR-33-remplir. It amends `2026-11-26-domain-api.md` and
`2026-11-30-adviser-pieces-and-confirmation.md` (an adviser's piece, its source and its day).
No migration; no right added (below, Reasons).

## Context

D2 PAR-33-remplir (#183, #239) has the adviser drop the evidence of the origin of the funds,
read at once, its answers proposed for the group « Origine des fonds »; then choose « Origine
de la pièce » and « Date de réception », and save. A piece the adviser files with a source
other than `in_app` needs its day at filing, and the reading needs a document filed: the piece
is dropped before its origin is known. The row's « Retirer le document » removes a wrong drop.

## Decision

- **The reading**, `POST /v1/partner/subscriptions/{id}/evidence-reading` `{ documentId }`: a
  `source_of_funds` document of the order, while the adviser may fill for the client (advised,
  `awaiting_investor`, the group not accepted). It answers `kind`, a code of a closed list the
  portals say (`partner.evidence.kind.*`: `sale_certificate`, `notarial_deed`,
  `business_sale_deed`, `gift_or_inheritance_deed`, `bank_statement`, `payslip`, `tax_notice`,
  `other`), never the file's name, or `null`; `sourceOfFunds` (known codes, once each);
  `sourceOfFundsDetail`; and `read`, how many answers it gives (« n informations lues »). The
  proposal is answered, not kept: a reload reads again. Its line
  (`subscription.evidence_proposed`, staff only) keeps the codes and a digest of the detail.
- **The drop**: the evidence is filed `in_app`, then read.
- **« Enregistrer »**: `fill` takes `evidence: { documentId, source, receivedAt }`, alone or
  with answers. In the filling's transaction the document takes its source (one of the
  adviser's: `meeting`, `email`, `post`, `dropped_off`), the line `document.origin_given`
  (`{ source, receivedAt }`) is written, and the filling's line carries `evidence`. Refused:
  `evidence.documentId` `unknown` (not a `source_of_funds` of this order uploaded by this user,
  deleted, not a uuid) or `already_given` (no longer `in_app`); `evidence.source` `invalid`;
  `evidence.receivedAt` `required`, `invalid`, `future` (after the day it was dropped).
- **The marks**: the filling compares its answers with the latest reading of the evidence it
  gives, and of no other document: its line's `after` carries `reading: { documentId, kind,
  fields }`, each answer `read` or `corrected` (« Lu sur… », « Corrigé par vous »). A filling
  that gives no evidence carries no `reading`.
- **Foundations 11.1, point 3**: a filling whose answers are all as read and nothing else of
  the order is recorded with source `ai_proposal_accepted`. The origin given beside them does
  not change that: it is the document's, on its own line. A filling that corrects an answer or
  changes anything else of the order is the adviser's, each answer still marked.
- **The withdrawal**: `DELETE documents/{id}` from the adviser, body `{}` or `{ reason }`, for their
  own `source_of_funds` still `in_app`, while they may fill for the client (else the reading's
  refusals). Anything else, 404; an origin given, 409 `wrong_status` (`current:
  'origin_given'`). The line `document.deleted` (staff only) says `after: { withdrawnBy:
  'adviser', subscriptionId }`. Once given its origin, the middle office alone removes it, with
  a reason.
- **A read**: a document's `receivedAt` is the day of its `document.added`, or of its
  `document.origin_given` when that came later.

## Reasons

- `fill` + `evidence` rather than a `PATCH` of the document: the origin and the answers read are
  given at one « Enregistrer », in one transaction, on one filling line.
- No right added: the adviser gives an origin and withdraws with the right they hold on the
  order (`subscription.fill`) and as the piece's uploader, while it is still a drop of theirs
  (`in_app`); the back office's `document.delete` stays the staff's.
- A reading of another document is not what the adviser kept: marks from it would say « Lu
  sur… » of a piece that is not on the row.
- The day is not after the drop: a piece is in the app once it arrived.
- The timeline keeps forever: the proposal's line holds codes and a digest, never the text read;
  once kept, the detail is an answer of the order, on its filling's line.

## How it is held

`subscriptions/evidence-reading.db.test.ts` (the reading, the origin given, the marks, the
withdrawal), `evidence-kinds.test.ts`, `api/paper-reading.db.test.ts` (the routes, `evidence`
on the `PATCH`).
