import { randomUUID } from 'node:crypto'
import { and, desc, eq, ne } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { downloadUrl } from '../documents/service'
import { memoryStorage } from '../documents/storage'
import { attestationContent } from '../households/attestation'
import { menuCounts } from '../reads/counts'
import { getDashboard } from '../reads/dashboard'
import { holderHistory } from '../reads/history'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { answerSpotCheckRequest, firmSpotRequests, firmState } from './spot-check-answers'
import {
  closeSpotCheck,
  firmSpotChecks,
  relaunchSpotCheckRequest,
  SPOT_CHECK_TASK,
  sendSpotCheck,
} from './spot-checks'

/**
 * BO-51 « Contrôler par sondage », the firm's side (D2 v194 to v196 `PAR-62-sondage`, #850 points
 * 9 to 11): who sees a request, how it is answered, and what follows in the back office.
 */
let kit: Kit
const HELIANTHE = seedId('organisation', 'firm-helianthe')
const NADIA = seedId('user', 'adviser-admin')
const JULIEN = seedId('user', 'adviser')
const NOW = new Date('2026-12-07T10:00:00Z')
const LATER = new Date('2026-12-08T09:00:00Z')
const DUE = '2026-12-21'
/** A day after: a relaunch and its answer, after the first answers. */
const AFTER = new Date('2026-12-09T09:00:00Z')
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Page >> endobj\n%%EOF\n')
const storage = memoryStorage()

/** The households asked, with their referent: one Julien follows, one he does not. */
let asked: { id: string; referent: string | null }[] = []

const as = (user: string, now = LATER) => kit.as(user, 'partner', now)
const requests = async (user: string) =>
  value(await firmSpotRequests(kit.db, (await as(user)).rights, { now: LATER }))
const answer = async (user: string, id: string, input: Record<string, unknown>, now = LATER) =>
  answerSpotCheckRequest(kit.db, await as(user, now), storage, id, input)

beforeAll(async () => {
  kit = await openKit()
  const nadia = await kit.as(NADIA, 'partner', NOW)
  const facts = value(await attestationContent(kit.db, nadia, 2026))
  await kit.db
    .update(t.qualityAttestation)
    .set({
      status: 'sent',
      step: 3,
      signedBy: NADIA,
      signedAt: new Date('2026-11-28T15:00:00Z'),
      content: facts.content,
      services: { statement: true, range: true, other: null },
    })
    .where(
      and(eq(t.qualityAttestation.adviserFirmId, HELIANTHE), eq(t.qualityAttestation.year, 2026)),
    )
  const ids = facts.content.list.map((h) => h.householdId).filter((id) => !id.startsWith('holder:'))
  const rows = await kit.db
    .select({ id: t.household.id, referent: t.household.referentAdviserId })
    .from(t.household)
  const of = (id: string) => rows.find((r) => r.id === id)
  const julien = ids.find((id) => of(id)?.referent === JULIEN)
  const other = ids.find((id) => of(id)?.referent !== JULIEN)
  if (!julien || !other) throw new Error('the seed has no household of each kind')
  asked = [julien, other].map((id) => ({ id, referent: of(id)?.referent ?? null }))
  value(
    await sendSpotCheck(kit.db, await kit.as(PEOPLE.middle, 'backoffice', NOW), HELIANTHE, 2026, {
      version: 1,
      dueOn: DUE,
      householdIds: asked.map((h) => h.id),
    }),
  )
}, 180_000)
afterAll(async () => kit?.close())

describe('firmState (D2 v194 11 a, 11 b)', () => {
  it('is late from the date, sent until the check closes, then answered', () => {
    expect(firmState('open', '2026-12-21', false, '2026-12-20')).toBe('to_provide')
    expect(firmState('open', '2026-12-21', false, '2026-12-21')).toBe('late')
    expect(firmState('answered', '2026-12-21', false, '2026-12-22')).toBe('sent')
    expect(firmState('answered', '2026-12-21', true, '2026-12-22')).toBe('answered')
    expect(firmState('closed', '2026-12-21', true, '2026-12-22')).toBe('closed')
  })
})

