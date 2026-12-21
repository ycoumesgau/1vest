import { randomUUID } from 'node:crypto'
import { and, count, eq, inArray, isNotNull, or } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { memoryStorage } from '../documents/storage'
import { decideHit } from '../files/service'
import { seedId } from '../seed/ids'
import { act, createDraft, fill } from '../subscriptions/service'
import { type Kit, openKit, value } from '../test-kit'
import { guidedRun, moveGuidedRun } from './guided'
import { catalogueFor } from './journeys'
import { J1_ORDER } from './prepare'
import { LOOKALIKES } from './reserve'
import { pieceClientOf } from './run-file'
import { startJourney, startJourneyAt } from './start'
import { PREPARED_STARTS } from './start-cap'

/**
 * The file a start of J1 makes (PRD 50, 6.4; G3b): a client of the reserve's look-alikes, approved
 * through `core`'s services, in the state of the entry's step, its e-mails kept for the run and
 * those of its preparation let go; then the guide's step validated on the file, not the screen.
 */
const MAILBOX = 'demo.mailbox@example.test'
let kit: Kit
const storage = memoryStorage()

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const start = async (visitor: string, entry: string) =>
  value(
    await startJourneyAt(kit.db, visitor, { journey: 'J1', entry }, { mailbox: MAILBOX, storage }),
  )

const fileOf = async (holderId: string) => {
  const [file] = await kit.db
    .select({ id: t.investorFile.id, status: t.investorFile.status })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  return file
}
const ordersOf = (holderId: string) =>
  kit.db
    .select({
      id: t.subscription.id,
      status: t.subscription.status,
      checkedAt: t.subscription.middleOfficeCheckedAt,
    })
    .from(t.subscription)
    .where(eq(t.subscription.holderId, holderId))
const hitsOf = (fileId: string) =>
  kit.db
    .select({ id: t.screeningHit.id, decision: t.screeningHit.decision, name: t.screeningHit.name })
    .from(t.screeningHit)
    .innerJoin(t.screeningRun, eq(t.screeningRun.id, t.screeningHit.runId))
    .where(eq(t.screeningRun.investorFileId, fileId))
const mailOf = (runId: string) =>
  kit.db
    .select({
      template: t.outboxMessage.template,
      status: t.outboxMessage.status,
      to: t.outboxMessage.recipientAddress,
    })
    .from(t.outboxMessage)
    .where(eq(t.outboxMessage.journeyRunId, runId))

