# The back office's other actions on an order (BO-21)

Status: accepted (2026-11-30) by the core session of lot 2 (#210), API shapes the owner leaves
to it (30 November 2026, 12:46 UTC), asked by the back office's session for D3 v114's
« Autres actions » of BO-21. It amends `2026-11-26-domain-api.md` (fields of two writes and a
read, one route) and `2026-11-30-paper-form-from-the-adviser.md` (the reading served to the back
office). One migration: two values of `entry_source`.

## Context

D3 v114 draws four frames of BO-21 « Autres actions » that `core` did not serve:
BO-21-annuler (two reasons), BO-21-saisir-envoye (« Saisir pour le compte de » on an order
already sent: how it came, the day received, a reason), BO-21-reprise-personne (« Changer la
personne attendue », the status unchanged) and BO-21-papier when the middle office files the
scan itself (`paper-reading` read only the adviser's filing).

## Decision

- **`cancel` by the back office** takes `reason` (internal, `rejectionReasonInternal`) and
  `sharedReason` (shown to the client and her adviser, `rejectionReasonShared`), both required,
  as `reject` does. The client's and the adviser's own cancellation keeps its one reason, the
  shared one.
- **`PUT files/{id}/blocks/{kind}` by the back office** carries, beside `data`, the write's
  `{ source, receivedAt, reason }` of the domain API: `source` `email`, `post` or `phone`,
  `receivedAt` a Paris day not after today, `reason` at most 1,000 characters. All three are
  required for a back-office session (`400 invalid` names each one missing). The line
  `file.block_saved` keeps the source, `after.receivedAt` and the reason, which no client read
  serves. The block's own source says the channel: `backoffice_from_email`, and the two values
  added, `backoffice_from_post` and `backoffice_from_phone` (line 12 of the check reads all three
  as entered on her behalf). A piece stays in `data` with its own `source` and `receivedOn`
  (PAR-24); a phone call names none. By phone (D3 v127 « Saisir pour le compte de », source
  « Téléphone »), two optional fields say the call: `callee`, whom staff called (`client` or
  `adviser`), and `calledAt`, its hour in Paris (`HH:MM`) on the day `receivedAt` gives, so
  not to come when that day is today; either with another source is `phone_only` (a call is a
  phone's). The line keeps them as `after.callee` and `after.calledAt`, read with the line by
  whoever reads it, as `after.receivedAt` is: the client and her firm read who was called and
  when about her own file, which she confirms in her space; only the reason is staff's. Any
  other session's save ignores these fields.
- **`POST documents` by the back office** takes an optional `reason` (D3 v127 « Une pièce
  reçue, sans champ », whose screen asks it): trimmed, at most 1,000 characters, kept on the
  line `document.added` as its reason, which no client read serves. Any other session's is
  ignored: the adviser's piece says its own source and day (#183).
- **A piece received for an entry is held until the entry is saved** (the back office's ask of
  30 November, shape agreed with its thread; `documents/held.ts`). Filed by the back office
  under `correspondence`, by `email` or `post`, without a reason, it is `staff_only`, not
  published, its `document.added` line staff's, and no N10 leaves: a piece filed by mistake
  and taken back (DELETE, with its reason) told no one, the client nor her firm. Held, it
  answers no request and joins no file (400 `requirementId` or `investorFileId`
  `not_for_a_held_piece`); nor does a request's answer or an order name it (`notHeld`, the one
  condition every lookup of a holder's piece by id with no category of its own adds). The reading of BO-21 reads it held, and staff list it. The save that
  rests on it names it, `PUT files/{id}/blocks/{kind}` `documentId` (by `email` or `post` only,
  400 `email_or_post_only` otherwise): in the save's transaction it turns `holder`, published,
  with her line `document.added` (`published: true`), and one N10 (foundations 10; « une seule
  notification » read as one N10 at publication, not one at filing), N16 beside it when the
  block is hers to confirm, as for any entry by staff. Another block of the same letter may name
  it again: a piece of hers of `correspondence` published already is taken, no N10 again. The
  save comes by its piece's channel (an e-mail's by `email`), else 400 `documentId: other_source`. An id that names no piece of the holder, held or published so, is 400
  `documentId: unknown` and nothing is saved. A block's data names a held piece (`proof`) only
  when the save names it too: she is never asked about a piece she cannot open; or, on
  `identity`, when the save's piece is one face of `idDocument` and it the other (D3 v137
  BO-21-saisir-identite-recto, a card's faces received apart): by the save's channel (else 400
  `idDocument.…: other_source`), published with it, its own N10. With a
  `reason` (« Une pièce reçue, sans champ ») the filing is the entry: published at once. A held
  piece is also published alone, `POST documents/{id}/publish` `{ reason, receivedAt?, title? }`
  (D3 v136 BO-21-saisir-piece, asked by the back office's thread): staff with the right to file
  for her; `reason` as above, `receivedAt` a day not after today replacing the filing's,
  `title` (non-empty, 200 characters at most, else `too_long`) the one she reads; her line (`published`, the reason, on her behalf), one
  N10, and staff's `document.retitled` (`before`, `after`) when the title changed. 403 to staff without that right, 404 for no held or published piece of `correspondence`
  by e-mail or post, 409 `wrong_status` once published. Each publication also writes staff's
  `document.received` on the order and the file (`2026-12-01-received-piece.md`).
- **On a person's approved file** (D3 BO-21-saisir-envoye: the order keeps its status, the
  client confirms in her space, line 12 waits) the back office's save is taken: the file keeps
  its approval (the middle office never decides the file gate, BO-21), the new version is
  `pending_validation`, waits on her confirmation, and on compliance's next review; an account,
  on her code and the middle office's task (operations-and-bank-account). Put to the
  owner on 30 November 2026 with this option recommended; an entity's approved file stays
  closed (its blocks wait for S-C). The seeded clients' files are approved.
- **`GET files/{id}`** carries `staffEnters: BlockKind[]`, « Ce que vous saisissez »: for a
  back-office session whose roles fill a file, on a person's file open to staff (draft,
  information asked, update due, submitted, in review, approved), every person block but the PEP block
  (BO-31); empty otherwise, and for any other session.
- **`GET subscriptions/{id}/expected-people`** answers `{ people: [{ role, userId, name,
  firmName, current }] }` for whoever may take the order over (`subscription.take_over`; 404 or
  403 otherwise): `middle_office` (the team, `userId` null), each `adviser` of an advised order
  (`adviserUsers`: the order's adviser while a member of the firm, else its members; a name and
  the firm's name), `investor` (the holder's name, `userId` null), in that order; `current`
  marks whom it waits on. Empty for a draft (its initiator's alone, 7.1), an institutional order
  (the roles of its path) or an ended one.
- **`take_over` with `owner`** (`middle_office`, `adviser`, `investor`) and, for an adviser,
  `ownerUserId`: the pair must be one the route lists (`400 { owner: 'not_expected' }`), and
  `to`, when given, the current status (`{ owner: 'status_unchanged' }`); refused while a form
  signed on paper waits (`409 gate paper_waiting`: its task stays the middle office's). The status stays; the
  order's `ownerRole` becomes the party, `ownerUserId` the adviser or null, and the timeline
  line is `subscription.taken_over` with the reason. Without `owner`, `take_over` is as before.
- **Who is told**: when the order is handed to one person (`ownerUserId`), that person is
  notified, not every user of the party (a takeover naming a user told the status's party
  before). A party named with `owner` gets the notice `OWNER` (an action waits, E5), not the
  status's (« ready to sign » is the client's). The notice carries no reason.
- **`POST subscriptions/{id}/paper-reading` by the back office** reads the scan of a form the
  middle office files itself, where it may record the signature: the right and the statuses of
  `record_offline_signature`, a paper request not waiting; the adviser's reading is unchanged.

## Not done here

- BO-21-annuler's « a payment already received creates a refund task »: a cancellation refunds
  at once, as before this record (`refundPayments`), and opens no task. Owed, its issue named in
  the pull request.

## Reasons

- One write per act, with the reason and the source on its own line (rule 7; foundations 4.3).
- What staff may enter is `core`'s to say (one list, the PEP rule in one place).
- The party named comes from one list, read with the write, so a portal cannot hand an order to
  someone the order does not know.

## How it is held

`apps/core/src/domain/subscriptions/backoffice-actions.db.test.ts`: the two reasons and what the
client reads; the scan read by the middle office, refused to compliance, on an order not to
sign and while the adviser's filing waits; a save refused without source, day or reason, a
future or impossible day, a reason too long; the line's source, day and reason, the block's
source; whom and when, by phone only, among the two, an hour of the day not to come, a late
call of the day before, kept on the line, ignored from the client; a piece's reason (and
`documents/received.db.test.ts`, `api/backoffice-actions.db.test.ts`); a held piece unseen
by the client and untold, listed to staff, taken back with a reason and then published by no
save, published by the save that names it with one N10 and named again by another, refused by phone, from another holder, as a request's piece, a file's, a request's answer or
an order's, or in a block's data alone, beside another held piece or by the holder or her adviser, once taken back after its publication, and one with a reason published at once; an e-mail's piece saved by post and a letter's by e-mail refused `other_source`, another piece `unknown`; a card's other face held published with the entry (its line, its N10), by another channel refused, published already or the holder's carried, named by the holder refused (`documents/received.db.test.ts`); a held piece
published alone with its reason, day and title, on her behalf, once, refused without reason,
with a bad day or a blank title, to sales (403), another audience, a deleted, in-app or other
piece (`documents/publish.db.test.ts`); an approved file kept approved, with no compliance task, by a save; `staffEnters`
without the PEP block, empty for the client, on a refused file and on an entity's; the parties
and whom the order waits on, the read refused to the adviser (403) and to another firm (404), a
party not listed, a user of the team or the client, a status change and a waiting form refused,
the adviser told with `OWNER` and no one else, back to the team, a takeover naming one person
telling that person; none on a draft, an institutional or an ended order.
