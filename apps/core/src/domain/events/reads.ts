import { and, asc, desc, eq, gt, inArray, lt, or, type SQL, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visible, visibleHolder } from '../demo/visitors'
import { parisDay } from '../documents/received'
import { forbidden, invalid, notFound, type Outcome, ok } from '../outcome'
import { decode, encode, holderNames, limitOf, type Page, type PageInput } from '../reads'
import type { Writer } from '../write'
import { NO_PARTIES, type Parties, partiesOf } from './parties'
import {
  adviserUsersOf,
  type EntitlementLine,
  type EventKind,
  type EventStatus,
  firmReadHolders,
  holdersOf,
  type Preview,
  previewConfirmation,
} from './service'

/**
 * What the back office reads of fund events (BO-82, and BO-80 « Paiements à envoyer »): the
 * middle office's, as it enters them. What a holder and an adviser read is in the calendars.
 */

type FundEvent = typeof t.fundEvent.$inferSelect

async function mayManage(db: Database, rights: Rights) {
  const decision = await authorize(db, rights, 'fund_event.manage', { kind: 'house' })
  return decision.allowed ? null : decision.status === 404 ? notFound() : forbidden()
}

const COMING: EventStatus[] = ['announced', 'confirmed']
const PAST: EventStatus[] = ['paid', 'held', 'cancelled']

export type EventAmountShown =
  | { basis: 'per_unit'; perUnit: string }
  | { basis: 'commitment_share'; commitmentShareBp: number }
  | null

const amountOf = (e: FundEvent): EventAmountShown =>
  e.amountBasis === 'per_unit' && e.perUnit
    ? { basis: 'per_unit', perUnit: e.perUnit }
    : e.amountBasis === 'commitment_share' && e.commitmentShareBp
      ? { basis: 'commitment_share', commitmentShareBp: e.commitmentShareBp }
      : null

export type EventSummary = {
  id: string
  fund: { id: string; name: string; shortName: string | null }
  shareClass: { id: string; code: string } | null
  kind: EventKind
  status: EventStatus
  announcedOn: string
  dueDate: string
  amount: EventAmountShown
  /** Invented by the seed on a published fund: « Exemple de démonstration ». */
  example: boolean
  /** Once confirmed: the holders entitled and what they pay or receive, in minor units. */
  holders: number | null
  total: number | null
  currency: string
  /** The payments still expected or to send, and those of them past the due date. */
  open: number
  late: number
  cancelReason: string | null
  /**
   * « Porteurs »: those entitled once confirmed; before, or cancelled before it, the holders it
   * concerns today (D3 v145 `BO-82-echeances`: an assembly's, an amount still to confirm).
   */
  concerned: number
  /** Its payments, and those settled: a call's transfer matched, a distribution's sent. */
  payments: number
  settled: number
  /** « Le 02/11/2026, par vous »: who announced it. */
  createdBy: { id: string; name: string | null } | null
  cancelledAt: Date | null
}

/**
 * BO-82 « Échéances des fonds »: `when=coming` (announced or confirmed), soonest first, or
 * `when=past` (paid, held, cancelled), latest first; `fundId`, `kind`, `status` (« État », one
 * of the `when`'s) and `late=true` (« Paiement en retard »: confirmed, past its day, a payment
 * still expected) narrow it (D3 frame 106).
 */
export async function listFundEvents(
  db: Database,
  rights: Rights,
  input: PageInput & {
    when?: string | null
    fundId?: string | null
    kind?: string | null
    status?: string | null
    late?: string | null
  } = {},
  now = new Date(),
): Promise<Outcome<Page<EventSummary>>> {
  const refused = await mayManage(db, rights)
  if (refused) return refused
  return eventPage(db, input, now)
}

/** An event to come as BO-12 shows it: neither who announced it nor a cancellation's reason. */
export type ComingEvent = Omit<EventSummary, 'createdBy' | 'cancelReason' | 'cancelledAt'>

/**
 * BO-12 « Échéances » (PRD BO-12, every staff role): the events to come, soonest first, as the
 * list reads them. Its caller checks the right: a staff session.
 */
export async function comingEvents(db: Database, now = new Date()): Promise<ComingEvent[]> {
  const items: ComingEvent[] = []
  let cursor: string | null = null
  do {
    const page = await eventPage(db, { when: 'coming', limit: 100, cursor }, now)
    if (!page.ok) return items
    for (const { createdBy: _, cancelReason: __, cancelledAt: ___, ...e } of page.value.items)
      items.push(e)
    cursor = page.value.next
  } while (cursor)
  return items
}

