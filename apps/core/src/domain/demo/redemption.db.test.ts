import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { memoryStorage } from '../documents/storage'
import { listPaymentsToSend } from '../events/reads'
import { listOperations } from '../reads/operations'
import { centralisationFor } from '../redemptions/compute'
import { centraliseRun, executeRun, previewRun } from '../redemptions/run'
import {
  askRedemption,
  prepareRedemption,
  requestRedemptionCode,
  sendRedemptionDraft,
} from '../redemptions/service'
import { seedId } from '../seed/ids'
import { type Kit, openKit, value } from '../test-kit'
import { guidedRun, moveGuidedRun } from './guided'
import { J1_ORDER } from './prepare'
import { startJourneyAt } from './start'

/**
 * J5 « Demander un rachat » (PRD 50, G3b): a start makes a client who holds units of VCE 3, the
 * evergreen fund, issued for her order alone: her own, bought directly, for the client and the
 * middle office; Julien Abadie's client's, for the adviser. Each step is validated on her
 * redemption request, never on the screen.
 */
const MAILBOX = 'demo.mailbox@example.test'
const NOW = new Date('2026-12-08T09:00:00Z')
const SECRET = 'c'.repeat(64)
let kit: Kit
const storage = memoryStorage()

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const visitor = randomUUID()
const start = async (entry: string) =>
  value(
    await startJourneyAt(
      kit.db,
      visitor,
      { journey: 'J5', entry },
      { mailbox: MAILBOX, storage, now: NOW },
    ),
  )
const read = async (run: string) =>
  (await guidedRun(kit.db, visitor, run)) as NonNullable<Awaited<ReturnType<typeof guidedRun>>>
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)
const unitsOf = async (holderId: string) => {
  const [p] = await kit.db
    .select({ units: t.position.unitsScaled })
    .from(t.position)
    .where(
      and(eq(t.position.holderId, holderId), eq(t.position.shareClassId, J1_ORDER.shareClassId)),
    )
  return p?.units ?? 0
}
const ordersOf = (holderId: string) =>
  kit.db
    .select({ channel: t.subscription.channel, status: t.subscription.status })
    .from(t.subscription)
    .where(eq(t.subscription.holderId, holderId))

