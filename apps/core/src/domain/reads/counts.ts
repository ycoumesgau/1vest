import { and, count, eq, inArray, isNull, or } from 'drizzle-orm'
import { holderScope, type Rights } from '../access/authorize'
import { CONTACT_TASK } from '../assisted/lines'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { visible, visibleSubject, visibleTask } from '../demo/visitors'
import { parisDay } from '../documents/received'
import { listCalendar } from '../events/calendar'
import { screeningProvider } from '../files/live-screening'
import { RESTRICTION_TASK } from '../files/reviews'
import { failingLinks } from '../integrations/read'
import { introductionsToInvite } from '../introductions/reads'
import { ok } from '../outcome'
import { FUNDING_HELD_TASK } from '../payments/service'
import {
  ACCEPT_PAYER_TASK,
  DEBIT_EXCEPTION_TASK,
  DEBIT_REJECTED_TASK,
  MISMATCH_TASK,
  REFUND_SURPLUS_TASK,
} from '../payments/tasks'
import { firmSpotRequests } from '../remuneration/spot-check-answers'
import { votesToGive } from '../votes/consultations'
import { ESCALATION_TASK } from '../work/reminders'
import { listSubscriptions } from '.'

/**
 * The menu's counts (issue #132, D0 v85 and v89): what is left to do in each section of the
 * caller's menu, by level, from the open work on the server. A count drops only once the action
 * is done: reading a notification lowers the bell, never a section. The bell's own count is the
 * unread notifications, apart.
 *
 * - Back office (D3 v92, `MCOUNT`, owner's choices of 29/11): every open task of the profile's
 *   roles or assigned to it counts in « File de travail », and again in its section; a task past
 *   its due time is red (`block`), any other amber (`todo`). Administration counts the messages
 *   that failed to leave, in red.
 * - Investor and partner (D1 v169, D2 v114): the subscriptions that wait on the caller now, in
 *   amber, under « Portefeuille » or « Souscriptions », an LP team's under « Engagements »
 *   (D1 v236, #650); a reminder escalated to the firm counts
 *   under « Souscriptions » or « Clients », red once late; a request « Être mis en relation »
 *   proposed to the firm counts under « Clients », in amber, until its invitation leaves (D2
 *   PAR-20-relation).
 * - Investor, an LP team (D1 v286, #721 point 23): each capital call its entities still have to
 *   pay counts under « commitments » (the menu's one « Portefeuille » entry), red once late.
 * - Investor (D1 v276 `NavigationRachatEtats`, #774): a redemption request her adviser sent her, until
 *   she confirms or cancels it, counts under « Portefeuille », in amber, for the sessions that may
 *   confirm it; never another client's, never a firm's draft.
 */
export type Level = 'block' | 'todo' | 'info' | 'unread'
export type SectionCount = Record<Level, number> & {
  /** What waits, by kind (a task's kind, `subscription.<status>` or `redemption.<status>`). */
  kinds: Record<string, number>
}
export type Counts = { sections: Record<string, SectionCount>; unread: number }

export const OFFICE_SECTIONS = [
  'queue',
  'subscriptions',
  'investors',
  'compliance',
  'partners',
  'operations',
  'admin',
] as const
export const INVESTOR_SECTIONS = ['portfolio', 'commitments', 'documents'] as const
export const PARTNER_SECTIONS = ['clients', 'subscriptions', 'documents', 'firm'] as const

/** The tasks of the « Opérations » section: payments, their checks, centralisation. */
const OPERATION_KINDS: readonly string[] = [
  MISMATCH_TASK,
  ACCEPT_PAYER_TASK,
  REFUND_SURPLUS_TASK,
  DEBIT_REJECTED_TASK,
  DEBIT_EXCEPTION_TASK,
  FUNDING_HELD_TASK,
  'await_funds',
  'centralise',
]

const empty = (): SectionCount => ({ block: 0, todo: 0, info: 0, unread: 0, kinds: {} })
const add = (section: SectionCount, level: Level, kind: string) => {
  section[level] += 1
  section.kinds[kind] = (section.kinds[kind] ?? 0) + 1
}
const levelOf = (dueAt: Date | null, now: Date): Level =>
  dueAt && dueAt.getTime() < now.getTime() ? 'block' : 'todo'

type Task = typeof t.task.$inferSelect

/** The back-office section a task counts in, beside « File de travail ». */
export function officeSection(
  task: Pick<Task, 'kind' | 'role' | 'paymentId' | 'subscriptionId' | 'investorFileId'>,
) {
  // BO-26: a contact request is the work queue's only (D3 counts it nowhere else).
  if (task.kind === CONTACT_TASK) return null
  if (task.paymentId || OPERATION_KINDS.includes(task.kind)) return 'operations'
  if (task.role === 'compliance' || task.kind === RESTRICTION_TASK) return 'compliance'
  if (task.subscriptionId) return 'subscriptions'
  if (task.investorFileId) return 'investors'
  return null
}

