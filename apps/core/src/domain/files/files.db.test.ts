import { and, desc, eq, inArray, isNotNull, isNull, max } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { deleteDocument, downloadUrl, prepareUpload, registerUpload } from '../documents/service'
import { memoryStorage } from '../documents/storage'
import type { Outcome } from '../outcome'
import { getFile, listDocuments, listTasks, timeline } from '../reads'
import { answerRequest } from '../requests/service'
import { seed } from '../seed'
import { seedId } from '../seed/ids'
import { fillPersonFile, submitByHolder } from '../test-kit'
import { assignTask, takeTask } from '../work/tasks'
import { notify, writer } from '../write'
import { confirmBlock, saveBlock } from './blocks'
import { BANDS_PARAMETER, FILE_DEFAULTS, PROOF_MONTHS_PARAMETER } from './parameters'
import { SHAREABLE_REASONS_DEFAULT, SHAREABLE_REASONS_PARAMETER } from './refusal-texts'
import type { ScreeningProvider } from './screening'
import {
  approveFile,
  decideHit,
  decideRequirement,
  rejectFile,
  requestFileInfo,
  startReview,
  submitFile,
} from './service'

const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>

const user = (key: string) => seedId('user', key)
const CLIENT = user('client-1')
const ADVISER = user('adviser')
const MIDDLE = user('staff-middle-office')
const COMPLIANCE = user('staff-compliance')
const COMPLIANCE_2 = user('staff-compliance-second')
const HOLDER = seedId('holder', 'client-1')
const OTHER_HOLDER = seedId('holder', 'lp3-entity')

const as = async (userId: string, audience: Audience) =>
  writer(await loadRights(conn.db, { sessionId: 'test', userId, audience }))
const client = () => as(CLIENT, 'investor')
const compliance = () => as(COMPLIANCE, 'backoffice')
const value = <T>(outcome: Outcome<T>): T => {
  if (!outcome.ok) throw new Error(`refused: ${JSON.stringify(outcome)}`)
  return outcome.value
}
const refusal = <T>(outcome: Outcome<T>) => (outcome.ok ? 'ok' : outcome)

const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')
const HIT: ScreeningProvider = {
  name: 'test',
  match: async () => [
    { providerEntityId: 'Q-test', name: 'Homonyme', scoreBp: 8100, topics: ['role.pep'] },
  ],
}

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

/**
 * A new draft version of client 1's file, which becomes the current one, with its six blocks
 * whole (`fillPersonFile`) unless `empty`.
 */
async function newFile(vigilance: 'standard' | 'enhanced' = 'standard', empty = false) {
  const [{ version } = { version: 0 }] = await conn.db
    .select({ version: max(t.investorFile.version) })
    .from(t.investorFile)
    .where(eq(t.investorFile.holderId, HOLDER))
  await conn.db
    .update(t.investorFile)
    .set({ isCurrent: null })
    .where(eq(t.investorFile.holderId, HOLDER))
  const [file] = await conn.db
    .insert(t.investorFile)
    .values({
      holderId: HOLDER,
      version: (version ?? 0) + 1,
      isCurrent: 'yes',
      vigilanceLevel: vigilance,
    })
    .returning()
  const made = file as typeof t.investorFile.$inferSelect
  if (!empty) await fillPersonFile(conn.db, made)
  return made
}

/**
 * The items the rules generated at submission, waived: each test decides only its own. Those
 * the file's blocks answer arrive received (« Pièce d'abord »).
 */
async function waiveGenerated(fileId: string) {
  const generated = await conn.db
    .select({ id: t.requirement.id })
    .from(t.requirement)
    .where(
      and(
        eq(t.requirement.investorFileId, fileId),
        inArray(t.requirement.status, ['requested', 'received']),
        isNotNull(t.requirement.ruleCode),
      ),
    )
  for (const r of generated) {
    value(await decideRequirement(conn.db, await compliance(), r.id, 'waive', 'Reçu hors ligne'))
  }
}

const notices = (userId: string, code: string) =>
  conn.db
    .select({ id: t.notification.id })
    .from(t.notification)
    .where(and(eq(t.notification.recipientUserId, userId), eq(t.notification.code, code)))
const targets = async (userId: string, code: string) =>
  (
    await conn.db
      .select({ target: t.notification.target })
      .from(t.notification)
      .where(and(eq(t.notification.recipientUserId, userId), eq(t.notification.code, code)))
  ).map((n) => n.target)
const openTasks = (fileId: string, kind: string) =>
  conn.db
    .select({ id: t.task.id })
    .from(t.task)
    .where(and(eq(t.task.investorFileId, fileId), eq(t.task.kind, kind), eq(t.task.status, 'open')))

