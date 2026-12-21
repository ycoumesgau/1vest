import { randomUUID } from 'node:crypto'
import { inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { seedId } from '../seed/ids'
import { type Kit, openKit, value } from '../test-kit'
import { catalogueFor, JOURNEYS, OFFERED } from './journeys'
import { setLimit } from './limit-testing'
import { endRun, JOURNEY, moveRun, startRun } from './runs'
import { stepsOf } from './steps'
import { progressOf } from './visitors'

/**
 * The catalogue a browser is served (PRD 50, DL-01, DL-12, DL-16; #824 G2): only the offered
 * journeys, each with this visitor's progress, and J8's and J9's availability for everyone.
 */
const MAILBOX = 'demo.mailbox@example.test'
const A = randomUUID()
const B = randomUUID()
let kit: Kit

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const offered = new Set(['X1', 'J5', 'J8'])
const entry = async (visitor: string, id: string) =>
  (await catalogueFor(kit.db, visitor, offered)).journeys.find((j) => j.id === id)

describe('the catalogue', () => {
  it('names the eighteen, each a code a run accepts, with its entries in its steps', () => {
    expect(JOURNEYS.map((j) => j.id)).toEqual([
      ...['X1', 'X2', 'X3', 'X4', 'X5', 'X6', 'X7', 'X8'],
      ...['J1', 'J2', 'J3', 'J4', 'J5', 'J6', 'J7', 'J8', 'J9', 'J10'],
    ])
    for (const j of JOURNEYS) {
      expect(JOURNEY.test(j.id), j.id).toBe(true)
      expect(j.entries.length, j.id).toBeGreaterThan(0)
      for (const e of j.entries) {
        expect(e.step >= 1 && e.step <= j.steps, `${j.id} ${e.id}`).toBe(true)
        expect(
          e.professions.every((p) => j.professions.includes(p)),
          `${j.id} ${e.id}`,
        ).toBe(true)
      }
    }
  })

  it('offers the journeys whose steps are written and pages built, nothing else', async () => {
    expect([...OFFERED]).toEqual([
      'X1',
      'X2',
      'X3',
      'X4',
      'X5',
      'X6',
      'X7',
      'X8',
      'J1',
      'J2',
      'J3',
      'J4',
      'J5',
      'J6',
      'J7',
      'J8',
      'J9',
      'J10',
    ])
    expect((await catalogueFor(kit.db, A)).journeys.map((j) => j.id)).toEqual([...OFFERED])
    expect(await catalogueFor(kit.db, A, new Set())).toEqual({ journeys: [] })
  })

  it('finds X8’s three files in the seed, in the states its steps show (#574)', async () => {
    const keys = ['client-lescure', 'client-delorme', 'company-santerre-participations'] as const
    const files = await kit.db
      .select({ id: t.investorFile.id, status: t.investorFile.status })
      .from(t.investorFile)
      .where(
        inArray(
          t.investorFile.id,
          keys.map((k) => seedId('investor_file', k)),
        ),
      )
    const status = (key: string) => files.find((f) => f.id === seedId('investor_file', key))?.status
    expect(keys.map(status)).toEqual(['update_due', 'in_review', 'restricted'])
    const holders = await kit.db
      .select({ id: t.holder.id })
      .from(t.holder)
      .where(inArray(t.holder.id, [seedId('holder', keys[0]), seedId('holder', keys[2])]))
    expect(holders.length).toBe(2)
    const x8 = stepsOf('X8', 'compliance')
    const [, , lescure, delorme, santerre] = x8.map((s) => new RegExp(s.reach))
    expect([
      lescure?.test(`/investisseurs/${seedId('holder', 'client-lescure')}`),
      delorme?.test(`/conformite/dossiers/${seedId('investor_file', 'client-delorme')}`),
      santerre?.test('/conformite/revues'),
    ]).toEqual([true, true, true])
    // Its « Lever la restriction », which BO-45 links for a restricted file only: Santerre's.
    const lifted = /lever=([0-9a-f-]{36})/.exec(x8[4]?.clicks ?? '')?.[1]
    expect(lifted).toBe(seedId('investor_file', 'company-santerre-participations'))
    expect(files.find((f) => f.id === lifted)?.status).toBe('restricted')
  })

  it('says X2’s card is capped once the assistant’s ceiling of the day is reached (DL-16)', async () => {
    const key = 'demo.assistant_turns_ceiling_per_day'
    const capped = async () =>
      (await catalogueFor(kit.db, A, new Set(['X1', 'X2']))).journeys.map((j) => [j.id, j.capped])
    expect(await capped()).toEqual([
      ['X1', []],
      ['X2', []],
    ])
    await setLimit(kit.db, key, 0)
    try {
      expect(await capped()).toEqual([
        ['X1', []],
        ['X2', ['assistant']],
      ])
    } finally {
      await setLimit(kit.db, key, null)
    }
  })

  it('names the profile and the application each entry starts in (DL-03)', async () => {
    const { journeys } = await catalogueFor(kit.db, A)
    const starts = (id: string) =>
      journeys.find((j) => j.id === id)?.entries.map((e) => [e.id, e.profile, e.app])
    expect(starts('X7')).toEqual([['compliance', 'other-adviser', 'partner']])
    expect(starts('X2')).toEqual([
      ['client', 'client-1', 'investor'],
      ['adviser', 'adviser', 'partner'],
      ['backoffice', 'staff-compliance', 'backoffice'],
    ])
    // A journey played once for everyone starts where its group does: the middle office.
    expect(starts('J8')).toEqual([['middle', 'staff-middle-office', 'backoffice']])
  })

  it('gives each entry its step and the journey’s path from it (D0 v138)', async () => {
    const { journeys } = await catalogueFor(kit.db, A)
    const of = (id: string) =>
      journeys
        .find((j) => j.id === id)
        ?.entries.map((e) => [e.id, e.step, e.path.length, e.path[0]?.text, e.path[1]?.text])
    // Every journey starts at step 1 (the owner, 8 December 2026): J1 once; J5 from either end,
    // each with its own steps; X2's back office has its own second step.
    expect(of('J1')?.map(([id, step]) => [id, step])).toEqual([['adviser', 1]])
    expect(of('J1')?.[0]?.slice(2)).toEqual([8, 'step.1', 'step.2'])
    expect(of('J5')).toEqual([
      ['client', 1, 4, 'step.1', 'step.2'],
      ['adviser', 1, 4, 'adviser.step.1', 'adviser.step.2'],
    ])
    expect(of('X2')?.[2]).toEqual(['backoffice', 1, 3, 'step.1', 'backoffice.step.2'])
  })

  it('gives the visitor’s progress: new, the run in progress with its step, then done', async () => {
    expect((await catalogueFor(kit.db, A, offered)).journeys.map((j) => j.id)).toEqual([
      'X1',
      'J5',
      'J8',
    ])
    expect((await entry(A, 'J5'))?.progress).toEqual({ state: 'new' })
    expect((await entry(A, 'J5'))?.entries[1]).toMatchObject({
      id: 'adviser',
      professions: ['adviser'],
    })
    const run = value(await startRun(kit.db, A, { journey: 'J5', entry: 'adviser' }, MAILBOX))
    value(await moveRun(kit.db, A, run.id, { step: 3 }))
    expect((await entry(A, 'J5'))?.progress).toEqual({
      state: 'doing',
      run: run.id,
      step: 3,
      steps: 4,
      // The detail opens on the view the run started from (D0 v138).
      entry: 'adviser',
    })
    // Another browser's run is not this one's.
    expect((await entry(B, 'J5'))?.progress).toEqual({ state: 'new' })
    expect((await entry(A, 'J5'))?.ended).toBe(false)
    value(await moveRun(kit.db, A, run.id, { state: 'ended' }))
    expect(await entry(A, 'J5')).toMatchObject({
      progress: { state: 'done' },
      ended: true,
      endedEntries: ['adviser'],
    })
  })

  it('plays a finished journey again: « Reprendre » wins, and what was finished stays', async () => {
    const again = value(await startRun(kit.db, A, { journey: 'J5', entry: 'client' }, MAILBOX))
    value(await moveRun(kit.db, A, again.id, { step: 4 }))
    // A move read on a step the run has left (another tab) is refused, not written over it.
    const stale = await moveRun(kit.db, A, again.id, { step: 2 }, new Date(), 1)
    expect(stale.ok).toBe(false)
    expect(await entry(A, 'J5')).toMatchObject({
      progress: { state: 'doing', run: again.id, step: 4, steps: 4 },
      ended: true,
      endedEntries: ['adviser'],
    })
    value(await moveRun(kit.db, A, again.id, { state: 'ended' }))
    expect((await entry(A, 'J5'))?.endedEntries).toEqual(['client', 'adviser'])
    // The progress route names journeys only, once each, in the order they ended.
    expect((await progressOf(kit.db, A)).done).toEqual(['J5'])
  })

  it('says J8 is busy while another visitor plays it, and played once it ended', async () => {
    expect((await entry(B, 'J8'))?.availability).toBe('open')
    const run = value(await startRun(kit.db, A, { journey: 'J8', entry: 'middle' }, MAILBOX))
    expect((await entry(A, 'J8'))?.availability).toBe('open')
    expect((await entry(A, 'J8'))?.progress).toMatchObject({ state: 'doing', run: run.id })
    expect((await entry(B, 'J8'))?.availability).toBe('busy')
    // A third browser starts J8 while it is held: it joins the run, and is credited at its end.
    const C = randomUUID()
    const joined = value(await startRun(kit.db, C, { journey: 'J8', entry: 'middle' }, MAILBOX))
    expect(joined.id).toBe(run.id)
    expect(await endRun(kit.db, run.id)).toBe(true)
    expect(await entry(C, 'J8')).toMatchObject({
      progress: { state: 'done' },
      ended: true,
      endedEntries: ['middle'],
    })
    expect((await entry(B, 'J8'))?.availability).toBe('played')
    expect(await entry(A, 'J8')).toMatchObject({
      progress: { state: 'done' },
      ended: true,
      endedEntries: ['middle'],
    })
  })
})
