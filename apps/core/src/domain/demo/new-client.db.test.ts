import { randomUUID } from 'node:crypto'
import { and, asc, eq, ne } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { withVisitor } from '../db/context'
import * as t from '../db/schema'
import { memoryStorage } from '../documents/storage'
import { FIELDS } from '../files/fields'
import { sendToHolder } from '../files/sending'
import { approveFile, decideRequirement, startReview } from '../files/service'
import { createClient } from '../invitations/service'
import { type Kit, openKit, value } from '../test-kit'
import { runPerson } from './example'
import { guidedRun, moveGuidedRun } from './guided'
import { exampleOf, pieceClientOf } from './run-file'
import { startJourneyAt } from './start'
import { PREPARED_STARTS, startsSpent } from './start-cap'

/**
 * J2 « Créer un nouveau client » (PRD 50, G3b): the adviser's entry starts with no client, whom
 * the visitor creates at the run's address and the guide then finds; the client's starts from the
 * invitation of the adviser's sending; compliance's from the file the client sent. Each step is
 * validated on the file.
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
const start = async (entry: string, who = visitor) =>
  value(
    await startJourneyAt(
      kit.db,
      who,
      { journey: 'J2', entry },
      { mailbox: MAILBOX, storage, now: NOW },
    ),
  )
const read = async (run: string, who = visitor) =>
  (await guidedRun(kit.db, who, run)) as NonNullable<Awaited<ReturnType<typeof guidedRun>>>
const fileOf = async (holderId: string) => {
  const [file] = await kit.db
    .select()
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, holderId), eq(t.investorFile.isCurrent, 'yes')))
  return file as typeof t.investorFile.$inferSelect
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
/** PAR-22 « Saisir les informations », as the visitor fills it with the guide's example. */
const typed = async (email: string, fields: Record<string, string | boolean>, who = visitor) =>
  value(
    await withVisitor({ visitor: who, run: null, others: false }, async () =>
      createClient(
        kit.db,
        // After the run's start, as the visitor's gesture is.
        await kit.as(
          (await kit.adviser()).rights.userId,
          'partner',
          new Date(NOW.getTime() + 60_000),
        ),
        config,
        {
          entryMode: 'type',
          civility: String(fields.civility),
          firstNames: String(fields.firstNames),
          lastName: String(fields.lastName),
          email,
          mobilePhone: String(fields.mobilePhone),
        },
      ),
    ),
  )

