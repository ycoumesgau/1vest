import { and, eq, isNull, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { timeline } from '../reads'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { createDraft } from '../subscriptions/service'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import {
  ageBlocks,
  confirmUnchanged,
  decideRestriction,
  RESTRICTION_TASK,
  runFileSchedule,
} from './reviews'
import type { ScreeningProvider } from './screening'

/**
 * Keeping the file up to date (foundations 6.3, 8.2, 8.4): the review date, the "nothing has
 * changed" confirmation, the escalation when nobody answers, the ageing of blocks and items,
 * and the scheduled screening. Client 1's file is approved (seed); the test sets its review on
 * 2029-03-02 and its identity valid until 2031-05-03, the dates the steps below are written on,
 * whatever the seed's current ones (Camille Vasseur's: 2027-03-12 and 2027-02-14).
 */
let kit: Kit
let fileId: string
const screened: string[] = []
const provider: ScreeningProvider = {
  name: 'opensanctions',
  match: async (subject) => {
    screened.push(subject.id)
    return []
  },
}

beforeAll(async () => {
  kit = await openKit()
  const [file] = await kit.db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
  fileId = file?.id as string
  await kit.db
    .update(t.investorFile)
    .set({ nextReviewAt: '2029-03-02' })
    .where(eq(t.investorFile.id, fileId))
  await kit.db
    .update(t.fileBlock)
    .set({ validUntil: '2031-05-03' })
    .where(and(eq(t.fileBlock.investorFileId, fileId), eq(t.fileBlock.kind, 'identity')))
}, 180_000)
afterAll(async () => kit?.close())

const on = (date: string) => new Date(`${date}T06:00:00Z`)
const run = async (date: string) =>
  value(await runFileSchedule(kit.db, await kit.as(PEOPLE.admin, 'backoffice', on(date)), provider))
const file = async () => {
  const [row] = await kit.db.select().from(t.investorFile).where(eq(t.investorFile.id, fileId))
  return row as typeof t.investorFile.$inferSelect
}
const notices = async (code: string, recipient: string) =>
  (
    await kit.db
      .select({ id: t.notification.id })
      .from(t.notification)
      .where(
        and(
          eq(t.notification.subjectId, fileId),
          eq(t.notification.code, code),
          eq(t.notification.recipientUserId, recipient),
        ),
      )
  ).length

describe('the schedule', () => {
  it('is run by an administrator only', async () => {
    expect(refusal(await runFileSchedule(kit.db, await kit.middle(), provider))).toMatchObject({
      status: 404,
    })
  })

  it('asks the update at the review date, which "nothing has changed" settles (8.4, rule 1)', async () => {
    const report = await run('2029-03-03')
    expect(report.updatesDue >= 1).toBe(true)
    expect([(await file()).status, (await file()).escalationState]).toEqual(['update_due', 'none'])
    expect(await notices('N11', PEOPLE.client)).toBe(1)
    // The schedule writes as the administrator: its lines are the staff's side (#235).
    const scheduled = value(
      await timeline(kit.db, (await kit.client()).rights, { kind: 'investor_file', id: fileId }),
    ).filter((l) => l.source === 'system')
    expect(scheduled.length > 0 && scheduled.every((l) => l.actorSide === 'staff')).toBe(true)
    // No item is asked at the review date: the update asks its own.
    const items = await kit.db
      .select({ id: t.requirement.id })
      .from(t.requirement)
      .where(eq(t.requirement.investorFileId, fileId))
    expect(items.length).toBe(0)
    // Screening ran on every approved file, then not again within 30 days.
    expect(report.screened > 0 && screened.includes(seedId('person', 'client-1'))).toBe(true)
    expect((await run('2029-03-04')).screened).toBe(0)

    // The holder's own declaration: never by the adviser, never on behalf.
    expect(refusal(await confirmUnchanged(kit.db, await kit.adviser(), fileId))).not.toBe('ok')
    const confirmed = value(
      await confirmUnchanged(
        kit.db,
        await kit.as(PEOPLE.client, 'investor', on('2029-03-05')),
        fileId,
      ),
    )
    expect([confirmed.status, confirmed.escalationState, confirmed.nextReviewAt]).toEqual([
      'approved',
      'none',
      '2032-03-05',
    ])
    // INV-101: approved, « Rien n'a changé ? Tout est exact » reconfirms the blocks and nothing
    // else: the status, the review date, no review opened.
    const again = value(
      await confirmUnchanged(
        kit.db,
        await kit.as(PEOPLE.client, 'investor', on('2029-03-06')),
        fileId,
      ),
    )
    expect([again.status, again.nextReviewAt]).toEqual(['approved', '2032-03-05'])
    const blocks = await kit.db
      .select({ at: t.fileBlock.confirmedByHolderAt })
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, fileId), isNull(t.fileBlock.supersededAt)))
    expect(blocks.every((b) => b.at?.toISOString().startsWith('2029-03-06'))).toBe(true)
    const reconfirmed = await kit.db
      .select({ action: t.timelineEvent.action })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, fileId), eq(t.timelineEvent.action, 'file.reconfirmed')),
      )
    expect(reconfirmed.length).toBe(1)
    await kit.db
      .update(t.investorFile)
      .set({ status: 'in_review' })
      .where(eq(t.investorFile.id, fileId))
    try {
      expect(refusal(await confirmUnchanged(kit.db, await kit.client(), fileId))).toMatchObject({
        error: 'wrong_status',
        current: 'in_review',
      })
    } finally {
      await kit.db
        .update(t.investorFile)
        .set({ status: 'approved' })
        .where(eq(t.investorFile.id, fileId))
    }
  })

  it('ages the identity three months before it expires, and an accepted item past its date', async () => {
    const [item] = await kit.db
      .insert(t.requirement)
      .values({
        investorFileId: fileId,
        kind: 'proof_of_address',
        status: 'accepted',
        expiresOn: '2031-01-31',
      })
      .returning({ id: t.requirement.id })
    const report = await run('2031-03-01')
    expect(report.blocksAged >= 1 && report.requirementsExpired >= 1).toBe(true)
    const [identity] = await kit.db
      .select({ status: t.fileBlock.status })
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, fileId), eq(t.fileBlock.kind, 'identity')))
    expect(identity?.status).toBe('due_soon')
    expect(await notices('N11', PEOPLE.client)).toBe(2)
    const [after] = await kit.db
      .select({ status: t.requirement.status })
      .from(t.requirement)
      .where(eq(t.requirement.id, item?.id as string))
    expect(after?.status).toBe('expired')
    // An expired item does not block at standard risk: the file stays approved.
    expect((await file()).status).toBe('approved')
    // Run again, nothing ages twice.
    const again = await run('2031-03-02')
    expect([again.requirementsExpired, await notices('N11', PEOPLE.client)]).toEqual([0, 2])
    // "Nothing has changed" leaves an identity its own date flags as it is (6.3).
    await kit.db
      .update(t.investorFile)
      .set({ status: 'update_due' })
      .where(eq(t.investorFile.id, fileId))
    value(
      await confirmUnchanged(
        kit.db,
        await kit.as(PEOPLE.client, 'investor', on('2031-03-03')),
        fileId,
      ),
    )
    const [still] = await kit.db
      .select({ status: t.fileBlock.status })
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, fileId), eq(t.fileBlock.kind, 'identity')))
    expect(still?.status).toBe('due_soon')
    await kit.db
      .update(t.investorFile)
      .set({ nextReviewAt: '2032-03-05' })
      .where(eq(t.investorFile.id, fileId))
  })

  it('escalates when nobody answers: investor, adviser, restriction, compliance (8.4)', async () => {
    await run('2032-03-06')
    expect((await file()).status).toBe('update_due')
    await run('2032-03-19')
    expect((await file()).escalationState).toBe('none')
    // The holder's signatory was reminded the day before by a line of another file (an adviser,
    // a campaign): at most one reminder in 48 hours per person, the step waits for a later run.
    const [holder] = await kit.db
      .select({ personId: t.holder.personId })
      .from(t.holder)
      .where(eq(t.holder.id, CLIENT_HOLDER))
    const other = seedId('investor_file', 'client-olivier-santerre')
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'investor_file',
      subjectId: other,
      action: 'file.reminded',
      source: 'in_app',
      actorUserId: PEOPLE.adviser,
      occurredAt: new Date('2032-03-19T10:00:00Z'),
      after: { to: holder?.personId },
    })
    await run('2032-03-20')
    await run('2032-03-21')
    expect((await file()).escalationState).toBe('none')
    expect(await notices('N12', PEOPLE.client)).toBe(0)
    await run('2032-03-22')
    expect((await file()).escalationState).toBe('investor_reminded')
    expect(await notices('N12', PEOPLE.client)).toBe(1)
    // Kept with whom it went to, so the next reminders of any file count it.
    const [line] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, fileId), eq(t.timelineEvent.action, 'file.reminded')),
      )
    expect((line?.after as { to?: string } | null)?.to).toBe(holder?.personId)
    await run('2032-04-04')
    expect((await file()).escalationState).toBe('adviser_notified')
    expect(await notices('N11', PEOPLE.adviser)).toBe(1)
    // The restriction is proposed to compliance, never applied by the schedule (BO-45).
    await run('2032-05-04')
    expect([(await file()).status, (await file()).escalationState]).toEqual([
      'update_due',
      'adviser_notified',
    ])
    const tasks = async (kind: string) =>
      (
        await kit.db
          .select({ id: t.task.id, status: t.task.status })
          .from(t.task)
          .where(and(eq(t.task.investorFileId, fileId), eq(t.task.kind, kind)))
      ).map((r) => r.status)
    expect(await tasks(RESTRICTION_TASK)).toEqual(['open'])
    await run('2032-05-05')
    expect(await tasks(RESTRICTION_TASK)).toEqual(['open'])
    expect(
      refusal(await decideRestriction(kit.db, await kit.middle(), fileId, 'restrict', 'x')),
    ).not.toBe('ok')
    expect(
      refusal(await decideRestriction(kit.db, await kit.compliance(), fileId, 'restrict', ' ')),
    ).toMatchObject({ fields: { reason: 'required' } })
    value(
      await decideRestriction(kit.db, await kit.compliance(), fileId, 'restrict', 'Sans réponse'),
    )
    expect([(await file()).status, (await tasks(RESTRICTION_TASK))[0]]).toEqual([
      'restricted',
      'done',
    ])
    // New operations are restricted.
    expect(
      refusal(
        await createDraft(kit.db, await kit.adviser(), {
          holderId: CLIENT_HOLDER,
          shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
          amount: 2_500_000,
          entryFeeBp: 0,
        }),
      ),
    ).toMatchObject({ error: 'wrong_status', current: 'file_restricted' })
    // Lifted with a reason: the update is still owed.
    const lifted = value(
      await decideRestriction(kit.db, await kit.compliance(), fileId, 'lift', 'Client joint'),
    )
    expect([lifted.status, lifted.escalationState]).toEqual(['update_due', 'compliance_review'])
    value(
      await decideRestriction(kit.db, await kit.compliance(), fileId, 'restrict', 'Toujours rien'),
    )
    await run('2032-06-03')
    expect((await file()).escalationState).toBe('compliance_review')
    const reviewTasks = async () =>
      (
        await kit.db
          .select({ id: t.task.id })
          .from(t.task)
          .where(and(eq(t.task.investorFileId, fileId), eq(t.task.kind, 'review_file')))
      ).length
    expect(await reviewTasks()).toBe(1)
    // Once restricted, a confirmation goes to compliance, never straight to approved.
    const confirmed = value(await confirmUnchanged(kit.db, await kit.client(), fileId))
    expect(confirmed.status).toBe('in_review')
    expect(await reviewTasks()).toBe(2)
  })

  it('opens the update of an approved file when its identity document has expired (8.4)', async () => {
    const holderId = seedId('holder', 'client-castagnet')
    const [own] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
    const id = own?.id as string
    await kit.db
      .update(t.investorFile)
      .set({ status: 'approved', escalationState: 'none', nextReviewAt: '2036-01-01' })
      .where(eq(t.investorFile.id, id))
    await kit.db
      .update(t.fileBlock)
      .set({ validUntil: '2033-01-10', status: 'due_soon' })
      .where(and(eq(t.fileBlock.investorFileId, id), eq(t.fileBlock.kind, 'identity')))
    const read = async () =>
      (await kit.db.select().from(t.investorFile).where(eq(t.investorFile.id, id)))[0]
    await run('2033-01-10')
    expect((await read())?.status).toBe('approved')
    await run('2033-01-11')
    // Asked, and nothing blocked: its review date kept, its escalation none.
    expect(await read()).toMatchObject({
      status: 'update_due',
      escalationState: 'none',
      nextReviewAt: '2036-01-01',
    })
    const opening = async () =>
      (
        await kit.db
          .select({ after: t.timelineEvent.after })
          .from(t.timelineEvent)
          .where(
            and(
              eq(t.timelineEvent.subjectId, id),
              eq(t.timelineEvent.action, 'file.update_due'),
              sql`${t.timelineEvent.after}->>'block' = 'identity'`,
            ),
          )
      ).map((l) => l.after)
    expect(await opening()).toEqual([
      { status: 'update_due', escalation: 'none', block: 'identity', validUntil: '2033-01-10' },
    ])
    // Run again: it opens once.
    await run('2033-01-12')
    expect((await opening()).length).toBe(1)
  })

  it('ages one file’s blocks as the night does, for a file prepared with its document ended', async () => {
    // A journey's file (PRD 50, G3): approved, its identity document already ended, its blocks
    // as they were written, never aged. Another file's document ends within 90 days.
    const fileOf = async (key: string) =>
      (
        await kit.db
          .select()
          .from(t.investorFile)
          .where(
            and(
              eq(t.investorFile.holderId, seedId('holder', key)),
              eq(t.investorFile.isCurrent, 'yes'),
            ),
          )
      )[0] as typeof t.investorFile.$inferSelect
    // The steps above ran the night years ahead: the file is approved again, as a journey's is.
    const seeded = await fileOf('client-quintrel')
    await kit.db
      .update(t.investorFile)
      .set({ status: 'approved', escalationState: 'none', nextReviewAt: '2029-03-12' })
      .where(eq(t.investorFile.id, seeded.id))
    const prepared = await fileOf('client-quintrel')
    const other = await fileOf('client-jaouen')
    const identity = (id: string, validUntil: string) =>
      kit.db
        .update(t.fileBlock)
        .set({ validUntil, status: 'up_to_date' })
        .where(and(eq(t.fileBlock.investorFileId, id), eq(t.fileBlock.kind, 'identity')))
    await identity(prepared.id, '2026-12-01')
    await identity(other.id, '2026-12-20')
    const w = await kit.as(PEOPLE.admin, 'backoffice', new Date('2026-12-07T10:00:00Z'))
    const aged = await kit.db.transaction((tx) => ageBlocks(tx, w, { fileId: prepared.id }))
    expect(aged).toEqual({ blocksAged: 1, updatesDue: 1 })
    expect(await fileOf('client-quintrel')).toMatchObject({
      status: 'update_due',
      escalationState: 'none',
      nextReviewAt: prepared.nextReviewAt,
    })
    const lines = await kit.db
      .select({
        action: t.timelineEvent.action,
        after: t.timelineEvent.after,
        source: t.timelineEvent.source,
      })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.subjectId, prepared.id))
      .orderBy(t.timelineEvent.seq)
    // Written as the schedule writes, which BO-45 reads (« pièce d'identité expirée le … »).
    expect(lines.slice(-2)).toEqual([
      {
        action: 'file.block_aged',
        after: { kind: 'identity', status: 'overdue' },
        source: 'system',
      },
      {
        action: 'file.update_due',
        after: {
          status: 'update_due',
          escalation: 'none',
          block: 'identity',
          validUntil: '2026-12-01',
        },
        source: 'system',
      },
    ])
    // The other file is left to the night.
    const [untouched] = await kit.db
      .select({ status: t.fileBlock.status })
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, other.id), eq(t.fileBlock.kind, 'identity')))
    expect(untouched?.status).toBe('up_to_date')
    // Asked again, nothing more: the block is aged.
    expect(await kit.db.transaction((tx) => ageBlocks(tx, w, { fileId: prepared.id }))).toEqual({
      blocksAged: 0,
      updatesDue: 0,
    })
    // A night and a journey's preparation at the same moment: the block ages once, the update
    // opens once. The second waits for the first's lock, then finds the block aged.
    await kit.db
      .update(t.investorFile)
      .set({ status: 'approved', escalationState: 'none' })
      .where(eq(t.investorFile.id, prepared.id))
    await identity(prepared.id, '2026-12-01')
    let release = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    const first = kit.db.transaction(async (tx) => {
      const done = await ageBlocks(tx, w, { fileId: prepared.id })
      await held
      return done
    })
    await new Promise((resolve) => setTimeout(resolve, 300))
    const second = kit.db.transaction((tx) => ageBlocks(tx, w, { fileId: prepared.id }))
    await new Promise((resolve) => setTimeout(resolve, 300))
    release()
    expect([await first, await second]).toEqual([
      { blocksAged: 1, updatesDue: 1 },
      { blocksAged: 0, updatesDue: 0 },
    ])
    await kit.db
      .update(t.investorFile)
      .set({
        status: seeded.status,
        escalationState: seeded.escalationState,
        nextReviewAt: seeded.nextReviewAt,
      })
      .where(eq(t.investorFile.id, prepared.id))
    await identity(prepared.id, '2031-05-31')
    await identity(other.id, '2031-05-31')
  })
})
