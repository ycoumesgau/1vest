# The way out of an update the holder opened herself

Status: accepted (2026-12-08). The owner granted #920 the contract of #974 (D1 suite v16
`MiseAJourOuverte`, 8 December 2026); the shapes left open are the session's (the project's rule:
the technical form of a contract is decided without the owner).

## Context

« Modifier » on a file « À jour » opens an update for one block (`open_update`, ADR file-update).
Opened by mistake, or with nothing to change in the end, it had no way out: the file stayed
`update_due` until she sent it, and once its review date came the update became the review with
no way back for her changes. D1 draws « Annuler la modification » (a dialog, back to INV-101 with
a toast), and, the review date come, « Annuler mes changements » on the block and « Tout est
exact » on the rest.

## Decision

- **`POST files/{id}/actions/cancel_update`** `{}`: the holder in person, in the investor portal
  (403 on behalf or for anyone else), on her current file in `update_due` (409 `wrong_status`
  otherwise: sent, approved, restricted). Refused with 409 gate when the update was not opened by
  `open_update` (`not_opened_to_edit`), when a change of residence was declared in it
  (`change_declared`: « a declaration is not withdrawn from the app », ADR file-update), when an
  account other than the one it opened with was saved in it, even if saved back since
  (`account_changed`: its mandates ended at the save) and once its review date has come
  (`review_due`: it is the review). Otherwise, one transaction: every block saved since the update
  opened goes back to the version it had (a new version with its content, status, source,
  confirmation, validation and own date; a block first given in it is superseded), whoever
  saved it, the file is `approved`
  with escalation `none`, its review date and approval kept, one line `file.update_cancelled`
  (`edit`, `restored` kinds), and the middle office's review of an account still awaiting it is
  asked again (the opening had closed it; not one the back office entered that awaits her code). No e-mail, no notice, nothing to the adviser.
- **The line is no approval**: `approvalBefore` (BO-41's « Dossier validé le ») skips it.
- **`POST files/{id}/actions/discard_block`** `{ kind }`: « Annuler mes changements ». The same
  holder, an open update (`update_due` or `restricted`), `kind` the block it was opened for (400
  `kind: not_opened_for`), its review date come (409 gate `review_not_due`: before it, the way
  out is `cancel_update`); 409 gate `unchanged` when nothing was saved in it. The block goes back
  as above, one line `file.block_discarded`; the update stays open.
- **« Nothing has changed »** on such an update stays refused (`holder_confirmation`) unless its
  review date has come and nothing was saved since it opened: it is then the review (8.4, rule 1).
  While her block keeps its changes, D1's « Tout est exact » under « Le reste » confirms the other
  parts one by one (`confirmBlock`), never `confirm_unchanged`.
- **The read**: `update.answerBy` is served for such an update once its review date has come (or
  restricted, or a change declared), null before; `update.cancellable`, in the holder's own read
  only, says whether `cancel_update` would be taken, and INV-106 offers the gesture only
  then; `update.kept`, there too, says why it no longer would on an update she opened herself:
  `residence` (a change declared), `account` or `account_mandates` (another account saved, which
  ended direct-debit mandates or none), null otherwise (#1003, D1 suite v19); `update.changes`, there too, lists each part saved since it opened (`kind`, `savedAt`, its
  `source`, the top-level `fields` that differ, and `was`: the replaced version's date and source).
  The home and INV-106 name and mark « Modifiée » her own saves (`source` `holder`) only. D1's « served always,
  shown once the review date is past » is kept on screen; serving it only when owed keeps one
  meaning of `answerBy` for every portal that reads it.

## Consequences

The pieces she dropped in the update stay in her documents: a document is never deleted by a
cancel. A request compliance asked during the update stays open on the approved file. A
restored identity block keeps its end: past, the night opens the update again. A cancel by a preparer or on behalf is not offered: the opening is the holder's own.
