# Consultations and votes of a fund's holders

Status: accepted (14 December 2026: the shape of the data and the vote are the session's, within
D1 v269 `AssembleesVotes`, `Consultation` and D1 (suite) v57 (#1183); the example total follows
the design, as the coordinator relayed it).

## Context

INV-28 and INV-29 (lot 7, #147) let a member of an LP team read a fund's assemblies and vote, for
each entity it signs for, on the resolutions of a consultation. BO-82's core (`fund_event`,
`0031_fund_events`) holds an assembly's day, its convocation and its minutes, but no resolution,
no vote and no weight. A fund's documents publish none of its holders' commitments or votes
(AGENTS.md rule 9), yet D1 draws a result as shares of the commitments.

## Decision

- **Four tables** (`0088_consultations`, `schema/votes.ts`): `consultation` (a vote at an
  assembly, `fund_event_id`, or a written one), `resolution` (its texts, rank and majority),
  `consultation_voter` (the holders called, with their commitment, read when it opens) and
  `consultation_vote` (one row per holder and resolution, once).
- **States are read, not stored**: `draft` and `cancelled` are stored; `upcoming`, `open` and
  `closed` follow `opens_on` (Paris) and `closes_at` (`stateOf`). No job closes a vote.
- **A holder's weight** is its commitment over `commitments_total`, both fixed when the vote
  opens. The result is computed when read, and only once closed, by the majority the middle
  office chose (simple, two thirds, unanimity): never inferred.
- **On a published fund the seed invents an example**: an example total and the other holders' votes
  (`resolution.example_*_bp`), shown with « Exemple de démonstration » wherever they appear, as
  D1 draws them. Nothing invented is written on a fund without that mark.
- **An assembly cancelled cancels its vote** (BO-82 « Annuler l'échéance »), drafted or open, in
  the same transaction: no one votes on it any more, and the investor no longer lists it.
- **A vote is cast once, for every resolution at once**, by a signatory of the entity
  (`consultation.vote`, a grant on the holder), confirmed by a code sent by e-mail like a
  signature's (template `signature-code`, mode `vote`; same caps per hour and attempts).
- **A vote cast in a visit is that visitor's** (guided journeys' mark, as a redemption run): once per resolution, holder and visitor
  (`consultation_vote_key`). A request reads as cast the seed's votes and its own visitor's only
  (`castHere`), whatever the display switch, so the next visitor of the profile votes again and a
  result never adds two visits' votes; a vote by a request with no visitor (a script) holds for
  all. Votes shared in a run (J8, J9) are not: each player votes for themselves.
- **An LP team member's own holder** (`ownHolderOf`, investor portal) ignores a grant on an
  entity of its group when the group holds several (a group of one reads as that entity): signing for SC Montclar Patrimoine does not make Hugues Montclar's
  portfolio, profile or calendar that entity's.
- **The back office runs the vote** (BO-82, D3 v145 and v228, #1199; `votes/backoffice.ts`):
  the middle office writes the resolutions of an announced assembly (the first one creates the
  draft), changes or removes them, a removed one put back at its number, until « Ouvrir le
  vote », which freezes them (409 after). Opening takes a day, today or later, and a closing
  time on or before the assembly's day; it is refused with no resolution or no committed
  holder, and those reasons are said before the button. On its day the vote starts: its
  weights are read, again on a later day unless a vote was cast (an example's total is never
  read again), and its voters are told with no detail (N17). « Opening today » starts it at
  once; a later day, the scheduler's `votes` run (`2026-12-06-scheduler.md`).
- **Secrecy before the close**: until the vote closes, the back office's read serves who voted,
  when and by which signatory, never a choice; the choices and the result are read once closed.
  « Marquer comme tenue » is refused while the assembly's vote is not closed. « Résultat en PDF »
  prints a closed vote from the recorded votes, for internal use, with no AI mention.
- **Assembly papers** (convocation, minutes, letter, a resolution's text) are seed documents
  rendered at their first read (`documents/assembly-papers.ts`), for VDL VIII, Scale-up IV and
  Climate Transition, all marked as demonstration documents.

## Reasons

- Votes as rows of their own keep `fund_event` an agenda entry; a written consultation needs no
  assembly.
- A state read from the clock cannot drift from the screen; the only cron starts a vote on its
  day, because the voters must be told and the weights read then.
- The code by e-mail reuses the signature's guarded path (#160) instead of a second one.

## Limits

- The vote writes no notification: the flow's outbox row is the code's e-mail
  (`requestVoteCode`); foundations 12.1 lists no notice of a vote cast.
- `consultation_vote` has no append-only trigger: once only is held by its unique key and the
  service, which never updates nor deletes a vote. Its keys hold that a vote is a called holder's
  (`consultation_vote_voter_fk`) on one of the consultation's resolutions
  (`consultation_vote_resolution_fk`).
- BO-82 « Annuler l'échéance » on an assembly still announced cancels its vote even once closed:
  the result of a cancelled assembly's vote is no longer read.

## How it is held

`apps/core/src/domain/votes/consultations.db.test.ts` (the seed's example, the tally, rights,
once only, the code, the states), `documents/assembly-papers.test.ts` (the papers render, marked),
the isolation matrix (`isolation.db.test.ts`), `apps/investor/src/lib/core.test.ts`
(`ownHolderOf`), the investor's `assemblies.test.ts`, `home-votes.test.ts` and
`consultation-vote.dom.test.tsx`; for BO-82, `votes/backoffice.db.test.ts` (the draft, the
refusals, the opening and its notices, secrecy before the close, the scheduled start, the PDF,
the cancellation) and the back office's `operations/echeances/[id]/page.dom.test.ts`.