/** The list of BO-82, its input checked; the caller checks the right. */
async function eventPage(
  db: Database,
  input: PageInput & {
    when?: string | null
    fundId?: string | null
    kind?: string | null
    status?: string | null
    late?: string | null
  },
  now: Date,
): Promise<Outcome<Page<EventSummary>>> {
  const when = input.when ?? 'coming'
  if (when !== 'coming' && when !== 'past') return invalid({ when: 'invalid' })
  if (input.kind && !t.fundEventKind.enumValues.includes(input.kind as EventKind))
    return invalid({ kind: 'invalid' })
  if (input.fundId && !/^[0-9a-f-]{36}$/i.test(input.fundId)) return invalid({ fundId: 'invalid' })
  const statuses = when === 'coming' ? COMING : PAST
  if (input.status && !statuses.includes(input.status as EventStatus))
    return invalid({ status: 'invalid' })
  if (input.late && input.late !== 'true') return invalid({ late: 'invalid' })
  const today = parisDay(now)
  const limit = limitOf(input)
  // The cursor carries the due date of the last row (as a day at midnight UTC) and its id.
  const after = decode(input.cursor)
  const afterDay = after?.at.toISOString().slice(0, 10)
  const coming = when === 'coming'
  const where: (SQL | undefined)[] = [
    input.status
      ? eq(t.fundEvent.status, input.status as EventStatus)
      : inArray(t.fundEvent.status, statuses),
    input.late
      ? and(
          eq(t.fundEvent.status, 'confirmed'),
          lt(t.fundEvent.dueDate, today),
          sql`EXISTS (SELECT 1 FROM app.event_entitlement n
                JOIN app.payment p ON p.entitlement_id = n.id
               WHERE n.fund_event_id = ${t.fundEvent.id} AND p.status::text = 'expected')`,
        )
      : undefined,
    input.fundId ? eq(t.fundEvent.fundId, input.fundId) : undefined,
    input.kind ? eq(t.fundEvent.kind, input.kind as EventKind) : undefined,
  ]
  if (after && afterDay) {
    where.push(
      coming
        ? or(
            gt(t.fundEvent.dueDate, afterDay),
            and(eq(t.fundEvent.dueDate, afterDay), gt(t.fundEvent.id, after.id)),
          )
        : or(
            lt(t.fundEvent.dueDate, afterDay),
            and(eq(t.fundEvent.dueDate, afterDay), lt(t.fundEvent.id, after.id)),
          ),
    )
  }
  const rows = await db
    .select({
      event: t.fundEvent,
      fundName: t.fund.name,
      fundShortName: t.fund.shortName,
      classCode: t.shareClass.code,
      authorName: t.appUser.displayName,
    })
    .from(t.fundEvent)
    .innerJoin(t.fund, eq(t.fund.id, t.fundEvent.fundId))
    .leftJoin(t.shareClass, eq(t.shareClass.id, t.fundEvent.shareClassId))
    .leftJoin(t.appUser, eq(t.appUser.id, t.fundEvent.createdBy))
    .where(and(...where))
    .orderBy(
      coming ? asc(t.fundEvent.dueDate) : desc(t.fundEvent.dueDate),
      coming ? asc(t.fundEvent.id) : desc(t.fundEvent.id),
    )
    .limit(limit + 1)
  const pageRows = rows.slice(0, limit)
  const totals = await totalsOf(
    db,
    pageRows.map((r) => r.event),
    today,
  )
  const concerned = await concernedOf(
    db,
    pageRows.map((r) => r.event).filter((e) => !totals.has(e.id)),
  )
  const items = pageRows.map((r) => ({
    ...summary(r.event, r, totals.get(r.event.id), concerned.get(r.event.id) ?? 0),
  }))
  const last = pageRows.at(-1)
  return ok({
    items,
    next:
      rows.length > limit && last
        ? Buffer.from(`${last.event.dueDate}T00:00:00.000Z|${last.event.id}`).toString('base64url')
        : null,
  })
}

type Totals = {
  holders: number
  total: number
  open: number
  late: number
  payments: number
  settled: number
}

/** Settled: a call's transfer matched, a distribution's payment sent. */
const SETTLED = ['matched', 'sent'] as const

/** Per event without entitlements: the holders it concerns today, as N17 counted them. */
async function concernedOf(db: Database, events: FundEvent[]) {
  const out = new Map<string, number>()
  for (const e of events) out.set(e.id, (await holdersOf(db, e)).length)
  return out
}

/** Per event: holders entitled, their total, the payments still open and those late. */
async function totalsOf(db: Database, events: FundEvent[], today: string) {
  const byId = new Map<string, Totals>()
  const ids = events.map((e) => e.id)
  if (ids.length === 0) return byId
  const rows = await db
    .select({
      eventId: t.eventEntitlement.fundEventId,
      holders: sql<number>`count(DISTINCT ${t.eventEntitlement.holderId})::int`,
      total: sql<number>`coalesce(sum(${t.eventEntitlement.amount}), 0)::bigint`,
      open: sql<number>`count(*) FILTER (WHERE ${t.payment.status}::text = 'expected')::int`,
      payments: sql<number>`count(${t.payment.id})::int`,
      settled: sql<number>`count(*) FILTER (WHERE ${t.payment.status}::text IN ('matched', 'sent'))::int`,
    })
    .from(t.eventEntitlement)
    .leftJoin(t.payment, eq(t.payment.entitlementId, t.eventEntitlement.id))
    .where(inArray(t.eventEntitlement.fundEventId, ids))
    .groupBy(t.eventEntitlement.fundEventId)
  for (const r of rows) {
    const e = events.find((x) => x.id === r.eventId) as FundEvent
    const open = Number(r.open)
    byId.set(r.eventId, {
      holders: Number(r.holders),
      total: Number(r.total),
      open,
      late: e.status === 'confirmed' && e.dueDate < today ? open : 0,
      payments: Number(r.payments),
      settled: Number(r.settled),
    })
  }
  return byId
}

