import { and, desc, eq, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import { personaOf } from '../auth/signIn'
import type { Database } from '../db/client'
import type { AttestationContent } from '../db/schema'
import * as t from '../db/schema'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { parisDay } from '../payments/calendar'
import { ADVISER_CIVILITY } from '../seed/introductions'
import { dueAtOf, taskDelays } from '../work/delays'
import { notify, openTask, record, type Tx, type Writer } from '../write'

/**
 * BO-51 « Contrôler par sondage » (D3 v200 `BO-51-sondage*`; D2 v194 to v196 `PAR-62-sondage`;
 * #850): the middle office asks a firm, for some households of its annual attestation, for the
 * report of their review or the trace of the review offered. One `spot_check` per check, one
 * `request` per household that names it, addressed to the firm. One e-mail to the firm's heads a
 * Paris day, with no client name and no amount (rule 9). The check closes when every answer is
 * in, or from its date, by « Clore le contrôle »; one task « Clore un contrôle par sondage » per
 * check. Closing has no effect on payment, as reading the attestation has none.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * The house's settings, BO-94 « Rémunération », form « Contrôle par sondage de l'attestation
 * annuelle » (D3 v202): the households drawn, the answer date proposed and the latest one, in
 * days after the send. One value, so that « au moins la date proposée » is checked at once.
 */
export const SPOT_CHECK_PARAMETER = 'remuneration.spot_check'
export type SpotCheckSettings = { draw: number; defaultDays: number; horizonDays: number }
export const SPOT_CHECK_DEFAULT: SpotCheckSettings = { draw: 3, defaultDays: 14, horizonDays: 60 }
/** The bounds core holds: 1 to 50 households, 1 to 365 days. */
export const SPOT_CHECK_BOUNDS = { draw: 50, days: 365 } as const

/** The task's kind, its delay a row of BO-94 « File de travail » (3 working days). */
export const SPOT_CHECK_TASK = 'spot_check_close'
/** The e-mail to the firm's heads, worded by the code (D2 v196, state 12). */
export const SPOT_CHECK_EMAIL = 'spot_check'
/** The request's kind: the partner portal words its first message from it and the household. */
export const SPOT_CHECK_REQUEST = 'spot_check.report'

type Reader = Pick<Tx, 'select'>

const whole = (v: unknown, max: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= max

/** The parameter's check (`parameters/service.ts`): each field's bounds, then their order. */
export function invalidSpotCheckSettings(value: unknown): Record<string, string> | null {
  const v = (value ?? {}) as Partial<Record<keyof SpotCheckSettings, unknown>>
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return { value: 'draw_default_horizon' }
  if (!whole(v.draw, SPOT_CHECK_BOUNDS.draw))
    return { draw: `whole_1_to_${SPOT_CHECK_BOUNDS.draw}` }
  if (!whole(v.defaultDays, SPOT_CHECK_BOUNDS.days))
    return { defaultDays: `whole_1_to_${SPOT_CHECK_BOUNDS.days}` }
  if (!whole(v.horizonDays, SPOT_CHECK_BOUNDS.days))
    return { horizonDays: `whole_1_to_${SPOT_CHECK_BOUNDS.days}` }
  // « Au moins la date proposée » (D3 v202).
  if ((v.horizonDays as number) < (v.defaultDays as number))
    return { horizonDays: 'at_least_default' }
  return null
}

export async function spotCheckSettings(db: Reader): Promise<SpotCheckSettings> {
  const [row] = await db
    .select({ value: t.parameter.value })
    .from(t.parameter)
    .where(eq(t.parameter.key, SPOT_CHECK_PARAMETER))
  if (!row || invalidSpotCheckSettings(row.value)) return SPOT_CHECK_DEFAULT
  const v = row.value as SpotCheckSettings
  return { draw: v.draw, defaultDays: v.defaultDays, horizonDays: v.horizonDays }
}

/** `YYYY-MM-DD` plus `days` calendar days. */
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/
/** A real calendar day written `YYYY-MM-DD` (31/11 is not one). */
export function isDay(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const m = DAY.exec(value)
  if (!m) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

/**
 * The answer date's window (D3 v200 `BO-51-sondage-etats`, states 2 to 4): from tomorrow, Paris,
 * to `today + horizon` days. The page repeats the same check; core decides.
 */
export function dueOnError(
  dueOn: unknown,
  today: string,
  horizonDays: number,
): 'format' | 'past' | 'beyond' | null {
  if (!isDay(dueOn)) return 'format'
  if (dueOn <= today) return 'past'
  if (dueOn > addDays(today, horizonDays)) return 'beyond'
  return null
}

async function mayRun(db: Database, w: Writer) {
  const decision = await authorize(db, w.rights, 'retrocession.run', { kind: 'house' })
  return decision.allowed ? null : decision.status === 404 ? notFound() : forbidden()
}

async function firmOf(db: Reader, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const [firm] = await db
    .select({ id: t.organisation.id })
    .from(t.organisation)
    .where(and(eq(t.organisation.id, id), eq(t.organisation.kind, 'adviser_firm')))
  return firm ?? null
}

/** The firm's heads, who receive the e-mail and answer for the firm (D2 v194, state 12). */
export async function firmHeads(db: Reader, firmId: string) {
  const rows = await db
    .select({
      id: t.appUser.id,
      email: t.appUser.email,
      locale: t.appUser.locale,
      name: t.appUser.displayName,
      civility: t.person.civility,
      lastName: t.person.lastName,
    })
    .from(t.firmMembership)
    .innerJoin(t.appUser, eq(t.appUser.id, t.firmMembership.userId))
    .leftJoin(t.person, eq(t.person.id, t.appUser.personId))
    .where(
      and(
        eq(t.firmMembership.adviserFirmId, firmId),
        eq(t.firmMembership.role, 'firm_admin'),
        isNull(t.firmMembership.revokedAt),
        isNull(t.appUser.disabledAt),
      ),
    )
  // A partner account has no person: the demo's heads carry their civility (`signerOf`).
  return rows.map((r) => {
    const said = r.civility ?? ADVISER_CIVILITY.get(r.id)
    return {
      ...r,
      civility: said === 'Mme' || said === 'M.' ? said : null,
      lastName: r.lastName ?? r.name.split(' ').slice(1).join(' '),
    }
  })
}

/**
 * `POST /v1/backoffice/firms/{id}/attestations/{year}/spot-checks`: « Envoyer N demandes ». All
 * or nothing: the version seen must still be the one in force, every household must be of its
 * list and none may wait on an answer already; then one request per household, the timeline's
 * line, the heads' notice and the day's e-mail, in one transaction.
 */
export async function sendSpotCheck(
  db: Database,
  w: Writer,
  firmId: string,
  year: number,
  input: { version?: unknown; householdIds?: unknown; dueOn?: unknown },
): Promise<Outcome<{ id: string; requests: number; dueOn: string }>> {
  const refused = await mayRun(db, w)
  if (refused) return refused
  if (!Number.isInteger(year) || year < 2020 || year > 2100) return notFound()
  const seen = input.version
  if (typeof seen !== 'number' || !Number.isInteger(seen) || seen < 1)
    return invalid({ version: 'required' })
  const ids = input.householdIds
  if (!Array.isArray(ids) || ids.length === 0 || !ids.every((h) => typeof h === 'string'))
    return invalid({ householdIds: 'required' })
  const households = [...new Set(ids as string[])]
  if (households.length !== ids.length) return invalid({ householdIds: 'duplicate' })
  const settings = await spotCheckSettings(db)
  const today = parisDay(w.now)
  const error = dueOnError(input.dueOn, today, settings.horizonDays)
  if (error) return invalid({ dueOn: error })
  const dueOn = input.dueOn as string
  const firm = await firmOf(db, firmId)
  if (!firm) return notFound()
  return atomically(db, async (tx) => {
    const [current] = await tx
      .select()
      .from(t.qualityAttestation)
      .where(
        and(
          eq(t.qualityAttestation.adviserFirmId, firm.id),
          eq(t.qualityAttestation.year, year),
          inArray(t.qualityAttestation.status, ['sent', 'read']),
        ),
      )
      .for('update')
    if (!current) return notFound()
    if (current.version !== seen) return wrongStatus('corrected')
    const listed = new Set(
      (current.content as AttestationContent | null)?.list.map((h) => h.householdId) ?? [],
    )
    // A holder alone (`holder:…`) is listed but has no household row: it cannot be asked.
    if (!households.every((h) => listed.has(h) && UUID.test(h)))
      return invalid({ householdIds: 'unknown' })
    // A household of the list with no household row (a holder alone) cannot be asked.
    const real = await tx
      .select({ id: t.household.id })
      .from(t.household)
      .where(and(inArray(t.household.id, households), eq(t.household.adviserFirmId, firm.id)))
    if (real.length !== households.length) return invalid({ householdIds: 'unknown' })
    // A household still waiting on a check of the year is neither drawn nor asked again (v200,
    // state 7); one that answered may be.
    const waiting = await tx
      .select({ householdId: t.request.householdId })
      .from(t.request)
      .innerJoin(t.spotCheck, eq(t.spotCheck.id, t.request.spotCheckId))
      .where(
        and(
          eq(t.spotCheck.adviserFirmId, firm.id),
          eq(t.spotCheck.year, year),
          eq(t.request.status, 'open'),
          inArray(t.request.householdId, households),
        ),
      )
    if (waiting.length > 0) return invalid({ householdIds: 'requested' })
    const [check] = await tx
      .insert(t.spotCheck)
      .values({
        adviserFirmId: firm.id,
        attestationId: current.id,
        year,
        dueOn,
        requestedBy: w.rights.userId,
        createdAt: w.now,
      })
      .returning({ id: t.spotCheck.id })
    if (!check) throw new Error('spot check not created')
    await tx.insert(t.request).values(
      households.map((householdId) => ({
        spotCheckId: check.id,
        householdId,
        templateKey: SPOT_CHECK_REQUEST,
        subject: SPOT_CHECK_REQUEST,
        addresseeRole: 'firm',
        createdBy: w.rights.userId,
        dueOn,
        createdAt: w.now,
      })),
    )
    await record(tx, w, {
      subjectType: 'organisation',
      subjectId: firm.id,
      action: 'spot_check.sent',
      after: {
        checkId: check.id,
        year,
        version: current.version,
        attestationId: current.id,
        households: households.length,
        dueOn,
      },
      staffOnly: true,
    })
    const heads = await firmHeads(tx, firm.id)
    await notify(
      tx,
      w,
      heads.map((h) => h.id),
      {
        code: 'SPOT_CHECK',
        subjectType: 'organisation',
        subjectId: firm.id,
        target: '/',
        params: { year: String(year), count: String(households.length) },
      },
    )
    await emailHeads(tx, w, heads, {
      year,
      count: households.length,
      dueOn,
      path: households.length === 1 && households[0] ? await sheetOf(tx, households[0]) : null,
    })
    return ok({ id: check.id, requests: households.length, dueOn })
  })
}

/**
 * One e-mail to each head a Paris day of requests (#850, 10:36): a second check the same day
 * adds its requests to the e-mail still waiting to leave, and keeps the earliest date; once that
 * e-mail left, the day's next requests reach the head by the space's notice, not by a second
 * e-mail. A check of another year is its own e-mail: the text names the year. A head who switched off « Demandes de 1vest » by e-mail (PAR-80) gets none.
 */
async function emailHeads(
  tx: Tx,
  w: Writer,
  heads: Awaited<ReturnType<typeof firmHeads>>,
  sent: { year: number; count: number; dueOn: string; path: string | null },
) {
  if (heads.length === 0) return
  const off = await tx
    .select({ userId: t.notificationPreference.userId })
    .from(t.notificationPreference)
    .where(
      and(
        inArray(
          t.notificationPreference.userId,
          heads.map((h) => h.id),
        ),
        eq(t.notificationPreference.category, 'onevest_requests'),
        eq(t.notificationPreference.channel, 'email'),
        eq(t.notificationPreference.enabled, false),
      ),
    )
  const day = parisDay(w.now)
  for (const head of heads) {
    if (off.some((o) => o.userId === head.id)) continue
    const earlier = await tx
      .select({
        id: t.outboxMessage.id,
        status: t.outboxMessage.status,
        notBefore: t.outboxMessage.notBefore,
        params: t.outboxMessage.params,
        at: t.outboxMessage.createdAt,
      })
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.recipientUserId, head.id),
          eq(t.outboxMessage.template, SPOT_CHECK_EMAIL),
          sql`${t.outboxMessage.createdAt} >= ${new Date(w.now.getTime() - 48 * 3600_000)}`,
        ),
      )
      .orderBy(desc(t.outboxMessage.createdAt))
    const today = earlier.filter((e) => parisDay(e.at) === day)
    // A row a delivery run holds (its lease ahead) is leaving: it is not changed under it. One
    // of another year (a correction's year, a late one) is not merged either: it names its year.
    const waiting = today.find(
      (e) =>
        e.status === 'pending' &&
        (!e.notBefore || e.notBefore <= w.now) &&
        (e.params as Record<string, string>).year === String(sent.year),
    )
    const sameYear = today.filter(
      (e) => (e.params as Record<string, string>).year === String(sent.year),
    )
    if (waiting) {
      const params = waiting.params as Record<string, string>
      const count = Number(params.count ?? '0') + sent.count
      const dueOn = params.dueOn && params.dueOn < sent.dueOn ? params.dueOn : sent.dueOn
      // Several requests: the button opens the firm's list, not one sheet (D2 v194 state 12).
      const { path, ...kept } = params
      const merged = sent.count === 0 && path ? { ...kept, path } : kept
      await tx
        .update(t.outboxMessage)
        .set({ params: { ...merged, count: String(count), dueOn } })
        .where(
          and(
            eq(t.outboxMessage.id, waiting.id),
            eq(t.outboxMessage.status, 'pending'),
            or(isNull(t.outboxMessage.notBefore), lte(t.outboxMessage.notBefore, w.now)),
          ),
        )
      continue
    }
    // A request already counted in the day's e-mail (a relaunch of it) adds no new one.
    if (sameYear.length > 0 || sent.count === 0) continue
    await tx.insert(t.outboxMessage).values({
      channel: 'email',
      recipientUserId: head.id,
      recipientAddress: head.email,
      template: SPOT_CHECK_EMAIL,
      persona: personaOf(head.email),
      sendingApp: 'partner',
      params: {
        locale: head.locale,
        name: head.name,
        civility: head.civility ?? '',
        lastName: head.lastName,
        year: String(sent.year),
        count: String(sent.count),
        dueOn: sent.dueOn,
        // One request: the button opens its sheet (an address of the portal, no name).
        ...(sent.count === 1 && sent.path ? { path: sent.path } : {}),
      },
      createdAt: w.now,
    })
  }
}

