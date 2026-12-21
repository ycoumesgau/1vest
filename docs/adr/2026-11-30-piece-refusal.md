# A piece refused for a reason, asked again of whoever provided it, and read first

Status: accepted (2026-11-30). The coordinator's ask of 30 November (D3 v123, the kit's refusal
panel: « un motif parmi les 8 du kit, un message à qui a fourni la pièce, et un commentaire
interne ; le refus ouvre une demande à celui qui a fourni la pièce ; servir le motif proposé par
la lecture automatique »). The eight reasons, their order and their wordings are D3's; what the
reading proposes and when it runs are BO-41's (back-office PRD), on the owner's decisions of 28
November (« de la prélecture des pièces », « proposer quelque chose pour vérification humaine »)
and 30 November (Mistral reads the pieces). The shapes of the body, the columns, the request and
the reading's route are the session's. It amends `2026-11-26-domain-api.md` (the body of
`requirements/{id}/actions/reject`) and `2026-11-29-demo-guards.md` (the readings' cap).

## Context

A refusal took a free text, stored as `requirement.rejection_reason`, and sent N3 to the item's
addressee. D3 v123 draws a panel: a reason among eight, a message prefilled from the reason and
sent to whoever provided the piece, an internal comment; the reason the automatic reading
proposes is chosen first (BO-41 « Lecture automatique »).

## Decision

- **The body** of `POST requirements/{id}/actions/reject`: `reason`, one of `illegible`,
  `incomplete`, `expired`, `too_old`, `wrong_person`, `declaration_mismatch`, `wrong_type`,
  `other` (`files/refusal.ts`); `message`, at most 2,000 characters, required for `other` (it
  has no prefill), otherwise what the screen prefilled and the reviewer kept; `comment`,
  optional, as long. The core stores what was sent and writes no text of its own (AGENTS.md
  rule 1): without a message, the screens say the reason in the reader's language.
- **An unknown reason**: a `reason` that is not one of the eight is refused, 400
  `{ fields: { reason: 'unknown' } }`. A refusal typed freely, with no code, is sent as `other`
  with its words as the message.
- **The columns**: `requirement.rejection_code` (the eight, by a check), `rejection_reason`
  (the message) and `rejection_comment`. A rejected item holds a code or a message (the check
  `requirement_rejected_has_reason`). The comment is the back office's: `shownRequirement`
  gives it to staff only, the line `requirement.rejected` carries the code and the message,
  never the comment, and a staff-only line `requirement.rejection_noted` keeps it.
- **Whoever provided the piece** is its uploader when an investor of the holder's team
  (preparer or signatory) or an adviser of its firm; a piece the back office filed goes to the
  item's addressee if of the team, else to the first of the team. The back office reads
  `refusalTo` (`investor`, `lp_preparer` or `adviser`) on each item waiting for a decision, so
  that the panel picks its wording. The item's `rejection_reason` is the reason the client
  reads as hers: an adviser's message, worded to the adviser, stays in the adviser's request
  and the item's stays null. That request is the file's or the order's, read by whoever reads
  them, as every request is.
- **The refusal opens a request** to that person (`template_key` `requirement.rejected`,
  `subject` the item's kind, a code the screens title, `requirement_id`, the file or the
  order), with the message as its first message when there is one, a `request.opened` line, and
  N3 (to an adviser, the client's page). A piece refused again while that request is open adds
  to it: one thread a piece. The request ends with its piece: answered by the new piece dropped
  on the item (`requirementId` at upload), closed when the item is accepted or waived without
  one; the order or the file then goes on as when any request is answered. The refusal itself
  moves neither; its open request counts, as any, when another one of the order is answered.
- **The reading of a piece** (BO-41): once a piece lands on an item, after the answer to its
  upload, under the uploader's share of the day's readings; a piece deposited in the journey
  and filed on its item when the file is sent, after the answer to the sending, under the
  sender's share, each piece no reading has yet spent a share on (the owner, 7 December 2026,
  #711; `readFilePieces`); the same, when compliance takes the file's review (BO-10), under its
  share, for a file sent before or a piece filed since; and again when whoever decides the
  item asks (`POST requirements/{id}/reading`; `file.decide`, or `subscription.check` on an
  order), under theirs. The share is counted and written under the register's lock before the
  engine is called (as `spendReading`). The engine of the paper form (Mistral, EU,
  `reading/mistral.ts`) reads whether the piece is legible and complete, its type, the name it
  is in, its days and a proof's postal code; the core proposes (`files/piece-reading.ts`), in the
  panel's order: `illegible`, `incomplete`, `wrong_type` (the types the item's kind takes),
  `wrong_person` (no name of the holder in it), `declaration_mismatch` (another date of birth
  or postal code than the file's, INV-42 rule 3), `expired` (BO-94's rule for French identity
  cards), `too_old` (a proof of address past BO-94's months, never the latest tax notice). The
  age is measured on the day the piece was filed (INV-42, rule 2); the block's own check
  (`checkBlock('contact')`) measures it on the day the block says it was received
  (`receivedOn`, D3 v138 « à sa réception »; the host's for a hosted person) when the back
  office entered the version (`backoffice_from_*`), else today: the holder's or the adviser's
  own `receivedOn` moves nothing. A holder whose file was
  approved before is not new: an expired identity or an old proof is then proposed for
  acceptance with a warning. An acceptance is proposed only of a piece read legible, of a known
  type, dated as its kind needs; otherwise no proposal, and what was lacking (`unread`,
  `missing`). An engine that fails says so (`unavailable`; 503 to the one who asked).
- **Served** to the back office beside each item, on `GET files/{id}` and on an order's
  `GET subscriptions/{id}/requirements`: `reading`, for the current piece, `running` (asked,
  not answered, for two minutes at most), `proposed`, `unread` or `unavailable`, with the rule
  applied and what it read that may be kept (`facts`: the type and the days). The staff-only
  line `requirement.read` keeps that: never a name, a date of birth or an address, which only
  the answer to the one who asked holds.
- **A proposal confirmed** as it was (the same decision, and for a refusal the same reason) is
  recorded with source `ai_proposal_accepted` (foundations 11.1, rule 3).

## Consequences

- Each reading is a paid call on Mistral, under the readings' cap the paper form's readings
  share (`demo/caps.ts`); a piece dropped spends one of its uploader's, and a file sent with its
  journey's pieces about three of its sender's (30 a day by default, a house parameter).
- A refused statement of the account opens a request, so a change of account waiting on it
  turns to the transfer a full delay after that request's reminder (N12), as with any open
  request on the file (`payments/service.ts`, `holderWaitEnds`), no longer one delay after the
  refusal.
- A file's request is not listed by the partner portal's client page today: an adviser's N3 on
  a file's item leads there (the partner thread is told).

## How it is held

`domain/files/files.db.test.ts` (the reasons, the message, the comment's redaction, the request
to the investor then to the adviser, one thread a piece, its end, an unknown reason refused),
`domain/files/piece-reading.test.ts` (each rule, its order, the unread, the day of filing),
`domain/files/fields.test.ts` (the block's proof aged at its reception, one to come not one,
by the back office's entry only; `files.db.test.ts` at the submission),
`api/piece-reading.db.test.ts` (the reading after an upload, running, rights on a file and an
order, the cap in a burst, the staff-only line, what is served and to whom, the confirmed
proposal, the pieces of a file sent, by its holder or the back office, or taken for review), `api/scenario-sb.db.test.ts` (the journey's pieces read at
the holder's confirmation, served beside each item), `reading/mistral.test.ts`, `db/migrations.db.test.ts`.
