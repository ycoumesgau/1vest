# A change declared on an approved file (S-E)

Status: accepted (2026-11-30), under the owner's delegation of 30 November 2026, 12:46 UTC, in
the project thread of lot 2 (routes, fields and the contract's shapes are the sessions', with no
card). Amends the domain API. Issue #149 (lot 9).

## Context

Scenario S-E (foundations 1.3, 8.4): an existing client declares a move abroad; a new tax
self-certification is asked and signed by the holder; compliance validates. D1 draws INV-106
« Mise à jour de vos informations » after the move (v222 `MiseAJour`, `MiseAJourBarre`; v228
`ProfilCoordonnees`, the declaration, and `AccueilRestreinte`, drawn for this lot): two
blocks to complete (« Coordonnées », with a proof of address at the new address; « Résidence
fiscale et statut », certified anew), the others to confirm one by one, the answer expected
« avant le 24/01/2027 » for a move declared on 25/11/2026. `core` had the update opened by the
review date (`update_due`), its escalation counted from `next_review_at`, the holder's code that
sends a file (`confirmation.ts`), and the items a file asks (`requirement`).

## Decision

- **`POST files/{id}/actions/declare_change`** `{ residenceCountry }` (a new country, the
  default) or `{ change: 'address' }` (a new address in the same country, D1 v228
  `ProfilCoordonnees`, « Mon adresse, en France »; 400 `change: unknown` for any other kind, 400
  `change: no_address` with no address yet), on a person's file (403
  on an entity's, whose seat is declared in its own steps). In the investor portal, the holder in
  person (`holderOnly`: 403 for a preparer or another account with a grant); the adviser on
  behalf may enter it too (8.4, rule 2). The back office enters it by the contact block, which
  carries how it reached it, the day and the reason (BO-21); its declaration is refused (403). An ISO country (400
  `unknown_country`), other than the country of the current contact block's address (400
  `unchanged`), on a current file `approved`, `update_due` or `restricted` (409 otherwise).
- **A new country entered in the contact block**, by the holder in person, on their behalf or
  by the back office, opens the same update (8.4: « a change of tax residence »); a preparer or
  another account with a grant saves the address without declaring a change, as
  `declare_change` refuses them. The same country as the change already declared in the update
  adds nothing, nor a new address inside an open change (each change asks its proof); a
  country declared after a new address is a change of its own.
- **The update**: from `approved`, the file moves to `update_due`, its escalation to `none`, and
  `next_review_at` to today (Paris): the update and its escalation are counted from the
  declaration, as from a review date, and an account awaiting the middle office is reviewed with
  it (its task closed, as at a review date). An update already open keeps its dates, its
  escalation and its restriction, which are compliance's: a new declaration resets none of them.
  The line `file.change_declared` keeps the former and the new country and the day.
- **What the change asks**: a new address, one item, `proof_of_address`; a new country, two,
  `proof_of_address` and `tax_self_certification`, rule
  `update.residence_change`, addressed to the holder in person, once each while one of the rule
  is open. The tax block asks its certification again (`certificationDue`, INV-44 rule 6: a new
  version, line `file.certification_asked`, keeping who entered the data and when the holder
  confirmed it: only the certification is asked again). The proof is received by its upload, as
  any item. The self-certification has one door: a save of that block by the holder in person
  that gives the certification, with residences that name the declared country, while the item
  is `requested` or `rejected`; so a certification given first for another country, by another
  account, or refused by compliance, is answered by the holder's next certified save.
  Compliance is given the task, as for an item uploaded. An upload against the item is refused
  (400 `certified_in_the_file`). Items go to the holder's own account, or, for a holder with
  none, to a preparer or signatory, who cannot certify for them. Either item still `requested`
  or `rejected`, or the block's certification still due,
  keeps the update from being sent (`incomplete`), so the holder's code (INV-48's) signs a
  certified block. « Nothing has changed » is refused (409 gate `holder_confirmation`) while a
  change is declared in the update. Compliance accepts or refuses the items at the review.
