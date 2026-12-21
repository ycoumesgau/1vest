import { and, desc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import * as t from '../domain/db/schema'
import { ACCOUNT_TASK } from '../domain/files/update'
import { seedId } from '../domain/seed/ids'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * « Modifier » on a block of a file « À jour » (#920 lot 5; the owner, 8 December 2026; ADR
 * file-update, `open_update`): the holder in person opens her update for the block INV-106 edits
 * in place; the review date and the escalation are kept, and BO-45 says why it opened. The rest
 * of her file stays valid: no « Rien n'a changé », no answer date until restricted (#958).
 */
const HOLDER = seedId('holder', 'client-1')
const FILE = seedId('investor_file', 'client-1')

let kit: RouteKit
let client: string
let adviser: string

beforeAll(async () => {
  kit = await openRoutes()
  client = await kit.signIn('client1', 'investor')
  adviser = await kit.signIn('cgp-conseillere', 'partner')
}, 240_000)
afterAll(async () => kit?.close())

const act = (token: string, audience: string, body: object) =>
  kit.call(
    'POST',
    '[audience]/files/[id]/actions/[action]',
    { audience, id: FILE, action: 'open_update' },
    { token, body },
  )
const opened = () =>
  kit.db
    .select({ after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, FILE), eq(t.timelineEvent.action, 'file.update_due')))
    .orderBy(desc(t.timelineEvent.seq))
const fileRow = async () =>
  (
    await kit.db
      .select({
        status: t.investorFile.status,
        nextReviewAt: t.investorFile.nextReviewAt,
        escalation: t.investorFile.escalationState,
      })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, FILE))
  )[0]

it('opens the update for her situation, by the holder alone, and BO-45 says why', async () => {
  const before = await fileRow()
  expect(before?.status).toBe('approved')
  const situation = { block: 'wealth_and_source_of_funds' }

  // Only a block INV-106 edits in place; anything else is not this act's.
  for (const block of ['pep_status', 'identity', 'bank_details', 42, undefined]) {
    const refused = await act(client, 'investor', { block })
    expect(refused.status).toBe(400)
    expect(refused.body.fields).toEqual({ block: 'not_editable' })
  }
  // Never on her behalf.
  expect((await act(adviser, 'partner', situation)).status).toBe(403)
  expect((await fileRow())?.status).toBe('approved')
  // Never on a file that is no longer her current one.
  await kit.db.update(t.investorFile).set({ isCurrent: null }).where(eq(t.investorFile.id, FILE))
  try {
    expect((await act(client, 'investor', situation)).status).toBe(409)
  } finally {
    await kit.db.update(t.investorFile).set({ isCurrent: 'yes' }).where(eq(t.investorFile.id, FILE))
  }
  const linesBefore = (await opened()).length
  // An account awaiting the middle office is reviewed with the update, as at any opening.
  const [task] = await kit.db
    .insert(t.task)
    .values({ kind: ACCOUNT_TASK, role: 'middle_office', investorFileId: FILE })
    .returning({ id: t.task.id })

  const done = await act(client, 'investor', situation)
  expect(done.status).toBe(200)
  expect(done.body.status).toBe('update_due')
  const lines = await opened()
  expect(lines.length).toBe(linesBefore + 1)
  expect(lines[0]?.after).toMatchObject({
    status: 'update_due',
    edit: 'wealth_and_source_of_funds',
  })
  // Neither `piece` nor `block`: BO-45 would read a piece to replace, or a block that ended.
  expect(Object.hasOwn(lines[0]?.after ?? {}, 'piece')).toBe(false)
  expect(Object.hasOwn(lines[0]?.after ?? {}, 'block')).toBe(false)
  const after = await fileRow()
  expect(after?.nextReviewAt).toBe(before?.nextReviewAt)
  expect(after?.escalation).toBe('none')
  const [closed] = await kit.db
    .select({ status: t.task.status })
    .from(t.task)
    .where(eq(t.task.id, task?.id as string))
  expect(closed?.status).toBe('done')

  // INV-106 reads why it opened: her situation to change, not a piece to drop.
  const read = await kit.call(
    'GET',
    '[audience]/files/[id]',
    { audience: 'investor', id: FILE },
    { token: client },
  )
  expect(read.body.update).toMatchObject({ edit: 'wealth_and_source_of_funds', sentAt: null })

  const compliance = await kit.signIn('bo-compliance', 'backoffice')
  const reviews = await kit.call(
    'GET',
    '[audience]/file-reviews',
    { audience: 'backoffice' },
    { token: compliance },
  )
  const row = (reviews.body.files as { holderId: string; endingBlock: unknown }[]).find(
    (f) => f.holderId === HOLDER,
  )
  expect(row?.endingBlock).toEqual({
    kind: 'wealth_and_source_of_funds',
    validUntil: null,
    byHolder: true,
  })

  // A second click finds it open: answered as it is, no second line.
  const again = await act(client, 'investor', situation)
  expect(again.status).toBe(200)
  expect((await opened()).length).toBe(linesBefore + 1)

  // INV-106 owes nothing by a date for it: the review day may be months away (#958).
  expect(read.body.update).toMatchObject({ answerBy: null })

  // The rest of her file is not asked again: « Rien n'a changé » does not answer it, the block
  // goes with her code (#958, D1 suite v12 `MiseAJourSituation`).
  const unchanged = await kit.call(
    'POST',
    '[audience]/files/[id]/actions/[action]',
    { audience: 'investor', id: FILE, action: 'confirm_unchanged' },
    { token: client, body: {} },
  )
  expect([unchanged.status, unchanged.body]).toEqual([
    409,
    { error: 'gate', gate: 'holder_confirmation' },
  ])
  expect(await fileRow()).toMatchObject({
    status: 'update_due',
    nextReviewAt: before?.nextReviewAt,
  })

  // Restricted (its review day long past), the date it was owed by is read again.
  await kit.db
    .update(t.investorFile)
    .set({ status: 'restricted' })
    .where(eq(t.investorFile.id, FILE))
  const late = await kit.call(
    'GET',
    '[audience]/files/[id]',
    { audience: 'investor', id: FILE },
    { token: client },
  )
  expect(late.body.update).toMatchObject({
    edit: 'wealth_and_source_of_funds',
    answerBy: expect.any(String),
  })
  // Restricted, still not « Rien n'a changé »: the block goes with her code.
  const stillRefused = await kit.call(
    'POST',
    '[audience]/files/[id]/actions/[action]',
    { audience: 'investor', id: FILE, action: 'confirm_unchanged' },
    { token: client, body: {} },
  )
  expect([stillRefused.status, stillRefused.body]).toEqual([
    409,
    { error: 'gate', gate: 'holder_confirmation' },
  ])
  expect((await fileRow())?.status).toBe('restricted')

  // A change of country declared in it keeps its own date (8.4, rule 3), restricted or not.
  await kit.db
    .update(t.investorFile)
    .set({ status: 'update_due' })
    .where(eq(t.investorFile.id, FILE))
  const declared = await kit.call(
    'POST',
    '[audience]/files/[id]/actions/[action]',
    { audience: 'investor', id: FILE, action: 'declare_change' },
    { token: client, body: { residenceCountry: 'BE' } },
  )
  expect(declared.status).toBe(200)
  const changed = await kit.call(
    'GET',
    '[audience]/files/[id]',
    { audience: 'investor', id: FILE },
    { token: client },
  )
  expect(changed.body.update).toMatchObject({
    edit: 'wealth_and_source_of_funds',
    change: { kind: 'country' },
    answerBy: expect.any(String),
  })
})