function summary(
  e: FundEvent,
  names: {
    fundName: string
    fundShortName: string | null
    classCode: string | null
    authorName: string | null
  },
  totals: Totals | undefined,
  concerned: number,
): EventSummary {
  return {
    id: e.id,
    fund: { id: e.fundId, name: names.fundName, shortName: names.fundShortName },
    shareClass:
      e.shareClassId && names.classCode ? { id: e.shareClassId, code: names.classCode } : null,
    kind: e.kind,
    status: e.status,
    announcedOn: e.announcedOn,
    dueDate: e.dueDate,
    amount: amountOf(e),
    example: e.example,
    holders: totals ? totals.holders : null,
    total: totals ? totals.total : null,
    currency: 'EUR',
    open: totals?.open ?? 0,
    late: totals?.late ?? 0,
    cancelReason: e.cancelReason,
    concerned: totals ? totals.holders : concerned,
    payments: totals?.payments ?? 0,
    settled: totals?.settled ?? 0,
    createdBy: e.createdBy ? { id: e.createdBy, name: names.authorName } : null,
    cancelledAt: e.cancelledAt,
  }
}

export type EntitlementShown = {
  id: string
  holder: { id: string; name: string }
  shareClass: { id: string; code: string; unitDecimals: number } | null
  /** Per unit: the units its direct orders bought, or the others (open point 24 b). */
  origin: 'direct' | 'advised' | null
  unitsScaled: number | null
  commitmentId: string | null
  commitmentAmount: number | null
  amount: number
  currency: string
  payment: {
    id: string
    direction: 'incoming' | 'outgoing'
    status: string
    reference: string
    late: boolean
    method: 'transfer' | 'direct_debit'
    /** « Virement reçu le 03/11/2026 », « Envoyé le … »: when it was received or sent. */
    settledAt: Date | null
  } | null
  /** The holder's copy of the notice, filed at the confirmation (« Voir l'avis de … »). */
  noticeId: string | null
} & Parties

export type EventDetail = EventSummary & {
  /** « PDF, 180 Ko. Déposée le 12/10/2026 par vous » (D3 v145 `BO-82-assemblee`). */
  notice: {
    id: string
    title: string
    mimeType: string
    sizeBytes: number
    uploadedAt: Date
    uploadedBy: { id: string; name: string } | null
  } | null
  /**
   * « Annoncée. Le 20/10/2026, par Sarah B. Sans montant »: the amount it was announced with,
   * as `fund_event.announced` wrote it (null: none, or an event entered before it was written).
   */
  announcedAmount: EventAmountShown
  confirmedAt: Date | null
  /** « Confirmée. Le 10/11/2026, par Sarah B. »: the actor of `fund_event.confirmed`. */
  confirmedBy: { id: string; name: string } | null
  closedAt: Date | null
  /**
   * « Marquée le 12/11/2026, par Sarah B. », « Payée. Le 04/12/2026, par Sarah B. »: the actor of
   * `fund_event.held` or `fund_event.paid` (D3 v153), null when none was written.
   */
  closedBy: { id: string; name: string } | null
  cancelledBy: { id: string; name: string } | null
  /** « 4 avis classés »: the holders' copies of the notice. */
  noticesFiled: number
  entitlements: EntitlementShown[]
  /**
   * Before any entitlement (announced, or an assembly): the holders it concerns, and whether N17
   * reached a user of each, and when (D3 frame 112, « Porteurs convoqués », « Prévenu »).
   */
  convoked: {
    holder: { id: string; name: string }
    told: boolean
    toldAt: Date | null
    group: { id: string; name: string } | null
  }[]
}