- **The answer date** is the escalation's restriction delay after `next_review_at`; for a declared
  change of country, never earlier than 60 days after its declaration (the holder's 60 days of
  8.4 rule 3, which is about a new tax residence: a new address alone takes the review's date),
  whatever BO-94 sets and however late the update already was. Only the date read changes: the
  escalation keeps its own count, and its restriction stays compliance's decision. An update the
  holder opened to change a block (`open_update`, below) with no change declared in it has none
  until restricted or its review date (ADR update-cancel).
- **A block confirmed again**: during an update, the holder in person (`holderOnly`) confirms a
  block last confirmed before the update opened, once; one entered for them is confirmed as
  before. Reconfirming the account changes no mandate. At low or standard risk, the block
  returns to `up_to_date` unless its own date says otherwise (investor PRD 1.2, 8.4 rule 5), as
  « nothing has changed » does.
- **A restricted file** stays open to its holder, the adviser on behalf and the back office: the
  update lifts what it holds. It suspends the signature of an order prepared before, by every
  door (the code, Face ID, an LP team's signature, a paper signature the middle office
  records), as it refuses a new order (409 `file_restricted`; 6.3, « new operations blocked »;
  D1 v228 `AccueilRestreinte`).
- **Her phone alone** (D1 v228 `ProfilCoordonnees`, « Mon numéro de téléphone seulement »): on an
  approved file, the holder in person saves the contact block with its phone changed and nothing
  else, with no proof; the file keeps its approval and the block its status. Anything else in
  that save is refused (400 `data: phone_only`); a preparer, an account with a grant or the
  adviser on behalf gets 409 on the approved file, as before.
- **A new identity document** (D1 v219 `Dossier` « Remplacer la pièce », `Accueil`; v228
  `MiseAJourRevue`; amended 2026-12-07): **`POST files/{id}/actions/renew_identity`** `{}`. The
  holder in person (403 otherwise, and on behalf) opens the update of an approved, current file to
  give a new piece, whatever the current one's end (409 on any other status), as the night opens
  it at the end. The file moves to `update_due`, escalation `none`; the review date, the answer
  date and the escalation are kept, so nothing is blocked earlier. The line `file.update_due`
  carries `piece: 'identity'` and `validUntil`, never `block` (a block that ended); BO-45 reads
  it as opened at the client's request (`endingBlock.byHolder`). An update already open answers
  200 as it is. « Nothing has changed » is refused (409 gate `identity_piece`) while the identity
  block is still the one the update was opened with.
- **A block changed from INV-101** (#920 lot 5; the owner, 8 December 2026: on a file « À jour »,
  « Modifier » opens an update; PRD 9.7): **`POST files/{id}/actions/open_update`** `{ block }`,
  `block` among the blocks INV-106 edits in place (`wealth_and_source_of_funds`, D1 v228
  `u-situation`; 400 `block: not_editable` otherwise). The opening follows `renew_identity`: the
  holder in person, an approved, current file, `update_due` with escalation `none`, the dates
  kept, an update already open answered as it is, an account awaiting the middle office reviewed
  with the update, as at any opening. The rest of her file stays valid (#958, D1 suite v12):
  « nothing has changed » is refused (409 gate `holder_confirmation`), the block goes with her code,
  the read gives no `answerBy` until owed (ADR update-cancel, its way out), and once
  approved the file keeps its review date unless past or later than its level asks (PRD 9.7).
  The line carries `edit: <block>`; BO-45 reads it as opened at the client's request for that
  block, and the read gives it as `update.edit`: INV-106 asks no new identity document for it
  unless the piece has ended or ends within three months.
- **A piece read** (« Pièce d'abord »; D1 v228 `MiseAJour`, « Nous y lisons votre nouvelle
  adresse », and `MiseAJourRevue`, « Nous y lisons vos informations »): `POST
  files/{id}/address-reading` and `files/{id}/identity-reading` `{ documentId }`. The holder's own
  piece of the category (`proof_of_address`, `identity_document`), not deleted, on a current file
  open to its blocks (`draft`, `update_due`, `restricted`; 409 otherwise, an approved file among
  them), read by the engine of the paper form within the day's share of readings (429 past it,
  503 `reading_unavailable` with no engine). The fields read are proposed as the block holds them
  (a known type, a real day and country, null otherwise); nothing read is kept, and the person
  checks them before saving.
- **A reading accepted** (#335; foundations 11.1, rule 3): her « Enregistrer » sends
  `PUT files/{id}/blocks/{kind}` with `readingOf`, the piece read. Taken when the block names
  that piece and this user's reading line of it exists (`subscription.document_read`, its
  `pieceDocumentId`: any reading of a piece of the file, a requirement's too): the save's line
  then has source `ai_proposal_accepted`. The back office's entry (BO-21) takes the piece
  received it publishes (`documentId`) and its reading (`receivedDocumentId`), the channel kept
  in the line's `after.source`. Otherwise 400 `readingOf: unknown`, nothing saved: a piece never
  read, read by someone else (her adviser), or not in the block. Without it, the save is hers as
  typed (`in_app`). The line is written when the reading is charged, before the engine answers:
  the portal sends `readingOf` only when she saves the fields as a reading proposed them, which
  `core` cannot compare, as it keeps nothing read.
- **A declaration is not withdrawn from the app**: no frame draws it, and the update it opened
  is compliance's to decide (BO-45); the holder writes to their adviser.
- **The read** (`GET holders/{id}/file`, `files/{id}`): `update`, on `update_due` and
  `restricted`: `since` (when the file left its approval), `change` (`kind`, `country` or
  `address`; `residenceCountry`, `previousCountry`, `declaredOn`, the latest declared since),
  `answerBy` (« Réponse attendue avant le … », see `open_update`), `cancellable`, `sentAt` null. On `submitted` and `in_review`, the
  update the holder sent with her code and not approved since (D1 v228 `MiseAJourEnvoyee`): the
  same `since` and `change`, `answerBy` null, `sentAt` the day of her code. Null otherwise. Both
  carry `edit`, the block the holder opened the update to change (`open_update`), else null.

No table or column is added: the update's start and its change are read from its lines.

## Consequences

The investor portal builds INV-106 and the declaration on these routes. PAR-26 and BO-45 read
the file's `update_due` as before. A move declared twice keeps one pair of items and the
latest country. Held by `update.db.test.ts`, `contact-change.db.test.ts`,
`address-reading.db.test.ts`, `identity-reading.db.test.ts`, `accepted-reading.db.test.ts`,
`api/received-reading.db.test.ts`, `api/identity-renewal.db.test.ts`,
`api/update-for-block.db.test.ts` and `edit-update.db.test.ts`.
