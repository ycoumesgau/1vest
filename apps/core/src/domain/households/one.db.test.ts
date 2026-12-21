import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { atomically, ok } from '../outcome'
import { seedId } from '../seed/ids'
import { type Kit, openKit } from '../test-kit'
import { memberReplaced } from './one'

/**
 * A holder that follows its account to another person (INV-05) takes the replaced person's
 * place in the household, when the person taking over is already in another household of the
 * firm, and when both have a review of the same year.
 */
let kit: Kit
const FIRM = seedId('organisation', 'firm-helianthe')

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

async function person(name: string) {
  const [p] = await kit.db
    .insert(t.person)
    .values({ firstNames: name, lastName: 'Remplacé' })
    .returning({ id: t.person.id })
  return p?.id as string
}
async function household(main: string) {
  const [h] = await kit.db
    .insert(t.household)
    .values({ adviserFirmId: FIRM, mainContactPersonId: main })
    .returning({ id: t.household.id })
  await kit.db.insert(t.householdMember).values({
    householdId: h?.id as string,
    adviserFirmId: FIRM,
    personId: main,
    startedOn: '2026-01-05',
  })
  return h?.id as string
}
const review = (householdId: string, personId: string, reviewedOn: string) =>
  kit.db.insert(t.clientReview).values({
    adviserFirmId: FIRM,
    householdId,
    personId,
    year: 2026,
    reviewedOn,
    outcome: 'done',
    channel: 'phone',
    recordedBy: seedId('user', 'adviser-admin'),
    recordedAt: new Date(),
  })

describe('a household member replaced by another person (INV-05)', () => {
  it('moves the holder to the household the other person is in, and keeps one review a year', async () => {
    const from = await person('Ancien')
    const to = await person('Nouveau')
    const former = await household(from)
    const theirs = await household(to)
    const [holder] = await kit.db
      .insert(t.holder)
      .values({
        type: 'person',
        personId: to,
        channelOfOrigin: 'direct',
        adviserFirmId: FIRM,
        householdId: former,
      })
      .returning({ id: t.holder.id })
    await review(former, from, '2026-03-02')
    await review(theirs, to, '2026-05-10')
    const w = await kit.as(seedId('user', 'adviser-admin'), 'partner')
    await atomically(kit.db, async (tx) => {
      await memberReplaced(tx, w, from, to)
      return ok(null)
    })
    const [moved] = await kit.db
      .select({ householdId: t.holder.householdId })
      .from(t.holder)
      .where(eq(t.holder.id, holder?.id as string))
    expect(moved?.householdId).toBe(theirs)
    const left = await kit.db
      .select({ personId: t.householdMember.personId })
      .from(t.householdMember)
      .where(eq(t.householdMember.householdId, former))
    expect(left).toEqual([])
    const reviews = await kit.db
      .select({ householdId: t.clientReview.householdId, reviewedOn: t.clientReview.reviewedOn })
      .from(t.clientReview)
      .where(and(eq(t.clientReview.personId, to), eq(t.clientReview.year, 2026)))
    expect(reviews).toEqual([{ householdId: theirs, reviewedOn: '2026-05-10' }])
    const fromReviews = await kit.db
      .select({ id: t.clientReview.id })
      .from(t.clientReview)
      .where(eq(t.clientReview.personId, from))
    expect(fromReviews).toEqual([])
    const [house] = await kit.db
      .select({ main: t.household.mainContactPersonId })
      .from(t.household)
      .where(eq(t.household.id, former))
    expect(house?.main).toBeNull()
  })

  it('leaves a household the replaced person had left as it was', async () => {
    const from = await person('Parti')
    const to = await person('Ailleurs')
    const left = await household(from)
    await kit.db
      .update(t.householdMember)
      .set({ endedOn: '2026-06-30' })
      .where(eq(t.householdMember.householdId, left))
    const theirs = await household(to)
    await review(left, from, '2026-03-02')
    const w = await kit.as(seedId('user', 'adviser-admin'), 'partner')
    await atomically(kit.db, async (tx) => {
      await memberReplaced(tx, w, from, to)
      return ok(null)
    })
    // Its review follows the person, in the household it was made in, not in `to`'s.
    const reviews = await kit.db
      .select({ householdId: t.clientReview.householdId })
      .from(t.clientReview)
      .where(eq(t.clientReview.personId, to))
    expect(reviews).toEqual([{ householdId: left }])
    const [house] = await kit.db
      .select({ main: t.household.mainContactPersonId })
      .from(t.household)
      .where(eq(t.household.id, left))
    expect(house?.main).toBe(to)
    expect(theirs.length > 0).toBe(true)
  })
})
