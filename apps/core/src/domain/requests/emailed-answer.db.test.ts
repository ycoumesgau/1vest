import { and, eq, inArray, isNotNull, max } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { prepareUpload } from '../documents/service'
import { memoryStorage } from '../documents/storage'
import {
  decideRequirement,
  REQUEST_DUE_PARAMETER,
  requestDueDefault,
  requestFileInfo,
  startReview,
} from '../files/service'
import { CHANGE_RULE, SELF_CERTIFICATION } from '../files/update'
import type { Outcome } from '../outcome'
import { listParameters } from '../parameters/service'
import { parisDay } from '../payments/calendar'
import { getRequest } from '../reads'
import { seed } from '../seed'
import { seedId } from '../seed/ids'
import { fillPersonFile, submitByHolder } from '../test-kit'
import { dueAtOf, TASK_DELAYS_DEFAULT, TASK_DELAYS_PARAMETER } from '../work/delays'
import { REMINDER_DEFAULT } from '../work/reminders'
import { writer } from '../write'
import { attachEmailedPiece, EMAIL_NOT_FOUND, markEmailNotFound } from './emailed'
import { ATTACH_EMAILED_TASK, markSentByEmail } from './service'

/**
 * #972 (D3 v209 `BO-21-email-etats`): the middle office answers a piece said sent by e-mail,
 * by attaching it as received by e-mail, or by saying it was not found.
 */
const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>

const user = (key: string) => seedId('user', key)
const CLIENT = user('client-1')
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

/** A request of the file, said sent by e-mail by the holder. */
async function emailed(fileId: string, ask: { requirementKind?: string } = {}) {
  value(
    await requestFileInfo(conn.db, await compliance(), fileId, { subject: 'Précision', ...ask }),
  )
  const rows = await conn.db.select().from(t.request).where(eq(t.request.investorFileId, fileId))
  const req = rows.at(-1) as typeof t.request.$inferSelect
  value(await markSentByEmail(conn.db, await client(), req.id))
  return req
}

const tasksOf = (requestId: string) =>
  conn.db
    .select()
    .from(t.task)
    .where(and(eq(t.task.requestId, requestId), eq(t.task.kind, ATTACH_EMAILED_TASK)))
const requestRow = async (id: string) =>
  (
    await conn.db.select().from(t.request).where(eq(t.request.id, id))
  )[0] as typeof t.request.$inferSelect

/** The bytes sent to a key `documents/uploads` gave the middle office for the holder. */
async function uploaded(holderId = HOLDER) {
  const prepared = value(
    await prepareUpload(conn.db, await middle(), storage, {
      holderId,
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
    }),
  )
  await storage.write?.(prepared.key, PDF)
  return prepared.key
}