/** BO-82, one event: its facts, its notice and, once confirmed, the amount of each holder. */
export async function getFundEvent(
  db: Database,
  rights: Rights,
  id: string,
  now = new Date(),
): Promise<Outcome<EventDetail>> {
  const refused = await mayManage(db, rights)
  if (refused) return refused
  if (!/^[0-9a-f-]{36}$/i.test(id)) return notFound()
  const [row] = await db
    .select({
      event: t.fundEvent,
      fundName: t.fund.name,
      fundShortName: t.fund.shortName,
      classCode: t.shareClass.code,
      notice: {
        title: t.document.title,
        mimeType: t.document.mimeType,
        sizeBytes: t.document.sizeBytes,
        publishedAt: t.document.publishedAt,
        createdAt: t.document.createdAt,
        uploadedBy: t.document.uploadedBy,
        sha256: t.document.sha256,
      },
      authorName: t.appUser.displayName,
    })
    .from(t.fundEvent)
    .innerJoin(t.fund, eq(t.fund.id, t.fundEvent.fundId))
    .leftJoin(t.shareClass, eq(t.shareClass.id, t.fundEvent.shareClassId))
    .leftJoin(t.document, eq(t.document.id, t.fundEvent.noticeDocumentId))
    .leftJoin(t.appUser, eq(t.appUser.id, t.fundEvent.createdBy))
    .where(eq(t.fundEvent.id, id))
  if (!row) return notFound()
  const e = row.event
  const today = parisDay(now)
  const lines = await db
    .select({
      ent: t.eventEntitlement,
      classCode: t.shareClass.code,
      unitDecimals: t.shareClass.unitDecimals,
      payment: {
        id: t.payment.id,
        direction: t.payment.direction,
        status: t.payment.status,
        reference: t.payment.reference,
        method: t.payment.method,
        receivedAt: t.payment.receivedAt,
        matchedAt: t.payment.matchedAt,
        sentAt: t.payment.sentAt,
      },
    })
    .from(t.eventEntitlement)
    .leftJoin(t.shareClass, eq(t.shareClass.id, t.eventEntitlement.shareClassId))
    .leftJoin(t.payment, eq(t.payment.entitlementId, t.eventEntitlement.id))
    .where(eq(t.eventEntitlement.fundEventId, e.id))
  const entitled = [...new Set(lines.map((l) => l.ent.holderId))]
  const names = await holderNames(db, entitled)
  const parties = await partiesOf(db, entitled)
  const copies = await noticeCopiesOf(db, e, row.notice?.sha256 ?? null, entitled)
  const late = (status: string | undefined) =>
    e.status === 'confirmed' && status === 'expected' && e.dueDate < today
  const entitlements: EntitlementShown[] = lines
    .map((l) => ({
      ...(parties.get(l.ent.holderId) ?? NO_PARTIES),
      noticeId: copies.get(l.ent.holderId) ?? null,
      id: l.ent.id,
      holder: { id: l.ent.holderId, name: names.get(l.ent.holderId) ?? '' },
      shareClass:
        l.ent.shareClassId && l.classCode !== null && l.unitDecimals !== null
          ? { id: l.ent.shareClassId, code: l.classCode, unitDecimals: l.unitDecimals }
          : null,
      origin: l.ent.origin as 'direct' | 'advised' | null,
      unitsScaled: l.ent.unitsScaled,
      commitmentId: l.ent.commitmentId,
      commitmentAmount: l.ent.commitmentAmount,
      amount: l.ent.amount,
      currency: l.ent.currency,
      payment: l.payment
        ? {
            id: l.payment.id,
            direction: l.payment.direction,
            status: l.payment.status,
            reference: l.payment.reference,
            late: late(l.payment.status),
            method: l.payment.method,
            settledAt: l.payment.sentAt ?? l.payment.receivedAt ?? l.payment.matchedAt,
          }
        : null,
    }))
    .sort(
      (a, b) =>
        a.holder.name.localeCompare(b.holder.name, 'fr') ||
        (a.origin ?? '').localeCompare(b.origin ?? '') ||
        a.amount - b.amount,
    )
  const totals: Totals | undefined =
    entitlements.length === 0
      ? undefined
      : {
          holders: new Set(entitlements.map((l) => l.holder.id)).size,
          total: entitlements.reduce((s, l) => s + l.amount, 0),
          open: entitlements.filter((l) => l.payment?.status === 'expected').length,
          late: entitlements.filter((l) => l.payment?.late).length,
          payments: entitlements.filter((l) => l.payment).length,
          settled: entitlements.filter((l) =>
            (SETTLED as readonly string[]).includes(l.payment?.status ?? ''),
          ).length,
        }
  let convoked: EventDetail['convoked'] = []
  if (entitlements.length === 0 && e.status !== 'cancelled') {
    const ids = await holdersOf(db, e)
    const named = await holderNames(db, ids)
    const groups = await partiesOf(db, ids)
    // The first N17 that reached a user of each holder: « Prévenu le 12/10/2026 ».
    const told = new Map(
      ids.length === 0
        ? []
        : (
            await db.execute<{ holder_id: string; told_at: Date | string }>(sql`
              SELECT h.id AS holder_id, min(n.created_at) AS told_at FROM app.holder h
                JOIN app.access_grant g ON g.holder_id = h.id OR g.client_group_id = h.client_group_id
                JOIN app.notification n ON n.recipient_user_id = g.user_id
               WHERE h.id IN (${sql.join(
                 ids.map((id) => sql`${id}`),
                 sql`, `,
               )}) AND n.subject_id = ${e.id} AND n.code = 'N17'
               GROUP BY h.id`)
          ).rows.map((r) => [r.holder_id, new Date(r.told_at)] as const),
    )
    convoked = ids
      .map((id) => ({
        holder: { id, name: named.get(id) ?? '' },
        told: told.has(id),
        toldAt: told.get(id) ?? null,
        group: groups.get(id)?.group ?? null,
      }))
      .sort((a, b) => a.holder.name.localeCompare(b.holder.name, 'fr'))
  }
  const users = await userNames(
    db,
    [row.notice?.uploadedBy, e.cancelledBy].filter((x): x is string => !!x),
  )
  const steps = await db
    .select({
      action: t.timelineEvent.action,
      id: t.timelineEvent.actorUserId,
      name: t.appUser.displayName,
      after: t.timelineEvent.after,
    })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'fund_event'),
        eq(t.timelineEvent.subjectId, e.id),
        inArray(t.timelineEvent.action, [
          'fund_event.announced',
          'fund_event.confirmed',
          'fund_event.paid',
          'fund_event.held',
        ]),
      ),
    )
    .orderBy(asc(t.timelineEvent.seq))
  const confirmed = steps.find((x) => x.action === 'fund_event.confirmed')
  // Only a paid or held event has such a step: `fund_event.${status}` finds none otherwise.
  // Who closed it: the row that made it paid or held, never the announcement's.
  const closed =
    e.status === 'paid' || e.status === 'held'
      ? steps.find((x) => x.action === `fund_event.${e.status}`)
      : undefined
  const announced = steps.find((x) => x.action === 'fund_event.announced')?.after as
    | { amountBasis?: string | null; perUnit?: string | null; commitmentShareBp?: number | null }
    | null
    | undefined
  const named = (id: string | null | undefined) => {
    const name = id ? users.get(id) : undefined
    return id && name !== undefined ? { id, name } : null
  }
  return ok({
    ...summary(
      e,
      row,
      totals,
      e.status === 'cancelled' && !totals ? (await holdersOf(db, e)).length : convoked.length,
    ),
    convoked,
    notice:
      e.noticeDocumentId && row.notice?.title
        ? {
            id: e.noticeDocumentId,
            title: row.notice.title,
            mimeType: row.notice.mimeType,
            sizeBytes: row.notice.sizeBytes,
            uploadedAt: row.notice.createdAt,
            uploadedBy: named(row.notice.uploadedBy),
          }
        : null,
    announcedAmount: announced ? amountOf(announced as FundEvent) : null,
    confirmedAt: e.confirmedAt,
    confirmedBy:
      confirmed?.id && confirmed.name !== null ? { id: confirmed.id, name: confirmed.name } : null,
    closedAt: e.closedAt,
    closedBy: closed?.id && closed.name !== null ? { id: closed.id, name: closed.name } : null,
    cancelledBy: named(e.cancelledBy),
    noticesFiled: copies.size,
    entitlements,
  })
}

