# A document read to pre-fill a new client, never kept (PAR-23)

Status: **accepted** (6 December 2026). The technical shape of a contract is the session's to
decide (#288); proposed on #786 before its code. It completes `2026-11-26-invitations.md`
(« the entry mode upload is the screen's: PAR-23 reads the document and the adviser accepts the
fields before this call ») and uses the engine of `2026-11-30-paper-form-from-the-adviser.md`.
No migration, no right added, no new cap.

## Context

PAR-22 rule 1 and PAR-23 (partner PRD; D2 v153 `PAR-22`, `PAR-23`, `PAR-23 · États`): the
adviser drops a form already filled for another fund, or the firm's own client information
form; « une lecture automatique du document préremplit le dossier » and the adviser accepts,
corrects or leaves empty each field; « Le document sert uniquement à préremplir le dossier. Il
n'est pas conservé et il est supprimé automatiquement après la lecture. » The client does not
exist yet, so no holder upload fits, and `Storage` could not delete.

## Decision

- **`Storage.remove(key)`**, idempotent (an object already gone is no error).
- **`POST /v1/partner/clients/prefill/uploads`** `{ mimeType, sizeBytes, adviserFirmId? }`: a
  signed URL under `prefill/{firmId}/{userId}/{uuid}`, for an adviser who may `client.create`
  in the firm. It counts in `uploads` (its `UPLOAD_PREPARED` row, subject `adviser_firm`,
  `after.prefillKey`).
- **`POST /v1/partner/clients/prefill/readings`** `{ key }`: a key of this adviser's, prepared
  within 15 minutes and never read, is read once and **removed whatever the outcome** (read,
  unreadable, refused content, no engine, a failed provider). It counts in `readings` before
  the engine is called; its `DOCUMENT_READ` row (staff only) holds `prefillKey` and
  `prefillReadingId`, never a value read. Answers `{ readingId, pageCount, pages: [{ page,
  title, fields }], fields: { <name>: { value, page, confidence: 'clear' | 'uncertain' } |
  null } }` for `civility`, `lastName`, `firstNames`, `birthDate`, `birthPlace`,
  `birthCountry`, `nationality`, `profession`, `address`, `email`, `mobilePhone`; 400
  `{ file: 'unreadable' }` when nothing could be used (PAR-23 · États, state 2), `{ file:
  'content' }` when the bytes are not their type, `{ key: 'expired' | 'not_yours' }`; 503
  `reading_unavailable`; 429 `daily_cap`.
- **Removed, and said so once confirmed**: the reading removes the caller's key whatever the
  outcome (read, unreadable, content, no engine, a failed provider, a key past its window or
  already read, the day's readings spent); a key that is not the caller's (`not_yours`) is left
  to its owner, and a key the caller never prepared is left alone with no line. The first removal
  the store confirms gets a `document.prefill_removed` line (staff only, `after.prefillKey`); a
  store that refuses leaves the key with no line, and the reading answers as if removed.
- **The sweep**: each prepare and each reading removes the 50 oldest keys of the prefill shape,
  anyone's, strictly past their 15 minutes with no removal line (never read, or refused by the store), and
  once more after their signed URL has expired if their last line came before (Supabase's signed
  upload URLs are valid for 2 hours, so the key could be uploaded to again until then). Found
  from the timeline's rows with no listing of the bucket (core runs no scheduled job). Its lines
  carry the source `system`: their actor only ran the request that swept.
- **BO-94's reset and checkpoints** empty the timeline the sweep reads: they take the keys that
  may still be stored before (those the sweep would take, and every key whose signed URL still
  works, removed or not), and remove them once the new state stands.
- **What is proposed** is checked as the identity reading's (`M.`/`Mme`, real days, known
  countries, an e-mail's shape, a page within the document); a name written in capitals is
  proposed in name case (« ROUVIÈRE » → « Rouvière », as D2 PAR-23 shows it).
- **The fields kept**: `POST clients` takes `readingOf` (the `readingId`) with
  `entryMode: 'upload'`, and `PUT files/{id}/blocks/{kind}` takes it too; a reading this user
  made in the client's firm (at the creation, the firm named; on a block, the client's) gives
  the line the source
  `ai_proposal_accepted` (foundations 11.1, rule 3), any other is refused
  (`readingOf: 'unknown'`, or `not_this_mode` on a typed or invited client). The portal names the
  reading only on a write whose every value the adviser accepted as read; a write holding a value
  corrected or typed is the adviser's, as `2026-11-30-paper-form-from-the-adviser.md` records a
  line. That choice is the portal's word, which core cannot check: what core holds is that only
  the user who read, in the client's firm, may claim the reading. `upload` without `readingOf` is
  accepted, and its line is `in_app`. An address read on two lines is reviewed as one line,
  joined, and saved as the two lines read when accepted unchanged.
- **A mobile left empty**: with `upload`, `mobilePhone` may be empty (D2 PAR-23 · États, state
  3, « Laissé vide par vous. Ce champ reste dans la liste À compléter »); typed or invited it
  stays required (PAR-22). The prototype wins over the PRD's « Required: Yes » (AGENTS.md,
  section 2).
- **The engine**: `clientForm` on the Mistral engine (`reading/mistral.ts`), with each value
  its page and whether it reads clearly; the route takes it from `api/prefill.ts`, injectable
  in tests.

## Reasons

- The portal shows the document from the adviser's own file in the browser (PAR-23's viewer),
  so core never serves it back: the bytes live only between the upload and the reading.
- A signed URL keeps the bytes off the portal's function (Vercel's 4.5 MB body limit), as
  every upload does (#185); 20 MB as drawn.
- The timeline rows are what the caps count already; reading them for the sweep and for
  `readingOf` needs no table.

## How it is held

`apps/core/src/api/prefill.db.test.ts` (the key, the single reading, the removal on every
outcome and on the cap, its line once confirmed, a key never prepared left alone, the sweep across
advisers and once per key, a key the store refused swept later, a key uploaded again swept after
its URL, the caps and bounds of the prepare, a colleague's reading refused, `readingOf` on the creation
and on a block, bound to the client's firm, `upload` without it `in_app`, the mobile left empty),
`apps/core/src/domain/demo/demo.db.test.ts` (the reset removes them, a live key removed before
too), `apps/partner/src/lib/prefill.test.ts` (the review, the address's second line),
`apps/core/src/reading/client-form.test.ts` (what is proposed), `documents/storage.test.ts`
(`remove`), `apps/partner/src/app/(parcours)/clients/prefill-actions.test.ts` (the reading named
only on a write accepted as read). Full level for the first. `api/routes.test.ts` already refuses both routes to a
caller without a session, as every route not named anonymous.

## Not decided here

The 390 px layout and four undrawn states are asked on #787.