type CheckRow = typeof t.spotCheck.$inferSelect

/** The sheet a household's request is answered on: its only client's, else the household's. */
async function sheetOf(tx: Tx, householdId: string) {
  const holders = await tx
    .select({ id: t.holder.id })
    .from(t.holder)
    .where(eq(t.holder.householdId, householdId))
  const only = holders.length === 1 ? holders[0] : undefined
  return only
    ? `/clients/${only.id}#demandes-onevest`
    : `/clients/foyers/${householdId}#demandes-onevest`
}

/** Whether a check is closed: a relaunch after its closing reopens it (v202 `-suite` 4). */
export const isClosed = (check: Pick<CheckRow, 'closedAt' | 'reopenedAt'>) =>
  check.closedAt !== null && (check.reopenedAt === null || check.reopenedAt < check.closedAt)

/** The SQL of `isClosed`'s opposite, for the daily pass. */
const stillOpen = sql`(${t.spotCheck.closedAt} IS NULL OR ${t.spotCheck.reopenedAt} > ${t.spotCheck.closedAt})`

/**
 * Whether « Clore le contrôle » shows (D3 v202 `-suite` 5, confirmed): once every request has
 * its answer, or its date passed; a relaunched request waits on its own date.
 */
function closable(
  check: CheckRow,
  requests: { status: string; dueOn: string | null }[],
  today: string,
) {
  if (isClosed(check)) return false
  return requests.every((r) => r.status !== 'open' || today >= (r.dueOn ?? check.dueOn))
}

