# Her operations, their statement, a change of bank account, and the file's facts

Status: accepted (2026-11-30), under the owner's delegation of 30 November 2026, 12:46 UTC, in
the project thread of lot 2 (routes, fields and the contract's shapes are the sessions', with no
card). Amends the domain API. Issue #304 (lot 3).

## Context

The investor portal builds INV-23 « Opérations » (D1 `Operations`, `MOperations`,
`OperationsInstit`) with its exports, the PDF statement drawn in D1 v220 (`DocOperations`,
`DocOperationsEN`, frames.md 6.113), and INV-101's change of bank account on an approved file
(frames.md 6, « Changer de compte bancaire alors qu'un prélèvement est prévu »). `core` had the
ledger and the positions, a file's blocks and their codes, and an A4 renderer whose blocks are
never split.

## Decision

- **`GET holders/{id}/operations`**: one list, most recent first: the ledger's operations as
  the positions read them, and her orders still open (sent, not ended, no units yet), each
  shown only if the session reads the order. An LP team reads its client group's holders as
  one list, each line named by its entity. Filters `fund`, `type`, `year`, `entity`; a cursor
  (`date|id`, base64url) and `limit` (1 to 100, 50 by default); `filters` gives the values the
  list holds. A line: `date`, `type`, `fund`, `positionId`, `entity`, `subscriptionId`,
  `requestId` (a redemption request's, `redemption-request` ADR: her requests received or
  centralised, never one still to confirm, each a line of type `redemption` with `status`
  `redemption_requested`, « Demande reçue », or `redemption_centralised`; no firm reads them), `status` (an open order's), `unitsScaled`, `unitDecimals`,
  `navValue`, `amount` (a subscription with its entry fee), `currency`, `heldScaled` (a
  distribution's units held on its date), `cumulative` (a distribution's total, and its amount
  per unit as a decimal string of euros, as the reports and `navValue` give it), `dated` (a
  distribution a fund event paid, BO-80 or BO-82: a payment of its own day, not the reports'
  cumul; its `cumulative` then gives that payment's amount per unit, and the screens name it
  « Distribution », « Reçue »), `example` and `navKind`. A page holds 100 lines at most, as every list of the API.
- **`example`** is true on a row the seed laid: its id is a version 5 UUID (`seed/ids.ts`),
  where a row the app makes has a random one. It carries the « Exemple de démonstration » of
  D1 `Operations` without a column. **`navKind`**: `nominal` when the unit value equals the
  class's published nominal, else `nav`; null without a unit value.
- **Exports** with the same filters: `format=xlsx` for every holder; `csv` for an LP team
  (`;`, a BOM, a text a spreadsheet would read as a formula written as text); `pdf` for a person,
  and to the investor only (the statement is addressed to her; D1 v220); else 400
  `format: not_for_this_holder`. `locale=en` writes it in English. The PDF is named
  `Releve-operations-YYYY-MM-DD.pdf` or `Transactions-statement-YYYY-MM-DD.pdf`, Paris day.
- **The renderer** gains three blocks: `table` (fixed columns in px of the 666 px page, split
  between rows, its header row repeated on each page it runs onto, a heading kept with its
  header and first row, a badge wrapped inside its column), `bullets` and `tag` (the dashed
  « Exemple de démonstration »). An open order's state is the investor's own label of its status
  (`status.investor.*`), as her order's page says it; D1 draws « À signer ».
- **INV-101**: `POST files/{id}/bank-account-code` sends a code (ten minutes, three attempts,
  « Renvoyer le code » replaces it); `PUT files/{id}/bank-account`
  `{ iban, bic, accountHolder, documentId, code }`, the e-mail code only, saves the holder's own version of the block once the code is checked, the code
  used inside that write. The four fields and the account's blocking points (its IBAN's check,
  the BIC's form, a company's account) are refused before an attempt is counted. The holder only, on a
  current approved file; elsewhere the block is open to her as any other. The file keeps its
  approval; the version reads `pending_validation` until it is validated, as what the
  back office enters on an approved file (backoffice-other-actions). The answer names the
  orders whose mandate this change ended (`suspended`), and opens the middle office's task
  `validate_bank_account` (one per file, the latest change). Its line is the staff's.
- **An account the back office enters** on a current approved file (D3 v133
  BO-21-saisir-banque: « {nom} le confirme avec un code dans son espace, puis la tâche « Valider
  le compte bancaire » s'ouvre au middle office ») is a change of account too. Its save sends
  N16 when it names an account; her code refuses its blocking points first, as her own change. `POST blocks/{id}/confirm` `{ code }`, the code sealed for a
  change of account (`bank-account-code`), confirms it in that write, by the holder in person
  only (403 to a preparer, a grant or her adviser, as on any current file); then, as her own
  change, the middle office's task opens (unless compliance validated it meanwhile), the
  mandates on the former account end (`accountChanged`), and the staff's line
  `file.bank_account_changed` says `entered: true` and the block, which the review reads, so
  the middle office validates or refuses it as hers. Without the code, 400 `code: required`;
  a file no longer current, 409, the code kept. The save's line marks it (`byCode`,
  `files/awaits-code.ts`), so an update opened since changes nothing: the code is asked on the
  current file whatever its status, and until it a mandate is signed on the last account she
  confirmed; « Tout est exact » (core's, the portal's by the file read's `awaitsCode`, and
  INV-101's « Rien n'a changé ») passes it by, so line 12 of an order signed meanwhile waits for
  her code, and line 12 does not count it (no order rests on it). A refusal of a later change
  never brings it back. One entered by her adviser, or on a file not approved (an update is
  compliance's to review), is confirmed without a code, by whoever confirmed it before.
- **The middle office's review** (INV-45, rule 5; D3 v119 BO-10-compte-bancaire, BO-41-compte):
  `GET files/{id}/bank-account-review` gives the account and the one it replaces (the latest
  version not itself awaiting a review), how it was confirmed, what it kept of the RIB's reading,
  five checks (`holder_name`, `iban_valid`, `sepa`, `iban_unique` against other holders' current
  accounts, `confirmed_by_code`), each `ok` or `review`, `validable`, the orders waiting for a
  mandate, and `plannedDebit`. Each decision names the `version` reviewed (else 400; a later one
  awaiting: 409 `superseded`). `POST files/{id}/actions/validate_bank_account` `{ version }`
  needs every check `ok` (else 400 `checks`): the version is `up_to_date`, validated by the
  session. `refuse_bank_account` `{ version, reason, sharedReason }`, both reasons required, 1000
  characters at most: the version is superseded and the one it replaced is the file's again, as
  a new version (D3 [P]); a mandate signed on the refused account ends; every order then
  waiting for a mandate, by debit still, turns to the transfer, holder and adviser told (N18).
  The task closes too when an account entered by the back office supersedes the change, or the
  file falls due for its update, which reviews the account. The
  holder and her firm read `sharedReason` on `file.bank_account_refused`; `reason` stays on a
  staff line. The middle office only, on a current approved file whose account awaits it.
- **The RIB read** (« Pièce d'abord »): `POST files/{id}/bank-reading` `{ documentId }`, a RIB of
  the holder (`category` `bank_statement_header`, as the subscription journey files it), on a current file open or approved, by whoever fills
  it (`file.fill`): `{ documentId, iban, bic, accountHolder, read }`, by the paper form's engine,
  in the day's share of readings. An IBAN is proposed only when it passes its check. The proposal's
  line keeps digests; the change of account's line says which fields it kept as read. The piece
  keeps its latest reading that read something, in clear, `document.rib_read` `{ accountHolder, iban }` (#218, the
  owner, 8 December 2026), for BO-21's line 9 only: the timeline keeps forever, a piece's column
  is replaced at each such reading; no read serves it but line 9's, to whoever reads the file.
- **The file's facts** (`GET files/{id}`, `holders/{id}/file`): `plannedDebit`, the next debit
  planned on her orders the session reads; `nextUpdate { dueOn, reason }`, the earliest of the
  review and a block's end of validity (`review` or the block's kind); a bank block awaiting its
  validation names the IBAN it replaces (`replacesIban`, D1 v223 DossierCompteEnvoye: the latest
  version not itself awaiting one); `suitability`, the latest that stands (not blocking, not past
  its end), an attestation with its adviser and the firm the adviser was in that day, the order
  it was for named only to a session that reads it. A test's (`type` `appropriateness`, D1 v225
  DossierDirect) adds `profiles`, the test that stands for each type of fund (`evergreen`,
  `closed_ended`; its latest attempt, not blocking, still valid: `{ liquidityProfile, result,
  doneAt, validUntil }`), and `untested`, the types with none; an attestation has both null. A
  test's end counts in `nextUpdate` (`reason` `appropriateness`). « Rien n'a changé » on a current approved
  file reconfirms the holder's blocks, not one someone entered for her and she never confirmed,
  pending or validated since (`confirmBlock` is its path),
  ends no mandate, and changes nothing else (`file.reconfirmed`).
- **The codes are the file's** (`purpose` `file`), so no migration, each sealed for its act: a
  code sent for a change of account never confirms the file, nor the file's code an account, if
  the status moves while one is live. The e-mail has its own words (`mode` `bank_account`).

## Consequences

- A validated account is the one a new mandate names (INV-57): the debit waits for it.
- A digest of a short field (a BIC, a name) on the reading's line can be guessed back; the line
  is the staff's, who read the account itself.
- Only the RIB reading feeds `rib_read`: BO-41's reading of the same piece reads a name and no
  IBAN, and its line keeps no name; a piece no RIB reading read shows the account's holder.
- `nextUpdate` and `plannedDebit` read the blocks and orders the session reads: an adviser not
  shown a direct order sees no debit warning for it.
- `example` reads an id: a row the seed lays must keep a seeded id to be marked.

## How it is held

`reads/operations.db.test.ts`, `reads/operations-pdf.test.ts`, `documents/pdf.test.ts`,
`files/bank-account.db.test.ts`, `files/entered-account.db.test.ts`, `files/account-review.db.test.ts`, `files/bank-reading.db.test.ts`, `subscriptions/checks.db.test.ts`, `files/file-facts.test.ts`, `files/file-facts.db.test.ts`,
`files/reviews.db.test.ts`, `email/compose.test.ts`.
