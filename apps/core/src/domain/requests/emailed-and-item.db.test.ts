import { and, eq, inArray, isNotNull, max } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { prepareUpload, registerUpload } from '../documents/service'
import { memoryStorage } from '../documents/storage'
import { SHAREABLE_REASONS_DEFAULT } from '../files/refusal-texts'
import {
  decideRequirement,
  REQUEST_DUE_PARAMETER,
  rejectFile,
  requestFileInfo,
  startReview,
} from '../files/service'
import type { Outcome } from '../outcome'
import { parisDay } from '../payments/calendar'
import { getRequest } from '../reads'
import { seed } from '../seed'
import { seedId } from '../seed/ids'
import { fillPersonFile, submitByHolder } from '../test-kit'
import { REMINDER_DEFAULT, remindOwners } from '../work/reminders'
import { writer } from '../write'
import { ATTACH_EMAILED_TASK, answerRequest, markSentByEmail, SENT_BY_EMAIL } from './service'

/**
 * #968 (INV-56 « Je l'ai envoyé par e-mail ») and #969 (BO-24's item and due date on a file):
 * the holder's word opens the middle office's task, which the answer ends; a file's request asks
 * an item and a day, and the piece dropped on the item answers it.
 */
const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>

const user = (key: string) => seedId('user', key)
const CLIENT = user('client-1')
const ADVISER = user('adviser')
const MIDDLE = user('staff-middle-office')
const COMPLIANCE = user('staff-compliance')
const HOLDER = seedId('holder', 'client-1')

const as = async (userId: string, audience: Audience) =>
  writer(await loadRights(conn.db, { sessionId: 'test', userId, audience }))
const client = () => as(CLIENT, 'investor')
const compliance = () => as(COMPLIANCE, 'backoffice')
const middle = () => as(MIDDLE, 'backoffice')
const value = <T>(outcome: Outcome<T>): T => {
  if (!outcome.ok) throw new Error(`refused: ${JSON.stringify(outcome)}`)
  return outcome.value
}
const refusal = <T>(outcome: Outcome<T>) => (outcome.ok ? 'ok' : outcome)
const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')
const storage = memoryStorage()

beforeAll(async () => {
  database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  conn = connect(database.url)
  await seed(conn.db, env)
}, 180_000)

afterAll(async () => {
  await conn?.pool.end()
  await database?.drop()
})

/** A new version of client 1's file in review, the items its rules made waived. */
async function fileInReview() {
  const [{ version } = { version: 0 }] = await conn.db
    .select({ version: max(t.investorFile.version) })
    .from(t.investorFile)
    .where(eq(t.investorFile.holderId, HOLDER))
  await conn.db
    .update(t.investorFile)
    .set({ isCurrent: null })
    .where(eq(t.investorFile.holderId, HOLDER))
  const [made] = await conn.db
    .insert(t.investorFile)
    .values({ holderId: HOLDER, version: (version ?? 0) + 1, isCurrent: 'yes' })
    .returning()
  const file = made as typeof t.investorFile.$inferSelect
  await fillPersonFile(conn.db, file)
  value(await submitByHolder(conn.db, await client(), file.id))
  value(await startReview(conn.db, await compliance(), file.id))
  const generated = await conn.db
    .select({ id: t.requirement.id })
    .from(t.requirement)
    .where(
      and(
        eq(t.requirement.investorFileId, file.id),
        inArray(t.requirement.status, ['requested', 'received']),
        isNotNull(t.requirement.ruleCode),
      ),
    )
  for (const r of generated) {
    value(await decideRequirement(conn.db, await compliance(), r.id, 'waive', 'Reçu hors ligne'))
  }
  return file
}

const requestOf = async (fileId: string) => {
  const rows = await conn.db
    .select()
    .from(t.request)
    .where(eq(t.request.investorFileId, fileId))
    .orderBy(t.request.createdAt)
  return rows.at(-1) as typeof t.request.$inferSelect
}
const tasksOf = (requestId: string) =>
  conn.db
    .select()
    .from(t.task)
    .where(and(eq(t.task.requestId, requestId), eq(t.task.kind, ATTACH_EMAILED_TASK)))
const lines = (requestId: string, action: string) =>
  conn.db
    .select({ id: t.timelineEvent.id })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, requestId), eq(t.timelineEvent.action, action)))