describe('the investor file', () => {
  it('goes from draft to approved, with a request answered on the way', async () => {
    const file = await newFile()
    expect(value(await submitByHolder(conn.db, await client(), file.id)).status).toBe('submitted')
    const runs = await conn.db
      .select()
      .from(t.screeningRun)
      .where(eq(t.screeningRun.investorFileId, file.id))
    expect(runs.map((r) => r.trigger)).toEqual(['file_submitted'])
    expect(await openTasks(file.id, 'review_file')).toHaveLength(1)
    // Submitting twice is a wrong status, not a second run.
    expect(refusal(await submitByHolder(conn.db, await client(), file.id))).toMatchObject({
      error: 'wrong_status',
    })

    // The adviser fills but never decides.
    expect(
      refusal(await startReview(conn.db, await as(ADVISER, 'partner'), file.id)),
    ).toMatchObject({ error: 'forbidden' })
    value(await startReview(conn.db, await compliance(), file.id))
    await waiveGenerated(file.id)
    const asked = value(
      await requestFileInfo(conn.db, await compliance(), file.id, {
        subject: 'Justificatif de domicile',
      }),
    )
    expect(asked.status).toBe('info_requested')
    expect(await notices(CLIENT, 'N2')).toHaveLength(1)
    const [request] = await conn.db
      .select()
      .from(t.request)
      .where(eq(t.request.investorFileId, file.id))
    expect(request?.addresseeUserId).toBe(CLIENT)

    value(
      await answerRequest(conn.db, await client(), request?.id as string, { body: 'Ci-joint.' }),
    )
    const [back] = await conn.db.select().from(t.investorFile).where(eq(t.investorFile.id, file.id))
    expect(back?.status).toBe('in_review')
    expect((await notices(COMPLIANCE, 'OWNER')).length > 0).toBe(true)
    // A request answers once.
    expect(
      refusal(
        await answerRequest(conn.db, await client(), request?.id as string, { body: 'Encore.' }),
      ),
    ).toMatchObject({ error: 'wrong_status' })

    const approved = value(await approveFile(conn.db, await compliance(), file.id))
    expect(approved.status).toBe('approved')
    expect(approved.approvedBy).toBe(COMPLIANCE)
    expect(approved.nextReviewAt).toBe(
      `${new Date().getUTCFullYear() + 3}${new Date().toISOString().slice(4, 10)}`,
    )
    expect(await openTasks(file.id, 'review_file')).toHaveLength(0)
    expect((await notices(CLIENT, 'N4')).length).toBe(1)
    expect((await notices(ADVISER, 'N4')).length).toBe(1)
    // Each opens the file where its reader has it (#920): the partner portal has no `/file`.
    const clientFile = `/clients/${file.holderId}/dossier`
    expect(await targets(CLIENT, 'N4')).toEqual([`/file?holder=${file.holderId}`])
    expect(await targets(ADVISER, 'N4')).toEqual([clientFile])
    value(
      await requestFileInfo(conn.db, await compliance(), file.id, {
        subject: 'Précision',
        addressee: 'adviser',
      }),
    )
    expect(await targets(CLIENT, 'N2')).toEqual([`/file?holder=${file.holderId}`])
    expect(await targets(ADVISER, 'N2')).toEqual([clientFile])
  })

  it('holds a hit until compliance decides it, then needs a second look', async () => {
    const file = await newFile('standard')
    value(await submitByHolder(conn.db, await client(), file.id, HIT))
    expect(await openTasks(file.id, 'screening_hit')).toHaveLength(1)
    value(await startReview(conn.db, await compliance(), file.id))
    await waiveGenerated(file.id)
    expect(refusal(await approveFile(conn.db, await compliance(), file.id))).toMatchObject({
      error: 'invalid',
      fields: { screening: 'hits_pending' },
    })

    const [hit] = await conn.db
      .select({ id: t.screeningHit.id })
      .from(t.screeningHit)
      .innerJoin(t.screeningRun, eq(t.screeningRun.id, t.screeningHit.runId))
      .where(eq(t.screeningRun.investorFileId, file.id))
    const hitId = hit?.id as string
    expect(
      refusal(await decideHit(conn.db, await compliance(), hitId, 'confirmed', ' ')),
    ).toMatchObject({
      error: 'invalid',
    })
    expect(
      refusal(
        await decideHit(conn.db, await as(MIDDLE, 'backoffice'), hitId, 'cleared', 'Homonyme'),
      ),
    ).toMatchObject({ error: 'forbidden' })
    value(
      await decideHit(conn.db, await compliance(), hitId, 'confirmed', 'Mandat public confirmé'),
    )
    expect(await openTasks(file.id, 'screening_hit')).toHaveLength(0)
    expect(
      refusal(await decideHit(conn.db, await compliance(), hitId, 'cleared', 'Encore')),
    ).toMatchObject({ error: 'wrong_status' })

    // Confirmed: enhanced vigilance, so the first approval waits for another compliance user.
    const first = value(await approveFile(conn.db, await compliance(), file.id))
    expect(first.vigilanceLevel).toBe('enhanced')
    expect(first.status).toBe('in_review')
    expect(await openTasks(file.id, 'second_look')).toHaveLength(1)
    expect(refusal(await approveFile(conn.db, await compliance(), file.id))).toMatchObject({
      error: 'forbidden',
    })
    // The second look is not for who decided first: its line says so, and it is neither taken by
    // them nor given to them (#897, D3 v205 `BO-41-regard-etats` 2).
    const [look] = await openTasks(file.id, 'second_look')
    const listed = value(await listTasks(conn.db, (await compliance()).rights)).find(
      (task) => task.id === look?.id,
    )
    expect(listed?.notFor).toBe(COMPLIANCE)
    expect(refusal(await takeTask(conn.db, await compliance(), look?.id as string))).toMatchObject({
      status: 400,
      fields: { userId: 'decided_first' },
    })
    expect(
      refusal(
        await assignTask(conn.db, await as(COMPLIANCE_2, 'backoffice'), look?.id as string, {
          userId: COMPLIANCE,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { userId: 'decided_first' } })
    value(await takeTask(conn.db, await as(COMPLIANCE_2, 'backoffice'), look?.id as string))
    const second = value(await approveFile(conn.db, await as(COMPLIANCE_2, 'backoffice'), file.id))
    expect(second.status).toBe('approved')
    expect(second.secondLookBy).toBe(COMPLIANCE_2)
    expect(second.nextReviewAt?.slice(0, 4)).toBe(String(new Date().getUTCFullYear() + 1))
  })

  it('is rejected with a shared reason and an internal one', async () => {
    const file = await newFile()
    value(await submitByHolder(conn.db, await client(), file.id))
    value(await startReview(conn.db, await compliance(), file.id))
    await waiveGenerated(file.id)
    expect(
      refusal(
        await rejectFile(conn.db, await compliance(), file.id, {
          reason: 'Interne',
          sharedReason: '',
        }),
      ),
    ).toMatchObject({ error: 'invalid', fields: { sharedReason: 'required' } })
    // Never free text: a reason BO-94 lists, in either language (D3 v191).
    expect(
      refusal(
        await rejectFile(conn.db, await compliance(), file.id, {
          reason: 'Interne',
          sharedReason: 'Pièces insuffisantes',
        }),
      ),
    ).toMatchObject({ error: 'invalid', fields: { sharedReason: 'not_listed' } })
    const shared = SHAREABLE_REASONS_DEFAULT[0]?.en as string
    const rejected = value(
      await rejectFile(conn.db, await compliance(), file.id, {
        reason: 'Origine des fonds non établie',
        sharedReason: shared,
      }),
    )
    expect(rejected.status).toBe('rejected')
    const [row] = await conn.db
      .select({ reason: t.timelineEvent.reason })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, file.id), eq(t.timelineEvent.action, 'file.rejected')),
      )
    // The timeline carries the shared reason; the internal one stays on the file.
    expect(row?.reason).toBe(shared)
    // The read says when it was refused (« décision de 1vest du … », D1 suite v11, #938).
    const [line] = await conn.db
      .select({ at: t.timelineEvent.occurredAt })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, file.id), eq(t.timelineEvent.action, 'file.rejected')),
      )
    // The holder reads it on INV-101, the adviser on their client's file, staff on BO-41.
    for (const [userId, audience] of [
      [CLIENT, 'investor'],
      [ADVISER, 'partner'],
      [COMPLIANCE, 'backoffice'],
    ] as const) {
      const read = value(
        await getFile(
          conn.db,
          await loadRights(conn.db, { sessionId: 't', userId, audience }),
          file.id,
        ),
      )
      expect(read.rejectedAt).toBe(line?.at.toISOString())
      expect(read.submittedAt).toBe(null)
    }
  })

  it('waits for a shared reason while BO-94 lists none (PRD principle 6)', async () => {
    const file = await newFile()
    value(await submitByHolder(conn.db, await client(), file.id))
    value(await startReview(conn.db, await compliance(), file.id))
    await waiveGenerated(file.id)
    const listed = (v: unknown) =>
      conn.db
        .update(t.parameter)
        .set({ value: v })
        .where(eq(t.parameter.key, SHAREABLE_REASONS_PARAMETER))
    await listed([])
    try {
      const reject = async (sharedReason: string) =>
        rejectFile(conn.db, await compliance(), file.id, {
          reason: 'Relation non souhaitée',
          sharedReason,
        })
      expect(refusal(await reject(' '))).toMatchObject({ fields: { sharedReason: 'required' } })
      const once = SHAREABLE_REASONS_DEFAULT[0]?.fr as string
      expect(refusal(await reject(once))).toMatchObject({ fields: { sharedReason: 'not_listed' } })
    } finally {
      await listed(SHAREABLE_REASONS_DEFAULT)
    }
  })
})