describe('a start of J1', () => {
  const visitor = randomUUID()
  const runs: Record<string, Awaited<ReturnType<typeof start>>> = {}

  it('makes for the adviser an approved client of Hélianthe with no order, at step 1', async () => {
    const run = await start(visitor, 'adviser')
    runs.adviser = run
    expect([run.step, run.journey, run.entry]).toEqual([1, 'J1', 'adviser'])
    const holderId = run.holderId as string
    const [holder] = await kit.db
      .select({
        firm: t.holder.adviserFirmId,
        referent: t.holder.referentAdviserId,
        first: t.person.firstNames,
        last: t.person.lastName,
        email: t.person.email,
        visitor: t.holder.visitorId,
      })
      .from(t.holder)
      .innerJoin(t.person, eq(t.person.id, t.holder.personId))
      .where(eq(t.holder.id, holderId))
    expect(holder?.referent).toBe(seedId('user', 'adviser'))
    expect(`${holder?.first} ${holder?.last}`).toBe(
      `${LOOKALIKES[0]?.firstNames} ${LOOKALIKES[0]?.lastName}`,
    )
    // The run's address, an alias of the mailbox; the rows the visitor's own.
    expect(holder?.email).toBe(run.clientEmail)
    expect(run.clientEmail).toMatch(/^demo\.mailbox\+parcours-[0-9a-f]{10}@example\.test$/)
    expect(holder?.visitor).toBe(visitor)
    expect((await fileOf(holderId))?.status).toBe('approved')
    expect(await ordersOf(holderId)).toEqual([])
    // Its three pieces, filed under the run's keys; its e-mails let go.
    const docs = await kit.db
      .select({ category: t.document.category, key: t.document.storageKey })
      .from(t.document)
      .where(eq(t.document.holderId, holderId))
    expect(docs.map((d) => d.category).sort()).toEqual([
      'bank_statement_header',
      'identity_document',
      'proof_of_address',
    ])
    for (const d of docs) expect(storage.objects.has(d.key as string), d.key ?? '').toBe(true)
    expect(await mailOf(run.id)).toEqual([])
    // The history the services wrote, the file's submission and approval among it.
    const actions = (
      await kit.db
        .select({ action: t.timelineEvent.action })
        .from(t.timelineEvent)
        .where(or(eq(t.timelineEvent.holderId, holderId), eq(t.timelineEvent.subjectId, holderId)))
    ).map((e) => e.action)
    expect(actions.includes('holder.created'), actions.join()).toBe(true)
    expect(actions.includes('file.approved'), actions.join()).toBe(true)
    // Each piece received has its line, as the upload service writes it (rule 7).
    expect(actions.filter((a) => a === 'document.added')).toHaveLength(3)
  })

  it('makes for the client an order to sign, at step 4, its e-mail kept for the run', async () => {
    const run = await start(visitor, 'client')
    runs.client = run
    expect(run.step).toBe(4)
    const [order] = await ordersOf(run.holderId as string)
    expect(order?.status).toBe('awaiting_signature')
    const mail = await mailOf(run.id)
    expect(mail.length).toBeGreaterThan(0)
    expect(mail.every((m) => m.status === 'kept' && m.to === run.clientEmail)).toBe(true)
  })

  it('makes for the middle office a signed order whose screening found the namesake', async () => {
    const run = await start(visitor, 'middle')
    runs.middle = run
    expect(run.step).toBe(5)
    const holderId = run.holderId as string
    const [order] = await ordersOf(holderId)
    expect([order?.status, order?.checkedAt]).toEqual(['under_review', null])
    const hits = await hitsOf((await fileOf(holderId))?.id as string)
    expect(hits.map((h) => [h.decision, h.name])).toEqual([['pending', 'Heloise DARMENTIERES']])
    expect(await mailOf(run.id)).toEqual([])
  })

  it('makes for compliance the checked order the match still holds, at step 6', async () => {
    const run = await start(visitor, 'compliance')
    runs.compliance = run
    expect(run.step).toBe(6)
    const holderId = run.holderId as string
    const [order] = await ordersOf(holderId)
    expect(order?.status).toBe('under_review')
    expect(order?.checkedAt).not.toBeNull()
    const hits = await hitsOf((await fileOf(holderId))?.id as string)
    expect(hits.map((h) => h.decision)).toEqual(['pending'])
  })

  it('takes the next name, and serves a name again with another date of birth', async () => {
    const names = await kit.db
      .select({ first: t.person.firstNames, birth: t.person.birthDate })
      .from(t.holder)
      .innerJoin(t.person, eq(t.person.id, t.holder.personId))
      .where(
        inArray(
          t.holder.id,
          Object.values(runs).map((r) => r.holderId as string),
        ),
      )
    expect(new Set(names.map((n) => n.first)).size).toBe(4)
    const again = await start(visitor, 'adviser')
    const [person] = await kit.db
      .select({ first: t.person.firstNames, birth: t.person.birthDate })
      .from(t.holder)
      .innerJoin(t.person, eq(t.person.id, t.holder.personId))
      .where(eq(t.holder.id, again.holderId as string))
    expect(person?.first).toBe(LOOKALIKES[0]?.firstNames)
    expect(person?.birth).not.toBe(LOOKALIKES[0]?.birthDate)
  })

  it('validates each step on the file, whatever path led there, and refuses to pass one not done', async () => {
    const run = runs.adviser as Awaited<ReturnType<typeof start>>
    const read = async () =>
      (await guidedRun(kit.db, visitor, run.id)) as NonNullable<
        Awaited<ReturnType<typeof guidedRun>>
      >
    const first = await read()
    expect(first.validated).toBe(false)
    expect(first.steps[0]?.at).toBe(`/clients/${run.holderId}`)
    expect(first.file?.name).toBe(`${LOOKALIKES[0]?.firstNames} ${LOOKALIKES[0]?.lastName}`)
    expect(await moveGuidedRun(kit.db, visitor, run.id, { step: 2 })).toMatchObject({
      ok: false,
      fields: { step: 'not_done' },
    })
    // Step 1: the order, as the adviser opens it.
    const adviser = await kit.adviser()
    const order = value(
      await createDraft(kit.db, adviser, {
        holderId: run.holderId as string,
        shareClassId: J1_ORDER.shareClassId,
        amount: null,
        entryFeeBp: null,
      }),
    )
    expect((await read()).validated).toBe(true)
    // The guide follows the visitor as far as the file went, not a step further (`ahead`).
    expect((await read()).ahead).toBe(2)
    expect(await moveGuidedRun(kit.db, visitor, run.id, { step: 3 })).toMatchObject({
      ok: false,
      fields: { step: 'not_done' },
    })
    value(await moveGuidedRun(kit.db, visitor, run.id, { step: 2 }))
    const second = await read()
    expect([second.validated, second.steps[1]?.at]).toEqual([
      false,
      `/souscriptions/${order.id}/montant`,
    ])
    // Step 2: filled and attested; step 3 is then done already.
    value(
      await fill(kit.db, adviser, order.id, {
        amount: J1_ORDER.amount,
        entryFeeBp: J1_ORDER.entryFeeBp,
        answers: { paymentMethod: 'transfer' },
      }),
    )
    expect((await read()).validated).toBe(false)
    value(
      await act(kit.db, adviser, order.id, 'attest', {
        reportDocumentId: await kit.personalDocument(run.holderId as string),
      }),
    )
    expect((await read()).validated).toBe(true)
    value(await moveGuidedRun(kit.db, visitor, run.id, { step: 3 }))
    expect((await read()).validated).toBe(true)
  })

  it('validates step 6 once compliance decided the match, its page the match’s', async () => {
    const run = runs.compliance as Awaited<ReturnType<typeof start>>
    const before = (await guidedRun(kit.db, visitor, run.id)) as NonNullable<
      Awaited<ReturnType<typeof guidedRun>>
    >
    const fileId = (await fileOf(run.holderId as string))?.id as string
    const [hit] = await hitsOf(fileId)
    expect([before.validated, before.steps[5]?.at]).toEqual([
      false,
      // With the file screened, which BO-43 reads the match from.
      `/conformite/correspondances/${hit?.id}?dossier=${fileId}`,
    ])
    value(
      await decideHit(
        kit.db,
        await kit.compliance(),
        hit?.id as string,
        'cleared',
        'Homonyme : autre date et autre lieu de naissance.',
      ),
    )
    const after = await guidedRun(kit.db, visitor, run.id)
    expect(after?.validated).toBe(true)
    const [order] = await ordersOf(run.holderId as string)
    expect(order?.status === 'approved' || order?.status === 'funded').toBe(true)
  })

  it('is no one else’s run', async () => {
    expect(await guidedRun(kit.db, randomUUID(), (runs.adviser as { id: string }).id)).toBeNull()
  })
})