describe('firmSpotRequests (who sees a request)', () => {
  it('shows the head every request, the adviser those he follows, the back office none', async () => {
    expect((await requests(NADIA)).map((r) => r.householdId).sort()).toEqual(
      asked.map((h) => h.id).sort(),
    )
    const julien = await requests(JULIEN)
    expect(julien.map((r) => r.householdId)).toEqual([asked[0]?.id])
    expect(julien[0]).toMatchObject({ state: 'to_provide', dueOn: DUE, year: 2026, thread: [] })
    expect(
      refusal(
        await firmSpotRequests(kit.db, (await kit.as(PEOPLE.middle, 'backoffice', LATER)).rights),
      ),
    ).toMatchObject({ status: 404 })
  })

  it('puts the request on the dashboard and in the menu, for the adviser who follows it', async () => {
    const dash = value(
      await getDashboard(kit.db, (await as(JULIEN)).rights, { scope: 'mine', now: LATER }),
    )
    const line = dash.waiting.find((w) => w.kind === 'spot_check_request')
    expect(line).toMatchObject({ householdId: asked[0]?.id, year: 2026, dueOn: DUE })
    const counts = value(await menuCounts(kit.db, (await as(JULIEN)).rights, LATER))
    expect(counts.sections.clients?.kinds['spot_check.request']).toBe(1)
    const head = value(await menuCounts(kit.db, (await as(NADIA)).rights, LATER))
    expect(head.sections.clients?.kinds['spot_check.request']).toBe(2)
  })
})

describe('answerSpotCheckRequest (« Envoyer à 1vest »)', () => {
  it('refuses another adviser’s household, a bad kind, an empty message, no report recorded', async () => {
    const other = (await requests(NADIA)).find((r) => r.householdId === asked[1]?.id)
    const mine = (await requests(JULIEN))[0]
    if (!other || !mine) throw new Error('no request')
    expect(
      refusal(await answer(JULIEN, other.id, { kind: 'message', body: 'Bonjour' })),
    ).toMatchObject({ status: 404 })
    expect(refusal(await answer(JULIEN, mine.id, { kind: 'letter' }))).toMatchObject({
      fields: { kind: 'recorded_document_or_message' },
    })
    expect(refusal(await answer(JULIEN, mine.id, { kind: 'message', body: '  ' }))).toMatchObject({
      fields: { body: 'required' },
    })
    expect(refusal(await answer(JULIEN, mine.id, { kind: 'recorded' }))).toMatchObject({
      fields: { kind: 'no_recorded_report' },
    })
    expect(refusal(await answer(JULIEN, mine.id, { kind: 'document' }))).toMatchObject({
      fields: { document: 'required' },
    })
    expect((await requests(JULIEN))[0]?.state).toBe('to_provide')
  })

  it('answers by a message: « Message reçu » in the back office, « Envoyée » for the firm', async () => {
    const mine = (await requests(JULIEN))[0]
    if (!mine) throw new Error('no request')
    value(await answer(JULIEN, mine.id, { kind: 'message', body: 'Revue faite par téléphone.' }))
    const after = (await requests(JULIEN))[0]
    expect(after).toMatchObject({ state: 'sent', answeredBy: 'Julien Abadie' })
    expect(after?.thread.map((m) => [m.from, m.body])).toEqual([
      ['firm', 'Revue faite par téléphone.'],
    ])
    expect(
      refusal(await answer(JULIEN, mine.id, { kind: 'message', body: 'Encore' })),
    ).toMatchObject({ status: 409 })
    const office = await firmSpotChecks(kit.db, HELIANTHE, 2026, LATER)
    expect(office.households[mine.householdId]?.state).toBe('message')
    // One answer of two: the check cannot close yet, no task.
    const tasks = await kit.db.select().from(t.task).where(eq(t.task.kind, SPOT_CHECK_TASK))
    expect(tasks.length).toBe(0)
    const dash = value(
      await getDashboard(kit.db, (await as(JULIEN)).rights, { scope: 'mine', now: LATER }),
    )
    expect(dash.waiting.some((w) => w.kind === 'spot_check_request')).toBe(false)
    // The client's « Activité » for the firm (D2 v195 9 c bis): the answer, by whom, how.
    const [holder] = await kit.db
      .select({ id: t.holder.id })
      .from(t.holder)
      .where(eq(t.holder.householdId, mine.householdId))
    if (!holder) throw new Error('no holder')
    const history = value(await holderHistory(kit.db, (await as(JULIEN)).rights, holder.id))
    const line = history.items.find((l) => l.action === 'spot_check.answered')
    expect(line).toMatchObject({ actorName: 'Julien Abadie', after: { kind: 'message' } })
  })

  it('answers with the recorded report, then the last answer queues « Clore le contrôle »', async () => {
    const other = (await requests(NADIA)).find((r) => r.householdId === asked[1]?.id)
    if (!other) throw new Error('no request')
    const documentId = randomUUID()
    await kit.db.insert(t.document).values({
      id: documentId,
      class: 'firm',
      category: 'client_review_report',
      title: 'Dossier de rendez-vous du 20/11/2026',
      adviserFirmId: HELIANTHE,
      visibility: 'holder',
      storageKey: `firms/${HELIANTHE}/${documentId}`,
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
      sha256: 'x'.repeat(64),
      source: 'in_app',
      uploadedBy: NADIA,
      publishedAt: NOW,
      createdAt: NOW,
    })
    const [member] = await kit.db
      .select({ personId: t.householdMember.personId })
      .from(t.householdMember)
      .where(eq(t.householdMember.householdId, other.householdId))
    if (!member) throw new Error('no member')
    await kit.db
      .delete(t.clientReview)
      .where(
        and(
          eq(t.clientReview.householdId, other.householdId),
          eq(t.clientReview.personId, member.personId),
          eq(t.clientReview.year, 2026),
        ),
      )
    await kit.db.insert(t.clientReview).values({
      adviserFirmId: HELIANTHE,
      householdId: other.householdId,
      personId: member.personId,
      year: 2026,
      reviewedOn: '2026-11-20',
      outcome: 'done',
      channel: 'meeting',
      reportDocumentId: documentId,
      recordedBy: NADIA,
      recordedAt: NOW,
    })
    const offered = (await requests(NADIA)).find((r) => r.id === other.id)
    expect(offered?.recorded).toMatchObject({ documentId, reviewedOn: '2026-11-20' })
    value(await answer(NADIA, other.id, { kind: 'recorded' }))
    const office = await firmSpotChecks(kit.db, HELIANTHE, 2026, LATER)
    expect(office.households[other.householdId]?.state).toBe('report')
    expect(office.households[other.householdId]?.answer?.documents.map((d) => d.id)).toEqual([
      documentId,
    ])
    const tasks = await kit.db
      .select()
      .from(t.task)
      .where(and(eq(t.task.kind, SPOT_CHECK_TASK), eq(t.task.status, 'open')))
    expect(tasks.length).toBe(1)
    const timeline = await kit.db
      .select({ action: t.timelineEvent.action })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'spot_check.answered'))
    expect(timeline.length).toBe(2)
  })
})