/**
 * `POST /v1/backoffice/firms/{id}/attestations/{year}/spot-checks/{checkId}/actions/close`:
 * « Clore le contrôle ». A request still waiting becomes « Sans réponse » (`closed`); the
 * check's task closes; who and when are kept. No effect on payment.
 */
export async function closeSpotCheck(
  db: Database,
  w: Writer,
  firmId: string,
  year: number,
  checkId: string,
): Promise<Outcome<{ closedAt: Date }>> {
  const refused = await mayRun(db, w)
  if (refused) return refused
  if (!Number.isInteger(year) || year < 2020 || year > 2100) return notFound()
  if (!UUID.test(firmId) || !UUID.test(checkId)) return notFound()
  const today = parisDay(w.now)
  return atomically(db, async (tx) => {
    const [check] = await tx
      .select()
      .from(t.spotCheck)
      .where(
        and(
          eq(t.spotCheck.id, checkId),
          eq(t.spotCheck.adviserFirmId, firmId),
          eq(t.spotCheck.year, year),
        ),
      )
      .for('update')
    if (!check) return notFound()
    if (isClosed(check)) return wrongStatus('closed')
    const requests = await tx
      .select({
        id: t.request.id,
        status: t.request.status,
        dueOn: t.request.dueOn,
        householdId: t.request.householdId,
      })
      .from(t.request)
      .where(eq(t.request.spotCheckId, check.id))
      .for('update')
    if (!closable(check, requests, today)) return wrongStatus('waiting')
    const open = requests.filter((r) => r.status === 'open').map((r) => r.id)
    if (open.length > 0)
      await tx
        .update(t.request)
        .set({ status: 'closed', updatedAt: w.now })
        .where(inArray(t.request.id, open))
    await tx
      .update(t.spotCheck)
      .set({ closedBy: w.rights.userId, closedAt: w.now })
      .where(eq(t.spotCheck.id, check.id))
    await tx
      .update(t.task)
      .set({ status: 'done', doneBy: w.rights.userId, doneAt: w.now })
      .where(and(eq(t.task.spotCheckId, check.id), eq(t.task.status, 'open')))
    // What came back: a report (an answer with a document) or a message alone.
    const answered = requests.filter((r) => r.status === 'answered').map((r) => r.id)
    const replies = answered.length
      ? await tx
          .select({
            requestId: t.requestMessage.requestId,
            documents: t.requestMessage.documentIds,
          })
          .from(t.requestMessage)
          .where(inArray(t.requestMessage.requestId, answered))
          .orderBy(desc(t.requestMessage.createdAt))
      : []
    const reports = answered.filter(
      (id) => (replies.find((m) => m.requestId === id)?.documents.length ?? 0) > 0,
    ).length
    await record(tx, w, {
      subjectType: 'organisation',
      subjectId: firmId,
      action: 'spot_check.closed',
      after: {
        checkId: check.id,
        year,
        households: requests.length,
        reports,
        messages: answered.length - reports,
        unanswered: open.length,
        // The households left with no answer: their sheets' « Activité » reads the closing (D2
        // v198 16), 1vest's line, never a staff member's name.
        unansweredHouseholds: requests.flatMap((r) =>
          r.status === 'open' && r.householdId ? [r.householdId] : [],
        ),
      },
      staffOnly: true,
    })
    return ok({ closedAt: w.now })
  })
}

