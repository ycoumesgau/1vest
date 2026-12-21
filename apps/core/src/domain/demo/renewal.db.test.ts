import { randomUUID } from 'node:crypto'
import { and, asc, eq, isNull, ne } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { memoryStorage } from '../documents/storage'
import { validateBlock } from '../files/block-validation'
import { remindFileReview } from '../files/remind'
import { approveFile, decideRequirement } from '../files/service'
import { type Kit, openKit, value } from '../test-kit'
import { guidedRun, moveGuidedRun } from './guided'
import { pieceClientOf } from './run-file'
import { startJourneyAt } from './start'

/**
 * J10 « Renouveler une pièce d'identité expirée » (PRD 50, G3b): a start makes a client of the
 * reserve whose file was approved more than a year ago and whose identity document ended two days
 * ago, its update opened as the night opens it; each entry finds the file at its step; each step
 * is validated on the file.
 */
const MAILBOX = 'demo.mailbox@example.test'
const NOW = new Date('2026-12-08T09:00:00Z')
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
      { journey: 'J10', entry },
      { mailbox: MAILBOX, storage, now: NOW },
    ),
  )
const read = async (run: string) =>
  (await guidedRun(kit.db, visitor, run)) as NonNullable<Awaited<ReturnType<typeof guidedRun>>>
