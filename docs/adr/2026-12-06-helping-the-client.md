# « Aider le client » on PAR-26: the drawer, « Avant », the sending for confirmation

Status: accepted (2026-12-06). The read's field and the portal's shapes come under the owner's
delegation of 30 November 2026, 12:46 UTC (the sessions' to decide, with no card). Issue #574
(lot 9, #149); completes `2026-12-05-file-reviews.md` and `2026-12-06-client-contact.md`.

## Context

D2 v173 `PAR-26-suite` draws « Aider le client » as a drawer over PAR-26's list, one per kind of
line: a person's file review, block by block (state 3), a piece (`PAR-26-etats` state 2), a tax
residence after a declared change (state 4), a company's file (state 5); under 600 px a
full-screen sheet (state 8). A block the adviser corrected shows « Modifié par vous », the new
value beside « Avant » and « Saisi par vous le …, d'après … À confirmer par … »; the client sees
the same. « Envoyer à … pour confirmation » ends it (state 1: the toast, « Envoyé à l'instant »,
« Voir l'envoi » reopening the drawer). The rules: the adviser never confirms a block, never
signs a self-certification or a declaration for the client.

## Decision

- **`GET /v1/{audience}/files/{id}`**: a current block entered for the holder (any source but
  `holder`) and not confirmed by them since carries `previous`, the data of the latest earlier
  version 1vest validated (`validated_at` set), masked for staff as the block is. None for a
  block with no validated version before it (a new file's draft), and, to the partner and the
  investor, none once the holder confirms it. « Avant » is what 1vest held, not an earlier
  entry of the adviser's. Staff read it longer, through an update's review
  (`2026-12-06-block-validation.md`).
- **The drawer lives in PAR-26's address**: `?aider={holderId}` opens it on that line, keeping
  the list's filters; previous and next are the nearest lines that open a drawer too, named.
  It opens only for a client with a space to confirm in: not for a client never invited or
  whose invitation waits (they are invited first, D2 v175), whose sending would tell nobody.
  A file `core` cannot give opens the drawer with an error banner and nothing to send.
  `?envoye={holderId}` names the line just sent: the toast and « Envoyé à l'instant », shown only
  while that line reads « À confirmer par le client ».
- **The sending** is PAR-24's (`POST …/files/{id}/send_to_holder`), from the drawer's form, in
  the adviser's language; refused, the drawer stays open with an error banner (`echec`, a new
  value at each refusal, which draws the drawer anew). A sending counts in the 48 hours of the
  reminders (`nextReminderAt` reads `file.sent_to_holder` too). « Voir l'envoi » reopens the
  drawer, as drawn, and may send again: the adviser's deliberate act, counted in the same 48
  hours.
- **« Modifier »** opens the PAR-24 step in adviser mode with `?retour=`, which brings the saved
  step back to the drawer. Only the list of updates is accepted as a way back (same origin, that
  path), never another page or site.
- **Who entered a block**: « vous » for the adviser who reads, the adviser's name for another
  of the firm, « 1vest » for the back office, whose staff are not named to an adviser (`core`
  gives the adviser neither `enteredBy` nor `enteredByName` for a back office's entry). Its
  date is Paris's day. A version 1vest has not validated yet is « Modifié le … », never
  « Inchangée ».
- **This decision builds the file review's drawer.** The piece's and the tax residence's are
  built by `2026-12-07-aid-drawer.md`; the company's is built next, as the same drawer; until
  then its line leads where it did (the company's household).

## How it is held

`apps/core/src/domain/files/entered-before.db.test.ts` (« Avant », not an earlier entry, gone once
confirmed), `apps/partner/src/app/(espace)/clients/mises-a-jour/page.dom.test.tsx` (the drawer,
the toast, the badge), `…/mises-a-jour/actions.test.ts` (the sending's way back, `returnTo`),
`apps/partner/src/app/(parcours)/clients/[id]/remplir/actions.test.ts` (the step's way back).