type Add = readonly [section: string, level: Level, kind: string]

/**
 * The menu's counts. Its reads are independent of one another, so they run together: the badges
 * sit on every portal page, and their time is the slowest read, not the sum (#1126). Each read
 * returns what it counts; the counts are then added in a fixed order.
 */
export async function menuCounts(db: Database, rights: Rights, now = new Date()) {
  const sections: Record<string, SectionCount> = {}
  const section = (key: string) => {
    sections[key] ??= empty()
    return sections[key]
  }
  const names =
    rights.audience === 'backoffice'
      ? OFFICE_SECTIONS
      : rights.audience === 'partner'
        ? PARTNER_SECTIONS
        : INVESTOR_SECTIONS
  for (const name of names) section(name)

  const reads: Promise<readonly Add[]>[] =
    rights.audience === 'backoffice'
      ? [officeTasks(db, rights, now), failedMail(db, rights), failedLinks(db, rights, now)]
      : [
          waitingSubscriptions(db, rights),
          redemptionsToConfirm(db, rights),
          capitalCallsToPay(db, rights, now),
          votesToCast(db, rights, now),
          ...firmWork(db, rights, now),
        ]
  const [added, unread] = await Promise.all([Promise.all(reads), unreadCount(db, rights)])
  for (const [key, level, kind] of added.flat()) add(section(key), level, kind)
  return ok<Counts>({ sections, unread })
}

async function officeTasks(db: Database, rights: Rights, now: Date): Promise<Add[]> {
  if (rights.staffRoles.length === 0) return []
  const tasks = await db
    .select()
    .from(t.task)
    .where(
      and(
        eq(t.task.status, 'open'),
        visibleTask(t.task),
        // As the work queue reads them: the session's teams, and a task of no team given
        // to the session's user.
        or(
          inArray(t.task.role, rights.staffRoles),
          and(isNull(t.task.role), eq(t.task.assigneeUserId, rights.userId)),
        ),
      ),
    )
  const adds: Add[] = []
  for (const task of tasks) {
    const level = levelOf(task.dueAt, now)
    adds.push(['queue', level, task.kind])
    const own = officeSection(task)
    // Compliance's section counts compliance's work only, as the queue of BO-40 shows it.
    if (own === 'compliance' && !rights.staffRoles.includes('compliance')) continue
    if (own) adds.push([own, level, task.kind])
  }
  return adds
}

async function failedMail(db: Database, rights: Rights): Promise<Add[]> {
  if (!rights.staffRoles.includes('admin')) return []
  const [failed] = await db
    .select({ n: count() })
    .from(t.outboxMessage)
    // The e-mails only, as the log it opens shows them: a push with no device fails at once
    // and is no undelivered e-mail (#728).
    .where(
      and(
        eq(t.outboxMessage.status, 'failed'),
        eq(t.outboxMessage.channel, 'email'),
        visible([t.outboxMessage.visitorId]),
      ),
    )
  return Array.from({ length: failed?.n ?? 0 }, () => ['admin', 'block', 'outbox.failed'] as const)
}

/** BO-93's links in failure (D3 v168 `BO-90-administration`: « 1 liaison en échec »). */
async function failedLinks(db: Database, rights: Rights, now: Date): Promise<Add[]> {
  if (!rights.staffRoles.includes('admin')) return []
  const links = await failingLinks(db, screeningProvider(db, rights.userId), now)
  return links.map(() => ['admin', 'block', 'integration.failed'] as const)
}

/**
 * What waits on the caller, through the same read as the home: never what it cannot read.
 * An LP team's commitment counts under « Engagements » (D1 v236 `Engagements`, #650): an
 * institutional subscription, for a session in the institutional mode (a grant on a client
 * group, as the menu shows « Engagements »). A member whose right is on one entity has no
 * « Engagements » and counts it under « Portefeuille », as a retail investor does.
 */
async function waitingSubscriptions(db: Database, rights: Rights): Promise<Add[]> {
  const team = rights.grants.some((g) => g.scope === 'client_group')
  const where = (channel: unknown) =>
    rights.audience === 'partner'
      ? 'subscriptions'
      : team && channel === 'institutional'
        ? 'commitments'
        : 'portfolio'
  const adds: Add[] = []
  let cursor: string | null = null
  do {
    const page = await listSubscriptions(db, rights, { owned: true, cursor, limit: 100 })
    if (!page.ok) break
    for (const sub of page.value.items) {
      // D1 v282 (#774): an investor's direct order started, not yet sent, is one « à compléter », apart
      // from those to sign; every other order keeps its status as its kind.
      const kind = subscriptionKind(rights.audience, sub.channel as string, sub.status as string)
      adds.push([where(sub.channel), 'todo', kind])
    }
    cursor = page.value.next
  } while (cursor)
  return adds
}