/**
 * `POST …/spot-checks/{checkId}/requests/{requestId}`: 1vest writes again in a request's thread
 * (BO-24, « Écrire au cabinet », « Ouvrir la demande »; D3 v202 `-suite` 3 and 4). An answered
 * or closed request reopens « Demandé »; its date is the check's if not passed, otherwise today
 * plus the proposed days. A closed check reopens, its closing kept; a closing task no longer due
 * is cancelled. The firm's heads are told as for a check sent.
 */
export async function relaunchSpotCheckRequest(
  db: Database,
  w: Writer,
  firmId: string,
  year: number,
  checkId: string,
  requestId: string,
  input: { body?: unknown },
): Promise<Outcome<{ dueOn: string; reopened: boolean }>> {
  const refused = await mayRun(db, w)
  if (refused) return refused
  if (!Number.isInteger(year) || year < 2020 || year > 2100) return notFound()
  if (!UUID.test(firmId) || !UUID.test(checkId) || !UUID.test(requestId)) return notFound()
  const body = typeof input.body === 'string' ? input.body.trim() : ''
  if (!body) return invalid({ body: 'required' })
  if (body.length > 2000) return invalid({ body: 'too_long' })
  const settings = await spotCheckSettings(db)
  const today = parisDay(w.now)
  return atomically(db, async (tx) => {
    const [check] = await tx
      .select()
      .from(t.spotCheck)
      .where(
        and(
          eq(t.spotCheck.id, checkId),
          eq(t.spotCheck.adviserFirmId, firmId),
          eq(t.spotCheck.year, year),
        ),
      )
      .for('update')
    if (!check) return notFound()
    const [req] = await tx
      .select()
      .from(t.request)
      .where(and(eq(t.request.id, requestId), eq(t.request.spotCheckId, check.id)))
      .for('update')
    if (!req) return notFound()
    if (req.status === 'cancelled') return wrongStatus('cancelled')
    // One open request a household: a household asked again by a later check is answered there.
    if (req.status !== 'open' && req.householdId) {
      const [elsewhere] = await tx
        .select({ id: t.request.id })
        .from(t.request)
        .where(
          and(
            eq(t.request.householdId, req.householdId),
            eq(t.request.status, 'open'),
            ne(t.request.id, req.id),
          ),
        )
      if (elsewhere) return wrongStatus('household_waiting')
    }
    // Counted already in the day's e-mail when sent or relaunched today (one e-mail a day).
    const day = parisDay(w.now)
    const [lastRelaunch] = await tx
      .select({ at: t.timelineEvent.occurredAt })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, 'spot_check.relaunched'),
          sql`${t.timelineEvent.after}->>'requestId' = ${req.id}`,
          sql`${t.timelineEvent.occurredAt} >= ${new Date(w.now.getTime() - 48 * 3600_000)}`,
        ),
      )
      .orderBy(desc(t.timelineEvent.occurredAt))
      .limit(1)
    const counted =
      parisDay(req.createdAt) === day || (lastRelaunch ? parisDay(lastRelaunch.at) === day : false)
    const dueOn = check.dueOn > today ? check.dueOn : addDays(today, settings.defaultDays)
    await tx.insert(t.requestMessage).values({
      requestId: req.id,
      authorUserId: w.rights.userId,
      body,
      createdAt: w.now,
    })
    await tx
      .update(t.request)
      .set({ status: 'open', dueOn, updatedAt: w.now })
      .where(eq(t.request.id, req.id))
    const reopened = isClosed(check)
    if (reopened)
      await tx.update(t.spotCheck).set({ reopenedAt: w.now }).where(eq(t.spotCheck.id, check.id))
    // « Clore le contrôle » goes back to its rule, and its task with it (v202 `-suite` 4).
    const requests = await tx
      .select({ status: t.request.status, dueOn: t.request.dueOn })
      .from(t.request)
      .where(eq(t.request.spotCheckId, check.id))
    const now = { ...check, reopenedAt: reopened ? w.now : check.reopenedAt }
    if (!closable(now, requests, today))
      await tx
        .update(t.task)
        .set({ status: 'cancelled', doneBy: w.rights.userId, doneAt: w.now })
        .where(and(eq(t.task.spotCheckId, check.id), eq(t.task.status, 'open')))
    await record(tx, w, {
      subjectType: 'organisation',
      subjectId: firmId,
      action: 'spot_check.relaunched',
      after: { checkId: check.id, requestId: req.id, year, dueOn, reopened },
      staffOnly: true,
    })
    const heads = await firmHeads(tx, firmId)
    await notify(
      tx,
      w,
      heads.map((h) => h.id),
      {
        code: 'SPOT_CHECK',
        subjectType: 'organisation',
        subjectId: firmId,
        target: '/',
        params: { year: String(year), count: '1' },
      },
    )
    await emailHeads(tx, w, heads, {
      year,
      count: counted ? 0 : 1,
      dueOn,
      path: req.householdId ? await sheetOf(tx, req.householdId) : null,
    })
    return ok({ dueOn, reopened })
  })
}