describe('« Joindre une pièce reçue par e-mail »: the task (#972)', () => {
  it('is due as BO-94 sets its kind, 2 working days by default', async () => {
    expect(TASK_DELAYS_DEFAULT[ATTACH_EMAILED_TASK]).toEqual({
      role: 'middle_office',
      delay: 2,
      alert: 1,
    })
    const file = await fileInReview()
    const req = await emailed(file.id)
    const [task] = await tasksOf(req.id)
    expect(task?.dueAt?.getTime()).toBe(dueAtOf(task?.createdAt as Date, 2).getTime())
    // Set to 5 in BO-94, the next task is due 5 working days on.
    const [held] = await conn.db
      .select()
      .from(t.parameter)
      .where(eq(t.parameter.key, TASK_DELAYS_PARAMETER))
    const set = (v: unknown) =>
      conn.db
        .insert(t.parameter)
        .values({ key: TASK_DELAYS_PARAMETER, value: v })
        .onConflictDoUpdate({ target: t.parameter.key, set: { value: v } })
    await set({
      ...((held?.value as object | undefined) ?? {}),
      [ATTACH_EMAILED_TASK]: { role: 'middle_office', delay: 5, alert: 1 },
    })
    const next = await emailed(file.id)
    const [later] = await tasksOf(next.id)
    expect(later?.dueAt?.getTime()).toBe(dueAtOf(later?.createdAt as Date, 5).getTime())
    if (held) await set(held.value)
    else await conn.db.delete(t.parameter).where(eq(t.parameter.key, TASK_DELAYS_PARAMETER))
  })

  it('shows in BO-94’s table where the value was stored before the kind existed', async () => {
    const [held] = await conn.db
      .select()
      .from(t.parameter)
      .where(eq(t.parameter.key, TASK_DELAYS_PARAMETER))
    const stored = { ...((held?.value as Record<string, unknown> | undefined) ?? {}) }
    delete stored[ATTACH_EMAILED_TASK]
    await conn.db
      .insert(t.parameter)
      .values({ key: TASK_DELAYS_PARAMETER, value: stored })
      .onConflictDoUpdate({ target: t.parameter.key, set: { value: stored } })
    const listed = value(await listParameters(conn.db, await as(user('staff-admin'), 'backoffice')))
    const delays = listed.find((p) => p.key === TASK_DELAYS_PARAMETER)?.value as Record<
      string,
      unknown
    >
    expect(delays[ATTACH_EMAILED_TASK]).toEqual({ role: 'middle_office', delay: 2, alert: 1 })
    if (held)
      await conn.db
        .update(t.parameter)
        .set({ value: held.value })
        .where(eq(t.parameter.key, TASK_DELAYS_PARAMETER))
    else await conn.db.delete(t.parameter).where(eq(t.parameter.key, TASK_DELAYS_PARAMETER))
  })
})

describe('« Pièce introuvable » (#972)', () => {
  it('sets the request waiting again, ends the task, and lets her say it once more', async () => {
    const file = await fileInReview()
    const req = await emailed(file.id)
    // The holder's session, or an order not said sent by e-mail, cannot.
    expect(refusal(await markEmailNotFound(conn.db, await client(), req.id))).toMatchObject({
      status: 403,
    })
    const notices = async () =>
      conn.db
        .select({ id: t.notification.id })
        .from(t.notification)
        .where(and(eq(t.notification.subjectId, req.id), eq(t.notification.code, 'N2')))
    const before = (await notices()).length

    const after = value(await markEmailNotFound(conn.db, await middle(), req.id))
    expect(after.status).toBe('open')
    expect(after.sentByEmailAt).toBe(null)
    expect(after.emailNotFoundAt instanceof Date).toBe(true)
    expect(after.emailNotFoundBy).toBe(MIDDLE)
    expect((await tasksOf(req.id)).map((x) => x.status)).toEqual(['done'])
    const lines = await conn.db
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, req.id), eq(t.timelineEvent.action, EMAIL_NOT_FOUND)),
      )
    expect(lines).toHaveLength(1)
    // The usual notice: an item is awaited.
    expect((await notices()).length).toBe(before + 1)
    // Its reminders resume, at its due date.
    const staffRead = value(await getRequest(conn.db, (await middle()).rights, req.id))
    expect(staffRead.reminders === null).toBe(false)
    // Her read carries it, for the fixed sentence under the request.
    const read = value(await getRequest(conn.db, (await client()).rights, req.id))
    expect(read.emailNotFoundAt instanceof Date).toBe(true)
    // Said a second time: no longer said sent.
    expect(refusal(await markEmailNotFound(conn.db, await middle(), req.id))).toMatchObject({
      error: 'wrong_status',
      current: 'not_sent_by_email',
    })
    // She may say it was sent once more: a new task.
    value(await markSentByEmail(conn.db, await client(), req.id))
    expect((await tasksOf(req.id)).map((x) => x.status).sort()).toEqual(['done', 'open'])
    expect((await requestRow(req.id)).sentByEmailAt instanceof Date).toBe(true)
  })
})