describe('a start of J2', () => {
  it('starts the adviser with no client, and finds the one created at the run’s address', async () => {
    const run = await start('adviser')
    expect([run.step, run.holderId]).toEqual([1, null])
    const first = await read(run.id)
    expect(first.validated).toBe(false)
    // « Remplir avec un exemple »: the run's own person, at the run's address.
    const own = runPerson(run.id)
    const fields = first.steps[0]?.examples?.[0]?.fields ?? {}
    expect([fields.lastName, fields.firstNames, fields.email]).toEqual([
      own.person.lastName,
      own.person.firstNames,
      run.clientEmail,
    ])
    expect(String(fields.mobilePhone)).toMatch(/^\+33639981\d{3}$/)
    expect(await moveGuidedRun(kit.db, visitor, run.id, { step: 2 })).toMatchObject({
      ok: false,
      fields: { step: 'not_done' },
    })
    // A client at another address is not the run's.
    await typed(`demo.mailbox+autre-${randomUUID().slice(0, 8)}@example.test`, fields)
    expect((await read(run.id)).validated).toBe(false)
    const made = await typed(run.clientEmail as string, fields)
    const found = await read(run.id)
    expect([found.validated, found.run.holderId, found.steps[1]?.at]).toEqual([
      true,
      made.holderId,
      `/clients/${made.holderId}/remplir/identite`,
    ])
    // Kept on the run: its count of the day and its pieces read it.
    const [row] = await kit.db
      .select({ holderId: t.journeyRun.holderId })
      .from(t.journeyRun)
      .where(eq(t.journeyRun.id, run.id))
    expect(row?.holderId).toBe(made.holderId)
    // Their file not filled yet: the piece names them as typed, the rest the run's example.
    const piece = await pieceClientOf(kit.db, { id: run.id, holderId: made.holderId }, NOW)
    expect([piece?.lastName, piece?.birthDate, piece?.idNumber.startsWith('DEMO')]).toEqual([
      own.person.lastName,
      own.birthDate,
      true,
    ])
    // Step 2's example agrees with that piece, in the partner portal's forms.
    const identity = found.steps[1]?.examples?.[0]
    expect([identity?.fields?.docNumber, identity?.fields?.birthDate, identity?.piece]).toEqual([
      piece?.idNumber,
      (piece?.birthDate ?? '').split('-').reverse().join('/'),
      { kind: 'identity' },
    ])
    value(await moveGuidedRun(kit.db, visitor, run.id, { step: 2 }))
    expect((await read(run.id)).validated).toBe(false)
    // « Envoyer au client » (PAR-24): the file sent, the invitation kept for the run's mailbox.
    value(await sendToHolder(kit.db, await kit.adviser(), made.fileId, { locale: 'fr' }, config))
    expect((await read(run.id)).validated).toBe(true)
    expect((await mailOf(run.id)).map((m) => m.to)).toEqual([run.clientEmail])
  })

  it('adopts no client another visitor created at the run’s address', async () => {
    const run = await start('adviser')
    const fields = (await read(run.id)).steps[0]?.examples?.[0]?.fields ?? {}
    await typed(run.clientEmail as string, fields, randomUUID())
    const after = await read(run.id)
    expect([after.validated, after.run.holderId]).toEqual([false, null])
  })

  it('counts a start of the adviser’s entry in the day’s files before its client exists', async () => {
    const who = randomUUID()
    for (let i = 0; i < PREPARED_STARTS.visitor.fallback; i++) await start('adviser', who)
    expect(await startsSpent(kit.db, who, NOW)).toBe('mine')
  })

  it('makes for the client the invitation to open, at step 3, and examples of each page', async () => {
    const run = await start('client')
    expect(run.step).toBe(3)
    const file = await fileOf(run.holderId as string)
    expect([file.status, file.sentToHolderAt !== null]).toEqual(['draft', true])
    expect((await mailOf(run.id)).map((m) => m.to)).toEqual([run.clientEmail])
    const now = await read(run.id)
    expect([now.validated, now.file?.userId]).toEqual([false, null])
    // Step 4's pages: the blocks' values, the pieces left to the page.
    const pages = now.steps[3]?.examples ?? []
    const blocks = Object.fromEntries(
      pages.flatMap((p) => p.blocks ?? []).map((b) => [b.kind, b.data]),
    )
    expect(Object.keys(blocks).sort()).toEqual([
      'bank_details',
      'contact',
      'identity',
      'pep_status',
      'tax_residence',
      'wealth_and_source_of_funds',
    ])
    expect(JSON.stringify(blocks).includes('documentId')).toBe(false)
    // A civility `core` keeps for the block (INV-41 saves it as typed).
    const civility = (blocks.identity as { civility: string }).civility
    const kept = FIELDS.identity.civility as { t: string; of?: readonly string[] }
    expect(kept.of?.includes(civility)).toBe(true)
    // The identity the adviser typed: the example names the same person.
    const example = await exampleOf(kit.db, { id: run.id, holderId: run.holderId }, NOW)
    const [typedBlock] = await kit.db
      .select({ data: t.fileBlock.data })
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, file.id), eq(t.fileBlock.kind, 'identity')))
    const given = typedBlock?.data as { lastName: string; idDocument: { number: string } }
    expect([example.values[':lastName'], example.values[':idNumber']]).toEqual([
      given.lastName,
      given.idDocument.number,
    ])
  })

  it('makes for compliance the file the client sent, and validates step 5 on its decision', async () => {
    const run = await start('compliance')
    expect(run.step).toBe(5)
    const file = await fileOf(run.holderId as string)
    expect(['submitted', 'in_review']).toContain(file.status)
    const before = await read(run.id)
    expect([before.validated, before.file?.userId !== null, before.steps[4]?.reach]).toEqual([
      false,
      true,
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
    const compliance = await kit.compliance()
    if (file.status === 'submitted') value(await startReview(kit.db, compliance, file.id))
    const items = await kit.db
      .select({ id: t.requirement.id })
      .from(t.requirement)
      .where(and(eq(t.requirement.investorFileId, file.id), ne(t.requirement.status, 'accepted')))
      .orderBy(asc(t.requirement.createdAt))
    for (const item of items) value(await decideRequirement(kit.db, compliance, item.id, 'accept'))
    expect((await read(run.id)).validated).toBe(false)
    value(await approveFile(kit.db, compliance, file.id))
    expect((await read(run.id)).validated).toBe(true)
  })
})