async function drop(fileId: string, requirementId: string, w = client(), source?: 'email') {
  const by = await w
  const prepared = value(
    await prepareUpload(conn.db, by, storage, {
      holderId: HOLDER,
      investorFileId: fileId,
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
    }),
  )
  await storage.write?.(prepared.key, PDF)
  return value(
    await registerUpload(conn.db, by, storage, {
      holderId: HOLDER,
      investorFileId: fileId,
      requirementId,
      key: prepared.key,
      category: 'proof_of_address',
      title: 'Justificatif de domicile',
      mimeType: 'application/pdf',
      ...(source ? { source } : {}),
    }),
  )
}

describe('« Je l’ai envoyé par e-mail » (#968)', () => {
  it('opens one middle-office task, and the answer for her account ends it', async () => {
    const file = await fileInReview()
    value(await requestFileInfo(conn.db, await compliance(), file.id, { subject: 'Précision' }))
    const req = await requestOf(file.id)

    // Someone else than the holder's session cannot say it for her.
    expect(refusal(await markSentByEmail(conn.db, await middle(), req.id))).toMatchObject({
      status: 403,
    })
    expect(
      refusal(await markSentByEmail(conn.db, await as(ADVISER, 'partner'), req.id)),
    ).toMatchObject({ error: 'forbidden' })

    const said = value(await markSentByEmail(conn.db, await client(), req.id))
    expect(said.status).toBe('open')
    expect(said.sentByEmailAt instanceof Date).toBe(true)
    // Said again: the same date, still one task and one line.
    const again = value(await markSentByEmail(conn.db, await client(), req.id))
    expect(again.sentByEmailAt?.getTime()).toBe(said.sentByEmailAt?.getTime())
    const tasks = await tasksOf(req.id)
    expect(tasks).toHaveLength(1)
    expect(tasks[0]).toMatchObject({
      role: 'middle_office',
      status: 'open',
      investorFileId: file.id,
      subscriptionId: null,
    })
    expect(await lines(req.id, SENT_BY_EMAIL)).toHaveLength(1)
    // A task ended while the request stays open is opened again when she says it again.
    await conn.db.update(t.task).set({ status: 'done' }).where(eq(t.task.requestId, req.id))
    value(await markSentByEmail(conn.db, await client(), req.id))
    expect((await tasksOf(req.id)).filter((x) => x.status === 'open')).toHaveLength(1)
    expect(await lines(req.id, SENT_BY_EMAIL)).toHaveLength(1)
    // Nobody reminds her of it any more, nor escalates it, past its due date and the escalation.
    const later = writer((await middle()).rights, {
      now: new Date(Date.now() + 60 * 86_400_000),
      source: 'system',
    })
    await conn.db.transaction((tx) => remindOwners(tx, later))
    const reminded = await conn.db
      .select({ id: t.notification.id })
      .from(t.notification)
      .where(and(eq(t.notification.subjectId, req.id), eq(t.notification.code, 'N12')))
    expect(reminded).toHaveLength(0)
    const escalated = await conn.db
      .select({ id: t.task.id })
      .from(t.task)
      .where(and(eq(t.task.investorFileId, file.id), eq(t.task.kind, 'reminder_escalation')))
    expect(escalated).toHaveLength(0)
    // Nor does the back office's calendar of the request show any reminder.
    const staffRead = value(await getRequest(conn.db, (await middle()).rights, req.id))
    expect(staffRead.reminders).toBe(null)
    // Her read says it, so that the portal stops offering the drop zone.
    const read = value(await getRequest(conn.db, (await client()).rights, req.id))
    expect(read.sentByEmailAt instanceof Date).toBe(true)

    // The middle office files the piece as received by e-mail and answers for her account.
    const prepared = value(
      await prepareUpload(conn.db, await middle(), storage, {
        holderId: HOLDER,
        mimeType: 'application/pdf',
        sizeBytes: PDF.length,
      }),
    )
    await storage.write?.(prepared.key, PDF)
    const doc = value(
      await registerUpload(conn.db, await middle(), storage, {
        holderId: HOLDER,
        key: prepared.key,
        category: 'other',
        title: 'Pièce reçue par e-mail',
        mimeType: 'application/pdf',
        source: 'email',
      }),
    )
    value(
      await answerRequest(conn.db, await middle(), req.id, {
        body: 'Reçu par e-mail.',
        documentIds: [doc.id],
      }),
    )
    expect((await tasksOf(req.id)).every((x) => x.status === 'done')).toBe(true)
    // Answered, the request is no longer one to say it on.
    expect(refusal(await markSentByEmail(conn.db, await client(), req.id))).toMatchObject({
      error: 'wrong_status',
    })
  })

  it('is the holder’s alone: not a reader’s of her entity, not another holder’s', async () => {
    const [sc] = await conn.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(
        and(
          eq(t.investorFile.holderId, seedId('holder', 'montclar-sc')),
          eq(t.investorFile.isCurrent, 'yes'),
        ),
      )
    value(
      await requestFileInfo(conn.db, await compliance(), sc?.id as string, {
        subject: 'Statuts à jour',
        addresseeUserId: user('montclar-hugues'),
      }),
    )
    const req = await requestOf(sc?.id as string)
    // Nadège Fournel reads the entity's orders (a viewer's grant), not its file, and answers
    // nothing for it: told the file's request does not exist, refused an order's.
    const viewer = await as(user('montclar-nadege'), 'investor')
    expect(refusal(await markSentByEmail(conn.db, viewer, req.id))).toMatchObject({ status: 404 })
    // An entity's order she is given a reader's grant on, for the test.
    const [order] = await conn.db
      .select({ id: t.subscription.id, holderId: t.subscription.holderId })
      .from(t.subscription)
      .innerJoin(t.holder, eq(t.holder.id, t.subscription.holderId))
      .where(eq(t.holder.type, 'legal_entity'))
      .limit(1)
    await conn.db.insert(t.accessGrant).values({
      userId: user('montclar-nadege'),
      scope: 'holder',
      holderId: order?.holderId as string,
      role: 'viewer',
      grantedBy: user('montclar-hugues'),
      startsAt: new Date('2025-09-01T00:00:00Z'),
    })
    const [onOrder] = await conn.db
      .insert(t.request)
      .values({
        subscriptionId: order?.id as string,
        subject: 'Justificatif',
        addresseeUserId: user('montclar-hugues'),
        addresseeRole: 'investor',
        createdBy: MIDDLE,
      })
      .returning({ id: t.request.id })
    const reader = await as(user('montclar-nadege'), 'investor')
    expect(refusal(await markSentByEmail(conn.db, reader, onOrder?.id as string))).toMatchObject({
      status: 403,
    })
    expect(await tasksOf(onOrder?.id as string)).toHaveLength(0)
    // Another holder's investor is told it does not exist.
    expect(refusal(await markSentByEmail(conn.db, await client(), req.id))).toMatchObject({
      status: 404,
    })
    value(await markSentByEmail(conn.db, await as(user('montclar-hugues'), 'investor'), req.id))
    expect(await tasksOf(req.id)).toHaveLength(1)
  })

  it('stays with its request when the file is decided', async () => {
    const file = await fileInReview()
    value(await requestFileInfo(conn.db, await compliance(), file.id, { subject: 'Précision' }))
    const req = await requestOf(file.id)
    value(await markSentByEmail(conn.db, await client(), req.id))
    value(
      await rejectFile(conn.db, await compliance(), file.id, {
        reason: 'Pièces incohérentes',
        sharedReason: SHAREABLE_REASONS_DEFAULT[0]?.fr as string,
      }),
    )
    expect((await tasksOf(req.id)).map((x) => x.status)).toEqual(['open'])
  })

  it('is not hers on a request to her adviser', async () => {
    const file = await fileInReview()
    value(
      await requestFileInfo(conn.db, await compliance(), file.id, {
        subject: 'Précision',
        addressee: 'adviser',
      }),
    )
    const req = await requestOf(file.id)
    expect(refusal(await markSentByEmail(conn.db, await client(), req.id))).toMatchObject({
      error: 'forbidden',
    })
    expect(await tasksOf(req.id)).toHaveLength(0)
  })

  it('ends with the piece dropped on the item the request asked', async () => {
    const file = await fileInReview()
    value(
      await requestFileInfo(conn.db, await compliance(), file.id, {
        subject: 'Justificatif de domicile',
        requirementKind: 'proof_of_address',
      }),
    )
    const req = await requestOf(file.id)
    value(await markSentByEmail(conn.db, await client(), req.id))
    await drop(file.id, req.requirementId as string, middle(), 'email')
    expect((await requestOf(file.id)).status).toBe('answered')
    expect((await tasksOf(req.id))[0]?.status).toBe('done')
  })
})

