import type { Database } from '../db/client'
import { invalid, type Outcome, ok } from '../outcome'
import { J7_CLIENT } from './institutional-run'
import {
  CREATED_IN_RUN,
  exampleOf,
  fileDone,
  holderOfRun,
  moveExample,
  runFileOf,
  stepsFor,
} from './run-file'
import { groupDone, runGroupOf } from './run-group'
import { endRun, listRuns, moveRun, ONE_GROUP, type RunView } from './runs'
import { type FileCheck, type JourneyStep, stepsOf } from './steps'

/** The guide's run as `GET /v1/demo/runs/{id}` serves it to a portal's server. */
export type GuidedRun = {
  run: RunView
  steps: JourneyStep[]
  /** Whether the step the run is on is done on its file; null for a step done on the screen. */
  validated: boolean | null
  /**
   * The furthest step the guide may move to on its own (PRD 4.1 rule 3, the owner on
   * 15 December 2026: « le widget du guide se met à jour en live »): from the step the run is on,
   * each step done on its file whose next is played by the same profile in the same application.
   * The step the run is on when none is.
   */
  ahead: number
  /** The file's client, whom the guide lets the visitor enter as by the mailbox. */
  file: { holderId: string; userId: string | null; name: string; civility: string } | null
}

/**
 * The run's steps with its file's ids and its examples, and whether its current step is done on
 * its file. A client the visitor creates during the run (J2, J3) is found here, once made. J8 and
 * J9 have no file: their steps are done on what the group reached (`run-group.ts`).
 */
async function played(db: Database, run: RunView) {
  const holderId = await holderOfRun(db, run)
  const read = await runFileOf(db, { holderId })
  // J7's file is an entity's: its client in the guide is its second signatory, at the run's
  // address (`institutional-run.ts`).
  const file = read && run.journey === 'J7' ? { ...read, ...J7_CLIENT } : read
  const now = new Date()
  const example = CREATED_IN_RUN.has(run.journey)
    ? await exampleOf(db, { id: run.id, holderId }, now)
    : file?.review?.moved
      ? moveExample(file.review.moved)
      : null
  const group = await runGroupOf(db, run, now)
  const steps = stepsFor(stepsOf(run.journey, run.entry), file, run, now, example, group)
  const check = steps[run.step - 1]?.file
  const done = check ? (group ? groupDone(check, group) : fileDone(check, file)) : null
  const doneOn = (c: FileCheck) => (group ? groupDone(c, group) === true : fileDone(c, file))
  return { steps, file, holderId, done, ahead: aheadOf(steps, run.step, doneOn) }
}

/**
 * The furthest step the visitor reached on the file from `step`: each step done on its file is
 * passed while the next is played by the same profile in the same application, never a relay
 * (another application or another role is offered, never forced: PRD 4.2). A step done on the
 * screen, or not done yet, stops it.
 */
export function aheadOf(
  steps: readonly Pick<JourneyStep, 'app' | 'profile' | 'file'>[],
  step: number,
  done: (check: FileCheck) => boolean,
): number {
  let at = step
  while (at < steps.length) {
    const here = steps[at - 1]
    const next = steps[at]
    if (!here?.file || !next || here.app !== next.app || here.profile !== next.profile) break
    if (!done(here.file)) break
    at += 1
  }
  return at
}

/**
 * The guide's run (DL-04 to DL-07): one the visitor holds, with the steps of its journey from its
 * entry, its file's ids in their pages; for a journey to play, its file's client and whether the
 * step it is on is done on the file (PRD 4.1 rule 3). None for a run the visitor does not hold.
 */
export async function guidedRun(
  db: Database,
  visitor: string,
  id: string,
): Promise<GuidedRun | null> {
  const run = (await listRuns(db, visitor)).find((r) => r.id === id)
  if (!run) return null
  const { steps, file, holderId, done, ahead } = await played(db, run)
  return {
    run: { ...run, holderId },
    steps,
    validated: done,
    ahead,
    file: file
      ? { holderId: file.holderId, userId: file.userId, name: file.name, civility: file.civility }
      : null,
  }
}

/**
 * The guide's step, or the run's end: `{ step }`, `{ state: 'ended' | 'abandoned' }`. On a journey
 * the guide plays (one with steps), a step moves one forward from the step the run is on, or as
 * far as the file has already gone without a relay (`ahead`: the visitor went on in the page and
 * the guide follows); never past its last (such a run could never end), and never past a step
 * its file has not reached yet (`not_done`); the run ends on its last step only; a move read on a
 * step another tab has left is refused, not written over it.
 */
export async function moveGuidedRun(
  db: Database,
  visitor: string,
  id: string,
  fields: Record<string, unknown>,
  now = new Date(),
): Promise<Outcome<RunView>> {
  const run = (await listRuns(db, visitor)).find((r) => r.id === id)
  const steps = run ? stepsOf(run.journey, run.entry).length : 0
  if (!run || steps === 0) return moveRun(db, visitor, id, fields)
  const to = fields.step
  if (to !== undefined && (typeof to !== 'number' || to <= run.step || to > steps))
    return invalid({ step: 'invalid' })
  if (fields.state === 'ended' && run.step !== steps) return invalid({ state: 'invalid' })
  if (to !== undefined || fields.state === 'ended') {
    const { done, ahead } = await played(db, run)
    if (done === false) return invalid({ step: 'not_done' })
    // Past the next step only as far as the file went without a relay.
    if (typeof to === 'number' && to > run.step + 1 && to > ahead)
      return invalid({ step: 'not_done' })
  }
  // J8 and J9 end for each of their visitors at once (PRD 6.6): any member who reached the last
  // step ends the group's run, as the group played it together. A run no longer started is not.
  if (fields.state === 'ended' && (ONE_GROUP as readonly string[]).includes(run.journey)) {
    if (!(await endRun(db, id, now))) return invalid({ state: 'invalid' })
    const ended = (await listRuns(db, visitor)).find((r) => r.id === id)
    return ended ? ok(ended) : invalid({ state: 'invalid' })
  }
  return moveRun(db, visitor, id, fields, undefined, run.step)
}
