import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { memoryStorage } from '../documents/storage'
import {
  acceptIntroduction,
  inviteFromIntroduction,
  proposeIntroduction,
  requestIntroduction,
  showDirectOrders,
} from '../introductions/service'
import { seedId } from '../seed/ids'
import { type Kit, openKit, value } from '../test-kit'
import { guidedRun, moveGuidedRun } from './guided'
import { startJourney, startJourneyAt } from './start'

/**
 * J4 « Être mis en relation avec un cabinet » (PRD 50, G3b): a start makes a client who came
 * alone, her file approved and one order made alone, then brings her request to the entry's
 * step; each step is validated on her request and her switch, never on the screen.
 */
const MAILBOX = 'demo.mailbox@example.test'
const NOW = new Date('2026-12-08T09:00:00Z')
const SECRET = 'b'.repeat(64)
const ADVISER = seedId('user', 'adviser')
const SALES = seedId('user', 'staff-sales')
const FIRM = seedId('organisation', 'firm-helianthe')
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
      { journey: 'J4', entry },
      { mailbox: MAILBOX, storage, now: NOW },
    ),
  )
const read = async (run: string) =>
  (await guidedRun(kit.db, visitor, run)) as NonNullable<Awaited<ReturnType<typeof guidedRun>>>
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)
const holderOf = async (id: string) => {
  const [row] = await kit.db.select().from(t.holder).where(eq(t.holder.id, id))
  return row as typeof t.holder.$inferSelect
}
const requestOf = async (holderId: string) =>
  kit.db
    .select({ id: t.adviserIntroduction.id, status: t.adviserIntroduction.status })
    .from(t.adviserIntroduction)
    .where(eq(t.adviserIntroduction.holderId, holderId))
const mailOf = (runId: string) =>
  kit.db
    .select({ template: t.outboxMessage.template })
    .from(t.outboxMessage)
    .where(eq(t.outboxMessage.journeyRunId, runId))

describe('a start of J4', () => {
  it('makes for the client a direct client, her file approved, one order made alone, at step 1', async () => {
    const run = await start('client')
    expect(run.step).toBe(1)
    const holderId = run.holderId as string
    const holder = await holderOf(holderId)
    expect([holder.channelOfOrigin, holder.adviserFirmId, holder.directOrdersShown]).toEqual([
      'direct',
      null,
      false,
    ])
    const [file] = await kit.db
      .select({ status: t.investorFile.status })
      .from(t.investorFile)
      .where(eq(t.investorFile.holderId, holderId))
    expect(file?.status).toBe('approved')
    const orders = await kit.db
      .select({ channel: t.subscription.channel, status: t.subscription.status })
      .from(t.subscription)
      .where(eq(t.subscription.holderId, holderId))
    expect(orders).toEqual([{ channel: 'direct', status: 'under_review' }])
    expect(await requestOf(holderId)).toEqual([])
    expect(await mailOf(run.id)).toEqual([])
    const first = await read(run.id)
    expect([first.validated, first.steps[0]?.at]).toEqual([false, '/profil/conseiller'])
    // Step 1 (INV-102): her request from « Mon conseiller », no fund.
    const client = await kit.as(first.file?.userId as string, 'investor', later(1))
    value(await requestIntroduction(kit.db, client, {}))
    expect((await read(run.id)).validated).toBe(true)
    value(await moveGuidedRun(kit.db, visitor, run.id, { step: 2 }))
  })

  it('makes for sales her request to open, at step 2, and validates it on the firm proposed', async () => {
    const run = await start('sales')
    expect(run.step).toBe(2)
    const [asked] = await requestOf(run.holderId as string)
    expect(asked?.status).toBe('requested')
    expect(await mailOf(run.id)).toEqual([])
    const now = await read(run.id)
    expect([now.validated, now.steps[1]?.at]).toEqual([false, `/mises-en-relation/${asked?.id}`])
    // Step 2 (BO-25): Hélianthe Patrimoine, Julien Abadie.
    value(
      await proposeIntroduction(
        kit.db,
        await kit.as(SALES, 'backoffice', later(1)),
        asked?.id as string,
        {
          adviserFirmId: FIRM,
          adviserUserId: ADVISER,
          message: 'Bonjour, je vous propose un conseiller.',
        },
      ),
    )
    expect((await read(run.id)).validated).toBe(true)
  })

  it('makes for the adviser the firm proposed, at step 3; step 4 waits for her orders shown', async () => {
    const run = await start('adviser')
    expect(run.step).toBe(3)
    const [asked] = await requestOf(run.holderId as string)
    expect(asked?.status).toBe('proposed')
    // The e-mail that told her of the firm is the preparation's: let go.
    expect(await mailOf(run.id)).toEqual([])
    const now = await read(run.id)
    expect([now.validated, now.steps[2]?.at]).toEqual([false, `/clients/relations/${asked?.id}`])
    // Step 3 (PAR-20): Julien Abadie invites her, himself her referent.
    const invited = value(
      await inviteFromIntroduction(
        kit.db,
        await kit.as(ADVISER, 'partner', later(1)),
        { secret: SECRET },
        asked?.id as string,
        { referentAdviserId: ADVISER, message: 'Bonjour, je serai votre conseiller.' },
      ),
    )
    expect((await read(run.id)).validated).toBe(true)
    value(await moveGuidedRun(kit.db, visitor, run.id, { step: 4 }))
    // Step 4 (INV-102): she accepts, then shows the firm her orders made alone.
    const client = await kit.as(now.file?.userId as string, 'investor', later(2))
    value(await acceptIntroduction(kit.db, client, invited.invitationId))
    expect((await read(run.id)).validated).toBe(false)
    value(await showDirectOrders(kit.db, client, run.holderId as string, { shown: true }))
    expect((await read(run.id)).validated).toBe(true)
  })

  it('validates a step on its own client only', async () => {
    const mine = await start('client')
    const other = randomUUID()
    const theirs = value(
      await startJourney(
        kit.db,
        other,
        { journey: 'J4', entry: 'client' },
        { mailbox: MAILBOX, storage, now: NOW },
      ),
    )
    expect(theirs.holderId === mine.holderId).toBe(false)
    const [own] = await kit.db
      .select({ userId: t.accessGrant.userId })
      .from(t.accessGrant)
      .where(eq(t.accessGrant.holderId, theirs.holderId as string))
    value(await requestIntroduction(kit.db, await kit.as(own?.userId as string, 'investor'), {}))
    expect((await read(mine.id)).validated).toBe(false)
  })
})