describe('a file notice names its holder (#920, INV-A3b)', () => {
  it('adds ?holder= to /file and /file/update, from a file or a requirement, and nothing else', async () => {
    const file = await newFile()
    const [item] = await conn.db
      .insert(t.requirement)
      .values({ investorFileId: file.id, kind: 'proof_of_address' })
      .returning({ id: t.requirement.id })
    const w = await compliance()
    const to = COMPLIANCE_2
    await conn.db.transaction(async (tx) => {
      await notify(tx, w, [to], {
        code: 'N12',
        subjectType: 'investor_file',
        subjectId: file.id,
        target: '/file/update',
      })
      await notify(tx, w, [to], {
        code: 'N3',
        subjectType: 'requirement',
        subjectId: item?.id ?? '',
        target: '/file',
      })
      // Another target, or a subject with no file, is kept as written.
      await notify(tx, w, [to], {
        code: 'N14',
        subjectType: 'subscription',
        subjectId: file.id,
        target: '/file',
      })
    })
    const held = `?holder=${file.holderId}`
    expect((await targets(to, 'N12')).includes(`/file/update${held}`)).toBe(true)
    expect((await targets(to, 'N3')).includes(`/file${held}`)).toBe(true)
    expect((await targets(to, 'N14')).includes('/file')).toBe(true)
  })
})