describe('answerSpotCheckRequest with a document of the firm’s own (« Un autre document »)', () => {
  it('files it under the firm in the answer, « Message reçu » with 1 piece, never the client’s', async () => {
    const mine = (await requests(JULIEN))[0]
    if (!mine) throw new Error('no request')
    // 1vest writes again: the request reopens (v202 `-suite` 3).
    value(
      await relaunchSpotCheckRequest(
        kit.db,
        await kit.as(PEOPLE.middle, 'backoffice', AFTER),
        HELIANTHE,
        2026,
        mine.checkId,
        mine.id,
        { body: 'Pouvez-vous joindre la lettre ?' },
      ),
    )
    const documentId = randomUUID()
    const key = `firms/${HELIANTHE}/${documentId}`
    await storage.write(key, PDF)
    value(
      await answer(
        JULIEN,
        mine.id,
        {
          kind: 'document',
          body: 'Voici la lettre.',
          document: { key, mimeType: 'application/pdf', title: 'lettre-revue.pdf' },
        },
        AFTER,
      ),
    )
    const [doc] = await kit.db.select().from(t.document).where(eq(t.document.id, documentId))
    expect(doc).toMatchObject({
      class: 'firm',
      adviserFirmId: HELIANTHE,
      category: 'client_review_report',
      holderId: null,
    })
    const [reply] = await kit.db
      .select()
      .from(t.requestMessage)
      .where(
        and(eq(t.requestMessage.requestId, mine.id), eq(t.requestMessage.authorUserId, JULIEN)),
      )
      .orderBy(desc(t.requestMessage.createdAt))
      .limit(1)
    expect(reply?.documentIds).toEqual([documentId])
    const office = await firmSpotChecks(kit.db, HELIANTHE, 2026, AFTER)
    const survey = office.households[mine.householdId]
    expect(survey?.state).toBe('message')
    expect(survey?.answer?.documents.map((d) => d.id)).toEqual([documentId])
    // 1vest writes as itself: no staff name reaches the firm.
    const thread = (await requests(JULIEN))[0]?.thread ?? []
    expect(thread.filter((m) => m.from === 'onevest').map((m) => m.by)).toEqual([null])
    // The adviser reads it; the client never does.
    expect((await downloadUrl(kit.db, await as(JULIEN), storage, documentId)).ok).toBe(true)
    const client = await downloadUrl(
      kit.db,
      await kit.as(PEOPLE.client, 'investor', LATER),
      storage,
      documentId,
    )
    expect(client.ok ? 200 : client.status).toBe(404)
  })

  it('leaves no document behind when the answer is refused', async () => {
    const mine = (await requests(JULIEN))[0]
    if (!mine) throw new Error('no request')
    const documentId = randomUUID()
    const key = `firms/${HELIANTHE}/${documentId}`
    await storage.write(key, PDF)
    // Already answered above: 409, and the file is not filed.
    expect(
      refusal(
        await answer(JULIEN, mine.id, {
          kind: 'document',
          document: { key, mimeType: 'application/pdf' },
        }),
      ),
    ).toMatchObject({ status: 409 })
    expect(await kit.db.select().from(t.document).where(eq(t.document.id, documentId))).toEqual([])
  })

  it('never offers a recorded report once deleted', async () => {
    const offered = (await requests(NADIA)).find((r) => r.recorded)
    if (!offered?.recorded) throw new Error('no recorded report')
    await kit.db
      .update(t.document)
      .set({ deletedAt: LATER })
      .where(eq(t.document.id, offered.recorded.documentId))
    expect((await requests(NADIA)).find((r) => r.id === offered.id)?.recorded).toBeNull()
  })
})

