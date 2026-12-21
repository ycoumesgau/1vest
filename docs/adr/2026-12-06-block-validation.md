# BO-41 on an update: « Avant » for staff, « Valider le bloc »

Status: accepted (2026-12-06). The action, its fields and the read's field come under the
owner's delegation of 30 November 2026, 12:46 UTC (the sessions' to decide, with no card).
Issue #574 (lot 9, #149); completes `2026-11-30-file-update.md` and
`2026-12-06-helping-the-client.md`.

## Context

D3 v172 `BO-41-mise-a-jour` draws BO-41 on an update the holder sent: « Ce qui a changé »,
each changed block before and after, only the fields that changed, who entered it and when the
holder confirmed it, and « Valider le bloc » per block; the blocks confirmed as they stood; the
pieces of the update; then the decision. `core` read `previous` for the adviser only (an entry
not yet confirmed by the holder), and a file's blocks were validated by its approval alone.

## Decision

- **`GET /v1/backoffice/files/{id}`**: a current block awaiting validation, or created since the
  update opened (validated or not), carries `previous`: the data of the latest earlier version
  validated before the update opened, masked as the block is, never a version validated during
  the review. Beside it, `changedKeys`, the block's fields that differ, judged on the data in
  clear: a masked phone or e-mail that changed is never said unchanged. Staff read before and
  after through the whole review, also while an item it asked is awaited (`info_requested`):
  `update` stays the update sent. A file in review carries, for compliance only (it tells the
  level), `nextReviewOnApproval`, the review date an approval now would set by its level, and
  `reviewPeriods`, the years by level that BO-94 sets. BO-41 names any field `changedKeys` lists
  that none of its rows shows (« Autres informations »): a change is never read as none. Each item carries `piece`, when its piece was
  added and from which side (« Déposée »). The partner's and investor's reads are unchanged.
- **`POST files/{id}/actions/validate_block`** `{ kind, version }`: compliance's (`file.decide`;
  403 for an adviser or the middle office), on a current file `in_review` after an update the
  holder sent (409 otherwise: a first file's blocks are validated by its approval). `kind` a
  block kind and `version` a positive integer (400 `required`); `version` the current one (400
  `version: changed`: never validated blind); the block `pending_validation` (409 otherwise).
  The block becomes `up_to_date` with `validated_by` and `validated_at`, and the staff-only line
  `file.block_validated` `{ kind, version }` is written in the same transaction. The answer is
  the block as the read shows it: the contact masked for staff. While an item asked is awaited
  (`info_requested`), the block is read, not validated (409): the review resumes first.
- **The decision**: BO-41 keeps « Enregistrer la décision » locked while a changed block
  waits, with the reason on screen, so that each changed block is read before the update is
  validated; `approve` itself still validates every block still waiting, as before, so a
  decision by another door is never refused for it. At the enhanced level, the blocks are
  validated by one person of compliance: the second look is the file's, as for a first file.
- **The risk before and after**, its factors, the level proposed, the level chosen with its
  reason and « Escalader »: `2026-12-06-risk-grid.md`.

## Consequences

The timeline holds who validated each block and when; the audit's search lists the line
among the decisions. A version other than the one compliance read is refused, and BO-41 reads
the block anew.

## How it is held

`apps/core/src/domain/files/block-validation.db.test.ts` (rights, statuses, version, the line
and its visibility, « Avant » during and after the review), `apps/core/src/api/
block-validation-routes.db.test.ts` (the masked answer, `changedKeys`), and the back office's
`update-parts.test.ts` (the lock, the rows, the texts).