/**
 * The task « Clore un contrôle par sondage » (D3 v200 state 6, v202 `-suite` 5): once the check
 * can be closed, by its date or by the last answer. Assigned to whoever sent it, in the middle
 * office's queue, due in BO-94's delay. One open at a time: a reopened check that can be closed
 * again gets a new one. Idempotent.
 */
export async function queueSpotCheckClose(tx: Tx, w: Writer, checkId: string) {
  const [check] = await tx.select().from(t.spotCheck).where(eq(t.spotCheck.id, checkId))
  if (!check) return false
  const requests = await tx
    .select({ status: t.request.status, dueOn: t.request.dueOn })
    .from(t.request)
    .where(eq(t.request.spotCheckId, check.id))
  if (!closable(check, requests, parisDay(w.now))) return false
  const [held] = await tx
    .select({ id: t.task.id })
    .from(t.task)
    .where(and(eq(t.task.spotCheckId, check.id), eq(t.task.status, 'open')))
  if (held) return false
  const delay = (await taskDelays(tx))[SPOT_CHECK_TASK]
  await openTask(tx, w, {
    kind: SPOT_CHECK_TASK,
    role: delay?.role ?? 'middle_office',
    spotCheckId: check.id,
    assigneeUserId: check.requestedBy,
    dueAt: dueAtOf(w.now, delay?.delay ?? 3),
  })
  return true
}

