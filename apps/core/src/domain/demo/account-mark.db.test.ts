import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { visitorContext } from '../../api/visitor'
import { recordAccountCreated } from '../auth/signIn'
import { withVisitor } from '../db/context'
import * as t from '../db/schema'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, value } from '../test-kit'
import { record, write } from '../write'
import { CAPS, capReached } from './caps'
import { setLimit } from './limit-testing'
import { startRun } from './runs'

/**
 * An account a visitor created writes with its holder's mark, not with the device's
 * (`account-mark.ts`): an adviser on the presenter's browser invites a client who opens the
 * e-mail on a phone; the review task her confirmation writes must show on the presenter's
 * back office, where her holder shows.
 */
const KEY = 'k'.repeat(40)
const ENV = { PORTAL_KEY: KEY }
const PRESENTER = randomUUID()
const PHONE = randomUUID()
let kit: Kit

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const from = (visitor: string, run?: string) =>
  new Request('https://core.example.test/v1', {
    headers: {
      'x-portal-key': KEY,
      'x-visitor': visitor,
      ...(run ? { 'x-journey-run': run } : {}),
    },
  })

/** The seed client's person: the holder made here needs one, and nothing reads it. */
const clientPerson = async () =>
  (
    await kit.db
      .select({ p: t.holder.personId })
      .from(t.holder)
      .where(eq(t.holder.id, CLIENT_HOLDER))
  )[0]?.p as string

/** A holder the adviser's request made on `mark`, and the account the invitation made on `on`. */
async function invited(mark: string, on: string) {
  const holderId = await withVisitor({ visitor: mark, run: null, others: false }, () =>
    write(kit.db, async (tx) => {
      const [h] = await tx
        .insert(t.holder)
        .values({ type: 'person', personId: await clientPerson(), channelOfOrigin: 'advised' })
        .returning({ id: t.holder.id })
      return h?.id as string
    }),
  )
  const userId = await withVisitor({ visitor: on, run: null, others: false }, () =>
    write(kit.db, async (tx) => {
      const [u] = await tx
        .insert(t.appUser)
        .values({
          email: `demo.mailbox+${randomUUID().slice(0, 8)}@example.test`,
          audience: 'investor',
          displayName: 'Client invité de démonstration',
        })
        .returning({ id: t.appUser.id })
      await tx.insert(t.accessGrant).values({
        userId: u?.id as string,
        scope: 'holder',
        holderId,
        role: 'signatory',
        startsAt: new Date(Date.now() - 60_000),
      })
      await recordAccountCreated(tx, u?.id as string, new Date(), 'invitation')
      return u?.id as string
    }),
  )
  return { holderId, userId }
}

describe('the mark of an account a visitor created', () => {
  it('is its holder’s, whatever device it writes from', async () => {
    const { userId } = await invited(PRESENTER, PHONE)
    const context = await visitorContext(kit.db, from(PHONE), ENV, userId)
    expect([context.visitor, context.others]).toEqual([PRESENTER, true])
    // Its writes carry it: a task its request writes shows where its holder shows.
    const mark = await withVisitor(context, () =>
      write(kit.db, async (tx) => {
        const [task] = await tx
          .insert(t.task)
          .values({ kind: 'review_file', role: 'compliance', status: 'open' })
          .returning({ mark: t.task.visitorId, id: t.task.id })
        await tx.delete(t.task).where(eq(t.task.id, task?.id as string))
        return task?.mark
      }),
    )
    expect(mark).toBe(PRESENTER)
  })

  it('is its own when its holder carries none, and a demo profile keeps the browser’s', async () => {
    const { userId } = await invited(PRESENTER, PHONE)
    await kit.db
      .update(t.holder)
      .set({ visitorId: null })
      .where(
        eq(
          t.holder.id,
          (
            await kit.db
              .select({ h: t.accessGrant.holderId })
              .from(t.accessGrant)
              .where(eq(t.accessGrant.userId, userId))
          )[0]?.h as string,
        ),
      )
    expect((await visitorContext(kit.db, from(PRESENTER), ENV, userId)).visitor).toBe(PHONE)
    expect((await visitorContext(kit.db, from(PHONE), ENV, PEOPLE.adviser)).visitor).toBe(PHONE)
  })

  it('stays the browser’s inside a run the browser holds', async () => {
    const { userId } = await invited(PRESENTER, PHONE)
    const run = value(
      await startRun(
        kit.db,
        PHONE,
        { journey: 'J2', entry: 'client' },
        'demo.mailbox@example.test',
      ),
    )
    const context = await visitorContext(kit.db, from(PHONE, run.id), ENV, userId)
    expect([context.visitor, context.run]).toEqual([PHONE, run.id])
  })
  it('ignores a revoked grant, and a demo profile keeps the browser’s even with a holder', async () => {
    const { userId, holderId } = await invited(PRESENTER, PHONE)
    await kit.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date() })
      .where(eq(t.accessGrant.userId, userId))
    expect((await visitorContext(kit.db, from(PHONE), ENV, userId)).visitor).toBe(PHONE)
    // The seed client, a shared profile, on a holder a presenter marked: the browser's mark stays.
    const [grant] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: PEOPLE.client,
        scope: 'holder',
        holderId,
        role: 'signatory',
        startsAt: new Date(Date.now() - 60_000),
      })
      .returning({ id: t.accessGrant.id })
    expect((await visitorContext(kit.db, from(PHONE), ENV, PEOPLE.client)).visitor).toBe(PHONE)
    await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, grant?.id as string))
  })

  it('never spends the share of the visitor whose mark it writes with', async () => {
    await setLimit(kit.db, CAPS.video_sessions.parameter, 1)
    const presenter = randomUUID()
    const { userId } = await invited(presenter, randomUUID())
    const context = await visitorContext(kit.db, from(randomUUID()), ENV, userId)
    expect(context.visitor).toBe(presenter)
    await withVisitor(context, async () =>
      write(kit.db, async (tx) =>
        record(tx, await kit.as(userId, 'investor'), {
          subjectType: 'user',
          subjectId: userId,
          action: CAPS.video_sessions.action,
          staffOnly: true,
        }),
      ),
    )
    const counted = await kit.db
      .select({ v: t.visitorAction.visitorId })
      .from(t.visitorAction)
      .where(eq(t.visitorAction.visitorId, presenter))
    // The action is marked with the presenter, yet the presenter's share of a shared profile stays whole.
    expect(counted.length).toBe(1)
    const shared = await withVisitor({ visitor: presenter, run: null, others: false }, () =>
      capReached(kit.db, PEOPLE.client, 'video_sessions'),
    )
    expect(shared).toBe(false)
    await setLimit(kit.db, CAPS.video_sessions.parameter, null)
  })
})
