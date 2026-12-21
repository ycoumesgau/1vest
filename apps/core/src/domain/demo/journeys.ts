import { and, eq, inArray, ne } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { type CEILINGS, ceilingReached } from './caps'
import { READ } from './run-group'
import { listRuns, ONE_GROUP } from './runs'
import { PREPARED, startCeilings, startsSpent } from './start-cap'
import { stepsOf } from './steps'

/**
 * The catalogue of the guided journeys (PRD 50, section 3; DL-01). What a card shows that is not a
 * text: its kind, its length, the spaces and professions it is for, its entries by profession and
 * the step each starts at, its number of steps. Its texts are keys of `packages/i18n`
 * (`demo.journey.<id>.*`), so the CMS may reword them. The steps themselves are the journeys' data
 * (step G3); a journey shows in the catalogue only once it is offered (`OFFERED`), so the layer
 * stays dormant until then.
 */

export type Space = 'investor' | 'partner' | 'backoffice'
export type Profession =
  | 'retail'
  | 'institutional'
  | 'adviser'
  | 'head'
  | 'middle'
  | 'compliance'
  | 'sales'

export type JourneyDefinition = {
  id: string
  kind: 'explore' | 'play'
  minutes: number
  spaces: readonly Space[]
  professions: readonly Profession[]
  /**
   * One entry at least, each at step 1 (the owner, 8 December 2026: a journey always starts at
   * its first step). Several are points of view (X2, X6) or sides to start from (J5): the first
   * is where « Commencer » starts with none chosen.
   */
  entries: readonly { id: string; step: number; professions: readonly Profession[] }[]
  /** As validated by the owner on 7 December 2026 (PRD 50, section 3). */
  steps: number
  /**
   * The capped functions it spends (PRD 50, 6.7): when one's ceiling of the day over all visitors
   * is reached, its card says so before « Commencer » (DL-16).
   */
  uses?: readonly (keyof typeof CEILINGS)[]
}

const one = (id: string, professions: readonly Profession[]) => [{ id, step: 1, professions }]

