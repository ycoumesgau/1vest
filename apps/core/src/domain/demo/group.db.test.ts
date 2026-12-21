import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { memoryStorage } from '../documents/storage'
import { announceEvent, confirmEvent, payDistribution } from '../events/service'
import { listOperations } from '../reads/operations'
import { attestationSent } from '../remuneration/attestation-sent'
import { approveStatement, payStatement } from '../remuneration/backoffice'
import { issueRun, runChoices } from '../remuneration/run'
import { validateInvoice } from '../remuneration/service'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, user, value } from '../test-kit'
import { guidedRun, moveGuidedRun } from './guided'
import { catalogueFor } from './journeys'
import { noticePaper, noticePdf } from './notice-piece'
import { READ } from './run-group'
import { startJourney } from './start'

/**
 * J8 and J9 (PRD 50, G3b): played once for everyone between two resets, with no file; each step is
 * validated on what the group reached (`run-group.ts`), the run ended by `core` for all its
 * visitors once its last step is done.
 */
const MAILBOX = 'demo.mailbox@example.test'
const NOW = new Date('2026-12-08T09:00:00Z')
const IP_2020 = seedId('fund', 'qorval-patrimoine-2020')
const IP_2020_A = shareClassId('qorval-patrimoine-2020', 'A')
const FIRM = seedId('organisation', 'firm-helianthe')
const NADIA = user('adviser-admin')
const THEO = user('staff-middle-office-second')
let kit: Kit
const storage = memoryStorage()

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)
const play = (visitor: string, journey: string, now = NOW) =>
  startJourney(kit.db, visitor, { journey, entry: 'middle' }, { mailbox: MAILBOX, storage, now })
const reading = (visitor: string, journey: string, now = NOW) =>
  startJourney(kit.db, visitor, { journey, entry: READ }, { mailbox: MAILBOX, storage, now })
const read = async (visitor: string, run: string) =>
  (await guidedRun(kit.db, visitor, run)) as NonNullable<Awaited<ReturnType<typeof guidedRun>>>
const next = async (visitor: string, run: string) => {
  const { run: r } = await read(visitor, run)
  return moveGuidedRun(kit.db, visitor, run, { step: r.step + 1 })
}