/** Display names of staff users (who deposited a notice, who cancelled). */
async function userNames(db: Database, ids: readonly string[]) {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return new Map<string, string>()
  const rows = await db
    .select({ id: t.appUser.id, name: t.appUser.displayName })
    .from(t.appUser)
    .where(inArray(t.appUser.id, unique))
  return new Map(rows.map((r) => [r.id, r.name]))
}

/**
 * Each holder's copy of the notice, as `fileNotice` files it at the confirmation: a personal
 * document of the fund, from `fund_event`, the same file, written in the same transaction.
 */
async function noticeCopiesOf(
  db: Database,
  e: FundEvent,
  sha256: string | null,
  holderIds: readonly string[],
) {
  const out = new Map<string, string>()
  if (!sha256 || !e.confirmedAt || holderIds.length === 0) return out
  const rows = await db
    .select({ id: t.document.id, holderId: t.document.holderId })
    .from(t.document)
    .where(
      and(
        eq(t.document.class, 'personal'),
        eq(t.document.source, 'fund_event'),
        eq(t.document.fundId, e.fundId),
        eq(t.document.sha256, sha256),
        eq(t.document.createdAt, e.confirmedAt),
        inArray(t.document.holderId, [...holderIds]),
        sql`${t.document.deletedAt} IS NULL`,
      ),
    )
    .orderBy(asc(t.document.id))
  for (const r of rows) if (r.holderId && !out.has(r.holderId)) out.set(r.holderId, r.id)
  return out
}

export type PreviewShown = Omit<Preview, 'lines'> & {
  lines: (EntitlementLine & Parties)[]
}

/**
 * BO-82 « Confirmer », its preview as D3 v145 `BO-82-confirmation` draws it: each holder's
 * amount with its adviser and firm (« Conseiller et cabinet »), nothing written.
 */
export async function previewShown(
  db: Database,
  w: Writer,
  id: string,
  amount: unknown,
): Promise<Outcome<PreviewShown>> {
  const preview = await previewConfirmation(db, w, id, amount)
  if (!preview.ok) return preview
  const parties = await partiesOf(
    db,
    preview.value.lines.map((l) => l.holderId),
  )
  return ok({
    ...preview.value,
    lines: preview.value.lines.map((l) => ({ ...l, ...(parties.get(l.holderId) ?? NO_PARTIES) })),
  })
}

/**
 * BO-82 « Annoncer une échéance », « Qui verra l'échéance »: the holders an event on this fund,
 * class and kind would reach, and their advisers' firms, before it is announced.
 */
