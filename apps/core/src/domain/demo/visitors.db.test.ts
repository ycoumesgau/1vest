import { randomUUID } from 'node:crypto'
import { and, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { visitorContext } from '../../api/visitor'
import { composeEmail } from '../../email/compose'
import { mailboxLines, mailboxMessage } from '../../email/demo-mailbox'
import { recordAccountCreated } from '../auth/signIn'
import { withVisitor } from '../db/context'
import * as t from '../db/schema'
import { listOutbox } from '../outbox/log'
import { previewCentralisation } from '../reads/backoffice'
import { listClients } from '../reads/clients'
import { menuCounts } from '../reads/counts'
import { listNotifications, listSubscriptions, listTasks } from '../reads/index'
import { previewRun } from '../redemptions/run'
import { reset } from '../seed'
import { shareClassId } from '../seed/funds'
import { createDraft } from '../subscriptions/service'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import { record, write } from '../write'
import { CAPS, CARRIED_PARAMETER, capReached, carriedCaps, ceilingReached } from './caps'
import { setLimit } from './limit-testing'
import { checkPresenter } from './presenter'
import {
  companionsOf,
  endRun,
  joinRun,
  listRuns,
  moveRun,
  resetCounts,
  shareRun,
  startRun,
} from './runs'
import { resetDemo } from './service'

import { progressOf, shownTo, visible } from './visitors'

/**
 * The guided journeys in `core` (`docs/adr/2026-12-07-guided-journeys.md`, #824 G1): the marks a
 * visitor's request leaves, the runs, the e-mails kept for the demonstration mailbox and what it
 * shows, the caps per visitor and the day's ceiling, the presenter's code.
 */
const MAILBOX = 'demo.mailbox@example.test'
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const CODE = 'presenter-code-of-the-test'
const ENV = { DEMO_MAILBOX: MAILBOX, AUTH_SECRET: TEST_SECRET, DEMO_PRESENTER_CODE: CODE }
const A = randomUUID()
const B = randomUUID()
let kit: Kit

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const as = <T>(
  visitor: string | null,
  fn: () => Promise<T>,
  run: string | null = null,
  others = false,
) => withVisitor({ visitor, run, others }, fn)

const draft = async () =>
  value(
    await createDraft(kit.db, await kit.adviser(), {
      holderId: CLIENT_HOLDER,
      shareClassId: VCE3_A,
      amount: 2_000_000,
      entryFeeBp: 200,
    }),
  )

const markOf = async (id: string) =>
  (
    await kit.db
      .select({ v: t.subscription.visitorId })
      .from(t.subscription)
      .where(eq(t.subscription.id, id))
  )[0]?.v

/** An e-mail as a service writes it, in a transaction of the request. */
const email = (to: string, template = 'notice.E5') =>
  write(kit.db, async (tx) => {
    const [row] = await tx
      .insert(t.outboxMessage)
      .values({
        channel: 'email',
        recipientAddress: to,
        template,
        sendingApp: 'investor',
        params: { locale: 'fr', code: 'N1', target: '/' },
      })
      .returning()
    return row as typeof t.outboxMessage.$inferSelect
  })

/** An account a visitor's request created: by the sign-up, or by an invitation. */
const account = async (email: string, by: 'sign_up' | 'invitation', mark: string | null = null) =>
  as(mark, () =>
    write(kit.db, async (tx) => {
      const [u] = await tx
        .insert(t.appUser)
        .values({ email, audience: 'investor', displayName: 'Compte de démonstration' })
        .returning({ id: t.appUser.id })
      await recordAccountCreated(tx, u?.id as string, new Date(), by)
      return u?.id as string
    }),
  )

/** A sign-in code's e-mail to an account, as the code's request writes it. */
const signInMail = (to: string, userId: string) =>
  write(kit.db, async (tx) => {
    const [row] = await tx
      .insert(t.outboxMessage)
      .values({
        channel: 'email',
        recipientAddress: to,
        recipientUserId: userId,
        template: 'sign-in.investor',
        sendingApp: 'investor',
        params: { locale: 'fr' },
      })
      .returning()
    return row as typeof t.outboxMessage.$inferSelect
  })

describe('the visitor mark', () => {
  it('marks what a visitor’s request inserts, and nothing outside a request', async () => {
    const marked = await as(A, draft)
    expect(await markOf(marked.id)).toBe(A)
    const plain = await draft()
    expect(await markOf(plain.id)).toBeNull()
    // A value that is not a mark is never set: the insert is not refused, and nothing is marked.
    const odd = await as('not-a-uuid', draft)
    expect(await markOf(odd.id)).toBeNull()
  })

  it('keeps the first mark: a later write by another visitor does not change it', async () => {
    const marked = await as(A, draft)
    await as(B, () =>
      write(kit.db, (tx) =>
        tx
          .update(t.subscription)
          .set({ amount: 2_100_000 })
          .where(eq(t.subscription.id, marked.id)),
      ),
    )
    expect(await markOf(marked.id)).toBe(A)
  })

  it('filters a list on its marks: the seed and one’s own, all with the switch', async () => {
    const mine = await as(A, draft)
    const theirs = await as(B, draft)
    const listed = async (visitor: string | null, others = false) =>
      (
        await kit.db
          .select({ id: t.subscription.id })
          .from(t.subscription)
          .where(
            visible([t.subscription.visitorId], { visitors: visitor ? [visitor] : [], others }),
          )
      ).map((r) => r.id)
    const a = await listed(A)
    expect(a.includes(mine.id)).toBe(true)
    expect(a.includes(theirs.id)).toBe(false)
    expect(a.length).toBeGreaterThan(2)
    expect((await listed(A, true)).includes(theirs.id)).toBe(true)
    expect((await listed(null)).includes(mine.id)).toBe(false)
    expect(shownTo({ visitors: [A], others: false }, null, A)).toBe(true)
    expect(shownTo({ visitors: [A], others: false }, B)).toBe(false)
    // Outside a request (a script, an export) nothing is filtered.
    expect(visible([t.subscription.visitorId])).toBeUndefined()
  })
})

describe('the lists and their totals (PRD 50, 6.2)', () => {
  const seen = (
    visitor: string | null,
    fn: () => Promise<unknown>,
    others = false,
    companions: string[] = [],
  ) => withVisitor({ visitor, run: null, others, companions }, fn as () => Promise<never>)
  const ids = (page: { items: { id?: string }[] }) => page.items.map((i) => i.id ?? '')
  const listed = async (visitor: string | null, input = {}, others = false, companions = []) =>
    seen(
      visitor,
      async () => ids(value(await listSubscriptions(kit.db, (await kit.adviser()).rights, input))),
      others,
      companions,
    ) as Promise<string[]>

  it('lists the seed and the visitor’s own orders, everyone’s with the switch', async () => {
    const mine = await as(A, draft)
    const theirs = await as(B, draft)
    const a = await listed(A, { limit: 100 })
    expect([a.includes(mine.id), a.includes(theirs.id)]).toEqual([true, false])
    expect((await listed(A, { limit: 100 }, true)).includes(theirs.id)).toBe(true)
    // One holder's orders are a detail of that holder: never filtered.
    expect((await listed(A, { holderId: CLIENT_HOLDER, limit: 100 })).includes(theirs.id)).toBe(
      true,
    )
    // A companion of a shared run sees the other's files (6.3).
    expect((await listed(A, { limit: 100 }, false, [B] as never)).includes(theirs.id)).toBe(true)
  })

  it('hides another visitor’s order from the bell and their e-mails from BO-92', async () => {
    const theirs = await as(B, draft)
    const [note] = await kit.db
      .insert(t.notification)
      .values({
        recipientUserId: PEOPLE.adviser,
        code: 'N1',
        category: 'subscription',
        subjectType: 'subscription',
        subjectId: theirs.id,
      })
      .returning({ id: t.notification.id })
    const bell = async (visitor: string) =>
      seen(visitor, async () =>
        ids(value(await listNotifications(kit.db, (await kit.adviser()).rights, { limit: 100 }))),
      ) as Promise<string[]>
    expect([
      (await bell(A)).includes(note?.id ?? ''),
      (await bell(B)).includes(note?.id ?? ''),
    ]).toEqual([false, true])
    const mail = await as(B, () => email(MAILBOX.replace('@', '+bo92@')))
    const log = async (visitor: string) =>
      seen(visitor, async () =>
        ids(
          value(
            await listOutbox(kit.db, (await kit.as(PEOPLE.admin, 'backoffice')).rights, {
              mailbox: MAILBOX,
              limit: 100,
            }),
          ),
        ),
      ) as Promise<string[]>
    expect([(await log(A)).includes(mail.id), (await log(B)).includes(mail.id)]).toEqual([
      false,
      true,
    ])
  })

  it('hides a client another visitor created, and what hangs on it', async () => {
    const order = await draft()
    await kit.db.update(t.holder).set({ visitorId: B }).where(eq(t.holder.id, CLIENT_HOLDER))
    try {
      const clients = (await seen(A, async () =>
        value(await listClients(kit.db, (await kit.adviser()).rights, { scope: 'firm' })),
      )) as { items: { id: string }[]; total: number }
      expect(clients.items.some((c) => c.id === CLIENT_HOLDER)).toBe(false)
      expect((await listed(A, { limit: 100 })).includes(order.id)).toBe(false)
      expect((await listed(B, { limit: 100 })).includes(order.id)).toBe(true)
    } finally {
      await kit.db.update(t.holder).set({ visitorId: null }).where(eq(t.holder.id, CLIENT_HOLDER))
    }
  })

  it('counts the work queue as it lists it: a task on another visitor’s order is neither', async () => {
    const theirs = await as(B, draft)
    // A task a job wrote later (no mark of its own) on B's order.
    const [task] = await kit.db
      .insert(t.task)
      .values({ kind: 'subscription.check', subscriptionId: theirs.id, role: 'middle_office' })
      .returning()
    const middle = (await kit.middle()).rights
    const queue = async (visitor: string) =>
      (await seen(visitor, async () => {
        const list = value(await listTasks(kit.db, middle))
        const counts = value(await menuCounts(kit.db, middle))
        return { ids: list.map((r) => r.id), queue: counts.sections.queue }
      })) as { ids: string[]; queue: { block: number; todo: number; info: number } }
    const a = await queue(A)
    const b = await queue(B)
    expect([a.ids.includes(task?.id ?? ''), b.ids.includes(task?.id ?? '')]).toEqual([false, true])
    const total = (q: { block: number; todo: number; info: number }) => q.block + q.todo + q.info
    expect([total(a.queue), total(b.queue)]).toEqual([a.ids.length, b.ids.length])
  })

  it('takes in a batch only what its screen lists (point 6)', async () => {
    const mine = await as(A, draft)
    const theirs = await as(B, draft)
    await kit.db
      .update(t.subscription)
      .set({ status: 'funded' })
      .where(sql`${t.subscription.id} IN (${mine.id}, ${theirs.id})`)
    const preview = (await seen(A, async () =>
      value(
        await previewCentralisation(kit.db, (await kit.middle()).rights, {
          shareClassId: VCE3_A,
          cutOffDate: '2026-12-31',
        }),
      ),
    )) as { lines: { subscriptionId: string }[] }
    const lines = preview.lines.map((l) => l.subscriptionId)
    expect([lines.includes(mine.id), lines.includes(theirs.id)]).toEqual([true, false])
    await kit.db
      .update(t.subscription)
      .set({ status: 'draft' })
      .where(sql`${t.subscription.id} IN (${mine.id}, ${theirs.id})`)
  })

  it('gives each visitor a redemption run of their own for a fund and day', async () => {
    const fund = (
      await kit.db
        .select({ id: t.shareClass.fundId })
        .from(t.shareClass)
        .where(eq(t.shareClass.id, VCE3_A))
    )[0]?.id as string
    const run = (visitor: string | null) =>
      as(visitor, () =>
        write(kit.db, (tx) =>
          tx
            .insert(t.redemptionRun)
            .values({ fundId: fund, centralisationDate: '2027-01-29' })
            .onConflictDoNothing()
            .returning(),
        ),
      )
    expect([(await run(A)).length, (await run(B)).length, (await run(null)).length]).toEqual([
      1, 1, 1,
    ])
    // A second of the same visitor's is refused, as a second of the seed's.
    expect([(await run(A)).length, (await run(null)).length]).toEqual([0, 0])
  })
})

describe('the quarter’s cap of redemptions', () => {
  it('is read on the requests the visitor sees, whichever visitor’s run served them', async () => {
    const [req] = await kit.db
      .select({
        id: t.redemptionRequest.id,
        runId: t.redemptionRequest.runId,
        status: t.redemptionRequest.status,
        classId: t.redemptionRequest.shareClassId,
        fundId: t.shareClass.fundId,
      })
      .from(t.redemptionRequest)
      .innerJoin(t.shareClass, eq(t.shareClass.id, t.redemptionRequest.shareClassId))
      .where(eq(t.redemptionRequest.holderId, CLIENT_HOLDER))
      .limit(1)
    if (!req) throw new Error('seed: no redemption request of the client')
    const day = '2031-03-31'
    const [runA] = await as(A, () =>
      write(kit.db, (tx) =>
        tx
          .insert(t.redemptionRun)
          .values({ fundId: req.fundId, centralisationDate: day })
          .returning(),
      ),
    )
    try {
      // Visitor A's run served a request of the seed, which every visitor sees paid.
      const [nav] = await kit.db
        .select({ id: t.nav.id })
        .from(t.nav)
        .where(eq(t.nav.shareClassId, req.classId))
        .limit(1)
      const [line] = await kit.db
        .insert(t.operation)
        .values({
          holderId: CLIENT_HOLDER,
          shareClassId: req.classId,
          type: 'redemption',
          unitsScaled: 1,
          amount: 50_000,
          valueDate: day,
        })
        .returning({ id: t.operation.id })
      await kit.db
        .update(t.redemptionRequest)
        .set({
          runId: runA?.id as string,
          servedScaled: 1,
          status: 'executed',
          executedAt: new Date(),
          operationId: line?.id as string,
          navId: nav?.id as string,
          paidAmount: 50_000,
        })
        .where(eq(t.redemptionRequest.id, req.id))
      const middle = await kit.as(PEOPLE.middle, 'backoffice')
      const executed = async (v: string) =>
        value(await as(v, () => previewRun(kit.db, middle.rights, req.fundId, day)))
          .executedThisQuarter
      expect([await executed(A), await executed(B)]).toEqual([50_000, 50_000])
    } finally {
      await kit.db
        .update(t.redemptionRequest)
        .set({
          runId: req.runId,
          servedScaled: null,
          status: req.status,
          executedAt: null,
          operationId: null,
          navId: null,
          paidAmount: null,
        })
        .where(eq(t.redemptionRequest.id, req.id))
      await kit.db.delete(t.redemptionRun).where(eq(t.redemptionRun.id, runA?.id as string))
    }
  })
})

describe('the display filter’s sessions', () => {
  it('filters a shared profile’s session, never an account a visitor created', async () => {
    const KEY = 'k'.repeat(40)
    const request = new Request('https://core.example.test/v1', {
      headers: { 'x-portal-key': KEY, 'x-visitor': A },
    })
    const env = { PORTAL_KEY: KEY }
    const invited = await account(MAILBOX.replace('@', '+device-a@'), 'invitation', A)
    const signedUp = await account('someone.else@outside.example', 'sign_up', A)
    expect(
      await Promise.all(
        [PEOPLE.adviser, invited, signedUp].map(
          async (id) => (await visitorContext(kit.db, request, env, id)).others,
        ),
      ),
    ).toEqual([false, true, true])
  })
})

describe('the run a portal names', () => {
  it('is kept only when the visitor holds it and it is in progress', async () => {
    const KEY = 'k'.repeat(40)
    const env = { PORTAL_KEY: KEY }
    const runOf = async (visitor: string, run: string) =>
      (
        await visitorContext(
          kit.db,
          new Request('https://core.example.test/v1', {
            headers: { 'x-portal-key': KEY, 'x-visitor': visitor, 'x-journey-run': run },
          }),
          env,
        )
      ).run
    const held = value(await startRun(kit.db, A, { journey: 'J2', entry: 'client' }, MAILBOX))
    const ended = value(await startRun(kit.db, A, { journey: 'J4', entry: 'sales' }, MAILBOX))
    value(await moveRun(kit.db, A, ended.id, { state: 'ended' }))
    expect([
      await runOf(A, held.id),
      await runOf(B, held.id),
      await runOf(A, ended.id),
      await runOf(A, randomUUID()),
    ]).toEqual([held.id, null, null, null])
    // Another visitor's run named by a browser keeps nothing: its e-mail leaves as before.
    const context = await visitorContext(
      kit.db,
      new Request('https://core.example.test/v1', {
        headers: { 'x-portal-key': KEY, 'x-visitor': B, 'x-journey-run': held.id },
      }),
      env,
    )
    const row = await withVisitor(context, () => email('someone@outside.example'))
    expect([row.status, row.journeyRunId]).toEqual(['pending', null])
  })
})

describe('the runs', () => {
  it('starts a run with its client’s address, and lists it for its visitors only', async () => {
    const run = value(await startRun(kit.db, A, { journey: 'J1', entry: 'adviser' }, MAILBOX))
    expect(run.clientEmail?.startsWith('demo.mailbox+parcours-')).toBe(true)
    expect(run.mine).toBe(true)
    expect((await listRuns(kit.db, A)).some((r) => r.id === run.id)).toBe(true)
    expect((await listRuns(kit.db, B)).some((r) => r.id === run.id)).toBe(false)
    expect(refusal(await startRun(kit.db, A, { journey: 'J0', entry: 'x' }, MAILBOX))).toEqual({
      ok: false,
      status: 400,
      error: 'invalid',
      fields: { journey: 'unknown', entry: 'invalid' },
    })
    // Only the journeys of the catalogue: X9 and J11 are none.
    for (const journey of ['X9', 'J11'])
      expect(
        refusal(await startRun(kit.db, A, { journey, entry: 'adviser' }, MAILBOX)),
      ).toMatchObject({ fields: { journey: 'unknown' } })
  })

  it('joins by the link’s token only, which a new token replaces', async () => {
    const run = value(await startRun(kit.db, A, { journey: 'J2', entry: 'adviser' }, MAILBOX))
    expect(refusal(await shareRun(kit.db, TEST_SECRET, B, run.id))).toEqual({
      ok: false,
      status: 404,
    })
    const first = value(await shareRun(kit.db, TEST_SECRET, A, run.id)).token
    const second = value(await shareRun(kit.db, TEST_SECRET, A, run.id)).token
    expect(refusal(await joinRun(kit.db, TEST_SECRET, B, first))).toEqual({
      ok: false,
      status: 404,
    })
    const joined = value(await joinRun(kit.db, TEST_SECRET, B, second))
    expect(joined.joined).toBe(true)
    expect((await listRuns(kit.db, B)).some((r) => r.id === run.id)).toBe(true)
    // Each sees the other's files in a list while the run lasts (6.3).
    expect([
      (await companionsOf(kit.db, A)).includes(B),
      (await companionsOf(kit.db, B)).includes(A),
    ]).toEqual([true, true])
    // Once it ended, the link opens nothing, and each has their own lists back.
    const C = randomUUID()
    value(await moveRun(kit.db, A, run.id, { state: 'ended' }))
    expect(refusal(await joinRun(kit.db, TEST_SECRET, C, second))).toEqual({
      ok: false,
      status: 404,
    })
    expect([
      (await companionsOf(kit.db, A)).includes(B),
      (await companionsOf(kit.db, B)).includes(A),
    ]).toEqual([false, false])
  })

  it('keeps one run of J9 at a time, then reads it once it ended', async () => {
    const first = value(
      await startRun(kit.db, A, { journey: 'J9', entry: 'middle_office' }, MAILBOX),
    )
    const again = value(
      await startRun(kit.db, B, { journey: 'J9', entry: 'middle_office' }, MAILBOX),
    )
    expect(again.id).toBe(first.id)
    expect(again.joined).toBe(true)
    // A bare move never ends it for everyone: the guide's path does, on its last step's data
    // state (`moveGuidedRun`, `group.db.test.ts`).
    for (const who of [A, B]) {
      expect(refusal(await moveRun(kit.db, who, first.id, { state: 'ended' }))).toMatchObject({
        status: 409,
        current: 'ends_with_file',
      })
    }
    // One who joined and leaves, leaves the group: the run goes on for its starter.
    value(await moveRun(kit.db, B, first.id, { state: 'abandoned' }))
    expect((await listRuns(kit.db, A)).find((r) => r.id === first.id)?.state).toBe('started')
    expect((await listRuns(kit.db, B)).some((r) => r.id === first.id)).toBe(false)
    expect(await endRun(kit.db, first.id)).toBe(true)
    expect(
      refusal(await startRun(kit.db, B, { journey: 'J9', entry: 'middle_office' }, MAILBOX)),
    ).toEqual({
      ok: false,
      status: 409,
      error: 'wrong_status',
      current: 'played',
    })
    expect((await progressOf(kit.db, A)).done.includes('J9')).toBe(true)
  })
})

describe('the kept e-mails and the demonstration mailbox', () => {
  it('keeps an e-mail to a run’s client, or written within a run, and sends the rest', async () => {
    const run = value(await startRun(kit.db, A, { journey: 'J1', entry: 'adviser' }, MAILBOX))
    const toClient = await email(run.clientEmail as string)
    expect([toClient.status, toClient.journeyRunId]).toEqual(['kept', run.id])
    const inRun = await as(A, () => email(`${MAILBOX.replace('@', '+julien@')}`), run.id)
    expect([inRun.status, inRun.journeyRunId, inRun.visitorId]).toEqual(['kept', run.id, A])
    const free = await as(A, () => email(`${MAILBOX.replace('@', '+camille@')}`))
    expect([free.status, free.journeyRunId, free.visitorId]).toEqual(['pending', null, A])
    // The delivery never claims a kept row.
    const [claimable] = await kit.db
      .select({ n: sql<number>`count(*)::int` })
      .from(t.outboxMessage)
      .where(and(eq(t.outboxMessage.status, 'pending'), eq(t.outboxMessage.journeyRunId, run.id)))
    expect(claimable?.n).toBe(0)
    // BO-92 names the run's journey on each, and the file's client (D3 v199).
    const log = (await as(A, async () =>
      value(
        await listOutbox(kit.db, (await kit.as(PEOPLE.admin, 'backoffice')).rights, {
          mailbox: MAILBOX,
          limit: 100,
        }),
      ),
    )) as { items: { id: string; run: unknown }[] }
    const runOf = (id: string) => log.items.find((l) => l.id === id)?.run
    expect([runOf(toClient.id), runOf(inRun.id), runOf(free.id)]).toEqual([
      { journey: 'J1', file: true, client: true },
      { journey: 'J1', file: true, client: false },
      null,
    ])
  })

  it('shows a visitor their runs’ e-mails and their own, never another visitor’s', async () => {
    const run = value(await startRun(kit.db, A, { journey: 'J1', entry: 'client' }, MAILBOX))
    const kept = await email(run.clientEmail as string)
    const own = await as(A, () => email(`${MAILBOX.replace('@', '+sarah@')}`))
    const other = await as(B, () => email(`${MAILBOX.replace('@', '+sarah@')}`))
    const outside = await as(A, () => email('someone@outside.example'))
    const ids = (await mailboxLines(kit.db, A, MAILBOX)).map((l) => l.id)
    expect(ids.includes(kept.id)).toBe(true)
    expect(ids.includes(own.id)).toBe(true)
    expect(ids.includes(other.id)).toBe(false)
    expect(ids.includes(outside.id)).toBe(false)
    expect((await mailboxLines(kit.db, B, MAILBOX)).map((l) => l.id).includes(kept.id)).toBe(false)
    // Each line names its subject's key, and the account it is to (DL-10's list).
    const toSarah = await as(A, () =>
      write(kit.db, async (tx) => {
        const [row] = await tx
          .insert(t.outboxMessage)
          .values({
            channel: 'email',
            recipientAddress: `${MAILBOX.replace('@', '+sarah@')}`,
            recipientUserId: PEOPLE.middle,
            template: 'notice.E5',
            sendingApp: 'backoffice',
            params: { locale: 'fr', code: 'N1', target: '/' },
          })
          .returning()
        return row as typeof t.outboxMessage.$inferSelect
      }),
    )
    const lines = await mailboxLines(kit.db, A, MAILBOX)
    const line = (id: string) => lines.find((l) => l.id === id)
    expect(line(own.id)?.toName).toBe(null)
    expect(line(own.id)?.subjectKey).toMatch(/^email\.notice\.E5\./)
    expect(line(toSarah.id)?.toName).toBe('Sarah Benali')
  })

  it('opens a sign-in code to the run’s holder for its client or an account they made only', async () => {
    const run = value(await startRun(kit.db, A, { journey: 'J1', entry: 'client' }, MAILBOX))
    const [persona] = await kit.db
      .select({ email: t.appUser.email })
      .from(t.appUser)
      .where(eq(t.appUser.id, PEOPLE.client))
    // A profile of the seed, asked from A's browser, freely or within the run: never opened.
    const free = await as(A, () => signInMail(persona?.email as string, PEOPLE.client))
    const inRun = await as(A, () => signInMail(persona?.email as string, PEOPLE.client), run.id)
    expect(inRun.status).toBe('kept')
    // An account A's request created (an invitation), and the run's own client: opened.
    const invited = await account(MAILBOX.replace('@', '+invite-a@'), 'invitation', A)
    const mine = await as(A, () => signInMail(MAILBOX.replace('@', '+invite-a@'), invited))
    const client = await account(run.clientEmail as string, 'invitation')
    const toClient = await signInMail(run.clientEmail as string, client)
    // An account another visitor created: never.
    const theirs = await account(MAILBOX.replace('@', '+invite-b@'), 'invitation', B)
    const asked = await as(A, () => signInMail(MAILBOX.replace('@', '+invite-b@'), theirs))
    const ids = (await mailboxLines(kit.db, A, MAILBOX)).map((l) => l.id)
    expect([free, inRun, mine, toClient, asked].map((m) => ids.includes(m.id))).toEqual([
      false,
      false,
      true,
      true,
      false,
    ])
  })

  it('never shows nor keeps an account of the sign-up, but at the run’s example address (J3)', async () => {
    const run = value(await startRun(kit.db, B, { journey: 'J1', entry: 'client' }, MAILBOX))
    const address = MAILBOX.replace('@', '+signup-b@')
    const signedUp = await account(address, 'sign_up', B)
    const free = await as(B, () => signInMail(address, signedUp))
    const inRun = await as(B, () => signInMail(address, signedUp), run.id)
    // Its own e-mails leave as before, even from a browser playing a run (PRD 50, 5.7).
    expect([free.status, inRun.status, inRun.journeyRunId]).toEqual(['pending', 'pending', null])
    const outside = await as(B, () => email('real.person@outside.example'), run.id)
    expect(outside.status).toBe('kept')
    // J3 played with the run's example address: its e-mails are kept and shown (PRD 50, 5.7).
    const alias = run.clientEmail as string
    const j3 = await account(alias, 'sign_up', B)
    const atRun = await as(B, () => signInMail(alias, j3), run.id)
    expect(atRun.status).toBe('kept')
    const ids = (await mailboxLines(kit.db, B, MAILBOX)).map((l) => l.id)
    expect([ids.includes(free.id), ids.includes(inRun.id), ids.includes(atRun.id)]).toEqual([
      false,
      false,
      true,
    ])
  })

  it('renders a code sealed in the outbox for the visitor who holds the run only', async () => {
    const run = value(await startRun(kit.db, A, { journey: 'J1', entry: 'client' }, MAILBOX))
    const { seal } = await import('../auth/secrets')
    const row = await write(kit.db, async (tx) => {
      const [r] = await tx
        .insert(t.outboxMessage)
        .values({
          channel: 'email',
          recipientAddress: run.clientEmail as string,
          template: 'signature-code',
          sendingApp: 'investor',
          params: {
            locale: 'fr',
            requestedAt: new Date().toISOString(),
            validMinutes: '10',
            sealed: seal(TEST_SECRET, { code: '482913' }),
          },
        })
        .returning()
      return r as typeof t.outboxMessage.$inferSelect
    })
    const deps = {
      secret: TEST_SECRET,
      portalUrls: {
        investor: 'https://investor.example.test',
        partner: 'https://partner.example.test',
        backoffice: 'https://backoffice.example.test',
      },
      template: async () => null,
      mailbox: MAILBOX,
    }
    const opened = value(await mailboxMessage(kit.db, A, row.id, deps))
    expect(opened.text.includes('482913')).toBe(true)
    expect(refusal(await mailboxMessage(kit.db, B, row.id, deps))).toEqual({
      ok: false,
      status: 404,
    })
    // The back office's preview still masks it.
    expect((await composeEmail(row, { ...deps, masked: true })).text.includes('482913')).toBe(false)
  })
})

describe('the caps per visitor and the day’s ceiling', () => {
  const turn = (visitor: string, userId = PEOPLE.client) =>
    as(visitor, () =>
      write(kit.db, async (tx) =>
        record(tx, await kit.client(), {
          subjectType: 'user',
          subjectId: userId,
          action: CAPS.video_sessions.action,
          staffOnly: true,
        }),
      ),
    )

  it('counts a visitor’s share in a run or a free visit, whatever profile they opened, each apart', async () => {
    const v = randomUUID()
    const w = randomUUID()
    const [runV, runW] = [randomUUID(), randomUUID()]
    const cap = (
      who: string,
      run: string | null,
      user = PEOPLE.client,
      f: 'video_sessions' | 'translations' = 'video_sessions',
    ) => as(who, () => capReached(kit.db, user, f), run)
    await turn(v)
    expect(await cap(v, runV)).toBe(false)
    await turn(v)
    expect(await cap(v, runV)).toBe(true)
    expect(await cap(v, runV, PEOPLE.adviser)).toBe(true)
    expect(await cap(w, runW)).toBe(false)
    // A free visit counts per visitor too (the owner, 7 December 2026): v's share is spent, w's not.
    expect(await cap(v, null)).toBe(true)
    expect(await cap(w, null)).toBe(false)
    // A request with no mark (no portal) counts the shared profile's own: v's two sessions spent it.
    expect(await capReached(kit.db, PEOPLE.client, 'video_sessions')).toBe(true)
  })

  it('counts a feature with no ceiling per account, even during a run (a new mark is free)', async () => {
    const user = PEOPLE.adviser
    await setLimit(kit.db, CAPS.translations.parameter, 1)
    await as(randomUUID(), () =>
      write(kit.db, async (tx) =>
        record(tx, await kit.adviser(), {
          subjectType: 'user',
          subjectId: user,
          action: CAPS.translations.action,
          staffOnly: true,
        }),
      ),
    )
    expect(
      await as(randomUUID(), () => capReached(kit.db, user, 'translations'), randomUUID()),
    ).toBe(true)
    await setLimit(kit.db, CAPS.translations.parameter, null)
  })

  it('closes a feature for everyone at the day’s ceiling, and carries both through a reset', async () => {
    await setLimit(kit.db, 'demo.video_sessions_ceiling_per_day', 6)
    while (!(await ceilingReached(kit.db, 'video_sessions'))) await turn(randomUUID())
    const fresh = randomUUID()
    expect(await as(fresh, () => capReached(kit.db, PEOPLE.client, 'video_sessions'))).toBe(true)
    const carried = await carriedCaps(kit.db, MAILBOX)
    expect((carried.video_sessions?.all ?? 0) >= 6).toBe(true)
    await reset(kit.db, ENV)
    expect(await ceilingReached(kit.db, 'video_sessions')).toBe(true)
    const [row] = await kit.db
      .select({ value: t.parameter.value })
      .from(t.parameter)
      .where(eq(t.parameter.key, CARRIED_PARAMETER))
    expect(Boolean(row)).toBe(true)
  })
})

describe('the presenter’s code', () => {
  it('locks an address after ten wrong codes, whatever the browsers', async () => {
    const ip = '203.0.113.77'
    for (let i = 0; i < 10; i++) {
      await checkPresenter(kit.db, { visitor: randomUUID(), ip }, 'wrong', ENV)
    }
    expect(
      refusal(await checkPresenter(kit.db, { visitor: randomUUID(), ip }, CODE, ENV)),
    ).toMatchObject({ status: 429 })
    expect(
      await checkPresenter(kit.db, { visitor: randomUUID(), ip: '203.0.113.78' }, CODE, ENV),
    ).toEqual({ ok: true, value: true })
  })

  const caller = { visitor: randomUUID(), ip: '203.0.113.9' }

  it('refuses without a code set, counts the wrong ones, then locks', async () => {
    expect(
      refusal(await checkPresenter(kit.db, caller, CODE, { AUTH_SECRET: TEST_SECRET })),
    ).toEqual({
      ok: false,
      status: 400,
      error: 'invalid',
      fields: { code: 'not_set' },
    })
    expect(refusal(await checkPresenter(kit.db, caller, 'wrong', ENV))).toEqual({
      ok: false,
      status: 400,
      error: 'invalid',
      fields: { code: 'wrong', left: '2' },
    })
    expect(refusal(await checkPresenter(kit.db, caller, 'wrong', ENV))).toMatchObject({
      fields: { left: '1' },
    })
    expect(refusal(await checkPresenter(kit.db, caller, 'wrong', ENV))).toEqual({
      ok: false,
      status: 429,
      error: 'too_many_requests',
    })
    // Locked: even the right code waits in that browser, from any address.
    expect(refusal(await checkPresenter(kit.db, caller, CODE, ENV))).toMatchObject({ status: 429 })
    expect(
      refusal(
        await checkPresenter(kit.db, { visitor: caller.visitor, ip: '198.51.100.1' }, CODE, ENV),
      ),
    ).toMatchObject({ status: 429 })
    // Another browser of the same room is not locked by it (the presenter's own).
    expect(
      await checkPresenter(kit.db, { visitor: randomUUID(), ip: caller.ip }, CODE, ENV),
    ).toEqual({ ok: true, value: true })
    // Fifteen minutes later, the right code passes.
    const later = new Date(Date.now() + 16 * 60_000)
    expect(await checkPresenter(kit.db, caller, CODE, ENV, later)).toEqual({
      ok: true,
      value: true,
    })
  })

  it('guards the reset, which keeps the visitors’ progress and erases the runs', async () => {
    const v = randomUUID()
    const run = value(await startRun(kit.db, v, { journey: 'J4', entry: 'sales' }, MAILBOX))
    value(await moveRun(kit.db, v, run.id, { state: 'ended' }))
    expect((await resetCounts(kit.db)).journeyFiles).toBe(0)
    // A run with its file (G3 makes it): counted as what the reset erases.
    const [holder] = await kit.db.select({ id: t.holder.id }).from(t.holder).limit(1)
    await kit.db
      .update(t.journeyRun)
      .set({ holderId: holder?.id as string })
      .where(eq(t.journeyRun.id, run.id))
    expect((await resetCounts(kit.db)).journeyFiles).toBe(1)
    const admin = await kit.as(PEOPLE.admin, 'backoffice')
    const who = { visitor: randomUUID(), ip: '192.0.2.44' }
    expect(
      refusal(await resetDemo(kit.db, admin, { confirm: 'reset' }, ENV, null, who)),
    ).toMatchObject({
      status: 400,
      fields: { code: 'wrong' },
    })
    // From BO-94, in the presenter's request with a mark and a run: the seed carries no mark.
    const playing = value(
      await startRun(kit.db, who.visitor, { journey: 'J1', entry: 'client' }, MAILBOX),
    )
    value(
      await as(
        who.visitor,
        () => resetDemo(kit.db, admin, { confirm: 'reset', code: CODE }, ENV, null, who),
        playing.id,
      ),
    )
    const marked = async (table: typeof t.holder | typeof t.appUser | typeof t.subscription) =>
      (
        await kit.db
          .select({ n: sql<number>`count(*)::int` })
          .from(table)
          .where(sql`${table.visitorId} IS NOT NULL`)
      )[0]?.n
    expect([await marked(t.holder), await marked(t.appUser), await marked(t.subscription)]).toEqual(
      [0, 0, 0],
    )
    const [actions] = await kit.db.select({ n: sql<number>`count(*)::int` }).from(t.visitorAction)
    expect(actions?.n).toBe(0)
    expect((await progressOf(kit.db, v)).done.includes('J4')).toBe(true)
    expect(await resetCounts(kit.db)).toEqual({ accounts: 0, journeyFiles: 0 })
  })
})
