# J8 and J9: played once by a group, ended on their data, then read

Status: accepted (2026-12-08, issue #824, journeys J8 and J9 of `docs/prd/50-demo-guidance.md`).
The product decisions are the owner's: one group at a time (6 December 2026), read until the
next reset once played (open point 1, 7 December 2026), J8's example on QP 2020 (8 December
2026). The shape below is technical, decided under the owner's delegation of 30 November 2026.
Amends `2026-12-07-guided-journeys.md` (how a group's run ends; the reading).

## Context

J8 pays a distribution every holder of the fund receives; J9 issues a quarter the code issues
once for every firm. Neither has a journey file: each step is validated on the data the group
reached (`run-group.ts`). Step 5 of each is reached only after step 4's data state, so the
group's end can wait for nothing but a member on the last step. Once played, PRD 6.6 offers the
journey « in reading, on what that run produced », and D0 v120 draws the card (« Déjà joué »,
« Lire le parcours »); the guide that reads is the explorations' (X1 to X8).

## Decision

- **The end.** A member on the last step, its data state reached (`not_done` otherwise), ends the
  group's run for all its members (`moveGuidedRun`, then `endRun`); a run no longer started is
  not ended again (`invalid`).
- **What a step reads.** J8: QP 2020's latest distribution announced since the group's run
  began. J9: Hélianthe's statement of `J9_QUARTER` (2026's third quarter, which the seed leaves
  to the demo), whenever issued: a group that left after the launch hands it to the next, which
  is never blocked on a quarter already issued.
- **The reading.** « Lire le parcours » starts the entry `read` of J8 or J9 (`READ`), refused
  `409 not_played` before a group has ended its run, and the same run when the visitor has one
  started (one at most, `journey_run_read_key`). It is a run of the visitor's own, outside the
  group: the partial unique index of the open group run excludes it (migration
  `0068_journey_run_reading`), and no start, catalogue or example mark reads it as the group's. Its steps are the play's pages without file check,
  example or pointer, opened on the group's distribution or statement (`run-group.ts` reads
  between the start and the end of the last group run ended); each is done on reaching its page, as an exploration's.
  Its texts are `demo.journey.<id>.read.step.<n>`.
- **J8's example.** A distribution announced while a J8 group run is started is marked
  « Exemple de démonstration » (`fund_event.example`), and so is every operation it pays,
  wherever a position's operations show (`examplesOf` in `reads/positions.ts`); its notice is a sample marked on every page
  (`notice-piece.ts`). AGENTS rule 9 names it, with its check.

## Consequences

- One group plays J8 and J9 between two resets; every other visitor reads what it produced. A
  reading read to its end counts the journey as seen in the visitor's progress (PRD 4.4), as an
  exploration does.
- A distribution announced in a free visit while a group plays J8 is marked too: the mark errs on
  the side of rule 9.
- Checks: `apps/core/src/domain/demo/group.db.test.ts` (each step on the data, the end, the
  retake after a launch, the reading, the marks), `apps/core/src/api/visitor-routes.db.test.ts`
  (the notice's route).
