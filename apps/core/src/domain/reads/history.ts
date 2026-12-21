import { and, asc, eq, inArray, ne, or, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import { CONTACT_REQUESTED, CONTACT_TASK } from '../assisted/lines'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { notFound, type Outcome, ok } from '../outcome'
import { DRAFT_SAVED } from '../suitability/service'
import {
  decode,
  encode,
  holderNames,
  limitOf,
  linesOf,
  type Page,
  type PageInput,
  sideOf,
  timeline,
} from '.'
import { firmReadsSwitchLine, joinedFirmAt, SWITCH_ACTIONS } from './switch'

const HOUSEHOLD_LINES: readonly string[] = ['holder.household_joined', 'holder.household_left']

/**
 * The lines of a redemption request its firm reads in PAR-21 « Activité » (D2 v180 4 and 5,
 * #739): its draft created and withdrawn (lines the client never reads), sent, confirmed or
 * cancelled by the client, centralised, executed in whole, in part or not. A draft's saves get no
 * line: the client only sees the version sent, and the register keeps every save for staff.
 */
export const FIRM_REDEMPTION_LINES: readonly string[] = [
  'redemption.drafted',
  'redemption.prepared',
  'redemption.confirmed',
  'redemption.cancelled',
  'redemption.centralised',
  'redemption.executed',
  'redemption.partly_executed',
  'redemption.not_executed',
]

/**
 * The fields of a redemption line's `after` a firm reads: a step's status, and an execution's
 * notice. A centralisation's estimate and ratio stay the middle office's, as the request's read
 * gives the firm none of them before execution.
 */
const FIRM_REDEMPTION_FIELDS = ['status', 'servedScaled', 'paidAmount', 'navDate'] as const
const EXECUTED: readonly string[] = ['redemption.executed', 'redemption.partly_executed']

const pick = (values: Record<string, unknown> | null, keys: readonly string[]) =>
  values ? Object.fromEntries(keys.filter((k) => k in values).map((k) => [k, values[k]])) : null

/**
 * A holder's history (PAR-21 « Activité », lot 1, #136): the lines of each of its files, every
 * version, and of each of its subscriptions, newest first, each with who acted, on whose behalf
 * and when. A file or an order is read through `timeline`, so one the session cannot read gives
 * no line, and a line is shown, with its reason, as that subject's own history shows it.
 *
 * Staff also read the lines of her requests « Être mis en relation » (#253, BO-31 « Historique »),
 * closed ones included, which no other screen of her record reaches, with the staff's right on
 * the holder: every staff role that reads her record, as the history of an order is. Sales's
 * closure and its reason are staff's lines; its note never reaches the timeline. The client and the firm read them elsewhere, in their own words.
 *
 * Every reader also gets the lines of her switch (D2 v133, PAR-21 « Activité »), and of her
 * contact requests, as each reads them; staff also get the closing line of each contact task
 * (BO-26 « Cliente contactée », the note).
 */

/** The firm's answer to a « Contrôler par sondage » request (BO-51). */
const SPOT_CHECK_ANSWERED = 'spot_check.answered'
const SPOT_CHECK_CLOSED = 'spot_check.closed'
/** A request's arrival on the household, read from its row: the check sent to the firm. */
const SPOT_CHECK_SENT = 'spot_check.sent'

type Line = Extract<Awaited<ReturnType<typeof timeline>>, { ok: true }>['value'][number]
export type HistoryLine = Line & {
  /** The name of the holder the line was written on behalf of, when it was. */
  onBehalfOfName: string | null
  subject:
    | { type: 'investor_file'; id: string; version: number }
    | {
        type: 'subscription'
        id: string
        reference: string
        fund: { id: string; name: string; shortName: string | null }
        /** The order's share class (PAR-21 « VCE 3, part A »), as the order's own read gives it. */
        shareClass: { id: string; code: string; isin: string | null } | null
      }
    | {
        /** Her switch, shown or hidden (D2 v133, PAR-21 « Activité »). */
        type: 'holder'
        id: string
      }
    | {
        /** A task of hers closed by staff: her contact request (BO-26), staff's line. */
        type: 'task'
        id: string
        kind: string
      }
    | {
        /** A request the session's firm prepared (D2 v180 PAR-21 « Activité »). */
        type: 'redemption_request'
        id: string
        /** Null for a draft never sent: a withdrawn one keeps none. */
        reference: string | null
        /** Its status now: PAR-21 links the reference while it has a card. */
        status: string
        fund: { id: string; name: string; shortName: string | null }
        shareClass: { id: string; code: string; unitDecimals: number }
        kind: string
        /** The units asked (« 40 parts sur 50 »). */
        unitsScaled: number | null
      }
    | {
        type: 'adviser_introduction'
        id: string
        /** Its status now: `closed` for a request sales closed. */
        status: string
        fund: { id: string; name: string | null; shortName: string | null } | null
        /** The share class asked (BO-31 « Depuis la page de VYO, part A1 »); none without fund. */
        shareClass: { id: string; code: string } | null
      }
}

/** Whether the session is the holder's person herself (her account), not another reader. */
async function isHerself(db: Database, rights: Rights, holderId: string) {
  const [row] = await db
    .select({ id: t.appUser.id })
    .from(t.appUser)
    .innerJoin(t.holder, eq(t.holder.personId, t.appUser.personId))
    .where(and(eq(t.appUser.id, rights.userId), eq(t.holder.id, holderId)))
  return Boolean(row)
}

/**
 * BO-31 « Conseiller proposé : {nom} », « Cabinet {nom} prévenu »: on each line
 * `introduction.proposed`, the names of the adviser and the firm that line proposed, read now
 * from its ids (a request proposed again has a line of each, with its own names).
 */
async function proposedNames(db: Database, read: Line[]) {
  const ids = (key: string) => [
    ...new Set(
      read.flatMap((l) => {
        const id = l.action === PROPOSED ? l.after?.[key] : null
        return typeof id === 'string' ? [id] : []
      }),
    ),
  ]
  const users = ids('adviserUserId')
  const firms = ids('adviserFirmId')
  const who = new Map(
    users.length
      ? (
          await db
            .select({ id: t.appUser.id, name: t.appUser.displayName })
            .from(t.appUser)
            .where(inArray(t.appUser.id, users))
        ).map((u) => [u.id, u.name] as const)
      : [],
  )
  const firm = new Map(
    firms.length
      ? (
          await db
            .select({ id: t.organisation.id, name: t.organisation.legalName })
            .from(t.organisation)
            .where(inArray(t.organisation.id, firms))
        ).map((o) => [o.id, o.name] as const)
      : [],
  )
  return (line: Line): Line => {
    if (line.action !== PROPOSED) return line
    const after = (line.after ?? {}) as Record<string, unknown>
    return {
      ...line,
      after: {
        ...after,
        adviserName: who.get(after.adviserUserId as string) ?? null,
        firmName: firm.get(after.adviserFirmId as string) ?? null,
      },
    }
  }
}

const PROPOSED = 'introduction.proposed'

export async function holderHistory(
  db: Database,
  rights: Rights,
  holderId: string,
  input: PageInput = {},
): Promise<Outcome<Page<HistoryLine>>> {
  const decision = await authorize(db, rights, 'holder.read', { kind: 'holder', id: holderId })
  if (!decision.allowed) return notFound()
  const lines: HistoryLine[] = []
  const files = await db
    .select({ id: t.investorFile.id, version: t.investorFile.version })
    .from(t.investorFile)
    .where(eq(t.investorFile.holderId, holderId))
  for (const f of files) {
    const read = await timeline(db, rights, { kind: 'investor_file', id: f.id })
    if (!read.ok) continue
    for (const line of read.value) {
      lines.push({
        ...line,
        onBehalfOfName: null,
        subject: { type: 'investor_file', id: f.id, version: f.version },
      })
    }
  }
  const subs = await db
    .select({
      id: t.subscription.id,
      reference: t.subscription.reference,
      fundId: t.fund.id,
      fundName: t.fund.name,
      fundShortName: t.fund.shortName,
      classId: t.shareClass.id,
      classCode: t.shareClass.code,
      classIsin: t.shareClass.isin,
    })
    .from(t.subscription)
    .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
    .leftJoin(t.shareClass, eq(t.shareClass.id, t.subscription.shareClassId))
    .where(eq(t.subscription.holderId, holderId))
  for (const s of subs) {
    const read = await timeline(db, rights, { kind: 'subscription', id: s.id })
    if (!read.ok) continue
    for (const line of read.value) {
      // A save of the test's draft per answer: the order's history keeps them, hers does not.
      if (line.action === DRAFT_SAVED) continue
      lines.push({
        ...line,
        onBehalfOfName: null,
        subject: {
          type: 'subscription',
          id: s.id,
          reference: s.reference,
          fund: { id: s.fundId, name: s.fundName, shortName: s.fundShortName },
          shareClass: s.classId
            ? { id: s.classId, code: s.classCode as string, isin: s.classIsin }
            : null,
        },
      })
    }
  }
  // Her switch (#253, D2 v133): each time she showed her direct orders to her firm or stopped.
  // A firm reads it from the day she joined it, and not as it went off then.
  const joined = rights.audience === 'partner' ? await joinedFirmAt(db, holderId) : null
  // Her case is read by staff and by herself; another reader learns that she asked and how.
  const readsCase =
    rights.audience === 'backoffice' ||
    (rights.audience === 'investor' && (await isHerself(db, rights, holderId)))
  for (const line of await linesOf(db, rights, holderId)) {
    // And her contact requests of the assisted path (investor PRD 5); her message is staff's.
    if (line.action === CONTACT_REQUESTED) {
      // A firm reads them from the day she joined it, as her switch.
      if (rights.audience === 'partner' && !firmReadsSwitchLine(line, joined)) continue
      // Not her case for her firm or another investor (a US status, a protection…); who was
      // told and the task, for staff alone.
      const after = (line.after ?? {}) as Record<string, unknown>
      const channel = after.channel ?? null
      lines.push({
        ...line,
        ...(rights.audience === 'backoffice'
          ? {}
          : { after: readsCase ? { case: after.case ?? null, channel } : { channel } }),
        onBehalfOfName: null,
        subject: { type: 'holder', id: holderId },
      })
      continue
    }
    // Joining or leaving a household of the firm (D2 v150 state 6): the firm's organisation, read
    // by its advisers only.
    if (HOUSEHOLD_LINES.includes(line.action)) {
      if (rights.audience === 'partner')
        lines.push({ ...line, onBehalfOfName: null, subject: { type: 'holder', id: holderId } })
      continue
    }
    if (!SWITCH_ACTIONS.includes(line.action)) continue
    if (rights.audience === 'partner' && !firmReadsSwitchLine(line, joined)) continue
    lines.push({ ...line, onBehalfOfName: null, subject: { type: 'holder', id: holderId } })
  }
  if (rights.audience === 'partner') {
    lines.push(...(await firmRedemptionLines(db, rights, holderId)))
    lines.push(...(await firmSpotCheckLines(db, rights, holderId)))
  }
  if (rights.audience === 'backoffice') {
    // BO-26 « L'historique complet est sur sa fiche »: her contact requests closed, with the
    // middle office's note, staff's lines.
    const contacts = await db
      .select({ id: t.task.id, status: t.task.status })
      .from(t.task)
      .innerJoin(t.investorFile, eq(t.investorFile.id, t.task.investorFileId))
      .where(and(eq(t.investorFile.holderId, holderId), eq(t.task.kind, CONTACT_TASK)))
    for (const task of contacts) {
      for (const line of await linesOf(db, rights, task.id)) {
        if (line.action !== 'task.done') continue
        lines.push({
          ...line,
          onBehalfOfName: null,
          subject: { type: 'task', id: task.id, kind: CONTACT_TASK },
        })
      }
    }
    const asked = await db
      .select({
        id: t.adviserIntroduction.id,
        status: t.adviserIntroduction.status,
        fundId: t.fund.id,
        fundName: t.fund.name,
        fundShortName: t.fund.shortName,
        classId: t.shareClass.id,
        classCode: t.shareClass.code,
      })
      .from(t.adviserIntroduction)
      .leftJoin(t.fund, eq(t.fund.id, t.adviserIntroduction.fundId))
      .leftJoin(t.shareClass, eq(t.shareClass.id, t.adviserIntroduction.shareClassId))
      .where(eq(t.adviserIntroduction.holderId, holderId))
    const proposed: { line: Line; r: (typeof asked)[number] }[] = []
    for (const r of asked) {
      for (const line of await linesOf(db, rights, r.id)) proposed.push({ line, r })
    }
    const names = await proposedNames(
      db,
      proposed.map(({ line }) => line),
    )
    for (const { line, r } of proposed) {
      lines.push({
        ...names(line),
        onBehalfOfName: null,
        subject: {
          type: 'adviser_introduction',
          id: r.id,
          status: r.status,
          // Asked from « Mon conseiller »: no fund (INV-102).
          fund: r.fundId ? { id: r.fundId, name: r.fundName, shortName: r.fundShortName } : null,
          shareClass: r.classId ? { id: r.classId, code: r.classCode as string } : null,
        },
      })
    }
  }
  // Newest first; the cursor is the time and id of the last line given.
  const newer = (a: HistoryLine, b: { occurredAt: Date; id: string }) =>
    b.occurredAt.getTime() - a.occurredAt.getTime() || b.id.localeCompare(a.id)
  lines.sort(newer)
  const after = decode(input.cursor)
  const rest = after
    ? lines.filter((l) => newer(l, { occurredAt: after.at, id: after.id }) > 0)
    : lines
  const limit = limitOf(input)
  const items = rest.slice(0, limit)
  const behalf = await holderNames(db, [
    ...new Set(items.flatMap((l) => (l.onBehalfOfHolderId ? [l.onBehalfOfHolderId] : []))),
  ])
  for (const l of items) {
    l.onBehalfOfName = l.onBehalfOfHolderId ? (behalf.get(l.onBehalfOfHolderId) ?? null) : null
  }
  const last = items.at(-1)
  return ok({
    items,
    next: last && rest.length > limit ? encode(last.occurredAt, last.id) : null,
  })
}

/**
 * The lines of the requests the session's firms prepared for the holder (D2 v180, PAR-21
 * « Activité »), a draft's included: they are the firm's own acts, which the request's read
 * already serves it. A request she made herself gives the firm no line, as the list gives it none.
 */
async function firmRedemptionLines(
  db: Database,
  rights: Rights,
  holderId: string,
): Promise<HistoryLine[]> {
  const firms = rights.firms.map((f) => f.adviserFirmId)
  if (firms.length === 0) return []
  const requests = await db
    .select({
      id: t.redemptionRequest.id,
      reference: t.redemptionRequest.reference,
      status: t.redemptionRequest.status,
      kind: t.redemptionRequest.kind,
      unitsScaled: t.redemptionRequest.unitsScaled,
      fundId: t.fund.id,
      fundName: t.fund.name,
      fundShortName: t.fund.shortName,
      classId: t.shareClass.id,
      classCode: t.shareClass.code,
      unitDecimals: t.shareClass.unitDecimals,
    })
    .from(t.redemptionRequest)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.redemptionRequest.shareClassId))
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .where(
      and(
        eq(t.redemptionRequest.holderId, holderId),
        inArray(t.redemptionRequest.adviserFirmId, firms),
      ),
    )
  if (requests.length === 0) return []
  const rows = await db
    .select({
      id: t.timelineEvent.id,
      subjectId: t.timelineEvent.subjectId,
      action: t.timelineEvent.action,
      actorUserId: t.timelineEvent.actorUserId,
      actorName: t.appUser.displayName,
      actorAudience: t.appUser.audience,
      onBehalfOfHolderId: t.timelineEvent.onBehalfOfHolderId,
      source: t.timelineEvent.source,
      before: t.timelineEvent.before,
      after: t.timelineEvent.after,
      occurredAt: t.timelineEvent.occurredAt,
    })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'redemption_request'),
        inArray(
          t.timelineEvent.subjectId,
          requests.map((r) => r.id),
        ),
        inArray(t.timelineEvent.action, [...FIRM_REDEMPTION_LINES]),
      ),
    )
    .orderBy(asc(t.timelineEvent.occurredAt), asc(t.timelineEvent.id))
  const byId = new Map(requests.map((r) => [r.id, r]))
  return rows.flatMap(({ subjectId, actorAudience, before, after, ...line }) => {
    const r = byId.get(subjectId)
    if (!r) return []
    return [
      {
        ...line,
        // What « Activité » says, and no more: how she confirmed is hers (the request's read
        // gives the firm none of it), the run's ratio is the middle office's.
        before: pick(before, ['status']),
        after: pick(after, EXECUTED.includes(line.action) ? FIRM_REDEMPTION_FIELDS : ['status']),
        actorSide: actorAudience ? sideOf(actorAudience) : null,
        // No reason of a request is the firm's to read.
        reason: null,
        onBehalfOfName: null,
        subject: {
          type: 'redemption_request' as const,
          id: r.id,
          reference: r.reference,
          status: r.status,
          fund: { id: r.fundId, name: r.fundName, shortName: r.fundShortName },
          shareClass: { id: r.classId, code: r.classCode, unitDecimals: r.unitDecimals },
          kind: r.kind,
          unitsScaled: r.unitsScaled,
        },
      },
    ]
  })
}

