# What compliance reads of the proof the adviser joined to a declared tax residence

Status: accepted (2026-12-07). The read's shape and its audience come under the owner's
delegation of 30 November 2026, 12:46 UTC (a contract's technical form, no card). No reader is
added: the proof is served to the staff who already read the file's documents, and to nobody
else. Issue #574 (lot 9, #149); completes `2026-12-07-aid-drawer.md`, which wrote the piece.

## Context

A client declares a new tax residence in her space; her block waits for the new FATCA and CRS
self-certification she alone signs. Her adviser, from « Aider le client » (19 a to 19 d), may
join a proof of that residence: a certificate, a tax notice or a lease, read automatically, its
fields checked by the adviser, written by `joinResidenceProof`: the document becomes hers (« Mes
documents », `2026-12-07-aid-drawer.md`), while the fields, their origins and what was read live
only on a staff-only `file.residence_proof_joined` line of the timeline.

D3 v196 `BO-41-mise-a-jour-justificatif-etats` draws what compliance then reads, in four states:
the piece beside her declaration while she has not signed (1), under the block's before and after
once she has, with a field the adviser corrected showing what was read (2), a banner and a line
when the country read is not the one she declared (3), and a row of « Pièces de la mise à jour »
(4). The frame also writes « Rappel envoyé par son conseiller le … » under what is left to do.

Nothing of that was served. `getFile` knew the document only as one of the holder's held pieces,
with no fields, no origins, no author and no tie to the update under review.

## Decision

`getFile` serves, to a `backoffice` caller on a file whose update is open, two reads of that
update's window alone:

- `residenceProof`: the latest `file.residence_proof_joined` line of this update, or `null` —
  the document (title, pages), its origin and the day it was received, the fields as the adviser
  checked them, a mark per field (`read`, `corrected`, `typed`), what the reading had proposed,
  the country her update declares as it stands, whether the proof's country agrees with it,
  whether the gap was already there when the adviser joined it (`knowingly`), and the adviser
  with their firm that serves her. A line older than the update, and a document deleted since
  (BO-94's reset), serve `null`.
- `reminded`: the latest `file.reminded` of this update, with the side it went from — `partner`
  (her adviser), `staff` (1vest) or `system` (the schedule). The schedule writes as the house
  administrator, a `backoffice` user, so its pass is told by the line's `source` (`system`) and
  service before the actor's audience is read.

« Ce qui a changé » is a tab of the file from her declaration of a new country, before she sends
her update: `core` refuses to send it while her new self-certification is owed, so state 1 is
read on a file whose update is due and not sent (`showsChanges`). The rest of the page stays
the file's until she sends it.

The screen says a reminder only for a person: a pass of the schedule names nobody; a staff
member's reads « Rappel envoyé par 1vest », as the adviser's reads « par son conseiller »:
the sentence names a side, not a person. Her declaration reads as a card of its own while her
block's certification is due: `core` reopens her block at the declaration (a new version,
`certificationDue`, never validated), and the card stands in its place. Once she signs, her block
carries the change, the proof reads inside it and the card is not repeated. « Valider le bloc » stays disabled whatever the proof says, because her
signature is what sets her residence; compliance sees it, and « Demander un élément » where it
may ask (her update due, or in review). The banner of a gap says « Le conseiller l'a joint en le
sachant » only when the gap was there at the join. The proof is checked with her block: it
counts in « N à contrôler » and reads « À contrôler » until her new tax residence is validated,
then « Acceptée ». Every state says the proof completes her declaration and does not replace the
proof of address her update asks of her.

## Reasons

The read is scoped to the update's window because an adviser may join a proof, see it withdrawn
and join another, and because a proof of a past update belongs to that update's history, not to
the decision in hand. It is served only to `backoffice` because what it adds to the document —
the fields as checked, their origins, what was read — is written on a staff-only line: the
document itself she already reads as hers. The firm named is the adviser's membership in the
firm that serves her (`holder.adviser_firm_id`): an adviser may belong to two firms, and a user
is a member of a firm once, so the row is one; a membership since revoked names the adviser
alone.

The agreement is computed at read time against the country her update declares now, not taken
from the join: inside one open update she may declare another country (the update's window does
not move), and a proof joined for Belgium must then read as a gap with Switzerland, never as
« Concorde » under a card that names Switzerland. The country recorded at the join is read only
when the update declares none.

The country reads plainly in the table (« Belgique ») and with its article in the sentences that
name it (« Concorde avec ce qu'elle a déclaré : la Belgique », « Le justificatif indique la
Suisse »), as the frame writes them; her declaration names it with the preposition it takes
(`inCountry`: « en Belgique », « au Portugal »).

With no proof joined, her declaration's card reads without the proof's box (the frame's state 1
less the box): the card is what her update holds while she has not signed, proof or none, and it
takes the place of « Aucun bloc modifié », which said nothing of the change she declared.

## How it is held

`apps/core/src/domain/reads/residence-proof-review.db.test.ts` (the served shape, field by field,
on a proof joined with a day corrected over the reading; the reminder and its side; the middle
office reads it, her adviser and she read nothing; before she sends, her block reopened with
the certification due; a revoked membership names no firm; a member
of two firms named with the one that serves her; a proof
joined before the update opened, and a document deleted since, read as none; a country declared
again after the join read as a gap, not as one joined knowingly; a later line of another holder's file never read for this
one; a reminder from before the update never named; the schedule's pass read as the schedule's,
the same administrator reminding by hand as 1vest's).
`scripts/accessibility-backoffice-update.mjs` puts the proof, in its gap state, on the update the
axe audit renders, and a file whose new country is declared and not sent, her block reopened as
`core` serves it, with its proof, for state 1 (both held by
`tests/structure/accessibility-backoffice-update.test.ts`). The audit signs in as an
administrator: state 1's compliance controls (the disabled « Valider le bloc » and « Demander un
élément ») are not rendered under it, as no compliance-only control of the page is.
`apps/backoffice/src/app/(espace)/conformite/dossiers/[id]/residence-proof.test.ts` (states 1 to
4: « Ce qui a changé » on an update due and not sent, her declaration and what is left to do, the piece with its origin and the day received, each
field with how it came, the agreement, the disabled « Valider le bloc » with its reason, the
block's own before and after with a corrected field, the gap on the line and in the banner, the
row of « Pièces »; the head's count of the pieces received and in review, the proof until her
block is validated, then « Acceptée »; « Demander un élément » only where compliance may ask;
« en le sachant » only of a gap at the join; « au Portugal »; no firm; no proof and a reminder
from the schedule name neither).
