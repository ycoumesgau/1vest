import { and, count, eq } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import * as t from '../db/schema'
import { menuCounts } from '../reads/counts'
import { holderHistory } from '../reads/history'
import { getHolder, listTasks, timeline } from '../reads/index'
import { ADVISER_CIVILITY } from '../seed/introductions'
import { DRAFT_SAVED } from '../suitability/service'
import { CLIENT_HOLDER, type Kit, openKit, value } from '../test-kit'
import { CONTACT_TASK, requestContact } from './service'

/**
 * BO-10 and BO-26 as the back office's screens read them: a contact request's case and channel
 * in the queue with no read of her file, counted in the queue alone; her history without a line
 * per answer of the test's draft; her referent's gender and since when.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const staffReads = async (userId: string) =>
  (
    await kit.db
      .select({ n: count() })
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.action, 'staff.read'), eq(t.timelineEvent.actorUserId, userId)))
  )[0]?.n ?? 0

it('reads a contact request in the queue by its case and channel, counted there alone', async () => {
  const middle = await kit.middle()
  const counted = async () => {
    const { sections } = value(await menuCounts(kit.db, middle.rights))
    return [sections.investors?.todo ?? 0, sections.queue?.kinds[CONTACT_TASK] ?? 0]
  }
  const [before = 0, queued = 0] = await counted()
  const asked = value(
    await requestContact(kit.db, await kit.client(), CLIENT_HOLDER, {
      case: 'us_person',
      channel: 'phone',
    }),
  )
  const traces = await staffReads(middle.rights.userId)
  const queue = value(await listTasks(kit.db, middle.rights))
  const task = queue.find((x) => x.id === asked.taskId)
  expect([task?.kind, task?.contact]).toEqual([
    CONTACT_TASK,
    { case: 'us_person', channel: 'phone' },
  ])
  // Another kind of task carries no such field.
  expect(queue.filter((x) => x.kind !== CONTACT_TASK).some((x) => 'contact' in x)).toBe(false)
  // The queue reads neither her file nor her phone: no staff read of her file.
  expect(await staffReads(middle.rights.userId)).toBe(traces)
  // « Investisseurs et entités » does not count it (D3 counts it in the queue only).
  expect(await counted()).toEqual([before, queued + 1])
})

it('leaves the lines of the test’s draft out of her history, not out of the order’s', async () => {
  const [sub] = await kit.db
    .select({ id: t.subscription.id })
    .from(t.subscription)
    .where(eq(t.subscription.holderId, CLIENT_HOLDER))
    .limit(1)
  const middle = await kit.middle()
  await kit.db.insert(t.timelineEvent).values({
    subjectType: 'subscription',
    subjectId: sub?.id as string,
    holderId: CLIENT_HOLDER,
    actorUserId: (await kit.client()).rights.userId,
    source: 'in_app',
    action: DRAFT_SAVED,
    after: { questions: ['q1'] },
    visibleToClient: 'no',
  })
  const history = value(await holderHistory(kit.db, middle.rights, CLIENT_HOLDER, { limit: 200 }))
  expect(history.items.some((l) => l.action === DRAFT_SAVED)).toBe(false)
  const own = value(
    await timeline(kit.db, middle.rights, { kind: 'subscription', id: sub?.id as string }),
  )
  expect(own.some((l) => l.action === DRAFT_SAVED)).toBe(true)
})

it('says her referent’s gender and since when', async () => {
  const read = async () =>
    value(await getHolder(kit.db, (await kit.middle()).rights, CLIENT_HOLDER)).referent
  const referent = await read()
  const civility = ADVISER_CIVILITY.get(referent?.id ?? '')
  expect(referent?.gender).toBe(civility === 'Mme' ? 'female' : 'male')
  // Another adviser of the other civility, for the agreement both ways.
  const other = [...ADVISER_CIVILITY].find(([, c]) => c !== civility)
  await kit.db
    .update(t.holder)
    .set({ referentAdviserId: other?.[0] })
    .where(eq(t.holder.id, CLIENT_HOLDER))
  try {
    expect((await read())?.gender).toBe(civility === 'Mme' ? 'male' : 'female')
  } finally {
    await kit.db
      .update(t.holder)
      .set({ referentAdviserId: referent?.id })
      .where(eq(t.holder.id, CLIENT_HOLDER))
  }
  // Seeded with the firm: since her account opened (her first access).
  const [first] = await kit.db
    .select({ at: t.accessGrant.startsAt })
    .from(t.accessGrant)
    .where(eq(t.accessGrant.holderId, CLIENT_HOLDER))
    .orderBy(t.accessGrant.startsAt)
    .limit(1)
  expect(referent?.since?.toISOString()).toBe(first?.at.toISOString())
  // Introduced to the firm later (« Être mis en relation »): since the day she joined it.
  const joined = new Date('2026-06-15T09:00:00Z')
  await kit.db.insert(t.timelineEvent).values({
    subjectType: 'holder',
    subjectId: CLIENT_HOLDER,
    holderId: CLIENT_HOLDER,
    actorUserId: (await kit.client()).rights.userId,
    source: 'in_app',
    action: 'introduction.accepted',
    occurredAt: joined,
    visibleToClient: 'yes',
  })
  expect((await read())?.since?.toISOString()).toBe(joined.toISOString())
  // Hers and her firm's read the referent as before: « depuis le » is staff's.
  for (const who of [await kit.client(), await kit.adviser()]) {
    const theirs = value(await getHolder(kit.db, who.rights, CLIENT_HOLDER)).referent
    expect([theirs?.id, 'since' in (theirs ?? {}), 'gender' in (theirs ?? {})]).toEqual([
      referent?.id,
      false,
      false,
    ])
  }
})