describe('« Joindre la pièce reçue » (#972)', () => {
  it('files the piece on the item asked and answers for her account, in one step', async () => {
    const file = await fileInReview()
    const req = await emailed(file.id, { requirementKind: 'proof_of_address' })
    const key = await uploaded()
    // The holder's session cannot; nor a key of another holder.
    expect(
      refusal(
        await attachEmailedPiece(conn.db, await client(), storage, req.id, {
          key,
          mimeType: 'application/pdf',
          title: 'acte.pdf',
        }),
      ),
    ).toMatchObject({ status: 403 })
    const other = await uploaded(seedId('holder', 'client-ravier'))
    expect(
      refusal(
        await attachEmailedPiece(conn.db, await middle(), storage, req.id, {
          key: other,
          mimeType: 'application/pdf',
          title: 'acte.pdf',
        }),
      ),
    ).toMatchObject({ error: 'invalid', fields: { key: 'not_this_holders' } })

    const answered = value(
      await attachEmailedPiece(conn.db, await middle(), storage, req.id, {
        key,
        mimeType: 'application/pdf',
        title: 'justificatif.pdf',
        body: 'Bien reçu par e-mail.',
      }),
    )
    expect(answered.status).toBe('answered')
    const documentId = key.split('/').at(-1) as string
    const [doc] = await conn.db.select().from(t.document).where(eq(t.document.id, documentId))
    expect(doc).toMatchObject({
      source: 'email',
      holderId: HOLDER,
      investorFileId: file.id,
      category: 'proof_of_address',
      visibility: 'holder',
      uploadedBy: MIDDLE,
    })
    const [item] = await conn.db
      .select()
      .from(t.requirement)
      .where(eq(t.requirement.id, req.requirementId as string))
    expect(item).toMatchObject({ status: 'received', documentId })
    const [message] = await conn.db
      .select()
      .from(t.requestMessage)
      .where(eq(t.requestMessage.requestId, req.id))
    expect(message).toMatchObject({
      authorUserId: MIDDLE,
      onBehalfOfHolderId: HOLDER,
      body: 'Bien reçu par e-mail.',
      documentIds: [documentId],
    })
    expect((await tasksOf(req.id)).map((x) => x.status)).toEqual(['done'])
    // Compliance controls it, as a piece dropped.
    const received = await conn.db
      .select({ id: t.task.id })
      .from(t.task)
      .where(
        and(
          eq(t.task.investorFileId, file.id),
          eq(t.task.kind, 'requirement_received'),
          eq(t.task.role, 'compliance'),
          eq(t.task.status, 'open'),
        ),
      )
    expect(received.length > 0).toBe(true)
    // Answered, nothing more is attached to it.
    expect(
      refusal(
        await attachEmailedPiece(conn.db, await middle(), storage, req.id, {
          key: await uploaded(),
          mimeType: 'application/pdf',
          title: 'autre.pdf',
        }),
      ),
    ).toMatchObject({ error: 'wrong_status', current: 'answered' })
  })

  it('joins a free request’s piece to the answer alone, its message optional', async () => {
    const file = await fileInReview()
    const req = await emailed(file.id)
    const key = await uploaded()
    value(
      await attachEmailedPiece(conn.db, await middle(), storage, req.id, {
        key,
        mimeType: 'application/pdf',
        title: 'piece.pdf',
      }),
    )
    const documentId = key.split('/').at(-1) as string
    const [doc] = await conn.db.select().from(t.document).where(eq(t.document.id, documentId))
    expect(doc).toMatchObject({ category: 'other', source: 'email' })
    const [message] = await conn.db
      .select()
      .from(t.requestMessage)
      .where(eq(t.requestMessage.requestId, req.id))
    expect(message).toMatchObject({ body: '', documentIds: [documentId] })
  })

  it('is refused on a request not said sent by e-mail', async () => {
    const file = await fileInReview()
    value(await requestFileInfo(conn.db, await compliance(), file.id, { subject: 'Précision' }))
    const rows = await conn.db.select().from(t.request).where(eq(t.request.investorFileId, file.id))
    const req = rows.at(-1) as typeof t.request.$inferSelect
    expect(
      refusal(
        await attachEmailedPiece(conn.db, await middle(), storage, req.id, {
          key: await uploaded(),
          mimeType: 'application/pdf',
          title: 'piece.pdf',
        }),
      ),
    ).toMatchObject({ error: 'wrong_status', current: 'not_sent_by_email' })
    expect(refusal(await markEmailNotFound(conn.db, await middle(), req.id))).toMatchObject({
      error: 'wrong_status',
      current: 'not_sent_by_email',
    })
  })
})