describe('a start of J5', () => {
  it('makes for the client her own units of VCE 3, and validates step 1 on her request received', async () => {
    const run = await start('client')
    expect(run.step).toBe(1)
    const holderId = run.holderId as string
    expect(await ordersOf(holderId)).toEqual([{ channel: 'direct', status: 'units_issued' }])
    const units = await unitsOf(holderId)
    expect(units > 0).toBe(true)
    const first = await read(run.id)
    expect([first.validated, first.steps[0]?.at]).toEqual([false, '/portefeuille'])
    const client = await kit.as(first.file?.userId as string, 'investor', later(1))
    const ask = { shareClassId: J1_ORDER.shareClassId, kind: 'all' }
    const code = value(await requestRedemptionCode(kit.db, client, holderId, ask, SECRET))
    value(await askRedemption(kit.db, client, holderId, ask, { code: code.code }, SECRET))
    expect((await read(run.id)).validated).toBe(true)
  })

  it('makes for the adviser a client of his firm; step 1 is his request sent, step 2 her code', async () => {
    const run = await start('adviser')
    expect(run.step).toBe(1)
    const holderId = run.holderId as string
    expect(await ordersOf(holderId)).toEqual([{ channel: 'advised', status: 'units_issued' }])
    const first = await read(run.id)
    expect([first.validated, first.steps[0]?.at, first.steps[1]?.text]).toEqual([
      false,
      `/clients/${holderId}/portefeuille`,
      'adviser.step.2',
    ])
    const adviser = await kit.as(seedId('user', 'adviser'), 'partner', later(1))
    const draft = value(
      await prepareRedemption(kit.db, adviser, holderId, {
        shareClassId: J1_ORDER.shareClassId,
        kind: 'all',
      }),
    )
    expect((await read(run.id)).validated).toBe(false)
    value(await sendRedemptionDraft(kit.db, adviser, draft.id))
    const sent = await read(run.id)
    expect([sent.validated, sent.steps[1]?.at]).toEqual([true, `/portefeuille/rachats/${draft.id}`])
  })

  it('makes for the middle office her request received, at step 2', async () => {
    const run = await start('middle')
    expect(run.step).toBe(2)
    const [request] = await kit.db
      .select({ status: t.redemptionRequest.status, adviser: t.redemptionRequest.adviserFirmId })
      .from(t.redemptionRequest)
      .where(eq(t.redemptionRequest.holderId, run.holderId as string))
    expect(request).toEqual({ status: 'requested', adviser: null })
    expect((await read(run.id)).steps[2]?.file).toBe('executed')
  })

  it('centralises a journey’s requests at once and executes them at a NAV entered for the demo', async () => {
    const run = await start('middle')
    const fundId = seedId('fund', 'onevest-capital-europe-3')
    // Received on 8 December: the fund's calendar takes it at the end of January.
    const date = centralisationFor('2026-12-08').centralisation
    const at = later(2)
    const middle = await kit.as(seedId('user', 'staff-middle-office'), 'backoffice', at)
    const seen = value(await previewRun(kit.db, middle.rights, fundId, date))
    expect([seen.journeysOnly, seen.early, at < seen.opensAt]).toEqual([true, false, true])
    const ran = value(await centraliseRun(kit.db, middle, { fundId, centralisationDate: date }))
    const after = value(await previewRun(kit.db, middle.rights, fundId, date))
    // Executed on the day it was centralised, at a value entered for the demo (D3 v206), which
    // BO-83 prefills with the last published NAV.
    const published = after.execution?.published
    expect([after.early, after.execution?.demo, after.execution?.navMissing]).toEqual([
      true,
      true,
      false,
    ])
    expect([after.execution?.navDate, Number(published?.value) > 0]).toEqual(['2026-12-08', true])
    // A value entered in BO-62 is not proposed (D3 v206: « n'est pas reprise »).
    const entered = await kit.db
      .insert(t.nav)
      .values({
        shareClassId: J1_ORDER.shareClassId,
        date: '2026-12-01',
        value: '999.000000',
        source: 'backoffice',
        enteredBy: seedId('user', 'staff-middle-office'),
      })
      .returning({ id: t.nav.id })
    const again = value(await previewRun(kit.db, middle.rights, fundId, date))
    expect(again.execution?.published).toEqual(published)
    await kit.db.delete(t.nav).where(eq(t.nav.id, entered[0]?.id as string))
    expect((await read(run.id)).validated).toBe(null)
    value(await moveGuidedRun(kit.db, visitor, run.id, { step: 3 }))
    expect((await read(run.id)).validated).toBe(false)
    const navsBefore = await kit.db.select({ id: t.nav.id }).from(t.nav)
    // Without the value, or with one that is not a price, nothing is executed.
    expect(await executeRun(kit.db, middle, storage, ran.id)).toMatchObject({
      ok: false,
      fields: { demoNav: 'required' },
    })
    expect(await executeRun(kit.db, middle, storage, ran.id, { demoNav: '0' })).toMatchObject({
      ok: false,
      fields: { demoNav: 'invalid' },
    })
    expect(await executeRun(kit.db, middle, storage, ran.id, { demoNav: '1,5' })).toMatchObject({
      ok: false,
      fields: { demoNav: 'invalid' },
    })
    const done = value(await executeRun(kit.db, middle, storage, ran.id, { demoNav: '161.25' }))
    expect([done.demoNav, done.navDate]).toEqual(['161.250000', '2026-12-08'])
    // Kept on the run only: never one of the fund's NAVs (BO-62).
    expect((await kit.db.select({ id: t.nav.id }).from(t.nav)).length).toBe(navsBefore.length)
    const [asked] = await kit.db
      .select()
      .from(t.redemptionRequest)
      .where(
        and(
          eq(t.redemptionRequest.runId, ran.id),
          eq(t.redemptionRequest.holderId, run.holderId as string),
        ),
      )
    const [line] = await kit.db
      .select()
      .from(t.operation)
      .where(eq(t.operation.id, asked?.operationId as string))
    expect([asked?.navId, line?.navValue, line?.valueDate]).toEqual([
      null,
      '161.250000',
      '2026-12-08',
    ])
    // Her history (INV-23, J5's last step) marks the line as an example, as the notice does.
    const history = value(
      await listOperations(kit.db, middle.rights, run.holderId as string, { limit: 100 }),
    )
    const shown = history.items.find((i) => i.id === asked?.operationId)
    expect([shown?.navValue, shown?.example]).toEqual(['161.250000', true])
    // BO-80 pays her a month after the day it was executed, as `paymentBy` says.
    const toSend = value(
      await listPaymentsToSend(kit.db, middle.rights, { object: 'redemption', limit: 100 }),
    )
    const paid = toSend.items.find((p) => p.redemption?.id === asked?.id)
    expect([paid?.dueDate, paid?.redemption?.navDate]).toEqual(['2027-01-08', '2026-12-08'])
    expect((await read(run.id)).validated).toBe(true)
  })

  it('keeps the fund’s calendar when a request of another client is in the run', async () => {
    const run = await start('middle')
    const fundId = seedId('fund', 'onevest-capital-europe-3')
    const middle = await kit.as(seedId('user', 'staff-middle-office'), 'backoffice', later(3))
    // The seed's request of Client 1, received in November: the run of 31 December.
    const date = centralisationFor('2026-11-27').centralisation
    const seen = value(await previewRun(kit.db, middle.rights, fundId, date))
    expect(seen.journeysOnly).toBe(false)
    const refused = await centraliseRun(kit.db, middle, { fundId, centralisationDate: date })
    expect(refused).toMatchObject({ ok: false, fields: { centralisationDate: 'not_yet' } })
    expect(run.step).toBe(2)
  })

  it('keeps the fund’s calendar when a J5 request shares the day with another client’s', async () => {
    const run = await start('middle')
    const fundId = seedId('fund', 'onevest-capital-europe-3')
    const date = centralisationFor('2026-12-08').centralisation
    const [mine] = await kit.db
      .select()
      .from(t.redemptionRequest)
      .where(eq(t.redemptionRequest.holderId, run.holderId as string))
    // The request of a client of no journey, received the same day (Client 1 of the seed).
    const other = seedId('holder', 'client-1')
    await kit.db.insert(t.redemptionRequest).values({
      ...(mine as typeof t.redemptionRequest.$inferInsert),
      id: randomUUID(),
      reference: null,
      holderId: other,
      operationId: null,
    })
    const middle = await kit.as(seedId('user', 'staff-middle-office'), 'backoffice', later(4))
    const seen = value(await previewRun(kit.db, middle.rights, fundId, date))
    expect(seen.journeysOnly).toBe(false)
    expect(await centraliseRun(kit.db, middle, { fundId, centralisationDate: date })).toMatchObject(
      { ok: false, fields: { centralisationDate: 'not_yet' } },
    )
    await kit.db.delete(t.redemptionRequest).where(eq(t.redemptionRequest.holderId, other))
  })
})