export const JOURNEYS: readonly JourneyDefinition[] = [
  {
    id: 'X1',
    kind: 'explore',
    minutes: 5,
    spaces: ['investor'],
    professions: ['retail'],
    entries: one('client', ['retail']),
    steps: 6,
  },
  {
    id: 'X2',
    kind: 'explore',
    minutes: 5,
    spaces: ['investor', 'partner', 'backoffice'],
    professions: ['retail', 'institutional', 'adviser', 'head', 'middle', 'compliance', 'sales'],
    entries: [
      { id: 'client', step: 1, professions: ['retail', 'institutional'] },
      { id: 'adviser', step: 1, professions: ['adviser', 'head'] },
      { id: 'backoffice', step: 1, professions: ['compliance', 'middle', 'sales'] },
    ],
    uses: ['assistant'],
    steps: 3,
  },
  {
    id: 'X3',
    kind: 'explore',
    minutes: 6,
    spaces: ['investor'],
    professions: ['institutional'],
    entries: one('lp', ['institutional']),
    steps: 4,
  },
  {
    id: 'X4',
    kind: 'explore',
    minutes: 5,
    spaces: ['partner'],
    professions: ['adviser'],
    entries: one('adviser', ['adviser']),
    steps: 5,
  },
  {
    id: 'X5',
    kind: 'explore',
    minutes: 5,
    spaces: ['partner'],
    professions: ['head'],
    entries: one('head', ['head']),
    steps: 3,
  },
  {
    id: 'X6',
    kind: 'explore',
    minutes: 6,
    spaces: ['backoffice'],
    professions: ['middle', 'sales'],
    entries: [
      { id: 'middle', step: 1, professions: ['middle'] },
      { id: 'sales', step: 1, professions: ['sales'] },
    ],
    steps: 5,
  },
  {
    id: 'X7',
    kind: 'explore',
    minutes: 6,
    spaces: ['partner', 'backoffice'],
    // Played first as Benoît Lormel, an adviser of another firm: under « Conseiller », where it
    // starts (8 December). The entry keeps its id, which the visitors' runs hold.
    professions: ['adviser'],
    entries: one('compliance', ['adviser']),
    steps: 4,
  },
  {
    id: 'X8',
    kind: 'explore',
    minutes: 6,
    spaces: ['backoffice'],
    professions: ['compliance'],
    entries: one('compliance', ['compliance']),
    steps: 6,
  },
  {
    id: 'J1',
    kind: 'play',
    minutes: 20,
    spaces: ['partner', 'investor', 'backoffice'],
    professions: ['adviser', 'retail', 'middle', 'compliance'],
    entries: one('adviser', ['adviser', 'retail', 'middle', 'compliance']),
    steps: 8,
  },
  {
    id: 'J2',
    kind: 'play',
    minutes: 15,
    spaces: ['partner', 'investor', 'backoffice'],
    professions: ['adviser', 'retail', 'compliance'],
    entries: one('adviser', ['adviser', 'retail', 'compliance']),
    steps: 5,
  },
  {
    id: 'J3',
    kind: 'play',
    minutes: 15,
    spaces: ['investor', 'backoffice'],
    professions: ['retail', 'compliance', 'middle'],
    entries: one('client', ['retail', 'compliance', 'middle']),
    steps: 6,
  },
  {
    id: 'J4',
    kind: 'play',
    minutes: 8,
    spaces: ['investor', 'backoffice', 'partner'],
    professions: ['retail', 'sales', 'adviser'],
    entries: one('client', ['retail', 'sales', 'adviser']),
    steps: 4,
  },
  {
    id: 'J5',
    kind: 'play',
    minutes: 8,
    spaces: ['investor', 'backoffice', 'partner'],
    professions: ['retail', 'adviser', 'middle'],
    entries: [
      { id: 'client', step: 1, professions: ['retail', 'middle'] },
      { id: 'adviser', step: 1, professions: ['adviser'] },
    ],
    steps: 4,
  },
  {
    id: 'J6',
    kind: 'play',
    minutes: 10,
    spaces: ['investor', 'backoffice', 'partner'],
    professions: ['retail', 'compliance', 'adviser'],
    entries: one('client', ['retail', 'compliance', 'adviser']),
    steps: 4,
  },
  {
    id: 'J7',
    kind: 'play',
    minutes: 15,
    spaces: ['investor', 'backoffice'],
    professions: ['institutional', 'compliance', 'middle'],
    entries: one('lp', ['institutional', 'compliance', 'middle']),
    steps: 9,
  },
  {
    id: 'J8',
    kind: 'play',
    minutes: 10,
    spaces: ['backoffice', 'investor', 'partner'],
    professions: ['middle', 'retail', 'adviser'],
    entries: one('middle', ['middle', 'retail', 'adviser']),
    steps: 5,
  },
  {
    id: 'J9',
    kind: 'play',
    minutes: 10,
    spaces: ['backoffice', 'partner'],
    professions: ['middle', 'head'],
    entries: one('middle', ['middle', 'head']),
    steps: 5,
  },
  {
    id: 'J10',
    kind: 'play',
    minutes: 12,
    spaces: ['partner', 'investor', 'backoffice'],
    professions: ['adviser', 'retail', 'compliance'],
    entries: one('adviser', ['adviser', 'retail', 'compliance']),
    steps: 5,
  },
]

/**
 * The journeys offered to visitors: those whose steps are written (`steps.ts`) and, for a journey
 * to play, whose file a start prepares (step G3). The explorations first; the journeys to play
 * join once their files are made.
 */
export const OFFERED: ReadonlySet<string> = new Set<string>([
  'X1',
  'X2',
  // Offered once « Équipe et droits » (INV-72), its last step's page, was built (#1165).
  'X3',
  'X4',
  'X5',
  'X6',
  'X7',
  'X8',
  // The journeys to play: their steps, and the file each start makes (`prepare.ts`), if any.
  'J1',
  'J2',
  'J3',
  'J4',
  'J5',
  'J6',
  // Played once for everyone between two resets (PRD 6.6): J7 on the Montclar group's file, the
  // others on what the group reached.
  'J7',
  'J8',
  'J9',
  'J10',
])

