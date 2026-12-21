# « Aider le client »: what the adviser drops stays theirs until it is sent

Status: accepted (2026-12-07). The table, the routes and the fields come under the owner's
delegation of 30 November 2026, 12:46 UTC (the sessions' to decide, with no card). No reader is
added: an unsent piece and a draft are read by fewer than a holder's document (the firm's advisers
with `file.fill`, the staff), and only who dropped a piece may withdraw it. Issue #574 (lot 9,
#149); completes `2026-12-06-helping-the-client.md`.

## Context

PAR-26 « Mises à jour à obtenir » opens a drawer, « Aider le client », over a line of the list
(D2 v173 `PAR-26-suite`). For an identity piece that falls due, D2 v184 `PAR-26-aide` (states
18 a to 18 f) draws the piece first: the adviser drops the new piece, face by face (D2 v176
`PAR-24-verso`), the automatic reading proposes its fields, the adviser checks them, and
« Envoyer à … pour confirmation » sends the file to the client, who confirms it. Two rules of the
frame bind the data: nothing reaches the client before « Envoyer » (« il ne la voit pas encore »),
and the adviser may keep what the drawer holds as their own draft (« Enregistrer », 18 f), which
« Aider le client » reopens as it was; « Ne pas enregistrer » drops what was added since.

Two facts of `core` stood against that. `getFile` serves the client every current block of their
file with no gate: a block the adviser saved would be the client's at once. `listDocuments`
serves the client every document whose visibility is `holder`: a piece filed that way would be
too.

## Decision

- A face dropped in the drawer is filed by the partner with `unsent: true`, on the client's file,
  under an aid category (`AID_CATEGORIES`: `identity_document`, `residence_proof`, and a company's
  `registration_extract`) and with no request:
  `staff_only`, `publishedAt` null, its timeline line `staffOnly`. The adviser who filed it may
  withdraw it while it is unsent (`withdrawUnsent`, soft delete). `core` reads it as any piece
  (`identity-reading`, one reading of the day's share) and says which face it shows (`sides`:
  `front`, `back` or `both`); the drawer refuses a back that shows the front again, or a back
  whose number is not the front's, and withdraws it.
- The drawer's state lives in the browser until « Enregistrer », then in `app.aid_draft` (one row
  per file and kind, `kind` in `identity`, `residence`), partner audience only, with `file.fill`: never a
  block, never served to the client. `updates-due` carries `draft: { at, byMe, name }` for the
  line's « Brouillon enregistré par vous le … » (a colleague's name otherwise, as `enteredBy`).
  « Aider le client » reopens the reader's own draft only: a colleague's holds pieces only its
  adviser may send or withdraw, so the drawer opens empty under the line that names them.
  Saving or dropping a draft writes a `staffOnly` timeline line; the back office's activity
  leaves both out.
