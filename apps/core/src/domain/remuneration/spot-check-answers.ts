import { and, desc, eq, inArray, isNotNull, isNull, ne } from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Storage } from '../documents/storage'
import { atomically, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { parisDay } from '../payments/calendar'
import { ADVISER_CIVILITY } from '../seed/introductions'
import { record, type Writer } from '../write'
import {
  type Dropped,
  FIRM_REVIEW_REPORT_CATEGORY,
  fileFirmDocument,
  type PreparedFirmFile,
  prepareFirmFile,
} from './billing'
import { firmHeads, isClosed, queueSpotCheckClose } from './spot-checks'

/**
 * BO-51 « Contrôler par sondage », the firm's side (D2 v194 to v196 `PAR-62-sondage`, #850 points
 * 9 to 11): a request reaches the firm, not a person. Its head sees every one, and the adviser
 * who follows the household (its referent) sees that household's; no other adviser, and never
 * the client. Either answers, with a document (the report recorded with the review first, or
 * another one), or with a message alone: either closes the request (D3 v200, point 7).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const BODY_MAX = 2000

/** What the firm reads of a request (D2 v194 9 a): « À fournir », « En retard », then answered. */
export type FirmRequestState = 'to_provide' | 'late' | 'sent' | 'answered' | 'closed'

export type FirmRequestMessage = {
  id: string
  at: string
  by: string | null
  /** 1vest's middle office, or someone of the firm. */
  from: 'onevest' | 'firm'
  body: string
  documents: { id: string; name: string }[]
}

export type FirmSpotRequest = {
  id: string
  checkId: string
  year: number
  householdId: string
  householdName: string | null
  /** The household's only client, whose sheet carries the request (D2 v194 9 a); else null. */
  holderId: string | null
  state: FirmRequestState
  requestedAt: string
  dueOn: string
  answeredOn: string | null
  answeredBy: string | null
  thread: FirmRequestMessage[]
  /** « Le compte rendu enregistré avec la revue » of the check's year, offered first; or null. */
  recorded: { documentId: string; title: string; reviewedOn: string } | null
  /**
   * Who may answer, in the thread's second sentence (D2 v198 15 b): the firm's only head's
   * civility, or `many` with several heads whatever their civilities (« La direction du
   * cabinet »); the household's adviser's and its only client's; whether the only head follows
   * the household himself (« Le dirigeant du cabinet, qui suit le client, peut y répondre »).
   */
  head: 'Mme' | 'M.' | 'many' | null
  adviser: 'Mme' | 'M.' | null
  client: 'Mme' | 'M.' | null
  headFollows: boolean
  /** The day 1vest closed the check, while the request stays closed with no answer (16). */
  closedOn: string | null
}

type Row = {
  request: typeof t.request.$inferSelect
  check: typeof t.spotCheck.$inferSelect
  household: { id: string; name: string | null; firmId: string; referentId: string | null }
}

const civil = (said: string | null | undefined) => (said === 'Mme' || said === 'M.' ? said : null)

/** The firm's requests the session may see: its head's firm, or the households it follows. */
async function visible(
  db: Pick<Database, 'select'>,
  rights: Rights,
  where: { householdId?: string; requestId?: string; open?: boolean },
): Promise<Row[]> {
  if (rights.audience !== 'partner' || rights.firms.length === 0) return []
  const firms = rights.firms.map((f) => f.adviserFirmId)
  const rows = await db
    .select({
      request: t.request,
      check: t.spotCheck,
      household: {
        id: t.household.id,
        name: t.household.name,
        firmId: t.household.adviserFirmId,
        referentId: t.household.referentAdviserId,
      },
    })
    .from(t.request)
    .innerJoin(t.spotCheck, eq(t.spotCheck.id, t.request.spotCheckId))
    .innerJoin(t.household, eq(t.household.id, t.request.householdId))
    .where(
      and(
        isNotNull(t.request.spotCheckId),
        ne(t.request.status, 'cancelled'),
        inArray(t.spotCheck.adviserFirmId, firms),
        where.open ? eq(t.request.status, 'open') : undefined,
        where.householdId ? eq(t.request.householdId, where.householdId) : undefined,
        where.requestId ? eq(t.request.id, where.requestId) : undefined,
      ),
    )
    .orderBy(desc(t.request.createdAt))
  const heads = new Set(
    rights.firms.filter((f) => f.role === 'firm_admin').map((f) => f.adviserFirmId),
  )
  return rows.filter(
    (r) =>
      r.household.firmId === r.check.adviserFirmId &&
      (heads.has(r.check.adviserFirmId) || r.household.referentId === rights.userId),
  )
}

/** The partner's state of a request (D2 v194 11 a, 11 b; v196 « Envoyée » then « Répondue »). */
export function firmState(
  status: string,
  dueOn: string,
  checkClosed: boolean,
  today: string,
): FirmRequestState {
  if (status === 'open') return today >= dueOn ? 'late' : 'to_provide'
  if (status === 'answered') return checkClosed ? 'answered' : 'sent'
  return 'closed'
}

/**
 * `GET /v1/partner/spot-check-requests[?household=]`: the requests of the firm the session sees,
 * the latest first, each with its thread and the report recorded with the household's review.
 */
export async function firmSpotRequests(
  db: Database,
  rights: Rights,
  input: { householdId?: string | null; open?: boolean; now?: Date } = {},
): Promise<Outcome<FirmSpotRequest[]>> {
  if (rights.audience !== 'partner') return notFound()
  if (input.householdId && !UUID.test(input.householdId)) return invalid({ household: 'uuid' })
  const rows = await visible(db, rights, {
    householdId: input.householdId?.toLowerCase(),
    open: input.open,
  })
  return ok(await describe(db, rows, parisDay(input.now ?? new Date())))
}

async function describe(db: Database, rows: Row[], today: string): Promise<FirmSpotRequest[]> {
  if (rows.length === 0) return []
  const ids = rows.map((r) => r.request.id)
  const messages = await db
    .select()
    .from(t.requestMessage)
    .where(inArray(t.requestMessage.requestId, ids))
    .orderBy(t.requestMessage.createdAt)
  const authors = [...new Set(messages.map((m) => m.authorUserId))]
  const users = authors.length
    ? await db
        .select({ id: t.appUser.id, name: t.appUser.displayName })
        .from(t.appUser)
        .where(inArray(t.appUser.id, authors))
    : []
  const members = authors.length
    ? await db
        .select({ userId: t.firmMembership.userId, firmId: t.firmMembership.adviserFirmId })
        .from(t.firmMembership)
        .where(inArray(t.firmMembership.userId, authors))
    : []
  const documentIds = [...new Set(messages.flatMap((m) => m.documentIds))]
  const households = [...new Set(rows.map((r) => r.household.id))]
  const reviews = await db
    .select({
      householdId: t.clientReview.householdId,
      year: t.clientReview.year,
      reviewedOn: t.clientReview.reviewedOn,
      documentId: t.clientReview.reportDocumentId,
    })
    .from(t.clientReview)
    .where(
      and(
        inArray(t.clientReview.householdId, households),
        isNotNull(t.clientReview.reportDocumentId),
      ),
    )
    .orderBy(desc(t.clientReview.reviewedOn))
  const allDocs = [
    ...new Set([...documentIds, ...reviews.flatMap((r) => (r.documentId ? [r.documentId] : []))]),
  ]
  const documents = allDocs.length
    ? await db
        .select({ id: t.document.id, name: t.document.title, firmId: t.document.adviserFirmId })
        .from(t.document)
        .where(
          and(
            inArray(t.document.id, allDocs),
            eq(t.document.class, 'firm'),
            isNull(t.document.deletedAt),
          ),
        )
    : []
  const holders = await db
    .select({ id: t.holder.id, householdId: t.holder.householdId, civility: t.person.civility })
    .from(t.holder)
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .where(inArray(t.holder.householdId, households))
  const referents = [...new Set(rows.flatMap((r) => r.household.referentId ?? []))]
  const advisers = referents.length
    ? await db
        .select({ id: t.appUser.id, civility: t.person.civility })
        .from(t.appUser)
        .leftJoin(t.person, eq(t.person.id, t.appUser.personId))
        .where(inArray(t.appUser.id, referents))
    : []
  // A partner account has no person: the demo's advisers carry their civility (`firmHeads`).
  const adviserOf = (id: string | null) =>
    id ? civil(advisers.find((a) => a.id === id)?.civility ?? ADVISER_CIVILITY.get(id)) : null
  const nameOf = (id: string) => users.find((u) => u.id === id)?.name ?? null
  const firms = [...new Set(rows.map((r) => r.check.adviserFirmId))]
  const heads = new Map(
    await Promise.all(firms.map(async (f) => [f, await firmHeads(db, f)] as const)),
  )
  return rows.map(({ request, check, household }) => {
    const firmId = check.adviserFirmId
    const fromFirm = (userId: string) =>
      members.some((m) => m.userId === userId && m.firmId === firmId)
    const own = messages.filter((m) => m.requestId === request.id)
    const reply = [...own].reverse().find((m) => fromFirm(m.authorUserId))
    const dueOn = request.dueOn ?? check.dueOn
    const recorded = reviews.find(
      (r) =>
        r.householdId === household.id &&
        r.year === check.year &&
        documents.some((d) => d.id === r.documentId && d.firmId === firmId),
    )
    const recordedDoc = documents.find((d) => d.id === recorded?.documentId)
    const only = holders.filter((h) => h.householdId === household.id)
    const firmHeadsOf = heads.get(firmId) ?? []
    const soleHead = firmHeadsOf.length === 1 ? firmHeadsOf[0] : undefined
    const state = firmState(request.status, dueOn, isClosed(check), today)
    return {
      id: request.id,
      checkId: check.id,
      year: check.year,
      householdId: household.id,
      householdName: household.name,
      holderId: only.length === 1 ? (only[0]?.id ?? null) : null,
      state,
      requestedAt: request.createdAt.toISOString(),
      dueOn,
      answeredOn: request.status === 'answered' && reply ? parisDay(reply.createdAt) : null,
      answeredBy: request.status === 'answered' && reply ? nameOf(reply.authorUserId) : null,
      thread: own.map((m) => ({
        id: m.id,
        at: m.createdAt.toISOString(),
        // 1vest writes as itself: a staff member's name never reaches the firm.
        by: fromFirm(m.authorUserId) ? nameOf(m.authorUserId) : null,
        from: fromFirm(m.authorUserId) ? ('firm' as const) : ('onevest' as const),
        body: m.body,
        documents: m.documentIds.flatMap((id) => {
          const d = documents.find((x) => x.id === id && x.firmId === firmId)
          return d ? [{ id: d.id, name: d.name }] : []
        }),
      })),
      recorded:
        recorded?.documentId && recordedDoc
          ? {
              documentId: recorded.documentId,
              title: recordedDoc.name,
              reviewedOn: recorded.reviewedOn,
            }
          : null,
      // Several heads read « La direction du cabinet », even with the same civility (15 b).
      head: firmHeadsOf.length > 1 ? ('many' as const) : civil(soleHead?.civility),
      adviser: adviserOf(household.referentId),
      client: only.length === 1 ? civil(only[0]?.civility) : null,
      headFollows: !!soleHead && soleHead.id === household.referentId,
      closedOn: state === 'closed' && check.closedAt ? parisDay(check.closedAt) : null,
    }
  })
}

/** How the firm answers (D2 v195): the recorded report, another document, or a message alone. */
export const ANSWER_KINDS = ['recorded', 'document', 'message'] as const
export type AnswerKind = (typeof ANSWER_KINDS)[number]

/**
 * `POST /v1/partner/spot-check-requests/{id}/answer` `{ kind, body?, document? }` (D2 v194 9 c,
 * v195 9 c bis): the firm's head or the household's adviser answers an open request. A document
 * is filed under the firm (the household's documents, never shared with the client) in the
 * answer's transaction. The request is answered; the check's closing task follows when it was
 * the last one (D3 v202 `-suite` 5). The firm's timeline keeps « spot_check.answered ».
 */
export async function answerSpotCheckRequest(
  db: Database,
  w: Writer,
  storage: Storage,
  requestId: string,
  input: { kind?: unknown; body?: unknown; document?: Dropped | null },
): Promise<Outcome<{ answeredAt: Date; documents: number }>> {
  if (!UUID.test(requestId)) return notFound()
  const [row] = await visible(db, w.rights, { requestId: requestId.toLowerCase() })
  if (!row) return notFound()
  const kind = ANSWER_KINDS.find((k) => k === input.kind)
  if (!kind) return invalid({ kind: 'recorded_document_or_message' })
  const body = typeof input.body === 'string' ? input.body.trim() : ''
  if (body.length > BODY_MAX) return invalid({ body: 'too_long' })
  if (kind === 'message' && !body) return invalid({ body: 'required' })
  if (row.request.status !== 'open') return wrongStatus(row.request.status)
  const firmId = row.check.adviserFirmId
  let documentId: string | null = null
  let file: PreparedFirmFile | null = null
  if (kind === 'recorded') {
    const [described] = await describe(db, [row], parisDay(w.now))
    if (!described?.recorded) return invalid({ kind: 'no_recorded_report' })
    documentId = described.recorded.documentId
  } else if (kind === 'document') {
    if (!input.document) return invalid({ document: 'required' })
    const prepared = await prepareFirmFile(
      storage,
      firmId,
      FIRM_REVIEW_REPORT_CATEGORY,
      input.document,
    )
    if (!prepared.ok) return prepared
    file = prepared.value
  }
  return atomically(db, async (tx) => {
    const [req] = await tx
      .select({ status: t.request.status })
      .from(t.request)
      .where(eq(t.request.id, row.request.id))
      .for('update')
    if (req?.status !== 'open') return wrongStatus(req?.status ?? 'missing')
    // Filed in the answer's transaction: a refused answer leaves no document behind.
    if (file) {
      const filed = await fileFirmDocument(tx, w, file)
      if (!filed.ok) return filed
      documentId = filed.value
    }
    await tx.insert(t.requestMessage).values({
      requestId: row.request.id,
      authorUserId: w.rights.userId,
      body,
      documentIds: documentId ? [documentId] : [],
      createdAt: w.now,
    })
    await tx
      .update(t.request)
      .set({ status: 'answered', answeredAt: w.now, updatedAt: w.now })
      .where(eq(t.request.id, row.request.id))
    await record(tx, w, {
      subjectType: 'organisation',
      subjectId: firmId,
      action: 'spot_check.answered',
      after: {
        checkId: row.check.id,
        requestId: row.request.id,
        householdId: row.household.id,
        year: row.check.year,
        kind,
        documents: documentId ? 1 : 0,
      },
    })
    await queueSpotCheckClose(tx, w, row.check.id)
    return ok({ answeredAt: w.now, documents: documentId ? 1 : 0 })
  })
}