describe('who may answer (D2 v198 15 b)', () => {
  it('names the only head by her civility, several heads « la direction », the referent by his', async () => {
    const all = await requests(NADIA)
    const julien = all.find((r) => r.householdId === asked[0]?.id)
    expect(julien).toMatchObject({ head: 'Mme', adviser: 'M.', headFollows: false })
    // A second head, of the same civility or not: « La direction du cabinet », never one name.
    const julienOf = and(
      eq(t.firmMembership.userId, JULIEN),
      eq(t.firmMembership.adviserFirmId, HELIANTHE),
    )
    await kit.db.update(t.firmMembership).set({ role: 'firm_admin' }).where(julienOf)
    try {
      const again = (await requests(NADIA)).find((r) => r.householdId === asked[0]?.id)
      expect(again).toMatchObject({ head: 'many', headFollows: false })
    } finally {
      await kit.db.update(t.firmMembership).set({ role: 'adviser' }).where(julienOf)
    }
  })

  it('says the only head answers alone when she follows the household herself', async () => {
    const id = asked[0]?.id ?? ''
    await kit.db.update(t.household).set({ referentAdviserId: NADIA }).where(eq(t.household.id, id))
    try {
      const mine = (await requests(NADIA)).find((r) => r.householdId === id)
      expect(mine).toMatchObject({ head: 'Mme', headFollows: true })
    } finally {
      await kit.db
        .update(t.household)
        .set({ referentAdviserId: asked[0]?.referent ?? null })
        .where(eq(t.household.id, id))
    }
  })
})