- « Envoyer » is one request, `send_to_holder` with the drawer's `block` (the adviser's only):
  the identity block written from the drawer, `idDocument` replaced whole (the new piece's front
  and, for a card or a residence permit, its back; its type, number, days, origin and date of
  receipt; the country read, or the one the block had), saved in the sending's own transaction,
  so that a sending refused leaves nothing of it; a drawer's block is of a kind a drawer writes
  (`AID_BLOCK_KINDS`: `identity`). The block save publishes the adviser's unsent pieces it names
  (visibility `holder`, `publishedAt` now), of a block's categories only (`AID_BLOCK_CATEGORIES`:
  `identity_document`; a proof of residence is never named in a block). A company's identity
  block names its Kbis under `registryExtract` (partner audience only): the block save publishes
  that piece the same way, a `registration_extract` of the holder, the sender's own and unsent on
  this file, or already published. Any sending of the file spends its
  drafts, and withdraws the unsent pieces it leaves: those a draft held (a `{ documentId }` at
  any depth of its data), and those the sender
  dropped. A reading accepted as it was (every field as read) is `readingOf` the front, so the
  line says `ai_proposal_accepted`; a field typed or corrected leaves it out, as in BO-21's
  entry (`core` #344): compliance sees that no reading was accepted, and the piece itself.
- An unsent piece answers no request, is named only by a block of the file it was dropped on
  (a proof of residence: joined by its own route, below), and is read (`identity-reading`) by whoever dropped it, never by the holder before it joins.
- On a country of tax residence the client declared (D2 v184 19 a to 19 d), only the client
  signs the new self-certification: the drawer never writes a block. Its proof is filed under
  `residence_proof`, its own category and not an answer to the change's `proof_of_address`
  item, which stays the client's to give in her journey (D1). Read by `residence-reading` (its
  kind among the drop zone's, its country, its name, its day), it joins the file with the
  reminder to sign in one transaction (`POST /v1/partner/holders/{id}/file/residence-proof`):
  the proof published, `file.residence_proof_joined` written for compliance (the fields, how
  each came, what was read, the country declared and whether it matches; BO-41, D3 v196), and
  the reminder `remindFileReview` would send. How each field came is checked against the values:
  `read` when the field is what was read, `corrected` when it differs, `typed` when nothing was;
  a mark that says otherwise is refused, and nothing may be given as read of a proof the adviser
  never had read (its `subscription.document_read` line, by them, of that piece). Within its 48 hours, the proof joins alone
  (`sent: false`). With no `documentId`, the same route reminds her alone. Joined, or reminded
  without a proof, the residence drawer is spent in the same transaction (`spendAidDrafts` by
  kind and category): its draft and the proofs it held or its adviser left unsent, never the
  identity drawer's; a reminder held by the 48 hours spends nothing, and the drawer then waits as
  in 19 d, until the day `core` answers. Any sending of the file still spends every drawer of it.
  A joined proof is the holder's document: her « Mes documents » and the back office name its
  category (« Justificatif de résidence fiscale »), never its code or its file's name. `updates-due` carries
  `helped: { kind, at, byMe, name }`, from lines written by a member of the reader's firms only
  (a campaign's or the schedule's reminder, written by staff, is never named to an adviser), for
  the line's note; `?rappel={holderId}` names the line just helped, for the toast and « Envoyé à
  l'instant », as `?envoye=` (`2026-12-06-helping-the-client.md`).
- The question « Enregistrer vos modifications ? » is the kit's (`useUnsavedQuestion`), in the
  screen's words (`Unsaved.words`: an `alertdialog`, « Ne pas enregistrer », « Annuler »,
  « Enregistrer »). It is asked before another client or a closing, the foot's « Annuler »
  included (D2 v184 18 f, where D0's « Annuler » drops at once), on the panel and on the phone's
  sheet (`BottomSheet.guard`). A piece the saved draft holds is withdrawn only once a save no
  longer holds it; a piece added since is withdrawn by « Ne pas enregistrer », or when the drawer
  goes without a save; never once sent.

## Reasons

A block or a `holder` document would be the client's the moment it is written, against the
frame; a visibility of the adviser's own would have touched every reader of documents. Held
pieces have a precedent (`documents/held.ts` for the back office). A table of drafts apart from
the file keeps the client's reads unchanged and the draft out of compliance's history of the
file. Publishing in the block save, not at sending, is what `saveBlock`'s check of named
documents needs: a block may not name a document its holder cannot see; the block saved inside
the sending is what keeps that publication from reaching the client when the sending is refused.
A tab closed with no save leaves its pieces filed and unsent until a sending by the adviser who
dropped them withdraws them: the staff see them meanwhile, the client never.

## How it is held

`apps/core/src/domain/files/aid-draft.db.test.ts` (an unsent piece kept from the holder until the
block naming it is saved, withdrawn by its adviser only while unsent; the draft read, saved and
dropped by the firm's partner alone, another firm and the holder reading nothing of it, spent at
sending with the pieces it held; the block and the sending together, or neither);
`apps/core/src/domain/files/identity-reading.db.test.ts` and `apps/core/src/reading/mistral.test.ts`
(the face read); `apps/partner/src/components/aid-identity.dom.test.tsx` (18 a to 18 f at the
panel's width, the withdrawals, « Enregistrer » during a reading, nothing withdrawn once sent);
`apps/partner/src/app/(espace)/clients/mises-a-jour/aid-identity-actions.test.ts` (what each face asks of `core`, what « Envoyer » writes);
`packages/ui/src/unsaved-words.dom.test.tsx` (the question's words, the sheet's guard);
`apps/core/src/domain/files/residence-proof.db.test.ts` (the proof read for its adviser only,
refused on a new address, joined with the reminder or alone within 48 hours, her blocks
untouched, the drawer spent, a reminder from before the declaration never named);
`residence-proof-rollback.db.test.ts` (a reminder refused after the proof is published rolls it
back); `apps/partner/src/components/aid-residence.dom.test.tsx` and
`aid-residence-actions.test.ts` (19 a to 19 d).