/** The daily pass (`runFileSchedule`): a task for each open check that can now be closed. */
export async function queueDueSpotChecks(tx: Tx, w: Writer): Promise<number> {
  const today = parisDay(w.now)
  const due = await tx
    .select({ id: t.spotCheck.id })
    .from(t.spotCheck)
    .where(
      and(
        stillOpen,
        sql`NOT EXISTS (SELECT 1 FROM ${t.request} WHERE ${t.request.spotCheckId} = ${t.spotCheck.id} AND ${t.request.status} = 'open' AND COALESCE(${t.request.dueOn}, ${t.spotCheck.dueOn}) > ${today})`,
        sql`NOT EXISTS (SELECT 1 FROM ${t.task} WHERE ${t.task.spotCheckId} = ${t.spotCheck.id} AND ${t.task.status} = 'open')`,
      ),
    )
  let opened = 0
  for (const check of due) if (await queueSpotCheckClose(tx, w, check.id)) opened += 1
  return opened
}

/** A household's state in the « Sondage » column (D3 v200 `BO-51-sondage-suivi`). */
export type SurveyState = 'requested' | 'late' | 'report' | 'message' | 'unanswered'

export type HouseholdSurvey = {
  requestId: string
  checkId: string
  state: SurveyState
  requestedOn: string
  requestedBy: string | null
  dueOn: string
  /** The firm's latest answer, its day, who wrote it and as what, its words and its files. */
  answer: SurveyMessage | null
  /** 1vest wrote again after the answer (D3 v202 `-suite` 3): the day; the answer stays. */
  relaunchedOn: string | null
  /** The request's thread, oldest first: 1vest's messages and the firm's (BO-24). */
  thread: SurveyMessage[]
  /**
   * Another request of the household is open, in a later check (D3 v208 `-relance-etats` 6): a
   * relaunch here is refused (`household_waiting`), so the dialog says so before any click.
   */
  waitingIn: { checkId: string; year: number; dueOn: string } | null
}