describe('who and what « Joindre » and « Pièce introuvable » take (#972)', () => {
  it('refuses the back office but the middle office', async () => {
    const file = await fileInReview()
    const req = await emailed(file.id)
    // Compliance reads the request, but only the middle office answers it (`request.answer`).
    expect(refusal(await markEmailNotFound(conn.db, await compliance(), req.id))).toMatchObject({
      status: 403,
    })
    expect(
      refusal(
        await attachEmailedPiece(conn.db, await compliance(), storage, req.id, {
          key: await uploaded(),
          mimeType: 'application/pdf',
          title: 'piece.pdf',
        }),
      ),
    ).toMatchObject({ status: 403 })
    expect((await requestRow(req.id)).sentByEmailAt instanceof Date).toBe(true)
  })

  it('bounds the title and the message, and files a key once', async () => {
    const file = await fileInReview()
    const req = await emailed(file.id)
    const key = await uploaded()
    const attach = async (id: string, input: { title: string; body?: string }) =>
      refusal(
        await attachEmailedPiece(conn.db, await middle(), storage, id, {
          key,
          mimeType: 'application/pdf',
          ...input,
        }),
      )
    expect(await attach(req.id, { title: '  ' })).toMatchObject({ fields: { title: 'required' } })
    expect(await attach(req.id, { title: 'a'.repeat(201) })).toMatchObject({
      fields: { title: 'too_long' },
    })
    expect(await attach(req.id, { title: 'piece.pdf', body: 'a'.repeat(4001) })).toMatchObject({
      fields: { body: 'too_long' },
    })
    expect(await attach(req.id, { title: 'piece.pdf' })).toBe('ok')
    // The same key on another request of hers: already filed.
    const next = await emailed(file.id)
    expect(await attach(next.id, { title: 'piece.pdf' })).toMatchObject({
      error: 'wrong_status',
      current: 'registered',
    })
  })

  it('never fills a declared change’s self-certification with a file (INV-106)', async () => {
    const file = await fileInReview()
    const [item] = await conn.db
      .insert(t.requirement)
      .values({
        investorFileId: file.id,
        kind: SELF_CERTIFICATION,
        ruleCode: CHANGE_RULE,
        addresseeUserId: CLIENT,
        addresseeRole: 'investor',
        status: 'requested',
      })
      .returning()
    value(
      await requestFileInfo(conn.db, await compliance(), file.id, {
        subject: 'Auto-certification',
        requirementId: item?.id as string,
      }),
    )
    const rows = await conn.db.select().from(t.request).where(eq(t.request.investorFileId, file.id))
    const req = rows.at(-1) as typeof t.request.$inferSelect
    expect(req.requirementId).toBe(item?.id)
    value(await markSentByEmail(conn.db, await client(), req.id))
    const key = await uploaded()
    const answered = value(
      await attachEmailedPiece(conn.db, await middle(), storage, req.id, {
        key,
        mimeType: 'application/pdf',
        title: 'autocertification.pdf',
      }),
    )
    expect(answered.status).toBe('answered')
    // The item still waits for her certifying the tax block; the piece goes beside the answer.
    const [after] = await conn.db
      .select()
      .from(t.requirement)
      .where(eq(t.requirement.id, item?.id as string))
    expect(after).toMatchObject({ status: 'requested', documentId: null })
    const documentId = key.split('/').at(-1) as string
    const [doc] = await conn.db.select().from(t.document).where(eq(t.document.id, documentId))
    expect(doc?.category).toBe('other')
  })

  it('never replaces a decided item in place: the piece goes beside the answer (6.3)', async () => {
    const file = await fileInReview()
    const req = await emailed(file.id, { requirementKind: 'proof_of_address' })
    await conn.db
      .update(t.requirement)
      .set({ status: 'accepted' })
      .where(eq(t.requirement.id, req.requirementId as string))
    const key = await uploaded()
    value(
      await attachEmailedPiece(conn.db, await middle(), storage, req.id, {
        key,
        mimeType: 'application/pdf',
        title: 'justificatif.pdf',
      }),
    )
    const [item] = await conn.db
      .select()
      .from(t.requirement)
      .where(eq(t.requirement.id, req.requirementId as string))
    expect(item).toMatchObject({ status: 'accepted', documentId: null })
    const [doc] = await conn.db
      .select()
      .from(t.document)
      .where(eq(t.document.id, key.split('/').at(-1) as string))
    expect(doc?.category).toBe('other')
  })

  it('on an order: a personal piece, the client told, no control of a file', async () => {
    const [order] = await conn.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(eq(t.subscription.holderId, HOLDER))
      .limit(1)
    const [onOrder] = await conn.db
      .insert(t.request)
      .values({
        subscriptionId: order?.id as string,
        subject: 'Justificatif de l’origine des fonds',
        addresseeUserId: CLIENT,
        addresseeRole: 'investor',
        createdBy: MIDDLE,
      })
      .returning()
    const req = onOrder as typeof t.request.$inferSelect
    value(await markSentByEmail(conn.db, await client(), req.id))
    expect((await tasksOf(req.id))[0]).toMatchObject({
      role: 'middle_office',
      subscriptionId: order?.id,
      investorFileId: null,
    })
    const key = await uploaded()
    const documentId = key.split('/').at(-1) as string
    value(
      await attachEmailedPiece(conn.db, await middle(), storage, req.id, {
        key,
        mimeType: 'application/pdf',
        title: 'acte-vente.pdf',
      }),
    )
    const [doc] = await conn.db.select().from(t.document).where(eq(t.document.id, documentId))
    expect(doc).toMatchObject({ class: 'personal', subscriptionId: order?.id, source: 'email' })
    // N10: a new document is available, to her.
    const n10 = await conn.db
      .select({ userId: t.notification.recipientUserId })
      .from(t.notification)
      .where(and(eq(t.notification.subjectId, documentId), eq(t.notification.code, 'N10')))
    expect(n10.map((n) => n.userId).includes(CLIENT)).toBe(true)
    expect((await tasksOf(req.id)).map((x) => x.status)).toEqual(['done'])
    expect((await requestRow(req.id)).status).toBe('answered')
  })

  it('writes the history’s « Pièce reçue par e-mail, jointe » line', async () => {
    const file = await fileInReview()
    const req = await emailed(file.id)
    const key = await uploaded()
    value(
      await attachEmailedPiece(conn.db, await middle(), storage, req.id, {
        key,
        mimeType: 'application/pdf',
        title: 'piece.pdf',
      }),
    )
    const [line] = await conn.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, key.split('/').at(-1) as string),
          eq(t.timelineEvent.action, 'document.added'),
        ),
      )
    expect(line?.after).toMatchObject({ cause: 'email', requestId: req.id })
    expect(line?.source).toBe('email')
  })
})

describe('BO-24 on a file: what an empty due date gives (#972)', () => {
  it('serves the back office BO-94’s delay in force and the day it gives', async () => {
    const day = (n: number) => {
      const d = new Date(`${parisDay(new Date())}T00:00:00Z`)
      d.setUTCDate(d.getUTCDate() + n)
      return d.toISOString().slice(0, 10)
    }
    expect(value(await requestDueDefault(conn.db, await compliance()))).toEqual({
      days: REMINDER_DEFAULT.remind,
      dueOn: day(REMINDER_DEFAULT.remind),
    })
    await conn.db.insert(t.parameter).values({ key: REQUEST_DUE_PARAMETER, value: 10 })
    expect(value(await requestDueDefault(conn.db, await middle()))).toEqual({
      days: 10,
      dueOn: day(10),
    })
    await conn.db.delete(t.parameter).where(eq(t.parameter.key, REQUEST_DUE_PARAMETER))
    // Not the holder's, nor the adviser's.
    expect(refusal(await requestDueDefault(conn.db, await client()))).toMatchObject({
      status: 404,
    })
  })
})