describe('the other entries of J1, and the report a sample piece makes', () => {
  it('makes for the middle office’s payment entry the match cleared, at step 7, waiting on its payment', async () => {
    const visitor = randomUUID()
    const run = await start(visitor, 'payment')
    expect(run.step).toBe(7)
    const holderId = run.holderId as string
    const hits = await hitsOf((await fileOf(holderId))?.id as string)
    expect(hits.map((h) => h.decision)).toEqual(['cleared'])
    const held = await guidedRun(kit.db, visitor, run.id)
    expect([held?.run.step, held?.validated]).toEqual([7, false])
    // The suitability report filed on the order has its line, as every piece received.
    const lines = await kit.db
      .select({ action: t.timelineEvent.action, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.holderId, holderId), eq(t.timelineEvent.action, 'document.added')),
      )
    expect(
      lines.some(
        (l) => (l.after as { category?: string } | null)?.category === 'suitability_report',
      ),
    ).toBe(true)
  })

  it('speaks of the order the adviser filled, cents and rate as written', async () => {
    const run = await start(randomUUID(), 'adviser')
    const holderId = run.holderId as string
    expect((await pieceClientOf(kit.db, { id: run.id, holderId }))?.order).toEqual({
      fund: J1_ORDER.fund,
      amount: '30 000 €',
      fee: '2 %',
    })
    value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId,
        shareClassId: J1_ORDER.shareClassId,
        amount: 2_500_050,
        entryFeeBp: 150,
      }),
    )
    expect((await pieceClientOf(kit.db, { id: run.id, holderId }))?.order).toEqual({
      fund: '1vest Capital Europe 3, part A',
      amount: '25 000,50 €',
      fee: '1,5 %',
    })
  })
})