describe('requirements and documents', () => {
  const storage = memoryStorage()

  async function upload(
    w: Awaited<ReturnType<typeof client>>,
    input: { investorFileId?: string; requirementId?: string; bytes?: Buffer; holderId?: string },
  ) {
    const holderId = input.holderId ?? HOLDER
    const prepared = value(
      await prepareUpload(conn.db, w, storage, {
        holderId,
        investorFileId: input.investorFileId,
        mimeType: 'application/pdf',
        sizeBytes: (input.bytes ?? PDF).length,
      }),
    )
    await storage.write?.(prepared.key, input.bytes ?? PDF)
    return { prepared, holderId }
  }

  it('answers a requirement with an upload, then compliance decides it', async () => {
    const file = await newFile()
    const [req] = await conn.db
      .insert(t.requirement)
      .values({ investorFileId: file.id, kind: 'proof_of_address', addresseeUserId: CLIENT })
      .returning()
    const requirementId = req?.id as string
    value(await submitByHolder(conn.db, await client(), file.id))
    value(await startReview(conn.db, await compliance(), file.id))
    await waiveGenerated(file.id)
    expect(refusal(await approveFile(conn.db, await compliance(), file.id))).toMatchObject({
      fields: { requirements: 'open' },
    })
    // Accepting needs a document received first.
    expect(
      refusal(await decideRequirement(conn.db, await compliance(), requirementId, 'accept')),
    ).toMatchObject({ error: 'wrong_status' })

    const w = await client()
    const { prepared } = await upload(w, { investorFileId: file.id })
    expect(prepared.key.startsWith(`holders/${HOLDER}/`)).toBe(true)
    const doc = value(
      await registerUpload(conn.db, w, storage, {
        holderId: HOLDER,
        investorFileId: file.id,
        requirementId,
        key: prepared.key,
        category: 'proof_of_address',
        title: 'Justificatif de domicile',
        mimeType: 'application/pdf',
      }),
    )
    expect(doc.class).toBe('kyc')
    expect(doc.sizeBytes).toBe(PDF.length)
    expect(await openTasks(file.id, 'requirement_received')).toHaveLength(1)
    // A KYC document is never announced by N10.
    expect(await notices(CLIENT, 'N10')).toHaveLength(0)

    expect(
      refusal(await decideRequirement(conn.db, await compliance(), requirementId, 'reject')),
    ).toMatchObject({ fields: { reason: 'required' } })
    // A reason outside the panel's codes is refused, never read as « Autre » (#322).
    expect(
      refusal(
        await decideRequirement(conn.db, await compliance(), requirementId, 'reject', 'Illisible'),
      ),
    ).toMatchObject({ fields: { reason: 'unknown' } })
    value(
      await decideRequirement(conn.db, await compliance(), requirementId, 'reject', 'other', {
        message: 'Illisible',
      }),
    )
    expect(await notices(CLIENT, 'N3')).toHaveLength(1)
    const [other] = await conn.db
      .select()
      .from(t.requirement)
      .where(eq(t.requirement.id, requirementId))
    expect([other?.rejectionCode, other?.rejectionReason]).toEqual(['other', 'Illisible'])

    const again = await upload(w, { investorFileId: file.id })
    value(
      await registerUpload(conn.db, w, storage, {
        holderId: HOLDER,
        investorFileId: file.id,
        requirementId,
        key: again.prepared.key,
        category: 'proof_of_address',
        title: 'Justificatif de domicile',
        mimeType: 'application/pdf',
      }),
    )
    expect(
      value(await decideRequirement(conn.db, await compliance(), requirementId, 'accept')).status,
    ).toBe('accepted')
    expect(value(await approveFile(conn.db, await compliance(), file.id)).status).toBe('approved')
  })

  it('refuses a piece for one of eight reasons, and asks it again of whoever provided it', async () => {
    const file = await newFile()
    const [req] = await conn.db
      .insert(t.requirement)
      .values({ investorFileId: file.id, kind: 'proof_of_address', addresseeUserId: CLIENT })
      .returning()
    const requirementId = req?.id as string
    value(await submitByHolder(conn.db, await client(), file.id))
    value(await startReview(conn.db, await compliance(), file.id))
    await waiveGenerated(file.id)
    // A request of compliance is open: the file waits on it, and on the refusal's below.
    value(await requestFileInfo(conn.db, await compliance(), file.id, { subject: 'Précision' }))
    const drop = async (w: Awaited<ReturnType<typeof client>>) => {
      const { prepared } = await upload(w, { investorFileId: file.id })
      return value(
        await registerUpload(conn.db, w, storage, {
          holderId: HOLDER,
          investorFileId: file.id,
          requirementId,
          key: prepared.key,
          category: 'proof_of_address',
          title: 'Justificatif de domicile',
          mimeType: 'application/pdf',
        }),
      )
    }
    await drop(await client())
    const itemOf = async (userId: string, audience: Audience) =>
      value(
        await getFile(
          conn.db,
          await loadRights(conn.db, { sessionId: 't', userId, audience }),
          file.id,
        ),
      ).requirements.find((r) => r.id === requirementId)
    // The back office reads to whom a refusal goes, for the panel's wording; the holder does not.
    expect((await itemOf(COMPLIANCE, 'backoffice'))?.refusalTo).toBe('investor')
    expect(Object.hasOwn((await itemOf(CLIENT, 'investor')) ?? {}, 'refusalTo')).toBe(false)

    // « Autre » needs its message; the seven others may leave it to the screens.
    expect(
      refusal(
        await decideRequirement(conn.db, await compliance(), requirementId, 'reject', 'other'),
      ),
    ).toMatchObject({ status: 400, fields: { message: 'required' } })
    expect(
      refusal(
        await decideRequirement(conn.db, await compliance(), requirementId, 'reject', 'too_old', {
          message: 'x'.repeat(2001),
          comment: 'y'.repeat(2001),
        }),
      ),
    ).toMatchObject({ status: 400, fields: { message: 'too_long', comment: 'too_long' } })
    const message = 'Ce document est trop ancien. Merci d’en déposer un plus récent.'
    const refused = value(
      await decideRequirement(conn.db, await compliance(), requirementId, 'reject', 'too_old', {
        message,
        comment: 'Facture de 2020',
      }),
    )
    expect(refused).toMatchObject({
      status: 'rejected',
      rejectionCode: 'too_old',
      rejectionReason: message,
      rejectionComment: 'Facture de 2020',
    })
    const lines = async (subjectId: string, action: string) =>
      conn.db
        .select()
        .from(t.timelineEvent)
        .where(and(eq(t.timelineEvent.subjectId, subjectId), eq(t.timelineEvent.action, action)))
    // The comment is kept on a line of the back office's, never on the holder's.
    const [noted] = await lines(requirementId, 'requirement.rejection_noted')
    expect(noted).toMatchObject({ visibleToClient: 'no', after: { comment: 'Facture de 2020' } })
    const [shown] = await lines(requirementId, 'requirement.rejected')
    expect(JSON.stringify(shown).includes('Facture de 2020')).toBe(false)

    const requests = () =>
      conn.db.select().from(t.request).where(eq(t.request.requirementId, requirementId))
    const [opened] = await requests()
    expect(opened).toMatchObject({
      investorFileId: file.id,
      templateKey: 'requirement.rejected',
      subject: 'proof_of_address',
      addresseeUserId: CLIENT,
      addresseeRole: 'investor',
      status: 'open',
    })
    const bodies = async (requestId: string) =>
      (
        await conn.db
          .select({ body: t.requestMessage.body })
          .from(t.requestMessage)
          .where(eq(t.requestMessage.requestId, requestId))
          .orderBy(t.requestMessage.createdAt)
      ).map((m) => m.body)
    expect(await bodies(opened?.id as string)).toEqual([message])
    // The internal comment never reaches the holder; the request does.
    const mine = value(
      await getFile(
        conn.db,
        await loadRights(conn.db, { sessionId: 't', userId: CLIENT, audience: 'investor' }),
        file.id,
      ),
    )
    const item = mine.requirements.find((r) => r.id === requirementId)
    expect([item?.rejectionCode, item?.rejectionComment]).toEqual(['too_old', null])
    expect(mine.requests.some((r) => r.id === opened?.id)).toBe(true)
    expect((await itemOf(COMPLIANCE, 'backoffice'))?.rejectionComment).toBe('Facture de 2020')

    // Refused again before a new piece, with the screens' own text: the same request, one line.
    value(
      await decideRequirement(conn.db, await compliance(), requirementId, 'reject', 'incomplete'),
    )
    expect(await requests()).toHaveLength(1)
    expect(await lines(opened?.id as string, 'request.opened')).toHaveLength(1)
    expect(await bodies(opened?.id as string)).toEqual([message])

    // The client answers compliance, then drops a new piece: it answers the refusal's request,
    // and the file is back in review.
    const [asked] = await conn.db
      .select()
      .from(t.request)
      .where(and(eq(t.request.investorFileId, file.id), eq(t.request.subject, 'Précision')))
    value(await answerRequest(conn.db, await client(), asked?.id as string, { body: 'Voici.' }))
    const fileStatus = async () =>
      (
        await conn.db
          .select({ s: t.investorFile.status })
          .from(t.investorFile)
          .where(eq(t.investorFile.id, file.id))
      )[0]?.s
    expect(await fileStatus()).toBe('info_requested')
    const again = await drop(await client())
    const [answered] = await requests()
    expect(answered?.status).toBe('answered')
    expect((await lines(opened?.id as string, 'request.answered'))[0]?.after).toMatchObject({
      documentId: again.id,
    })
    expect(await fileStatus()).toBe('in_review')

    // Dropped by the adviser, refused: the request and N3 go to the adviser, on the partner
    // portal's page; the message for the adviser is not the holder's to read on the item.
    await drop(await as(ADVISER, 'partner'))
    expect((await itemOf(COMPLIANCE, 'backoffice'))?.refusalTo).toBe('adviser')
    const n3 = (await notices(ADVISER, 'N3')).length
    const forAdviser = 'Ce document n’est pas au nom de la cliente.'
    const byAdviser = value(
      await decideRequirement(
        conn.db,
        await compliance(),
        requirementId,
        'reject',
        'wrong_person',
        {
          message: forAdviser,
        },
      ),
    )
    expect(byAdviser.rejectionReason).toBe(null)
    const toAdviser = (await requests()).find((r) => r.addresseeUserId === ADVISER)
    expect(toAdviser).toMatchObject({ addresseeRole: 'adviser', status: 'open' })
    expect(await bodies(toAdviser?.id as string)).toEqual([forAdviser])
    expect((await notices(ADVISER, 'N3')).length).toBe(n3 + 1)
    const [notice] = await conn.db
      .select({ target: t.notification.target })
      .from(t.notification)
      .where(and(eq(t.notification.recipientUserId, ADVISER), eq(t.notification.code, 'N3')))
      .orderBy(desc(t.notification.createdAt))
      .limit(1)
    expect(notice?.target).toBe(`/clients/${HOLDER}`)
    // Accepted on a piece the adviser drops again: nothing stays open.
    await drop(await as(ADVISER, 'partner'))
    value(await decideRequirement(conn.db, await compliance(), requirementId, 'accept'))
    expect((await requests()).every((r) => r.status !== 'open')).toBe(true)
  })

  it('closes the refusal’s request when the item is accepted or waived without a new piece', async () => {
    const file = await newFile()
    const [req] = await conn.db
      .insert(t.requirement)
      .values({ investorFileId: file.id, kind: 'tax_notice', addresseeUserId: CLIENT })
      .returning()
    const id = req?.id as string
    value(await submitByHolder(conn.db, await client(), file.id))
    value(await startReview(conn.db, await compliance(), file.id))
    // Filed by the back office: the refusal goes to the item's addressee, of the team.
    const middle = await as(MIDDLE, 'backoffice')
    const { prepared } = await upload(middle, { investorFileId: file.id })
    value(
      await registerUpload(conn.db, middle, storage, {
        holderId: HOLDER,
        investorFileId: file.id,
        requirementId: id,
        key: prepared.key,
        category: 'tax_notice',
        title: 'Avis',
        mimeType: 'application/pdf',
        source: 'post',
        receivedAt: new Date().toISOString().slice(0, 10),
      }),
    )
    value(await decideRequirement(conn.db, await compliance(), id, 'reject', 'illegible'))
    const [opened] = await conn.db.select().from(t.request).where(eq(t.request.requirementId, id))
    expect(opened).toMatchObject({ addresseeUserId: CLIENT, status: 'open' })
    value(await decideRequirement(conn.db, await compliance(), id, 'waive', 'Reçu hors ligne'))
    const [closed] = await conn.db.select().from(t.request).where(eq(t.request.requirementId, id))
    expect(closed?.status).toBe('closed')
  })

  it('waives a requirement only with a reason, and only for compliance', async () => {
    const file = await newFile()
    const [req] = await conn.db
      .insert(t.requirement)
      .values({ investorFileId: file.id, kind: 'tax_notice', addresseeUserId: CLIENT })
      .returning()
    const id = req?.id as string
    expect(
      refusal(await decideRequirement(conn.db, await as(MIDDLE, 'backoffice'), id, 'waive', 'x')),
    ).toMatchObject({ error: 'forbidden' })
    expect(
      refusal(await decideRequirement(conn.db, await compliance(), id, 'waive')),
    ).toMatchObject({
      fields: { reason: 'required' },
    })
    const waived = value(
      await decideRequirement(conn.db, await compliance(), id, 'waive', 'Non applicable'),
    )
    expect(waived.status).toBe('waived')
    expect(waived.waivedReason).toBe('Non applicable')
  })

  it('refuses a key of another holder, a forged content, and a second registration', async () => {
    const w = await client()
    const base = {
      holderId: HOLDER,
      category: 'other',
      title: 'Pièce',
      mimeType: 'application/pdf',
    }
    // Another holder's prefix: refused before anything is read.
    expect(
      refusal(
        await registerUpload(conn.db, w, storage, {
          ...base,
          key: `holders/${OTHER_HOLDER}/${crypto.randomUUID()}`,
        }),
      ),
    ).toMatchObject({ fields: { key: 'not_this_holders' } })
    // Nothing uploaded under the key.
    expect(
      refusal(
        await registerUpload(conn.db, w, storage, {
          ...base,
          key: `holders/${HOLDER}/${crypto.randomUUID()}`,
        }),
      ),
    ).toMatchObject({ fields: { key: 'nothing_uploaded' } })
    // A PNG declared as a PDF.
    const forged = await upload(w, {
      bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    })
    expect(
      refusal(await registerUpload(conn.db, w, storage, { ...base, key: forged.prepared.key })),
    ).toMatchObject({
      fields: { file: 'content' },
    })
    // The client may not upload for a holder it has no right on.
    expect(
      refusal(
        await prepareUpload(conn.db, w, storage, {
          holderId: OTHER_HOLDER,
          mimeType: 'application/pdf',
          sizeBytes: 10,
        }),
      ),
    ).toMatchObject({ status: 404 })
    // Only the back office files a document received by post.
    const posted = await upload(w, {})
    expect(
      refusal(
        await registerUpload(conn.db, w, storage, {
          ...base,
          key: posted.prepared.key,
          source: 'post',
        }),
      ),
    ).toMatchObject({ error: 'forbidden' })

    const ok = await upload(w, {})
    value(await registerUpload(conn.db, w, storage, { ...base, key: ok.prepared.key }))
    expect(
      refusal(await registerUpload(conn.db, w, storage, { ...base, key: ok.prepared.key })),
    ).toMatchObject({
      error: 'wrong_status',
    })
  })

  it('logs every download, traces an adviser read, and keeps a deleted document', async () => {
    const w = await client()
    const { prepared } = await upload(w, {})
    const doc = value(
      await registerUpload(conn.db, w, storage, {
        holderId: HOLDER,
        key: prepared.key,
        category: 'tax',
        title: 'Avis d’imposition',
        mimeType: 'application/pdf',
      }),
    )
    // A personal document: N10 to the holder's users, but never to its uploader.
    expect(await notices(CLIENT, 'N10')).toHaveLength(0)

    // INV-81: the day it was added, and never opened yet by her.
    const listed = async () =>
      value(await listDocuments(conn.db, (await client()).rights, HOLDER)).find(
        (d) => d.id === doc.id,
      )
    expect(await listed()).toMatchObject({ addedAt: doc.createdAt, openedAt: null })
    const link = value(await downloadUrl(conn.db, await client(), storage, doc.id))
    // Opened: the list read before her next opening says when.
    const [access] = await conn.db
      .select({ at: t.documentAccess.createdAt })
      .from(t.documentAccess)
      .where(and(eq(t.documentAccess.documentId, doc.id), eq(t.documentAccess.userId, CLIENT)))
    expect((await listed())?.openedAt).toEqual(access?.at)
    expect(link.url).toContain(prepared.key)
    expect(link.expiresAt.getTime() - Date.now() <= 300_000).toBe(true)
    value(await downloadUrl(conn.db, await as(ADVISER, 'partner'), storage, doc.id))
    const accesses = await conn.db
      .select()
      .from(t.documentAccess)
      .where(eq(t.documentAccess.documentId, doc.id))
    expect(accesses.map((a) => a.userId).sort()).toEqual([ADVISER, CLIENT].sort())
    // Her own last opening: the adviser's later one does not move it.
    expect((await listed())?.openedAt).toEqual(access?.at)
    // A new visit: her opening of before shows; the visit's own does not replace it.
    const [visit] = await conn.db
      .insert(t.session)
      .values({
        userId: CLIENT,
        audience: 'investor',
        tokenHash: 'inv-81',
        expiresAt: new Date(Date.now() + 3_600_000),
      })
      .returning()
    const inVisit = writer(
      await loadRights(conn.db, {
        sessionId: visit?.id as string,
        userId: CLIENT,
        audience: 'investor',
      }),
    )
    const seen = async () =>
      value(await listDocuments(conn.db, inVisit.rights, HOLDER)).find((d) => d.id === doc.id)
    expect((await seen())?.openedAt).toEqual(access?.at)
    value(await downloadUrl(conn.db, inVisit, storage, doc.id))
    expect((await seen())?.openedAt).toEqual(access?.at)
    const traces = await conn.db
      .select({ action: t.timelineEvent.action })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.subjectId, doc.id))
    expect(traces.map((r) => r.action)).toEqual(['document.added', 'document.read_by_adviser'])

    expect(refusal(await deleteDocument(conn.db, await client(), doc.id, 'Erreur'))).toMatchObject({
      error: 'forbidden',
    })
    expect(
      refusal(await deleteDocument(conn.db, await as(MIDDLE, 'backoffice'), doc.id, '')),
    ).toMatchObject({
      fields: { reason: 'required' },
    })
    value(
      await deleteDocument(conn.db, await as(MIDDLE, 'backoffice'), doc.id, 'Classé par erreur'),
    )
    const [kept] = await conn.db.select().from(t.document).where(eq(t.document.id, doc.id))
    expect(kept?.deletedAt instanceof Date).toBe(true)
    expect(refusal(await downloadUrl(conn.db, await client(), storage, doc.id))).toMatchObject({
      status: 404,
    })
    const live = await conn.db
      .select({ id: t.document.id })
      .from(t.document)
      .where(and(eq(t.document.id, doc.id), isNull(t.document.deletedAt)))
    expect(live).toHaveLength(0)
  })
})