const fileOf = async (holderId: string) => {
  const [file] = await kit.db
    .select()
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  return file as typeof t.investorFile.$inferSelect
}
const identityOf = async (fileId: string) => {
  const [block] = await kit.db
    .select()
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        eq(t.fileBlock.kind, 'identity'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  return block as typeof t.fileBlock.$inferSelect
}
const mailOf = (runId: string) =>
  kit.db
    .select({ template: t.outboxMessage.template, to: t.outboxMessage.recipientAddress })
    .from(t.outboxMessage)
    .where(eq(t.outboxMessage.journeyRunId, runId))
const config = {
  secret: 'a'.repeat(64),
  investorUrl: 'https://investor.invalid',
  partnerUrl: 'https://partner.invalid',
  mailbox: MAILBOX,
}

/** Every file's blocks and status, but those of the holders named. */
const others = async (but: readonly string[]) => {
  const rows = await kit.db
    .select({
      file: t.investorFile.id,
      holder: t.investorFile.holderId,
      status: t.investorFile.status,
      block: t.fileBlock.id,
      blockStatus: t.fileBlock.status,
    })
    .from(t.investorFile)
    .leftJoin(t.fileBlock, eq(t.fileBlock.investorFileId, t.investorFile.id))
  return rows
    .filter((r) => !but.includes(r.holder))
    .map((r) => `${r.file}:${r.status}:${r.block}:${r.blockStatus}`)
    .sort()
}

describe('a start of J10', () => {
  // First: the seed's blocks not yet aged by an earlier start, a start's ageing would show.
  it('touches no other file, and validates a step on its own file only', async () => {
    const before = await others([])
    const mine = await start('adviser')
    // The night's ageing is this file's alone: no other block ages, no other update opens.
    expect(await others([mine.holderId as string])).toEqual(before)
    // Another visitor's client entry reminds their own client: this run's step 1 stays to do.
    const other = randomUUID()
    value(
      await startJourneyAt(
        kit.db,
        other,
        { journey: 'J10', entry: 'client' },
        { mailbox: MAILBOX, storage, now: NOW },
      ),
    )
    expect((await read(mine.id)).validated).toBe(false)
  })

  it('makes for the adviser an approved file whose identity ended, its update open, at step 1', async () => {
    const run = await start('adviser')
    expect(run.step).toBe(1)
    const file = await fileOf(run.holderId as string)
    expect(file.status).toBe('update_due')
    // Written as the night writes it: the scheduler beside the administrator.
    const [opened] = await kit.db
      .select({ kind: t.timelineEvent.actorServiceKind, source: t.timelineEvent.source })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, file.id), eq(t.timelineEvent.action, 'file.update_due')),
      )
    expect(opened).toEqual({ kind: 'scheduler', source: 'system' })
    // Its review date is kept: approved more than a year ago, at standard vigilance.
    expect(file.nextReviewAt && file.nextReviewAt > '2028-01-01').toBe(true)
    const identity = await identityOf(file.id)
    expect([identity.status, identity.validUntil]).toEqual(['overdue', '2026-12-06'])
    expect(await mailOf(run.id)).toEqual([])
    const first = await read(run.id)
    expect([first.validated, first.steps[0]?.at]).toEqual([false, '/clients/mises-a-jour'])
    expect(await moveGuidedRun(kit.db, visitor, run.id, { step: 2 })).toMatchObject({
      ok: false,
      fields: { step: 'not_done' },
    })
    // The sample piece of the update is the new card, never the one that ended.
    const piece = await pieceClientOf(kit.db, run, NOW)
    expect([piece?.idNumber.startsWith('DEMR'), (piece?.idExpiresOn ?? '') > '2036-01-01']).toEqual(
      [true, true],
    )
    // Step 1: « Relancer » (PAR-26).
    const adviser = await kit.as(
      (await kit.adviser()).rights.userId,
      'partner',
      new Date(NOW.getTime() + 60_000),
    )
    value(await remindFileReview(kit.db, adviser, run.holderId as string, config))
    expect((await read(run.id)).validated).toBe(true)
    value(await moveGuidedRun(kit.db, visitor, run.id, { step: 2 }))
  })

  it('makes for the client the reminder to open, at step 2, its e-mail kept for the run', async () => {
    const run = await start('client')
    expect(run.step).toBe(2)
    const mail = await mailOf(run.id)
    expect(mail.map((m) => [m.template, m.to])).toEqual([['file.reminder', run.clientEmail]])
    const now = await read(run.id)
    // Step 2 is done on its page; step 3 waits for the update sent.
    expect([now.validated, now.steps[1]?.at, now.steps[2]?.file]).toEqual([
      null,
      '/profil/dossier/mise-a-jour',
      'updated',
    ])
    value(await moveGuidedRun(kit.db, visitor, run.id, { step: 3 }))
    expect((await read(run.id)).validated).toBe(false)
  })

  it('makes for compliance the update sent with the new card, and validates step 4 on its approval', async () => {
    const run = await start('compliance')
    expect(run.step).toBe(4)
    const file = await fileOf(run.holderId as string)
    expect(file.status).toBe('in_review')
    const identity = await identityOf(file.id)
    const data = identity.data as { idDocument: { number: string; expiresOn: string } }
    expect([identity.status, data.idDocument.number.startsWith('DEMR')]).toEqual([
      'pending_validation',
      true,
    ])
    expect(identity.validUntil).toBe(data.idDocument.expiresOn)
    const before = await read(run.id)
    expect([before.validated, before.steps[3]?.reach]).toEqual([
      false,
      `^/conformite(?:/dossiers/${file.id})?$`,
    ])
    // BO-40 lists the file by its open task, the row whose « Ouvrir » the step points at.
    const queued = await kit.db
      .select({ id: t.task.id })
      .from(t.task)
      .where(
        and(
          eq(t.task.investorFileId, file.id),
          eq(t.task.kind, 'review_file'),
          eq(t.task.status, 'open'),
        ),
      )
    expect(queued.length).toBe(1)
    // BO-41: « Valider le bloc », each item accepted, then the decision.
    const compliance = await kit.compliance()
    value(
      await validateBlock(kit.db, compliance, file.id, {
        kind: 'identity',
        version: identity.version,
      }),
    )
    expect((await read(run.id)).validated).toBe(false)
    const items = await kit.db
      .select({ id: t.requirement.id })
      .from(t.requirement)
      .where(and(eq(t.requirement.investorFileId, file.id), ne(t.requirement.status, 'accepted')))
      .orderBy(asc(t.requirement.createdAt))
    for (const item of items) value(await decideRequirement(kit.db, compliance, item.id, 'accept'))
    value(await approveFile(kit.db, compliance, file.id))
    const after = await fileOf(run.holderId as string)
    expect(after.status).toBe('approved')
    expect((await read(run.id)).validated).toBe(true)
    value(await moveGuidedRun(kit.db, visitor, run.id, { step: 5 }))
    expect((await read(run.id)).steps[4]?.at).toBe(`/clients/${run.holderId}`)
  })

  // In Paris's first hour (23:26 UTC), the piece's end counted as a Paris day was the night's own
  // day: the block only « bientôt », the update never opened, step 1 never validated (the replay
  // of 8 December).
  it('opens the update in Paris’s first hour too', async () => {
    const late = new Date('2026-12-08T23:26:00Z')
    const run = value(
      await startJourneyAt(
        kit.db,
        randomUUID(),
        { journey: 'J10', entry: 'adviser' },
        { mailbox: MAILBOX, storage, now: late },
      ),
    )
    const file = await fileOf(run.holderId as string)
    expect([file.status, (await identityOf(file.id)).status]).toEqual(['update_due', 'overdue'])
  })
})