export type CatalogueEntry = Omit<JourneyDefinition, 'entries' | 'uses'> & {
  /**
   * Each entry with the profile and the application of the step it starts at (DL-03: the
   * journeys under a profile of the picker); none for a journey whose steps are not written.
   */
  entries: readonly {
    id: string
    professions: readonly Profession[]
    profile?: string
    app?: Space
    /** The step it starts at (D0 v138: the detail offers the entries that start at step 1). */
    step: number
    /**
     * Its steps in their order, as the journey's detail lists them (D0 v138, JourneyDetail): the
     * key of each one's short line (`demo.journey.<id>.<text>.label`), its application and profile.
     */
    path: readonly { text: string; app: Space; profile: string }[]
  }[]
  /** DL-16: J8 and J9 are `busy` while another visitor's run is in progress, `played` after. */
  availability: 'open' | 'busy' | 'played'
  /** DL-16, 6.7: the functions it spends whose ceiling of the day is reached. */
  capped: (keyof typeof CEILINGS)[]
  /**
   * D0 v130: a journey whose start makes a file, once the day's starts are spent, this visitor's
   * (`mine`) or the platform's (`all`), with the ceilings (`start-cap.ts`).
   */
  full?: { whose: 'mine' | 'all'; perVisitor: number; perDay: number }
  /** Played to its end once from this browser (PRD 4.4, kept by a reset), even when played again. */
  ended: boolean
  /** The entries it was finished from (DL-12's « fil rouge »). */
  endedEntries: string[]
  progress:
    | { state: 'new' }
    | { state: 'doing'; run: string; step: number; steps: number; entry: string }
    | { state: 'done' }
}

/**
 * The catalogue as this browser sees it (DL-01, DL-12, DL-16): the offered journeys, in their order,
 * each with the visitor's progress (a run in progress wins over « Terminé », `ended` stays) and,
 * for J8 and J9, whether a run of another visitor holds it.
 */
export async function catalogueFor(
  db: Database,
  visitor: string,
  offered: ReadonlySet<string> = OFFERED,
): Promise<{ journeys: CatalogueEntry[] }> {
  const shown = JOURNEYS.filter((j) => offered.has(j.id))
  if (shown.length === 0) return { journeys: [] }
  const [mark] = await db
    .select({ done: t.visitor.done })
    .from(t.visitor)
    .where(eq(t.visitor.id, visitor))
  const done = new Set(mark?.done ?? [])
  const mine = (await listRuns(db, visitor)).filter((r) => r.state === 'started')
  const groups = (ONE_GROUP as readonly string[]).filter((g) => offered.has(g))
  const group =
    groups.length === 0
      ? []
      : await db
          .select({ journey: t.journeyRun.journey, state: t.journeyRun.state, id: t.journeyRun.id })
          .from(t.journeyRun)
          .where(
            and(
              inArray(t.journeyRun.journey, groups),
              inArray(t.journeyRun.state, ['started', 'ended']),
              // A visitor's reading once played is no group's run (`READ`).
              ne(t.journeyRun.entry, READ),
            ),
          )
  const spent = [...new Set(shown.flatMap((j) => j.uses ?? []))]
  const reached = new Set<string>()
  for (const feature of spent) if (await ceilingReached(db, feature)) reached.add(feature)
  const spentStarts = shown.some((j) => PREPARED.has(j.id))
    ? await startsSpent(db, visitor, new Date())
    : null
  const ceilings = spentStarts ? await startCeilings(db) : { visitor: 0, platform: 0 }
  return {
    journeys: shown.map(({ entries, uses, ...j }) => {
      const run = mine.find((r) => r.journey === j.id)
      const held = group.filter((r) => r.journey === j.id)
      const availability = run
        ? 'open'
        : held.some((r) => r.state === 'started')
          ? 'busy'
          : held.some((r) => r.state === 'ended')
            ? 'played'
            : 'open'
      return {
        ...j,
        entries: entries.map(({ id, professions, step }) => {
          const all = stepsOf(j.id, id)
          const first = all[step - 1]
          return {
            id,
            professions,
            ...(first ? { profile: first.profile, app: first.app } : {}),
            step,
            path: all.map((s, i) => ({
              text: s.text ?? `step.${i + 1}`,
              app: s.app,
              profile: s.profile,
            })),
          }
        }),
        availability,
        capped: (uses ?? []).filter((f) => reached.has(f)),
        ...(spentStarts && PREPARED.has(j.id)
          ? {
              full: {
                whose: spentStarts,
                perVisitor: ceilings.visitor,
                perDay: ceilings.platform,
              },
            }
          : {}),
        ended: done.has(j.id),
        endedEntries: entries.filter((e) => done.has(`${j.id}:${e.id}`)).map((e) => e.id),
        progress: run
          ? { state: 'doing', run: run.id, step: run.step, steps: j.steps, entry: run.entry }
          : done.has(j.id)
            ? { state: 'done' }
            : { state: 'new' },
      }
    }),
  }
}