export async function eventAudience(
  db: Database,
  rights: Rights,
  input: { fundId: string; shareClassId?: string | null; kind: string },
): Promise<Outcome<{ holders: number; advisers: number; firms: number }>> {
  const refused = await mayManage(db, rights)
  if (refused) return refused
  if (!/^[0-9a-f-]{36}$/i.test(input.fundId)) return invalid({ fundId: 'invalid' })
  if (input.shareClassId && !/^[0-9a-f-]{36}$/i.test(input.shareClassId))
    return invalid({ shareClassId: 'invalid' })
  if (!t.fundEventKind.enumValues.includes(input.kind as EventKind))
    return invalid({ kind: 'invalid' })
  const ids = await holdersOf(db, {
    fundId: input.fundId,
    shareClassId: input.shareClassId ?? null,
    kind: input.kind as EventKind,
  } as FundEvent)
  // The advisers and firms N17 would reach: those that read the holder's stake (24 a).
  const read = [
    ...(await firmReadHolders(
      db,
      {
        id: '00000000-0000-0000-0000-000000000000',
        kind: input.kind as EventKind,
        fundId: input.fundId,
        shareClassId: input.shareClassId ?? null,
      },
      ids,
    )),
  ]
  const advisers = await adviserUsersOf(db, read)
  const firms =
    read.length === 0
      ? []
      : await db
          .selectDistinct({ firm: t.holder.adviserFirmId })
          .from(t.holder)
          .where(and(inArray(t.holder.id, read), sql`${t.holder.adviserFirmId} IS NOT NULL`))
  return ok({ holders: ids.length, advisers: advisers.length, firms: firms.length })
}

export type PaymentObject = 'distribution' | 'retro_statement' | 'refund' | 'redemption'

/**
 * One row of BO-80 « Paiements à envoyer » (D3 v145, BO-80-a-envoyer): a distribution's payment
 * to a holder, or a retrocession statement's to its firm (#430), « Compte de facturation du
 * cabinet », taxes included. `dueDate` is « À payer le »: the event's day, or the day the
 * statement was approved, from which it is payable. `sentBy` is who sent it (« par Sarah B. »).
 * A surplus refunded to its payer (`refundSurplus`) is listed as sent only (#508): its payment
 * keeps its own status, `refunded`; `sentAt` and `sentBy` are when and by whom it was refunded.
 * A redemption executed (BO-83) pays its holder within a month of its NAV (VCE 3 article
 * 10.3): « À payer le » is that day, « Paiement au plus tard le » of BO-83.
 */
export type PaymentToSend = {
  id: string
  reference: string
  object: PaymentObject
  status: 'expected' | 'sent'
  amount: number
  currency: string
  dueDate: string
  sentAt: Date | null
  sentBy: { id: string; name: string } | null
  /** A distribution's. */
  holder: { id: string; name: string } | null
  event: { id: string; kind: EventKind; dueDate: string; example: boolean } | null
  fund: { id: string; name: string; shortName: string | null } | null
  /** A distribution's class (« part A »), from its entitlement; a refund's, from its order. */
  shareClass: { id: string; code: string } | null
  /** A refund's order: « Remboursement du trop-perçu », its reference. */
  subscription: { id: string; reference: string } | null
  /** A redemption's request: « Rachat RACH-2026-00007 », executed at the NAV of `navDate`. */
  redemption: { id: string; reference: string | null; navDate: string | null } | null
  /** A statement's. */
  firm: { id: string; name: string } | null
  statement: {
    id: string
    number: string
    periodStart: string
    periodEnd: string
    approvedOn: string | null
  } | null
}

const OBJECTS: readonly PaymentObject[] = [
  'distribution',
  'retro_statement',
  'refund',
  'redemption',
]

/**
 * BO-80 « Paiements à envoyer » (`status=expected`, soonest due first) and the payments sent
 * (`status=sent`, latest first): a distribution's payments and the statements approved (#430),
 * each sent by « Simuler l'envoi »; a surplus refunded, among the payments sent only; `object`
 * keeps one of them (D3's filter « Objet »). Paged by cursor, as every list of the domain API.
 */