/**
 * A firm's answers to 1vest's « Contrôler par sondage » on the holder's household (D2 v194 9 c,
 * v195 9 c bis): « Compte rendu de la revue transmis à 1vest » or « Réponse … envoyée par
 * message ». The firm's own line, read by its advisers only, never by the client.
 */
async function firmSpotCheckLines(
  db: Database,
  rights: Rights,
  holderId: string,
): Promise<HistoryLine[]> {
  const firms = rights.firms.map((f) => f.adviserFirmId)
  if (firms.length === 0) return []
  const [holder] = await db
    .select({ householdId: t.holder.householdId })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  if (!holder?.householdId) return []
  const rows = await db
    .select({
      id: t.timelineEvent.id,
      action: t.timelineEvent.action,
      actorUserId: t.timelineEvent.actorUserId,
      actorName: t.appUser.displayName,
      actorAudience: t.appUser.audience,
      onBehalfOfHolderId: t.timelineEvent.onBehalfOfHolderId,
      source: t.timelineEvent.source,
      after: t.timelineEvent.after,
      occurredAt: t.timelineEvent.occurredAt,
    })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'organisation'),
        inArray(t.timelineEvent.subjectId, firms),
        or(
          and(
            eq(t.timelineEvent.action, SPOT_CHECK_ANSWERED),
            sql`${t.timelineEvent.after}->>'householdId' = ${holder.householdId}`,
          ),
          // A check closed while the household's request waited (D2 v198 16).
          and(
            eq(t.timelineEvent.action, SPOT_CHECK_CLOSED),
            sql`${t.timelineEvent.after}->'unansweredHouseholds' ? ${holder.householdId}`,
          ),
        ),
      ),
    )
    .orderBy(asc(t.timelineEvent.occurredAt), asc(t.timelineEvent.id))
  // The request's arrival, « reçue par le cabinet » (D2 v198 15 a): the request row itself.
  const arrived = await db
    .select({ id: t.request.id, at: t.request.createdAt, year: t.spotCheck.year })
    .from(t.request)
    .innerJoin(t.spotCheck, eq(t.spotCheck.id, t.request.spotCheckId))
    .where(
      and(
        eq(t.request.householdId, holder.householdId),
        inArray(t.spotCheck.adviserFirmId, firms),
        ne(t.request.status, 'cancelled'),
      ),
    )
  const subject = { type: 'holder' as const, id: holderId }
  return [
    ...arrived.map((r) => ({
      id: r.id,
      action: SPOT_CHECK_SENT,
      // 1vest writes as itself: a staff member's name never reaches the firm.
      actorUserId: null,
      actorName: null,
      actorSide: 'staff' as const,
      onBehalfOfHolderId: null,
      source: 'system' as const,
      before: null,
      after: { year: r.year },
      occurredAt: r.at,
      reason: null,
      onBehalfOfName: null,
      subject,
    })),
    ...rows.map(({ actorAudience, after, ...line }) =>
      line.action === SPOT_CHECK_CLOSED
        ? {
            ...line,
            actorUserId: null,
            actorName: null,
            before: null,
            after: pick(after, ['year']),
            actorSide: 'staff' as const,
            reason: null,
            onBehalfOfName: null,
            subject,
          }
        : {
            ...line,
            before: null,
            after: pick(after, ['kind', 'year', 'documents']),
            actorSide: actorAudience ? sideOf(actorAudience) : null,
            reason: null,
            onBehalfOfName: null,
            subject,
          },
    ),
  ]
}