describe('a check closed with no answer (D2 v198 15 a, 16)', () => {
  it('reads « Sans réponse » with its day; the sheet’s activity, the arrival and the closing', async () => {
    const id = asked[0]?.id ?? ''
    const staff = await kit.as(PEOPLE.middle, 'backoffice', AFTER)
    const { id: checkId } = value(
      await sendSpotCheck(kit.db, staff, HELIANTHE, 2026, {
        version: 1,
        dueOn: '2026-12-15',
        householdIds: [id],
      }),
    )
    const closedAt = new Date('2026-12-16T09:00:00Z')
    value(
      await closeSpotCheck(
        kit.db,
        await kit.as(PEOPLE.middle, 'backoffice', closedAt),
        HELIANTHE,
        2026,
        checkId,
      ),
    )
    const late = value(
      await firmSpotRequests(kit.db, (await as(JULIEN, closedAt)).rights, { now: closedAt }),
    ).find((r) => r.checkId === checkId)
    expect(late).toMatchObject({ state: 'closed', closedOn: '2026-12-16' })
    // The first check's request, answered, keeps no closing day.
    expect(
      value(await firmSpotRequests(kit.db, (await as(JULIEN, closedAt)).rights)).find(
        (r) => r.householdId === id && r.checkId !== checkId,
      )?.closedOn,
    ).toBeNull()
    const [holder] = await kit.db
      .select({ id: t.holder.id })
      .from(t.holder)
      .where(eq(t.holder.householdId, id))
    if (!holder) throw new Error('no holder')
    const items = value(
      await holderHistory(kit.db, (await as(JULIEN, closedAt)).rights, holder.id),
    ).items
    // 1vest's lines: no staff member's name reaches the firm.
    const arrived = items.filter((l) => l.action === 'spot_check.sent')
    expect(arrived.length).toBe(2)
    expect(arrived.every((l) => l.actorName === null && l.actorUserId === null)).toBe(true)
    const closed = items.filter((l) => l.action === 'spot_check.closed')
    expect(closed.length).toBe(1)
    expect(closed[0]).toMatchObject({ actorName: null, actorUserId: null, after: { year: 2026 } })
    // Another firm's check on the same household (a client who moved): its request never shows.
    const [elsewhere] = await kit.db
      .select({ id: t.organisation.id })
      .from(t.organisation)
      .where(ne(t.organisation.id, HELIANTHE))
      .limit(1)
    await kit.db
      .update(t.spotCheck)
      .set({ adviserFirmId: elsewhere?.id ?? '' })
      .where(eq(t.spotCheck.id, checkId))
    try {
      const moved = value(
        await holderHistory(kit.db, (await as(JULIEN, closedAt)).rights, holder.id),
      ).items
      expect(moved.filter((l) => l.action === 'spot_check.sent').length).toBe(1)
    } finally {
      await kit.db
        .update(t.spotCheck)
        .set({ adviserFirmId: HELIANTHE })
        .where(eq(t.spotCheck.id, checkId))
    }

    const [other] = await kit.db
      .select({ id: t.holder.id })
      .from(t.holder)
      .where(eq(t.holder.householdId, asked[1]?.id ?? ''))
    if (other) {
      const its = value(await holderHistory(kit.db, (await as(NADIA, closedAt)).rights, other.id))
      expect(its.items.some((l) => l.action === 'spot_check.closed')).toBe(false)
    }
  })
})

describe('one open request a household (D3 v208 `-relance-etats` 6)', () => {
  it('tells BO-51 the household waits on another check, as the relaunch refuses', async () => {
    const id = asked[0]?.id ?? ''
    const staff = await kit.as(PEOPLE.middle, 'backoffice', AFTER)
    const mine = await kit.db
      .select({
        id: t.request.id,
        status: t.request.status,
        checkId: t.spotCheck.id,
        at: t.spotCheck.createdAt,
      })
      .from(t.request)
      .innerJoin(t.spotCheck, eq(t.spotCheck.id, t.request.spotCheckId))
      .where(eq(t.request.householdId, id))
      .orderBy(t.spotCheck.createdAt)
    const [first, last] = [mine[0], mine[mine.length - 1]]
    if (!first || !last || first.id === last.id) throw new Error('two requests expected')
    // The later check's request open again, its check dated first: the household's latest
    // request is the answered one, and the other waits.
    await kit.db.update(t.request).set({ status: 'open' }).where(eq(t.request.id, last.id))
    await kit.db
      .update(t.spotCheck)
      .set({ createdAt: new Date(first.at.getTime() - 60_000) })
      .where(eq(t.spotCheck.id, last.checkId))
    try {
      const read = await firmSpotChecks(kit.db, HELIANTHE, 2026, AFTER)
      const survey = read.households[id]
      expect(survey?.requestId).toBe(first.id)
      expect(survey?.waitingIn).toMatchObject({ year: 2026, dueOn: '2026-12-15' })
      expect(
        refusal(
          await relaunchSpotCheckRequest(kit.db, staff, HELIANTHE, 2026, first.checkId, first.id, {
            body: 'Pouvez-vous compléter ?',
          }),
        ),
      ).toMatchObject({ status: 409 })
    } finally {
      await kit.db.update(t.request).set({ status: last.status }).where(eq(t.request.id, last.id))
      await kit.db
        .update(t.spotCheck)
        .set({ createdAt: last.at })
        .where(eq(t.spotCheck.id, last.checkId))
    }
    expect(
      (await firmSpotChecks(kit.db, HELIANTHE, 2026, AFTER)).households[id]?.waitingIn,
    ).toBeNull()
  })
})
