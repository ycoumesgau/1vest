import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import * as t from '../db/schema'
import { seedId } from '../seed/ids'
import { type Kit, openKit, submitByHolder, value } from '../test-kit'
import { openUpdateFor, renewIdentity } from './reviews'
import { approveFile, decideRequirement } from './service'
import { declareChange } from './update'

/**
 * An update the holder opened to change one block (`open_update`; #958, D1 suite v12
 * `MiseAJourSituation`) reviews that block only: once approved, the file keeps its review date
 * (PRD 9.7, « nothing else is reset »), unless that date is past or later than the level kept
 * asks; an update with a change declared in it is approved as any change is.
 */
let kit: Kit
const FILE = seedId('investor_file', 'client-1')

const file = async () => {
  const [row] = await kit.db.select().from(t.investorFile).where(eq(t.investorFile.id, FILE))
  return row as typeof t.investorFile.$inferSelect
}
async function settleItems() {
  const open = await kit.db
    .select({ id: t.requirement.id, status: t.requirement.status })
    .from(t.requirement)
    .where(
      and(
        eq(t.requirement.investorFileId, FILE),
        inArray(t.requirement.status, ['requested', 'received']),
      ),
    )
  for (const r of open)
    value(
      r.status === 'received'
        ? await decideRequirement(kit.db, await kit.compliance(), r.id, 'accept')
        : await decideRequirement(kit.db, await kit.compliance(), r.id, 'waive', 'Reçu'),
    )
}
type Opening = 'edit' | 'edit and address' | 'identity'
/** Opened by her (for her situation, with an address declared too, or for a new piece), sent
 * with her code, approved by compliance. */
async function editedAndApproved(opening: Opening = 'edit') {
  if (opening === 'identity') value(await renewIdentity(kit.db, await kit.client(), FILE))
  else
    value(
      await openUpdateFor(kit.db, await kit.client(), FILE, {
        block: 'wealth_and_source_of_funds',
      }),
    )
  if (opening === 'edit and address')
    value(await declareChange(kit.db, await kit.client(), FILE, { change: 'address' }))
  // The items an opening asks are settled by compliance before the sending, as at a review.
  await settleItems()
  value(await submitByHolder(kit.db, await kit.client(), FILE))
  await settleItems()
  return value(await approveFile(kit.db, await kit.compliance(), FILE))
}
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
const setReview = async (nextReviewAt: string) => {
  // Each case sends with a code: the hour's cap of codes is not what these cases test.
  await kit.db.delete(t.signatureCode).where(eq(t.signatureCode.investorFileId, FILE))
  await kit.db
    .update(t.investorFile)
    .set({ status: 'approved', nextReviewAt, vigilanceLevel: 'standard' })
    .where(eq(t.investorFile.id, FILE))
}

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

it('keeps the review date the file had, still ahead', async () => {
  const ahead = inDays(200)
  await setReview(ahead)
  const approved = await editedAndApproved()
  expect(approved.status).toBe('approved')
  expect((await file()).nextReviewAt).toBe(ahead)
})

/** The review date the standard level gives from today (three years, BO-94's default). */
const levelDue = () => {
  const due = new Date()
  due.setUTCFullYear(due.getUTCFullYear() + 3)
  return due.toISOString().slice(0, 10)
}

// Every other case takes the level's date from today: the one it had is past, due today, later
// than the level asks, or the update was not only her block (an address declared in it, or a
// new piece, which reviews the file as at its date).
it.each([
  ['past', inDays(-10), 'edit'],
  ['due today', inDays(0), 'edit'],
  ['later than the level asks', inDays(5 * 365), 'edit'],
  ['ahead, an address declared in it', inDays(200), 'edit and address'],
  ['ahead, opened for a new piece', inDays(200), 'identity'],
] as const)('gives the level’s review date when the one it had is %s', async (_, had, opening) => {
  await setReview(had)
  await editedAndApproved(opening)
  expect((await file()).nextReviewAt).toBe(levelDue())
})