describe('J5 played twice', () => {
  it('makes each play a run of its own, centralised and executed', async () => {
    const fundId = seedId('fund', 'onevest-capital-europe-3')
    const date = centralisationFor('2026-12-08').centralisation
    const twice = randomUUID()
    const play = async (minutes: number) => {
      const run = value(
        await startJourneyAt(
          kit.db,
          twice,
          { journey: 'J5', entry: 'middle' },
          { mailbox: MAILBOX, storage, now: later(minutes) },
        ),
      )
      const middle = await kit.as(
        seedId('user', 'staff-middle-office'),
        'backoffice',
        later(minutes + 1),
      )
      const ran = value(await centraliseRun(kit.db, middle, { fundId, centralisationDate: date }))
      value(await executeRun(kit.db, middle, storage, ran.id, { demoNav: '160.00' }))
      const [mine] = await kit.db
        .select({ runId: t.redemptionRequest.runId, status: t.redemptionRequest.status })
        .from(t.redemptionRequest)
        .where(eq(t.redemptionRequest.holderId, run.holderId as string))
      expect(mine).toEqual({ runId: ran.id, status: 'executed' })
      return ran
    }
    const first = await play(10)
    const second = await play(20)
    expect([second.id !== first.id, second.journey]).toEqual([true, true])
  })
})