describe('the blocks of a file', () => {
  it('refuses a new file that is not whole, and reads what it lacks', async () => {
    const file = await newFile('standard', true)
    expect(refusal(await submitByHolder(conn.db, await client(), file.id))).toMatchObject({
      error: 'invalid',
      fields: { identity: 'absent', bank_details: 'absent' },
    })
    const read = value(await getFile(conn.db, (await client()).rights, file.id))
    expect(read.absentBlocks).toEqual([
      'identity',
      'contact',
      'wealth_and_source_of_funds',
      'tax_residence',
      'pep_status',
      'bank_details',
    ])
  })

  it('gives each block what it lacks, its points, who entered it, and the end of the document', async () => {
    const file = await newFile()
    const [filled] = await conn.db
      .select({ data: t.fileBlock.data })
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, file.id), eq(t.fileBlock.kind, 'identity')))
    const identity = filled?.data ?? {}
    const doc = identity.idDocument as Record<string, unknown>
    // A French card issued to an adult in 2012, printed to end in 2022: valid until 2027.
    const saved = value(
      await saveBlock(conn.db, await as(ADVISER, 'partner'), file.id, {
        kind: 'identity',
        data: {
          ...Object.fromEntries(Object.entries(identity).filter(([k]) => k !== 'firstNames')),
          idDocument: { ...doc, issuedOn: '2012-01-01', expiresOn: '2022-01-01' },
        },
      }),
    )
    expect([saved.source, saved.validUntil]).toEqual(['adviser_on_behalf', '2027-01-01'])
    const read = value(await getFile(conn.db, (await compliance()).rights, file.id))
    const block = read.blocks.find((b) => b.kind === 'identity') as unknown as {
      missing: string[]
      points: { field: string; code: string; level: string }[]
      enteredByName: string | null
    }
    expect(block.missing).toEqual(['firstNames'])
    expect(typeof block.enteredByName === 'string' && block.enteredByName.length > 0).toBe(true)
    expect(read.absentBlocks).toEqual([])
    expect(refusal(await submitByHolder(conn.db, await client(), file.id))).toMatchObject({
      fields: { 'identity.firstNames': 'required' },
    })
  })

  it('reads the bands and the age of a proof from BO-94, and the default for a value refused', async () => {
    const setParameter = (key: string, value: unknown) =>
      conn.db.update(t.parameter).set({ value }).where(eq(t.parameter.key, key))
    const file = await newFile()
    const income = async (incomeBand: string) =>
      saveBlock(conn.db, await client(), file.id, {
        kind: 'wealth_and_source_of_funds',
        data: { incomeBand },
      })
    try {
      await setParameter(BANDS_PARAMETER, {
        ...FILE_DEFAULTS.bands,
        income: ['under_40k', '40k_to_80k', 'over_80k'],
      })
      expect(value(await income('40k_to_80k')).data).toEqual({ incomeBand: '40k_to_80k' })
      expect(refusal(await income('under_25k'))).toMatchObject({
        fields: { incomeBand: 'unknown_choice' },
      })
      // A value its check refuses is never read: the default stands.
      await setParameter(BANDS_PARAMETER, { income: ['not a band'] })
      expect(value(await income('under_25k')).data).toEqual({ incomeBand: 'under_25k' })
    } finally {
      await setParameter(BANDS_PARAMETER, FILE_DEFAULTS.bands)
    }

    // A proof of address 40 days old holds a new file when BO-94 allows one month.
    const filled = await newFile()
    const [contact] = await conn.db
      .select({ data: t.fileBlock.data })
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, filled.id), eq(t.fileBlock.kind, 'contact')))
    const data = contact?.data ?? {}
    const old = new Date(Date.now() - 40 * 86_400_000).toISOString().slice(0, 10)
    value(
      await saveBlock(conn.db, await client(), filled.id, {
        kind: 'contact',
        data: { ...data, proof: { ...(data.proof as object), date: old } },
      }),
    )
    try {
      await setParameter(PROOF_MONTHS_PARAMETER, 1)
      expect(refusal(await submitByHolder(conn.db, await client(), filled.id))).toMatchObject({
        fields: { 'contact.proof.date': 'too_old' },
      })
    } finally {
      await setParameter(PROOF_MONTHS_PARAMETER, FILE_DEFAULTS.proofMonths)
    }
    expect(value(await submitByHolder(conn.db, await client(), filled.id)).status).toBe('submitted')
  })

  it('ages a proof at the day the back office received it, never at the holder’s own day', async () => {
    const setParameter = (key: string, value: unknown) =>
      conn.db.update(t.parameter).set({ value }).where(eq(t.parameter.key, key))
    const filled = await newFile()
    const [contact] = await conn.db
      .select({ data: t.fileBlock.data })
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, filled.id), eq(t.fileBlock.kind, 'contact')))
    const data = contact?.data ?? {}
    const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10)
    // 40 days old today, 20 days old when it came: within BO-94's month then only.
    const proof = { ...(data.proof as object), date: daysAgo(40), receivedOn: daysAgo(20) }
    try {
      await setParameter(PROOF_MONTHS_PARAMETER, 1)
      value(
        await saveBlock(conn.db, await client(), filled.id, {
          kind: 'contact',
          data: { ...data, proof },
        }),
      )
      expect(refusal(await submitByHolder(conn.db, await client(), filled.id))).toMatchObject({
        fields: { 'contact.proof.date': 'too_old' },
      })
      const middle = await as(MIDDLE, 'backoffice')
      value(
        await saveBlock(conn.db, { ...middle, source: 'post' }, filled.id, {
          kind: 'contact',
          data: { ...data, proof },
          receivedAt: daysAgo(20),
          reason: 'Courrier de la cliente.',
        }),
      )
      const read = value(await getFile(conn.db, middle.rights, filled.id))
      expect(read.blocks.find((b) => b.kind === 'contact')?.points).toEqual([])
      expect(value(await submitByHolder(conn.db, await client(), filled.id)).status).toBe(
        'submitted',
      )
    } finally {
      await setParameter(PROOF_MONTHS_PARAMETER, FILE_DEFAULTS.proofMonths)
    }
  })

  it('never takes a holder-only answer from the adviser, nor the PEP block from staff', async () => {
    const file = await newFile('standard', true)
    expect(
      refusal(
        await saveBlock(conn.db, await as(ADVISER, 'partner'), file.id, {
          kind: 'pep_status',
          data: { isPep: true, closeToPep: false },
        }),
      ),
    ).toMatchObject({ fields: { isPep: 'holder_only' } })
    // BO-31: the middle office neither reads nor enters it (owner, 30 November 2026, option a).
    const middle = await as(MIDDLE, 'backoffice')
    expect(
      refusal(
        await saveBlock(conn.db, middle, file.id, {
          kind: 'pep_status',
          data: { details: { function: 'Maire', country: 'FR', startedOn: '2020-07-01' } },
        }),
      ),
    ).toMatchObject({ ok: false, status: 403 })
    // Absent, it is said absent to the middle office, so that it asks the holder for it.
    const before = value(await getFile(conn.db, middle.rights, file.id))
    expect(before.absentBlocks.includes('pep_status')).toBe(true)
    expect(
      value(
        await saveBlock(conn.db, await client(), file.id, {
          kind: 'pep_status',
          data: { isPep: true, closeToPep: false },
        }),
      ).data,
    ).toEqual({ isPep: true, closeToPep: false })
    // A paper file the middle office submits is refused with the block named whole: which of its
    // fields are owed would tell the answers (here, a « yes » with no details).
    const paper = writer(middle.rights, { source: 'post' })
    const owed = refusal(await submitFile(conn.db, paper, file.id)) as { fields?: object }
    const keys = Object.keys(owed.fields ?? {})
    expect(keys.includes('pep_status') && !keys.some((k) => k.startsWith('pep_status.'))).toBe(true)
    // INV-44: the adviser enters the details on behalf (A); the holder's answers stay theirs.
    const details = { function: 'Maire', country: 'FR', startedOn: '2020-07-01' }
    expect(
      value(
        await saveBlock(conn.db, await as(ADVISER, 'partner'), file.id, {
          kind: 'pep_status',
          data: { details },
        }),
      ).data,
    ).toEqual({ isPep: true, closeToPep: false, details })
    // The middle office reads the file without the block, nor says it is absent; compliance reads it.
    const shown = value(await getFile(conn.db, middle.rights, file.id))
    const kinds = (read: typeof shown) => read.blocks.map((b) => b.kind)
    expect(kinds(shown).includes('pep_status') || shown.absentBlocks.includes('pep_status')).toBe(
      false,
    )
    expect(JSON.stringify(shown).includes('Maire')).toBe(false)
    expect(shown.absentBlocks.includes('identity')).toBe(true)
    // Compliance, the holder and the adviser read it, with its answers.
    for (const w of [await compliance(), await client(), await as(ADVISER, 'partner')]) {
      const read = value(await getFile(conn.db, w.rights, file.id))
      expect(read.blocks.find((b) => b.kind === 'pep_status')?.data).toEqual({
        isPep: true,
        closeToPep: false,
        details,
      })
    }
  })

  it('reads the same to the middle office whether the holder is a PEP or not (BO-31)', async () => {
    const middle = await as(MIDDLE, 'backoffice')
    /** What the middle office gets of a file: its read, its timeline, a paper submission's refusal. */
    const seen = async (fileId: string) => {
      const read = value(await getFile(conn.db, middle.rights, fileId))
      const lines = value(
        await timeline(conn.db, middle.rights, { kind: 'investor_file', id: fileId }),
      )
      const paper = refusal(
        await submitFile(conn.db, writer(middle.rights, { source: 'post' }), fileId),
      )
      const { id: _, version: __, createdAt: ___, updatedAt: ____, blocks, ...rest } = read
      return {
        blocks: blocks.map((b) => [b.kind, b.source, b.data, b.missing, b.points]),
        rest,
        lines: lines.map((l) => [l.action, l.source, l.actorSide, l.after]),
        paper,
      }
    }
    const no = await newFile('standard', true)
    value(
      await saveBlock(conn.db, await client(), no.id, {
        kind: 'pep_status',
        data: { isPep: false, closeToPep: false },
      }),
    )
    const asNo = await seen(no.id)
    const yes = await newFile('standard', true)
    value(
      await saveBlock(conn.db, await client(), yes.id, {
        kind: 'pep_status',
        data: { isPep: true, closeToPep: false },
      }),
    )
    const entered = value(
      await saveBlock(conn.db, await as(ADVISER, 'partner'), yes.id, {
        kind: 'pep_status',
        data: { details: { function: 'Maire', country: 'FR', startedOn: '2020-07-01' } },
      }),
    )
    value(await confirmBlock(conn.db, await client(), entered.id))
    const asYes = await seen(yes.id)
    expect(asYes).toEqual(asNo)
    // Compliance tells them apart.
    const pepOf = async (fileId: string) =>
      value(await getFile(conn.db, (await compliance()).rights, fileId)).blocks.find(
        (b) => b.kind === 'pep_status',
      )?.data
    expect([await pepOf(no.id), await pepOf(yes.id)]).toMatchObject([
      { isPep: false },
      { isPep: true },
    ])
  })

  it('versions a block, asks the holder to confirm what the adviser entered, and validates at approval', async () => {
    const file = await newFile()
    const [filled] = await conn.db
      .select({ data: t.fileBlock.data })
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, file.id), eq(t.fileBlock.kind, 'contact')))
    const contact = filled?.data ?? {}
    const noticedBefore = (await notices(CLIENT, 'N16')).length
    const first = value(
      await saveBlock(conn.db, await client(), file.id, {
        kind: 'contact',
        data: { ...contact, phone: '+33 6 00 00 00 01' },
      }),
    )
    expect(first.version).toBe(2)
    expect(first.source).toBe('holder')
    expect(first.confirmedByHolderAt instanceof Date).toBe(true)

    const byAdviser = value(
      await saveBlock(conn.db, await as(ADVISER, 'partner'), file.id, {
        kind: 'contact',
        data: { ...contact, phone: '+33 6 00 00 00 02' },
      }),
    )
    expect(byAdviser.version).toBe(3)
    expect(byAdviser.source).toBe('adviser_on_behalf')
    expect(byAdviser.confirmedByHolderAt).toBe(null)
    const [old] = await conn.db.select().from(t.fileBlock).where(eq(t.fileBlock.id, first.id))
    expect(old?.supersededAt instanceof Date).toBe(true)
    expect((await notices(CLIENT, 'N16')).length).toBe(noticedBefore + 1)
    // The timeline names the block, never its content.
    const rows = await conn.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, file.id), eq(t.timelineEvent.action, 'file.block_saved')),
      )
    expect(JSON.stringify(rows).includes('+33')).toBe(false)

    // Only the holder confirms, in its own session.
    expect(
      refusal(await confirmBlock(conn.db, await as(ADVISER, 'partner'), byAdviser.id)),
    ).toMatchObject({
      error: 'forbidden',
    })
    expect(refusal(await confirmBlock(conn.db, await client(), first.id))).toMatchObject({
      error: 'wrong_status',
    })
    expect(
      value(await confirmBlock(conn.db, await client(), byAdviser.id))
        .confirmedByHolderAt instanceof Date,
    ).toBe(true)

    // A block names only the holder's own documents, not another's nor a deleted one.
    const [elsewhere] = await conn.db
      .insert(t.document)
      .values({
        class: 'kyc',
        category: 'evidence',
        title: 'Justificatif',
        holderId: OTHER_HOLDER,
        investorFileId: seedId('investor_file', 'lp3-entity'),
        visibility: 'holder',
        storageKey: 'test/elsewhere',
        mimeType: 'application/pdf',
        sizeBytes: 1,
        sha256: '0'.repeat(64),
        source: 'upload',
      })
      .returning({ id: t.document.id })
    const proof = contact.proof as Record<string, unknown>
    const named = async (documentId: string) =>
      saveBlock(conn.db, await client(), file.id, {
        kind: 'contact',
        data: { ...contact, proof: { ...proof, documentId } },
      })
    expect(refusal(await named(elsewhere?.id as string))).toMatchObject({
      fields: { 'proof.documentId': 'unknown_document' },
    })
    // The back side of an identity card too (INV-41).
    expect(
      refusal(
        await saveBlock(conn.db, await client(), file.id, {
          kind: 'identity',
          data: { idDocument: { type: 'identity_card', backDocumentId: elsewhere?.id } },
        }),
      ),
    ).toMatchObject({ fields: { 'idDocument.backDocumentId': 'unknown_document' } })
    await conn.db
      .update(t.document)
      .set({ deletedAt: new Date() })
      .where(eq(t.document.id, proof.documentId as string))
    expect(refusal(await named(proof.documentId as string))).toMatchObject({
      fields: { 'proof.documentId': 'unknown_document' },
    })
    await conn.db
      .update(t.document)
      .set({ deletedAt: null })
      .where(eq(t.document.id, proof.documentId as string))

    expect(
      refusal(await saveBlock(conn.db, await client(), file.id, { kind: 'contact', data: {} })),
    ).toMatchObject({
      fields: { data: 'required' },
    })
    expect(
      refusal(
        await saveBlock(
          conn.db,
          writer((await as(MIDDLE, 'backoffice')).rights, { source: 'email' }),
          seedId('investor_file', 'lp3-entity'),
          {
            kind: 'contact',
            data: { phone: 'x' },
            receivedAt: '2026-01-15',
            reason: 'Reçu par e-mail.',
          },
        ),
      ),
    ).toMatchObject({ error: 'wrong_status' })

    value(await submitByHolder(conn.db, await client(), file.id))
    // Submitted: the holder waits; the back office may still correct.
    expect(
      refusal(
        await saveBlock(conn.db, await client(), file.id, {
          kind: 'contact',
          data: { phone: 'y' },
        }),
      ),
    ).toMatchObject({ error: 'wrong_status' })
    value(await startReview(conn.db, await compliance(), file.id))
    await waiveGenerated(file.id)
    value(await approveFile(conn.db, await compliance(), file.id))
    const [current] = await conn.db
      .select()
      .from(t.fileBlock)
      .where(and(eq(t.fileBlock.investorFileId, file.id), isNull(t.fileBlock.supersededAt)))
    expect(current?.status).toBe('up_to_date')
    expect(current?.validatedBy).toBe(COMPLIANCE)
  })
})