describe('the starts that make a file', () => {
  it('stop at the visitor’s ceiling of the day', async () => {
    const visitor = randomUUID()
    const one = await start(visitor, 'adviser')
    // The day's other starts, as rows: each would have made a file.
    await kit.db.insert(t.journeyRun).values(
      Array.from({ length: PREPARED_STARTS.visitor.fallback - 1 }, () => ({
        journey: 'J1',
        entry: 'adviser',
        visitorId: visitor,
        holderId: one.holderId,
        state: 'abandoned' as const,
        endedAt: new Date(),
      })),
    )
    expect(
      await startJourney(
        kit.db,
        visitor,
        { journey: 'J1', entry: 'adviser' },
        { mailbox: MAILBOX, storage },
      ),
    ).toMatchObject({ ok: false, status: 429 })
    // D0 v130: the catalogue says it before « Commencer », to this visitor only.
    const full = async (v: string) =>
      (await catalogueFor(kit.db, v)).journeys.find((j) => j.id === 'J1')?.full
    expect([await full(visitor), await full(randomUUID())]).toEqual([
      { whose: 'mine', perVisitor: 20, perDay: 400 },
      undefined,
    ])
  })

  it('give the ceiling’s last place to one start of a burst only', async () => {
    const visitor = randomUUID()
    const one = await start(visitor, 'adviser')
    await kit.db.insert(t.journeyRun).values(
      Array.from({ length: PREPARED_STARTS.visitor.fallback - 2 }, () => ({
        journey: 'J1',
        entry: 'adviser',
        visitorId: visitor,
        holderId: one.holderId,
        state: 'abandoned' as const,
        endedAt: new Date(),
      })),
    )
    const burst = await Promise.all(
      [0, 1, 2].map(() =>
        startJourney(
          kit.db,
          visitor,
          { journey: 'J1', entry: 'adviser' },
          { mailbox: MAILBOX, storage },
        ),
      ),
    )
    expect(burst.map((b) => b.ok).sort()).toEqual([false, false, true])
  })

  it('leave nothing when the preparation fails: no run, no client', async () => {
    const visitor = randomUUID()
    const before = await kit.db.select({ n: count() }).from(t.holder)
    const broken = {
      ...memoryStorage(),
      write: async () => {
        throw new Error('storage: unavailable')
      },
    }
    await expect(
      startJourney(
        kit.db,
        visitor,
        { journey: 'J1', entry: 'adviser' },
        { mailbox: MAILBOX, storage: broken },
      ),
    ).rejects.toThrow('storage: unavailable')
    expect(await kit.db.select({ n: count() }).from(t.holder)).toEqual(before)
    expect(
      await kit.db.select().from(t.journeyRun).where(eq(t.journeyRun.visitorId, visitor)),
    ).toEqual([])
  })

  it('refuses an entry the journey does not have', async () => {
    expect(
      await startJourney(
        kit.db,
        randomUUID(),
        { journey: 'J1', entry: 'sales' },
        { mailbox: MAILBOX, storage },
      ),
    ).toMatchObject({ ok: false, status: 400 })
  })

  it('starts a visitor at step 1 only: an entry retired on 8 December 2026 is refused', async () => {
    expect(
      await startJourney(
        kit.db,
        randomUUID(),
        { journey: 'J1', entry: 'client' },
        { mailbox: MAILBOX, storage },
      ),
    ).toMatchObject({ ok: false, status: 400 })
  })

  it('stop at the platform’s ceiling of the day, for every visitor', async () => {
    const other = randomUUID()
    const one = await start(other, 'adviser')
    const [today] = await kit.db
      .select({ n: count() })
      .from(t.journeyRun)
      .where(isNotNull(t.journeyRun.holderId))
    const filler = await kit.db
      .insert(t.journeyRun)
      .values(
        Array.from({ length: PREPARED_STARTS.platform.fallback - (today?.n ?? 0) }, () => ({
          journey: 'J1',
          entry: 'adviser',
          visitorId: other,
          holderId: one.holderId,
        })),
      )
      .returning({ id: t.journeyRun.id })
    try {
      const fresh = randomUUID()
      expect(
        await startJourney(
          kit.db,
          fresh,
          { journey: 'J1', entry: 'adviser' },
          { mailbox: MAILBOX, storage },
        ),
      ).toMatchObject({ ok: false, status: 429 })
      // Every visitor's card says the platform's ceiling, not their own.
      expect(
        (await catalogueFor(kit.db, randomUUID())).journeys.find((j) => j.id === 'J1')?.full?.whose,
      ).toBe('all')
      // A journey to explore makes no file: it still starts.
      expect(
        (
          await startJourney(
            kit.db,
            fresh,
            { journey: 'X1', entry: 'client' },
            { mailbox: MAILBOX, storage },
          )
        ).ok,
      ).toBe(true)
    } finally {
      await kit.db.delete(t.journeyRun).where(
        inArray(
          t.journeyRun.id,
          filler.map((r) => r.id),
        ),
      )
    }
  })
})