export async function listPaymentsToSend(
  db: Database,
  rights: Rights,
  input: PageInput & { status?: string | null; object?: string | null } = {},
): Promise<Outcome<Page<PaymentToSend>>> {
  const refused = await mayManage(db, rights)
  if (refused) return refused
  const status = input.status ?? 'expected'
  if (status !== 'expected' && status !== 'sent') return invalid({ status: 'invalid' })
  const object = input.object ?? null
  if (object !== null && !OBJECTS.includes(object as PaymentObject)) {
    return invalid({ object: 'invalid' })
  }
  const toSend = status === 'expected'
  const limit = limitOf(input)
  // « À payer le »: the event's day, or the Paris day the statement was approved.
  // A refund is due and sent the day it was refunded (`matchedAt`, as `refundSurplus` writes it).
  // A redemption, a month after its NAV, as `paymentBy` (a month's end when the day lacks).
  // Its NAV's day, or its run's for a value entered for a guided journey (D3 v206).
  const navDay = sql<
    string | null
  >`coalesce(${t.nav.date}, (SELECT r.nav_date FROM app.redemption_run r WHERE r.id = ${t.redemptionRequest.runId} AND ${t.redemptionRequest.operationId} IS NOT NULL))`
  const due = sql<string>`coalesce(${t.fundEvent.dueDate}, (${t.retroStatement.approvedAt} AT TIME ZONE 'Europe/Paris')::date, (${navDay} + interval '1 month')::date, (${t.payment.matchedAt} AT TIME ZONE 'Europe/Paris')::date)`
  const sentOn = sql<Date>`coalesce(${t.payment.sentAt}, ${t.payment.matchedAt})`
  // The cursor carries the last row's due day (at midnight UTC) or the time it was sent, and id.
  const after = decode(input.cursor)
  const afterDay = after?.at.toISOString().slice(0, 10)
  const distribution = and(
    sql`${t.payment.entitlementId} IS NOT NULL`,
    sql`${t.payment.status}::text = ${status}`,
    toSend ? eq(t.fundEvent.status, 'confirmed') : undefined,
  )
  const statement = and(
    sql`${t.payment.retroStatementId} IS NOT NULL`,
    sql`${t.payment.status}::text = ${status}`,
    toSend ? eq(t.retroStatement.status, 'approved') : undefined,
  )
  // A refund is never « À envoyer »: it was sent when it was written.
  const refund = toSend
    ? sql`false`
    : and(sql`${t.payment.subscriptionId} IS NOT NULL`, eq(t.payment.status, 'refunded'))
  const redemption = and(
    sql`${t.redemptionRequest.id} IS NOT NULL`,
    sql`${t.payment.status}::text = ${status}`,
  )
  const rows = await db
    .select({
      payment: t.payment,
      due,
      holderId: t.eventEntitlement.holderId,
      event: t.fundEvent,
      fundName: t.fund.name,
      fundShortName: t.fund.shortName,
      statement: t.retroStatement,
      firmName: t.organisation.legalName,
      fundId: t.fund.id,
      classId: t.shareClass.id,
      classCode: t.shareClass.code,
      subscription: { id: t.subscription.id, reference: t.subscription.reference },
      subscriberId: t.subscription.holderId,
      redemption: {
        id: t.redemptionRequest.id,
        reference: t.redemptionRequest.reference,
        navDate: navDay,
      },
      redeemerId: t.redemptionRequest.holderId,
      sentOn,
    })
    .from(t.payment)
    .leftJoin(t.eventEntitlement, eq(t.eventEntitlement.id, t.payment.entitlementId))
    .leftJoin(t.fundEvent, eq(t.fundEvent.id, t.eventEntitlement.fundEventId))
    .leftJoin(t.retroStatement, eq(t.retroStatement.id, t.payment.retroStatementId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.retroStatement.adviserFirmId))
    .leftJoin(t.subscription, eq(t.subscription.id, t.payment.subscriptionId))
    .leftJoin(t.redemptionRequest, eq(t.redemptionRequest.operationId, t.payment.operationId))
    .leftJoin(t.nav, eq(t.nav.id, t.redemptionRequest.navId))
    // A distribution's class and fund are its entitlement's; a refund's, its order's (D3 v153
    // BO-80: « Souscription SOUS-…, 1vest Capital Europe 3, part A »); a redemption's,
    // its request's.
    .leftJoin(
      t.shareClass,
      eq(
        t.shareClass.id,
        sql`coalesce(${t.eventEntitlement.shareClassId}, ${t.subscription.shareClassId}, ${t.redemptionRequest.shareClassId})`,
      ),
    )
    .leftJoin(t.fund, eq(t.fund.id, sql`coalesce(${t.fundEvent.fundId}, ${t.shareClass.fundId})`))
    .where(
      and(
        eq(t.payment.direction, 'outgoing'),
        // The display filter of the guided journeys (PRD 50, 6.2): a refund or a redemption of
        // another visitor's order or client. A distribution and a statement are everyone's (6.6).
        visible([t.subscription.visitorId, t.redemptionRequest.visitorId]),
        visibleHolder(sql`coalesce(${t.subscription.holderId}, ${t.redemptionRequest.holderId})`),
        object === 'distribution'
          ? distribution
          : object === 'retro_statement'
            ? statement
            : object === 'refund'
              ? refund
              : object === 'redemption'
                ? redemption
                : or(distribution, statement, refund, redemption),
        after && afterDay
          ? toSend
            ? or(
                sql`${due} > ${afterDay}::date`,
                and(sql`${due} = ${afterDay}::date`, gt(t.payment.id, after.id)),
              )
            : or(
                sql`${sentOn} < ${after.at.toISOString()}::timestamptz`,
                and(
                  sql`${sentOn} = ${after.at.toISOString()}::timestamptz`,
                  lt(t.payment.id, after.id),
                ),
              )
          : undefined,
      ),
    )
    .orderBy(toSend ? asc(due) : desc(sentOn), toSend ? asc(t.payment.id) : desc(t.payment.id))
    .limit(limit + 1)
  const pageRows = rows.slice(0, limit)
  const last = pageRows.at(-1)
  const next =
    rows.length > limit && last
      ? toSend
        ? Buffer.from(`${dayOf(last.due)}T00:00:00.000Z|${last.payment.id}`).toString('base64url')
        : encode(dateOf(last.sentOn), last.payment.id)
      : null
  const holderOf = (r: (typeof pageRows)[number]) => r.holderId ?? r.subscriberId ?? r.redeemerId
  const holderIds = [...new Set(pageRows.flatMap((r) => holderOf(r) ?? []))]
  const names = await holderNames(db, holderIds)
  const senders = toSend
    ? new Map<string, { id: string; name: string }>()
    : await sentBy(db, pageRows)
  return ok({
    next,
    items: pageRows.map((r): PaymentToSend => {
      const base = {
        id: r.payment.id,
        reference: r.payment.reference,
        status: status as 'expected' | 'sent',
        amount: r.payment.expectedAmount,
        currency: r.payment.currency,
        dueDate: dayOf(r.due),
        sentAt: toSend ? r.payment.sentAt : dateOf(r.sentOn),
        sentBy: senders.get(r.payment.id) ?? null,
        shareClass: null,
        subscription: null,
        redemption: null,
      }
      if (r.statement) {
        return {
          ...base,
          object: 'retro_statement',
          holder: null,
          event: null,
          fund: null,
          firm: { id: r.statement.adviserFirmId, name: r.firmName ?? '' },
          statement: {
            id: r.statement.id,
            number: r.statement.number,
            periodStart: r.statement.periodStart,
            periodEnd: r.statement.periodEnd,
            approvedOn: r.statement.approvedAt ? parisDay(r.statement.approvedAt) : null,
          },
        }
      }
      if (r.redemption?.id) {
        const holderId = r.redeemerId as string
        return {
          ...base,
          object: 'redemption',
          holder: { id: holderId, name: names.get(holderId) ?? '' },
          event: null,
          fund: r.fundId
            ? { id: r.fundId, name: r.fundName ?? '', shortName: r.fundShortName }
            : null,
          shareClass: r.classId && r.classCode ? { id: r.classId, code: r.classCode } : null,
          redemption: {
            id: r.redemption.id,
            reference: r.redemption.reference,
            navDate: r.redemption.navDate ? dayOf(r.redemption.navDate) : null,
          },
          firm: null,
          statement: null,
        }
      }
      if (r.subscription?.id) {
        const holderId = r.subscriberId as string
        return {
          ...base,
          object: 'refund',
          holder: { id: holderId, name: names.get(holderId) ?? '' },
          event: null,
          fund: r.fundId
            ? { id: r.fundId, name: r.fundName ?? '', shortName: r.fundShortName }
            : null,
          shareClass: r.classId && r.classCode ? { id: r.classId, code: r.classCode } : null,
          subscription: r.subscription,
          firm: null,
          statement: null,
        }
      }
      const e = r.event as FundEvent
      const holderId = r.holderId as string
      return {
        ...base,
        object: 'distribution',
        holder: { id: holderId, name: names.get(holderId) ?? '' },
        event: { id: e.id, kind: e.kind, dueDate: e.dueDate, example: e.example },
        fund: { id: e.fundId, name: r.fundName ?? '', shortName: r.fundShortName },
        shareClass: r.classId && r.classCode ? { id: r.classId, code: r.classCode } : null,
        firm: null,
        statement: null,
      }
    }),
  })
}