export type SurveyMessage = {
  id: string
  on: string
  by: string | null
  /** Who wrote: the firm's head or an adviser, or 1vest. */
  role: 'firm_admin' | 'adviser' | 'onevest' | null
  body: string
  documents: { id: string; name: string; pages: number | null }[]
}

export type SpotCheckView = {
  id: string
  requestedOn: string
  requestedBy: string | null
  dueOn: string
  /** Closed now: a relaunch after the closing reopens it. */
  closed: boolean
  closedOn: string | null
  closedBy: string | null
  /** Reopened by a relaunch after its closing (v202 `-suite` 4), with the requests relaunched. */
  reopenedOn: string | null
  relaunched: { householdId: string; dueOn: string }[]
  households: number
  waiting: number
  late: number
  reports: number
  messages: number
  unanswered: number
  /** The day of the last answer received; null with none. */
  lastAnswerOn: string | null
  closable: boolean
}

export type FirmSpotChecks = {
  settings: SpotCheckSettings
  /** The checks of the attestation's year, the latest first. */
  checks: SpotCheckView[]
  /** Each household's latest request of the year, by household. */
  households: Record<string, HouseholdSurvey>
  /** Every household asked in the year, answered or not: the draw leaves them out (v200, 7). */
  requested: string[]
}

/** What BO-51 « Rémunération » shows of the year's checks, read with the attestation. */
export async function firmSpotChecks(
  db: Reader,
  firmId: string,
  year: number,
  now: Date,
): Promise<FirmSpotChecks> {
  const today = parisDay(now)
  const settings = await spotCheckSettings(db)
  const checks = await db
    .select()
    .from(t.spotCheck)
    .where(and(eq(t.spotCheck.adviserFirmId, firmId), eq(t.spotCheck.year, year)))
    .orderBy(desc(t.spotCheck.createdAt))
  if (checks.length === 0) return { settings, checks: [], households: {}, requested: [] }
  const requests = await db
    .select()
    .from(t.request)
    .where(
      inArray(
        t.request.spotCheckId,
        checks.map((c) => c.id),
      ),
    )
    .orderBy(desc(t.request.createdAt))
  const messages = requests.length
    ? await db
        .select()
        .from(t.requestMessage)
        .where(
          inArray(
            t.requestMessage.requestId,
            requests.map((r) => r.id),
          ),
        )
        .orderBy(desc(t.requestMessage.createdAt))
    : []
  const userIds = [
    ...new Set([
      ...checks.flatMap((c) => [c.requestedBy, ...(c.closedBy ? [c.closedBy] : [])]),
      ...messages.map((m) => m.authorUserId),
    ]),
  ]
  const users = userIds.length
    ? await db
        .select({ id: t.appUser.id, name: t.appUser.displayName })
        .from(t.appUser)
        .where(inArray(t.appUser.id, userIds))
    : []
  const roles = userIds.length
    ? await db
        .select({ userId: t.firmMembership.userId, role: t.firmMembership.role })
        .from(t.firmMembership)
        .where(
          and(
            inArray(t.firmMembership.userId, userIds),
            eq(t.firmMembership.adviserFirmId, firmId),
          ),
        )
    : []
  const documentIds = [...new Set(messages.flatMap((m) => m.documentIds))]
  const documents = documentIds.length
    ? await db
        .select({ id: t.document.id, name: t.document.title, pages: t.document.pageCount })
        .from(t.document)
        .where(inArray(t.document.id, documentIds))
    : []
  // The reports recorded with a review (PAR-71): sent back, they answer as « Compte rendu reçu »;
  // any other piece makes « Message reçu, N pièces » (D3 v200 `-suivi-etats` 3, v202 point 5).
  const recorded = documentIds.length
    ? await db
        .select({ id: t.clientReview.reportDocumentId })
        .from(t.clientReview)
        .where(inArray(t.clientReview.reportDocumentId, documentIds))
    : []
  const reportIds = new Set(recorded.flatMap((r) => (r.id ? [r.id] : [])))
  const nameOf = (id: string | null) => users.find((u) => u.id === id)?.name ?? null
  const day = parisDay
  const fromFirm = (m: (typeof messages)[number]) => roles.some((x) => x.userId === m.authorUserId)
  const messageOf = (m: (typeof messages)[number]): SurveyMessage => {
    const role = roles.find((x) => x.userId === m.authorUserId)?.role
    return {
      id: m.id,
      on: day(m.createdAt),
      by: nameOf(m.authorUserId),
      role: !fromFirm(m) ? 'onevest' : role === 'firm_admin' || role === 'adviser' ? role : null,
      body: m.body,
      documents: m.documentIds.flatMap((id) => {
        const d = documents.find((x) => x.id === id)
        return d ? [{ id: d.id, name: d.name, pages: d.pages ?? null }] : []
      }),
    }
  }
  const surveyOf = (r: (typeof requests)[number], check: CheckRow): HouseholdSurvey => {
    // Newest first: the firm's latest answer, and 1vest's message written after it, if any.
    const own = messages.filter((m) => m.requestId === r.id)
    const reply = own.find(fromFirm)
    const relaunch = reply
      ? own.find((m) => !fromFirm(m) && m.createdAt > reply.createdAt)
      : undefined
    const answer = reply ? messageOf(reply) : null
    const dueOn = r.dueOn ?? check.dueOn
    const state: SurveyState =
      r.status === 'answered'
        ? answer?.documents.some((d) => reportIds.has(d.id))
          ? 'report'
          : 'message'
        : r.status === 'open'
          ? today >= dueOn
            ? 'late'
            : 'requested'
          : 'unanswered'
    return {
      requestId: r.id,
      checkId: check.id,
      state,
      requestedOn: day(r.createdAt),
      requestedBy: nameOf(check.requestedBy),
      dueOn,
      answer,
      relaunchedOn: r.status === 'open' && relaunch ? day(relaunch.createdAt) : null,
      thread: [...own].reverse().map(messageOf),
      waitingIn: null,
    }
  }
  const households: Record<string, HouseholdSurvey> = {}
  const views: SpotCheckView[] = []
  for (const check of checks) {
    const own = requests.filter((r) => r.spotCheckId === check.id)
    const surveys = own.map((r) => surveyOf(r, check))
    for (const s of surveys) {
      const r = own.find((x) => x.id === s.requestId)
      if (r?.householdId && !households[r.householdId]) households[r.householdId] = s
    }
    const count = (state: SurveyState) => surveys.filter((s) => s.state === state).length
    const answers = surveys.flatMap((s) => (s.answer ? [s.answer.on] : [])).sort()
    views.push({
      id: check.id,
      requestedOn: day(check.createdAt),
      requestedBy: nameOf(check.requestedBy),
      dueOn: check.dueOn,
      closed: isClosed(check),
      closedOn: check.closedAt ? day(check.closedAt) : null,
      closedBy: nameOf(check.closedBy),
      reopenedOn: check.reopenedAt && check.closedAt ? day(check.reopenedAt) : null,
      relaunched: surveys.flatMap((x) => {
        const r = own.find((y) => y.id === x.requestId)
        return x.relaunchedOn && r?.householdId
          ? [{ householdId: r.householdId, dueOn: x.dueOn }]
          : []
      }),
      households: own.length,
      waiting: count('requested'),
      late: count('late'),
      reports: count('report'),
      messages: count('message'),
      unanswered: count('unanswered'),
      lastAnswerOn: answers.at(-1) ?? null,
      closable: closable(check, own, today),
    })
  }
  const requested = [...new Set(requests.flatMap((r) => (r.householdId ? [r.householdId] : [])))]
  // A household asked again elsewhere, its request there open: the same rule as the relaunch's.
  const settled = Object.entries(households).filter(
    ([, h]) => h.state !== 'requested' && h.state !== 'late',
  )
  if (settled.length > 0) {
    const elsewhere = await db
      .select({
        householdId: t.request.householdId,
        requestId: t.request.id,
        checkId: t.spotCheck.id,
        year: t.spotCheck.year,
        dueOn: t.spotCheck.dueOn,
      })
      .from(t.request)
      .innerJoin(t.spotCheck, eq(t.spotCheck.id, t.request.spotCheckId))
      .where(
        and(
          eq(t.request.status, 'open'),
          inArray(
            t.request.householdId,
            settled.map(([id]) => id),
          ),
        ),
      )
    for (const [id, h] of settled) {
      const w = elsewhere.find((e) => e.householdId === id && e.requestId !== h.requestId)
      if (w) h.waitingIn = { checkId: w.checkId, year: w.year, dueOn: w.dueOn }
    }
  }
  return { settings, checks: views, households, requested }
}
