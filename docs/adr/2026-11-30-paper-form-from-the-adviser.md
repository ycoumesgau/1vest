# A form signed on paper, and the automatic reading of a document on an order

Status: **accepted** (30 November 2026). The contract is the core track's to decide (« Tu
décides du contrat », #243); the engine is the owner's, on a card the same day (« Mistral,
comme la dictée »: « Bulletin, mandat et pièces lus par Mistral (OCR puis extraction), dans
l'UE, clé déjà posée, sans conservation »), for the paper form and « Remplir pour le client »
(#239). It amends `2026-11-26-domain-api.md`. No migration; no right added (below, Reasons).

## Context

D2 PAR-33 (v132, « Déposer un bulletin signé sur papier ») has the adviser upload the form the
client signed by hand, read it against the order, and file it; D1 6.94 shows the client
« Bulletin papier reçu », with nothing left to do online. The middle office alone records an
offline signature (foundations 7.4, rule 3; D3 BO-21, its task BO-94-file). D2 PAR-33-remplir
(#183, #239) reads the evidence of the origin of the funds the adviser drops.

## Decision

- **Two document categories** on `POST documents`: `signed_paper_form` and `paper_mandate`. A
  personal document of the holder, on a subscription: the adviser's on an order « À signer »
  (`awaiting_signature`); the back office's where `record_offline_signature` may run, with its
  right. Refused: the investor, or the back office without that right, 403; another status, 409
  `wrong_status`; no `subscriptionId`, 400 `required`; an `investorFileId`, 400
  `not_for_this_category`; a mandate on an order that does not pay by debit, 400
  `{ category: 'not_direct_debit' }`; a form waiting, 409 `paper_waiting` (the filing is
  recorded from its own scans). An upload opens nothing.
- **The reading of a paper form**, `POST /v1/partner/subscriptions/{id}/paper-reading`
  `{ documentId, mandateDocumentId? }`: the filing's refusals on the scans (`in_force`
  included) before anything is read, then `form` (what was read), `formChecks` (`subscriber`,
  `fundAndClass`, `amountAndFees`, `signature`), `formPages` (the page each, and `receivedOn`,
  was read on, or `null`), `formPageCount`, `mandatePageCount`, `mandate` (`signedOn` shown,
  not checked) and `mandateChecks` (`holder`, `account`, `signature`) or `null`, `conform`,
  `fields` (the checks not conform, `mandate.` before the mandate's), and `receivedOn`, the day
  in the box « Réservé au conseiller » of page 4 when it may be filed, else `null`. A check is
  `conform`, `differs` or `missing` (nothing read): names without case, accents, punctuation or
  word order; the fund by its name or short name; amount and fee exactly; signed, and dated
  from the attestation (the day the order came to « À signer ») to that box, else today; the
  mandate's holder, and its IBAN against the account of the holder's file.
- **The reading of an evidence** (#239), its origin given at « Enregistrer » and its
  withdrawal: `2026-11-30-evidence-read-and-given.md`.
- **Foundations 11.1, point 3**: a filing whose day is the day read is recorded with source
  `ai_proposal_accepted`; else it is the adviser's.
- **The engine**: Mistral Small 4 (`mistral-small-2603`, generally available, read on 30
  November 2026) on the EU endpoint, the dictation's key and host, through the AI SDK, no
  telemetry, eight pages at most, one retry. One call to `/v1/chat/completions` reads and
  extracts: Mistral's « Document QnA » « combines OCR with a language model through the chat
  completions API » (read 30 November 2026), the « OCR puis extraction » of the card. The scan goes inline, as a data URL, never through `/v1/files`.
  Without a key, or when it cannot read, a reading and a filing answer 503
  `reading_unavailable`; the domain itself files no form unread.
- **A daily cap** `demo.readings_per_day` (30), per account (`2026-11-29-demo-guards.md`): one
  share per reading request (a form and its mandate), spent before the engine is called, 429
  `{ feature: 'readings' }` past it; a filing spends one more, since it reads again.
- **An action** `file_paper_form`, the adviser's, on an advised order « À signer » with no form
  waiting: `documentId` (a `signed_paper_form` of this order, uploaded since it last came to
  « À signer »), `receivedAt` (a Paris day, from the attestation to today), and for a debit
  `mandateDocumentId` or `transfer: true` (the line says `paymentMethod: 'transfer'`). A mandate in
  force pays the debit: neither is taken (`in_force`, `mandate_in_force`). Refusals: a form
  waiting, 409 `paper_waiting`; 400 on `documentId` (`required`, `differs` with the checks),
  `receivedAt` (`required`, `invalid`, `future`, `before_attestation`), `mandateDocumentId`
  (`required`, `unknown`, `not_direct_debit`, `in_force`), `transfer` (`with_mandate`,
  `mandate_in_force`). Rights and all of these before the engine reads; the filing reads again,
  outside the register's lock, and keeps its verdict on the scans and the order it read only.
  It writes `subscription.paper_form_filed` with the order's fingerprint, opens the task, and
  tells the client N16.
- **A task** `paper_signature` (`middle_office`, timed by BO-94). It closes when the order
  moves; when the form filed or its mandate is deleted; and when the order changes from the one
  read, with the line `subscription.paper_form_voided`: a voided filing stays void, even if a
  correction gives the order back; the adviser files again.
- **A read**: every audience's read of an order carries `paperSignature`, `{ formDocumentId,
  mandateDocumentId, receivedAt, filedAt, reading }` while the order is « À signer » and holds
  a filing made since it last moved, on the order as it still stands, neither scan deleted;
  else `null`. While it waits the client does nothing online (signing code, signature, answers,
  declarations, change, cancellation): 409 `paper_waiting`, none offered (D1 6.94). `reading`
  (D3 BO-21-papier), on the filing's line too: `form`, `formChecks`, `formPages`,
  `formPageCount`, `mandatePageCount` as read, texts cut at 120 characters, `mandate` as
  `{ holder, signed, signedOn }` without its IBAN, and `mandateChecks`; `null` if none kept.
- **A request** `request_info` on an order « À signer » while a form waits: to its adviser only
  (`adviser_only`; else 409 `wrong_status`); the order stays « À signer », and the request is
  cancelled (`request.cancelled`, `after.cause`: `signature_recorded`, `order_moved`,
  `filing_voided`) when the filing ends or the order moves. `GET requests/{id}` says when a
  request stopped waiting and why (D3 v112): `closedAt` and `cause` (`answered` at its answer,
  else its line's), both `null` while open (and for `closed`, which nothing writes yet). For
  `order_moved` it adds `movedTo` (D3 v121 BO-21-demande-ordre-change: « La phrase de clôture
  nomme le nouveau statut »): the status of the order's first status line written by the same
  write, after the request's line and at its instant; `null` if none. That line read
  `subscription.signed_offline` makes the cause `signature_recorded`, which a signature recorded
  before 30 November wrote as `order_moved`. `movedTo` is `null` for every other cause. It is
  read from the lines and not stored on the request's line, so that a line already written reads
  the same; the order's status is on the subscription the caller already reads.
- **BO-21** passes the read's values to `record_offline_signature` (`documentId`,
  `mandateDocumentId`, `receivedAt`, `reading.form.signedOn` as `signedOn` once confirmed). A
  filing waiting is recorded from its own scans; a scan a filing named, voided or not waiting,
  is refused (`not_waiting`); a scan no filing named is a form received by post. `receivedAt`
  takes a Paris day, 12:00 UTC of it, kept between the order's opening and now: an ELTIF's two
  weeks start on the day the form arrived (6.1). An optional `signedOn` dates the signature
  row (`invalid`, `future`, `before_attestation`, `after_receipt`: attestation, else opening, to
  receipt; 12:00 UTC, kept between the two, the receipt first on the day of
  both); the filing refuses a day of receipt before the day read (`before_signature`). The
  `signed_offline` line says `signedOn: { day, as }` (11.1, point 3): `read`, `corrected` or
  `entered` (none read). Its source stays `post`: the action does more than accept the day.
  Without a mandate on a debit (threshold included), filed or received by post, BO-21 turns the
  order: `payment_method_changed`, cause `paper_without_mandate`, after `signed_offline`.

## Reasons

- Text columns and parameters: no migration. The adviser files with the right they hold on the
  order (`subscription.fill`), the back office uploads with BO-21's: no right added. Holding the
  client's online steps is the state D1 6.94 draws, not a right: the middle office records, and
  the back office may still correct or cancel (6.1); a correction voids the filing.
- Filing is an action, not an upload: a scan uploaded by mistake opens nothing.
- A request about a scan waiting leaves the order « À signer » (BO-24 moves it): D3 v107
  BO-21-papier asks it of the adviser while the form waits; moved, the filing would end.
- The reading proposes, a person decides (11.1): every check is shown; a form that differs, or
  unread, is not filed. The filing reads again rather than trust the portal. A scan can carry
  text meant for the engine; the checks and the middle office's review stay the safeguard.
- The engine runs outside the register's lock (it takes seconds); every refusal without it runs
  first, so no reading is spent on a filing refused anyway.
- The turn to the transfer waits for the signature (D3 v109 BO-21-papier-sans-mandat): a
  filing voided leaves the order as the holder chose it.
- A mandate in force stays: the holder signed it online, it pays the debit, and the method is no
  part of what the form's signature covers (`orderFingerprint`). A paper mandate beside it would
  be a second mandate for one order.
- `mandateChecks.account` tells the adviser whether the IBAN scanned is the file's. The
  fingerprint does not hold it: an IBAN changed after a filing is BO-21's to see.
- The timeline keeps forever: a spent reading's line names the scans only. The filing's line
  keeps the text read on the form, conform to the order, each answer by name and cut at 120
  characters, and the mandate without its IBAN, which the holder's file holds.
- A form is not signed after it came back: BO-21 refuses that day (`after_receipt`), so the
  check bounds the signature by the box of page 4, and the filing by the day read.
- A reading is close to the catalogue's `propose_prefill_from_document` (11.2), without a
  confidence: each check is shown instead.

## Retention at the provider

Mistral's zero data retention covers `/v1/chat/completions` across models but Labs and Public
Preview ones, and not `/v1/files` (read on 30 November 2026); Mistral Small 4 is neither. It is
an account setting: the owner gave a key of an organisation with zero retention and no training
(29 November 2026). [V] Not verified from here: whether it is active on that organisation; the
owner may check it in Mistral's console.

## How it is held

`documents/paper.db.test.ts` (filing, task, read, the client held, order changed, BO-21),
`subscriptions/paper-reading.db.test.ts`, `paper-checks.test.ts`,
`reading/mistral.test.ts`,
`reading/mistral-options.test.ts`, `api/paper-reading.db.test.ts` (routes),
`demo/caps.db.test.ts`, `documents/received.test.ts`.