describe('J8, a distribution announced and paid', () => {
  const visitor = randomUUID()
  const other = randomUUID()

  it('validates each step on the distribution the group announced, confirmed, then paid', async () => {
    // Nothing to read before a group has played it.
    expect(await reading(randomUUID(), 'J8')).toMatchObject({ ok: false, current: 'not_played' })
    const run = value(await play(visitor, 'J8'))
    const first = await read(visitor, run.id)
    // No file: the step waits on the group, its example on QP 2020 with its notice.
    expect([first.file, first.validated]).toEqual([null, false])
    const announce = first.steps[0]?.examples?.[0]
    expect(announce?.fields).toMatchObject({ fund: IP_2020 })
    expect(/^\d{2}\/\d{2}\/\d{4}$/.test(String(announce?.fields?.due))).toBe(true)
    expect(announce?.piece).toEqual({ kind: 'notice' })
    // The amount's example waits for the event's page.
    expect(first.steps[0]?.examples?.length).toBe(1)
    const middle = await kit.as(PEOPLE.middle, 'backoffice', later(1))
    const event = value(
      await announceEvent(kit.db, middle, {
        fundId: IP_2020,
        shareClassId: IP_2020_A,
        kind: 'distribution',
        dueDate: '2027-01-07',
      }),
    )
    // Announced while J8 is played: « Exemple de démonstration » (the owner, 8 December 2026).
    expect(event.example).toBe(true)
    const announced = await read(visitor, run.id)
    expect(announced.validated).toBe(false)
    expect(announced.steps[0]?.examples?.[1]).toEqual({
      page: `^/operations/echeances/${event.id}$`,
      fields: { amount: '10' },
      piece: { kind: 'notice' },
    })
    expect(await next(visitor, run.id)).toMatchObject({ ok: false, fields: { step: 'not_done' } })
    value(
      await confirmEvent(kit.db, middle, event.id, {
        amount: { basis: 'per_unit', perUnit: '10' },
        noticeDocumentId: await notice(),
      }),
    )
    expect((await read(visitor, run.id)).validated).toBe(true)
    // Steps 2 and 3, on the screen: her calendar's detail, the firm's agenda.
    expect(value(await next(visitor, run.id)).step).toBe(2)
    const seen = await read(visitor, run.id)
    expect([seen.validated, seen.steps[1]?.reach]).toEqual([
      null,
      `^/portefeuille/calendrier/${event.id}$`,
    ])
    expect(value(await next(visitor, run.id)).step).toBe(3)
    expect(value(await next(visitor, run.id)).step).toBe(4)
    expect((await read(visitor, run.id)).validated).toBe(false)
    value(
      await payDistribution(kit.db, await kit.as(PEOPLE.middle, 'backoffice', later(2)), event.id),
    )
    expect((await read(visitor, run.id)).validated).toBe(true)
    // In Camille's operations, the distribution paid on the example is an example too (rule 9).
    const [paid] = await kit.db
      .select({ op: t.eventEntitlement.operationId, holder: t.eventEntitlement.holderId })
      .from(t.eventEntitlement)
      .where(eq(t.eventEntitlement.fundEventId, event.id))
      .limit(1)
    const camille = await kit.as(PEOPLE.middle, 'backoffice', later(3))
    const lines = value(
      await listOperations(kit.db, camille.rights, paid?.holder as string, { limit: 100 }),
    ).items
    expect(lines.find((l) => l.id === paid?.op)?.example).toBe(true)
    expect(value(await next(visitor, run.id)).step).toBe(5)
    // Joined by another visitor, then ended by `core` for both on its last step.
    value(await play(other, 'J8'))
    expect(
      value(await moveGuidedRun(kit.db, visitor, run.id, { state: 'ended' }, later(3))).state,
    ).toBe('ended')
    const done = await kit.db
      .select({ id: t.visitor.id, done: t.visitor.done })
      .from(t.visitor)
      .where(eq(t.visitor.id, other))
    expect(done[0]?.done).toEqual(['J8', 'J8:middle'])
    // « Lire le parcours » (PRD 6.6): the reader's own run, on the distribution the group paid,
    // each step done on reaching its page; started again, the same run.
    const reader = randomUUID()
    const [own, again] = (
      await Promise.all([reading(reader, 'J8', later(4)), reading(reader, 'J8', later(4))])
    ).map(value)
    expect(again?.id).toBe(own?.id)
    if (!own) throw new Error('no reading')
    expect(value(await reading(reader, 'J8', later(4))).id).toBe(own.id)
    // Two at the same moment cannot both start: the index holds one.
    await expect(
      kit.db.insert(t.journeyRun).values({ journey: 'J8', entry: READ, visitorId: reader }),
    ).rejects.toThrow()
    // Another visitor reads at the same time, on a run of their own.
    const second = value(await reading(randomUUID(), 'J8', later(4)))
    expect([second.id === own.id, second.state]).toEqual([false, 'started'])
    const shown = await read(reader, own.id)
    expect([shown.validated, shown.steps[0]?.at, shown.steps[1]?.at]).toEqual([
      null,
      `/operations/echeances/${event.id}`,
      `/portefeuille/calendrier/${event.id}`,
    ])
    expect(shown.steps.some((s) => s.examples || s.file || s.points)).toBe(false)
    for (const step of [2, 3, 4, 5]) expect(value(await next(reader, own.id)).step).toBe(step)
    // Played until the next reset, though a reader's run is started.
    expect(await play(randomUUID(), 'J8')).toMatchObject({ ok: false, current: 'played' })
    const card = (await catalogueFor(kit.db, randomUUID())).journeys.find((j) => j.id === 'J8')
    expect(card?.availability).toBe('played')
    // Its run ended, a distribution announced is no longer an example.
    const after = value(
      await announceEvent(kit.db, await kit.as(PEOPLE.middle, 'backoffice', later(5)), {
        fundId: IP_2020,
        shareClassId: IP_2020_A,
        kind: 'distribution',
        dueDate: '2027-02-08',
      }),
    )
    expect(after.example).toBe(false)
    // Announced after the group's run ended: not what it produced, never read in its place.
    expect((await read(reader, own.id)).steps[0]?.at).toBe(`/operations/echeances/${event.id}`)
    // The reader ends their own run, not the group's.
    expect(value(await moveGuidedRun(kit.db, reader, own.id, { state: 'ended' })).state).toBe(
      'ended',
    )
  })

  it('gives its notice, a sample marked on every page', async () => {
    const paper = noticePaper(NOW)
    expect([paper.blocks[0], paper.header?.next, paper.footer?.[0], paper.logo]).toEqual([
      { kind: 'tag', text: 'Exemple de démonstration' },
      'Avis de distribution · Exemple de démonstration',
      'Exemple de démonstration. Aucune distribution de ce fonds n’est annoncée par ce document.',
      false,
    ])
    expect((await noticePdf(NOW)).pageCount).toBeGreaterThan(0)
  })
})