describe('BO-24 on a file: the item and the due date (#969)', () => {
  it('dates a request by default from the reminder delay, and refuses a past day', async () => {
    const file = await fileInReview()
    value(await requestFileInfo(conn.db, await compliance(), file.id, { subject: 'Précision' }))
    const free = await requestOf(file.id)
    const expected = new Date(`${parisDay(new Date())}T00:00:00Z`)
    expected.setUTCDate(expected.getUTCDate() + REMINDER_DEFAULT.remind)
    expect(free.dueOn).toBe(expected.toISOString().slice(0, 10))
    expect(free.requirementId).toBe(null)
    // The date is the default's: the thread says « par défaut » (D3 v209 `BO-24-dossier-etats` 5).
    expect(free.dueByDefault).toBe(true)
    // BO-94's default due date, when set.
    await conn.db.insert(t.parameter).values({ key: REQUEST_DUE_PARAMETER, value: 10 })
    value(await requestFileInfo(conn.db, await compliance(), file.id, { subject: 'Précision' }))
    expected.setUTCDate(expected.getUTCDate() + 10 - REMINDER_DEFAULT.remind)
    expect((await requestOf(file.id)).dueOn).toBe(expected.toISOString().slice(0, 10))
    await conn.db.delete(t.parameter).where(eq(t.parameter.key, REQUEST_DUE_PARAMETER))

    expect(
      refusal(
        await requestFileInfo(conn.db, await compliance(), file.id, {
          subject: 'Précision',
          dueOn: '2020-01-01',
        }),
      ),
    ).toMatchObject({ error: 'invalid', fields: { dueOn: 'past' } })
    expect(
      refusal(
        await requestFileInfo(conn.db, await compliance(), file.id, {
          subject: 'Précision',
          dueOn: '31/12/2099',
        }),
      ),
    ).toMatchObject({ error: 'invalid', fields: { dueOn: 'invalid' } })
    // A day the calendar does not have is refused, not written.
    expect(
      refusal(
        await requestFileInfo(conn.db, await compliance(), file.id, {
          subject: 'Précision',
          dueOn: '2099-02-30',
        }),
      ),
    ).toMatchObject({ error: 'invalid', fields: { dueOn: 'invalid' } })
    // Today in Paris is accepted; yesterday is past.
    const today = parisDay(new Date())
    const yesterday = new Date(`${today}T00:00:00Z`)
    yesterday.setUTCDate(yesterday.getUTCDate() - 1)
    expect(
      refusal(
        await requestFileInfo(conn.db, await compliance(), file.id, {
          subject: 'Précision',
          dueOn: yesterday.toISOString().slice(0, 10),
        }),
      ),
    ).toMatchObject({ error: 'invalid', fields: { dueOn: 'past' } })
    value(
      await requestFileInfo(conn.db, await compliance(), file.id, {
        subject: 'Précision',
        dueOn: today,
      }),
    )
    expect((await requestOf(file.id)).dueOn).toBe(today)
    expect((await requestOf(file.id)).dueByDefault).toBe(false)
    // At most a year ahead (#972, D3 v209): 365 days on, not 366.
    const ahead = (n: number) => {
      const d = new Date(`${today}T00:00:00Z`)
      d.setUTCDate(d.getUTCDate() + n)
      return d.toISOString().slice(0, 10)
    }
    value(
      await requestFileInfo(conn.db, await compliance(), file.id, {
        subject: 'Précision',
        dueOn: ahead(365),
      }),
    )
    expect((await requestOf(file.id)).dueOn).toBe(ahead(365))
    expect(
      refusal(
        await requestFileInfo(conn.db, await compliance(), file.id, {
          subject: 'Précision',
          dueOn: ahead(366),
        }),
      ),
    ).toMatchObject({ error: 'invalid', fields: { dueOn: 'too_far' } })
  })

  it('opens the item asked, serves it to the holder, and the piece dropped answers it', async () => {
    const file = await fileInReview()
    expect(
      refusal(
        await requestFileInfo(conn.db, await compliance(), file.id, {
          subject: 'Pièce',
          requirementKind: 'not_a_piece',
        }),
      ),
    ).toMatchObject({ error: 'invalid', fields: { requirementKind: 'unknown' } })
    expect(
      refusal(
        await requestFileInfo(conn.db, await compliance(), file.id, {
          subject: 'Pièce',
          requirementKind: 'proof_of_address',
          requirementId: seedId('requirement', 'none'),
        }),
      ),
    ).toMatchObject({ error: 'invalid', fields: { requirementKind: 'not_both' } })

    value(
      await requestFileInfo(conn.db, await compliance(), file.id, {
        subject: 'Justificatif de domicile',
        requirementKind: 'proof_of_address',
      }),
    )
    const req = await requestOf(file.id)
    const [item] = await conn.db
      .select()
      .from(t.requirement)
      .where(eq(t.requirement.id, req.requirementId as string))
    expect(item).toMatchObject({
      investorFileId: file.id,
      kind: 'proof_of_address',
      status: 'requested',
      ruleCode: 'manual',
      addresseeUserId: CLIENT,
      addresseeRole: 'investor',
    })
    // A second request of the same kind to the same person asks the same item, still requested;
    // to the adviser, it opens the adviser's.
    value(
      await requestFileInfo(conn.db, await compliance(), file.id, {
        subject: 'Justificatif de domicile, encore',
        requirementKind: 'proof_of_address',
      }),
    )
    expect((await requestOf(file.id)).requirementId).toBe(item?.id)
    value(
      await requestFileInfo(conn.db, await compliance(), file.id, {
        subject: 'Justificatif de domicile du client',
        requirementKind: 'proof_of_address',
        addressee: 'adviser',
      }),
    )
    const toAdviser = await requestOf(file.id)
    const [adviserItem] = await conn.db
      .select()
      .from(t.requirement)
      .where(eq(t.requirement.id, toAdviser.requirementId as string))
    expect(adviserItem?.id === item?.id).toBe(false)
    // An item asked of the adviser is not named by a request to the holder.
    expect(
      refusal(
        await requestFileInfo(conn.db, await compliance(), file.id, {
          subject: 'Celui du conseiller',
          requirementId: adviserItem?.id as string,
        }),
      ),
    ).toMatchObject({ error: 'invalid', fields: { requirementId: 'other_addressee' } })
    expect(adviserItem).toMatchObject({
      status: 'requested',
      addresseeUserId: toAdviser.addresseeUserId,
      addresseeRole: 'adviser',
    })
    expect(toAdviser.addresseeRole).toBe('adviser')
    // By its id too.
    value(
      await requestFileInfo(conn.db, await compliance(), file.id, {
        subject: 'Le même',
        requirementId: item?.id as string,
      }),
    )

    const read = value(await getRequest(conn.db, (await client()).rights, req.id))
    expect(read.requirement).toEqual({
      id: item?.id,
      kind: 'proof_of_address',
      status: 'requested',
    })
    expect(read.dueOn !== null).toBe(true)

    // Her piece on the item answers every request that asked it; the adviser's stays open.
    await drop(file.id, item?.id as string)
    const open = await conn.db
      .select({ id: t.request.id })
      .from(t.request)
      .where(and(eq(t.request.investorFileId, file.id), eq(t.request.status, 'open')))
    expect(open.map((r) => r.id)).toEqual([toAdviser.id])
    // An item of this file no longer owed is unknown, and so is an item of another file still
    // owed.
    expect(
      refusal(
        await requestFileInfo(conn.db, await compliance(), file.id, {
          subject: 'Déjà reçu',
          requirementId: item?.id as string,
        }),
      ),
    ).toMatchObject({ error: 'invalid', fields: { requirementId: 'unknown_or_decided' } })
    const other = await fileInReview()
    expect(
      refusal(
        await requestFileInfo(conn.db, await compliance(), other.id, {
          subject: 'Pas le sien',
          requirementId: adviserItem?.id as string,
        }),
      ),
    ).toMatchObject({ error: 'invalid', fields: { requirementId: 'unknown_or_decided' } })
  })
})