describe('the review of a submitted file starts when compliance takes it (BO-41)', () => {
  const status = async (fileId: string) =>
    (await conn.db.select().from(t.investorFile).where(eq(t.investorFile.id, fileId)))[0]?.status
  const lines = async (subjectId: string, action: string) =>
    conn.db
      .select({ actor: t.timelineEvent.actorUserId })
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, subjectId), eq(t.timelineEvent.action, action)))
  const submitted = async () => {
    const file = await newFile()
    value(await submitByHolder(conn.db, await client(), file.id))
    const [review] = await openTasks(file.id, 'review_file')
    return { file, review: review?.id as string }
  }

  it('turns a submitted file to « en revue » at « Prendre » on its review, and nothing else', async () => {
    const { file, review } = await submitted()
    // Another kind of task on the file, taken, starts nothing.
    const [other] = await conn.db
      .insert(t.task)
      .values({ kind: 'second_look', role: 'compliance', investorFileId: file.id })
      .returning()
    value(await takeTask(conn.db, await compliance(), other?.id as string))
    // A review of another team (the middle office's, an assisted file) starts nothing either.
    const [desk] = await conn.db
      .insert(t.task)
      .values({ kind: 'review_file', role: 'middle_office', investorFileId: file.id })
      .returning()
    value(await takeTask(conn.db, await as(MIDDLE, 'backoffice'), desk?.id as string))
    expect(await status(file.id)).toBe('submitted')
    value(await takeTask(conn.db, await compliance(), review))
    expect(await status(file.id)).toBe('in_review')
    expect(await lines(file.id, 'file.review_started')).toEqual([{ actor: COMPLIANCE }])
    // Started once, the action says so.
    expect(refusal(await startReview(conn.db, await compliance(), file.id))).toMatchObject({
      error: 'wrong_status',
    })
  })

  it('waits, for a review given on, until its holder opens it, and starts it once', async () => {
    const { file, review } = await submitted()
    value(
      await assignTask(conn.db, await compliance(), review, {
        userId: COMPLIANCE_2,
        reason: null,
      }),
    )
    expect(await status(file.id)).toBe('submitted')
    // « Ouvrir » on one's own task takes it again: the review starts, with no second « taken ».
    const holder = await as(COMPLIANCE_2, 'backoffice')
    value(await takeTask(conn.db, holder, review))
    value(await takeTask(conn.db, holder, review))
    expect(await status(file.id)).toBe('in_review')
    expect(await lines(file.id, 'file.review_started')).toEqual([{ actor: COMPLIANCE_2 }])
    expect((await lines(review, 'task.taken')).length).toBe(0)
    expect((await lines(review, 'task.assigned')).length).toBe(1)
  })
})