const notice = async () => {
  const [doc] = await kit.db
    .insert(t.document)
    .values({
      class: 'generic',
      category: 'notice',
      title: 'Avis de distribution',
      fundId: IP_2020,
      visibility: 'fund_holders',
      storageKey: `test/notice-${Math.random()}.pdf`,
      mimeType: 'application/pdf',
      sizeBytes: 1,
      sha256: '1'.repeat(64),
      source: 'test',
      publishedAt: NOW,
    })
    .returning({ id: t.document.id })
  return doc?.id as string
}

describe('J9, a firm paid for a quarter', () => {
  let visitor = randomUUID()

  it('validates each step on Hélianthe’s statement of the quarter the group launched', async () => {
    let run = value(await play(visitor, 'J9'))
    const first = await read(visitor, run.id)
    expect([first.file, first.validated]).toEqual([null, false])
    expect(first.steps[0]?.examples?.[0]?.fields).toEqual({ trimestre: '2026-07-01' })
    const middle = await kit.as(PEOPLE.middle, 'backoffice', later(1))
    const funds = value(await runChoices(kit.db, middle.rights, later(1))).funds.map((f) => f.id)
    const issued = value(
      await issueRun(kit.db, middle, { start: '2026-07-01', end: '2026-09-30', fundIds: funds }),
    )
    const statement = issued.statements.find((s) => s.firmId === FIRM)?.id as string
    expect((await read(visitor, run.id)).validated).toBe(true)
    // Left once launched: the next group, started after the launch, takes the quarter up.
    value(await moveGuidedRun(kit.db, visitor, run.id, { state: 'abandoned' }))
    visitor = randomUUID()
    run = value(await play(visitor, 'J9', later(1.5)))
    expect((await read(visitor, run.id)).validated).toBe(true)
    expect(value(await next(visitor, run.id)).step).toBe(2)
    expect((await read(visitor, run.id)).steps[1]?.reach).toBe(
      `^/cabinet/remuneration/${statement}$`,
    )
    expect(value(await next(visitor, run.id)).step).toBe(3)
    // In the step's order: the attestation sent, the invoice still to validate; then validated.
    const nadia = await kit.as(NADIA, 'partner', later(2))
    await attestationSent(kit.db, FIRM, 2026, NADIA, later(2))
    expect((await read(visitor, run.id)).validated).toBe(false)
    value(await validateInvoice(kit.db, nadia, statement))
    expect((await read(visitor, run.id)).validated).toBe(true)
    expect(value(await next(visitor, run.id)).step).toBe(4)
    expect((await read(visitor, run.id)).validated).toBe(false)
    // Under the threshold of a second approval: Théo approves and pays alone.
    const theo = await kit.as(THEO, 'backoffice', later(4))
    value(await approveStatement(kit.db, theo, statement))
    expect((await read(visitor, run.id)).validated).toBe(false)
    value(await payStatement(kit.db, theo, statement))
    expect((await read(visitor, run.id)).validated).toBe(true)
    expect(value(await next(visitor, run.id)).step).toBe(5)
    expect(value(await moveGuidedRun(kit.db, visitor, run.id, { state: 'ended' })).state).toBe(
      'ended',
    )
    // A run no longer started is not ended again (another member's tab, a second click).
    expect((await moveGuidedRun(kit.db, visitor, run.id, { state: 'ended' })).ok).toBe(false)
    // Read once played: the statement the group paid, from the middle office's page of it.
    const reader = randomUUID()
    const own = value(await reading(reader, 'J9', later(5)))
    expect((await read(reader, own.id)).steps.map((s) => s.at)).toEqual([
      `/partenaires/retrocessions/${statement}`,
      `/cabinet/remuneration/${statement}`,
      `/cabinet/remuneration/${statement}`,
      `/partenaires/retrocessions/${statement}`,
      `/cabinet/remuneration/${statement}`,
    ])
  })
})