/** A timestamp read through `sql` comes back as a string or a Date: a Date, either way. */
function dateOf(v: unknown): Date {
  return v instanceof Date ? v : new Date(String(v))
}

/** A date column read through `sql` comes back as a string or a Date: its day, either way. */
function dayOf(v: unknown): string {
  return v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10)
}

/**
 * Who sent each payment (« Le 10/11/2026, par Sarah B. »): the actor of `payment.sent` for a
 * distribution's, of `retro_statement.paid` for a statement's (BO-84 « Payer » or BO-80).
 */
async function sentBy(
  db: Database,
  rows: readonly { payment: typeof t.payment.$inferSelect; statement: { id: string } | null }[],
) {
  const out = new Map<string, { id: string; name: string }>()
  const byPayment = rows.filter((r) => !r.statement).map((r) => r.payment.id)
  const byStatement = new Map(
    rows.flatMap((r) => (r.statement ? [[r.statement.id, r.payment.id] as const] : [])),
  )
  const conditions: SQL[] = []
  if (byPayment.length > 0) {
    conditions.push(
      and(
        eq(t.timelineEvent.subjectType, 'payment'),
        inArray(t.timelineEvent.action, ['payment.sent', 'payment.surplus_refunded']),
        inArray(t.timelineEvent.subjectId, byPayment),
      ) as SQL,
    )
  }
  if (byStatement.size > 0) {
    conditions.push(
      and(
        eq(t.timelineEvent.subjectType, 'retro_statement'),
        eq(t.timelineEvent.action, 'retro_statement.paid'),
        inArray(t.timelineEvent.subjectId, [...byStatement.keys()]),
      ) as SQL,
    )
  }
  if (conditions.length === 0) return out
  const acts = await db
    .select({
      subjectId: t.timelineEvent.subjectId,
      userId: t.timelineEvent.actorUserId,
      name: t.appUser.displayName,
    })
    .from(t.timelineEvent)
    .innerJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(or(...conditions))
    .orderBy(asc(t.timelineEvent.seq))
  for (const a of acts) {
    if (!a.userId) continue
    const paymentId = byStatement.get(a.subjectId) ?? a.subjectId
    out.set(paymentId, { id: a.userId, name: a.name })
  }
  return out
}