async function redemptionsToConfirm(db: Database, rights: Rights): Promise<Add[]> {
  if (rights.audience !== 'investor') return []
  const waiting = await db
    .select({ id: t.redemptionRequest.id })
    .from(t.redemptionRequest)
    .innerJoin(t.holder, eq(t.holder.id, t.redemptionRequest.holderId))
    .where(
      and(
        eq(t.redemptionRequest.status, 'awaiting_confirmation'),
        holderScope(rights, 'redemption.request'),
        visible([t.redemptionRequest.visitorId, t.holder.visitorId]),
      ),
    )
  return waiting.map(() => ['portfolio', 'todo', 'redemption.awaiting_confirmation'] as const)
}

/**
 * An LP team's capital calls still to pay (D1 v286, #721 point 23), under the section its one
 * « Portefeuille » entry carries: each line of the calendar the team reads (INV-27), so never
 * another group's; red once past its due date. A
 * viewer acts on nothing: the count is for a member who prepares, signs or manages.
 */
async function capitalCallsToPay(db: Database, rights: Rights, now: Date): Promise<Add[]> {
  if (rights.audience !== 'investor') return []
  if (!rights.grants.some((g) => g.scope === 'client_group' && g.role !== 'viewer')) return []
  const adds: Add[] = []
  let at: string | null = null
  do {
    const calls = await listCalendar(db, rights, { kind: 'capital_call', cursor: at, limit: 100 })
    if (!calls.ok) break
    for (const call of calls.value.items) {
      if (call.status !== 'to_pay') continue
      adds.push([
        'commitments',
        call.date < parisDay(now) ? 'block' : 'todo',
        'capital_call.to_pay',
      ])
    }
    at = calls.value.next
  } while (at)
  return adds
}

/**
 * The votes its entities still have to give (D1 v286 « 1 vote à donner », INV-28): one per entity
 * the session signs for, in each open consultation it has not voted in, in amber.
 */
async function votesToCast(db: Database, rights: Rights, now: Date): Promise<Add[]> {
  const n = await votesToGive(db, rights, now)
  return Array.from({ length: n }, () => ['commitments', 'todo', 'consultation.to_vote'] as const)
}

/** A firm's own work, for an adviser of a firm: escalations, introductions, sampling checks. */
function firmWork(db: Database, rights: Rights, now: Date): Promise<Add[]>[] {
  const firms = rights.firms.map((f) => f.adviserFirmId)
  if (rights.audience !== 'partner' || firms.length === 0) return []
  const escalated = db
    .select()
    .from(t.task)
    .where(
      and(
        eq(t.task.status, 'open'),
        eq(t.task.kind, ESCALATION_TASK),
        inArray(t.task.adviserFirmId, firms),
        visibleTask(t.task),
      ),
    )
    .then((tasks) =>
      tasks.map(
        (task): Add => [
          task.subscriptionId ? 'subscriptions' : 'clients',
          levelOf(task.dueAt, now),
          task.kind,
        ],
      ),
    )
  // A request « Être mis en relation » proposed to the firm, until its invitation leaves.
  const introductions = introductionsToInvite(db, rights).then((rows) =>
    rows.map((): Add => ['clients', 'todo', 'introduction.proposed']),
  )
  // A sampling check's request to answer (D2 v194 10): counted under « Clients », late or
  // not, at « todo »: a late one blocks nothing (v194 11 b).
  const spot = firmSpotRequests(db, rights, { open: true, now }).then((answer) =>
    (answer.ok ? answer.value : []).map((): Add => ['clients', 'todo', 'spot_check.request']),
  )
  // A report on a company's file the adviser answers (D2 v212 1): « Corriger le dossier ».
  const reports = import('../institutional/company-review').then(({ listCompanyReports }) =>
    listCompanyReports(db, rights, { scope: 'mine', now }).then((rows) =>
      rows.map((): Add => ['clients', 'todo', 'company_file.reported']),
    ),
  )
  return [escalated, introductions, spot, reports]
}

async function unreadCount(db: Database, rights: Rights) {
  const [unread] = await db
    .select({ n: count() })
    .from(t.notification)
    .where(
      and(
        eq(t.notification.recipientUserId, rights.userId),
        isNull(t.notification.readAt),
        visibleSubject(t.notification.subjectType, t.notification.subjectId),
      ),
    )
  return unread?.n ?? 0
}

/**
 * A count's kind for an order (D1 v282, #774): an investor's direct order started, not yet sent,
 * is one « à compléter »; an advised order awaiting her is one to sign, which her adviser
 * prepared; every other order keeps its status.
 */
export const subscriptionKind = (audience: string, channel: string, status: string) =>
  audience === 'investor' &&
  channel === 'direct' &&
  (status === 'draft' || status === 'awaiting_investor')
    ? 'subscription.to_complete'
    : `subscription.${status}`
