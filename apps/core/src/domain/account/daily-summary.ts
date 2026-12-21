import { and, count, eq, gte, isNotNull, isNull } from 'drizzle-orm'
import { authorize, loadRights, type Rights } from '../access/authorize'
import { personaOf } from '../auth/signIn'
import { unreadClientMessages } from '../contact/adviser'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { atomically, notFound, type Outcome, ok } from '../outcome'
import { menuCounts } from '../reads/counts'
import { record, type Writer } from '../write'

/**
 * PAR-80 « Résumé quotidien par e-mail » (D2 v144, state 1): numbers only, never an amount nor
 * a client's, fund's or document's name. What waits on the adviser in the space now.
 */
export type SummaryCounts = {
  subscriptions: number
  requests: number
  unread: number
  /** Client messages the adviser has not opened (#1258, D2 v214 state 4). */
  clientMessages: number
}

export async function summaryCounts(db: Database, rights: Rights): Promise<SummaryCounts> {
  const counts = await menuCounts(db, rights)
  const subscriptions = counts.ok
    ? Object.entries(counts.value.sections.subscriptions?.kinds ?? {})
        .filter(([kind]) => kind.startsWith('subscription.'))
        .reduce((sum, [, n]) => sum + n, 0)
    : 0
  const [open] = await db
    .select({ n: count() })
    .from(t.request)
    .where(and(eq(t.request.addresseeUserId, rights.userId), eq(t.request.status, 'open')))
  const messages = await unreadClientMessages(db, { rights })
  return {
    subscriptions,
    // A sampling check's request is the firm's, to no one by name (D2 v194 10): counted as menuCounts.
    requests:
      (open?.n ?? 0) +
      (counts.ok ? (counts.value.sections.clients?.kinds['spot_check.request'] ?? 0) : 0),
    unread: counts.ok ? counts.value.unread : 0,
    clientMessages: messages.ok ? messages.value.holders.reduce((sum, h) => sum + h.unread, 0) : 0,
  }
}

/** An adviser's own summary, as it would leave now (PAR-80 « Voir un exemple »). */
export async function summaryOf(db: Database, rights: Rights): Promise<Outcome<SummaryCounts>> {
  if (rights.audience !== 'partner') return notFound()
  return ok(await summaryCounts(db, rights))
}

/** The day and the hour in Paris, and whether it is a working day (Monday to Friday). */
export function parisClock(now: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Paris',
      weekday: 'short',
      hour: '2-digit',
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  )
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
    working: !['Sat', 'Sun'].includes(parts.weekday ?? ''),
  }
}

export type SummaryReport = { sent: number }

/**
 * The hourly run of the daily summaries (right `schedule.run`: the platform's scheduler each
 * hour as the administrator, `machine/scheduler.ts`, or an administrator now): each adviser whose summary is due this
 * hour, on a working day, gets one e-mail in the outbox, at most one a day.
 */
export async function runDailySummaries(db: Database, w: Writer): Promise<Outcome<SummaryReport>> {
  const decision = await authorize(db, w.rights, 'schedule.run', { kind: 'house' })
  if (!decision.allowed) return notFound()
  const clock = parisClock(w.now)
  if (!clock.working) return ok({ sent: 0 })
  const due = await db
    .select({
      id: t.appUser.id,
      email: t.appUser.email,
      locale: t.appUser.locale,
      name: t.appUser.displayName,
    })
    .from(t.appUser)
    .where(
      and(
        eq(t.appUser.audience, 'partner'),
        isNull(t.appUser.disabledAt),
        isNotNull(t.appUser.dailySummaryHour),
        eq(t.appUser.dailySummaryHour, clock.hour),
      ),
    )
  // What each one's summary says, read first; then, in one transaction under the register's
  // lock (so that two runs at once queue it once), the e-mail and its line on the timeline.
  const prepared: { user: (typeof due)[number]; counts: SummaryCounts }[] = []
  for (const user of due) {
    const rights = await loadRights(
      db,
      { sessionId: 'daily-summary', userId: user.id, audience: 'partner' },
      w.now,
    )
    prepared.push({ user, counts: await summaryCounts(db, rights) })
  }
  // Once a day: a summary already queued this day in Paris is not queued again, whatever hour
  // it left at (an hour changed from 18 to 7 still sends the next morning's).
  const since = new Date(w.now.getTime() - 48 * 3_600_000)
  const sys: Writer = { ...w, source: 'system', onBehalfOfHolderId: null }
  return atomically(db, async (tx) => {
    let sent = 0
    for (const { user, counts } of prepared) {
      const earlier = await tx
        .select({ at: t.outboxMessage.createdAt })
        .from(t.outboxMessage)
        .where(
          and(
            eq(t.outboxMessage.recipientUserId, user.id),
            eq(t.outboxMessage.template, 'summary'),
            gte(t.outboxMessage.createdAt, since),
          ),
        )
      if (earlier.some((e) => parisClock(e.at).day === clock.day)) continue
      await tx.insert(t.outboxMessage).values({
        channel: 'email',
        recipientUserId: user.id,
        recipientAddress: user.email,
        template: 'summary',
        persona: personaOf(user.email),
        sendingApp: 'partner',
        params: {
          locale: user.locale,
          name: user.name,
          subscriptions: String(counts.subscriptions),
          requests: String(counts.requests),
          unread: String(counts.unread),
          client_messages: String(counts.clientMessages),
        },
        createdAt: w.now,
      })
      await record(tx, sys, {
        subjectType: 'user',
        subjectId: user.id,
        action: 'user.daily_summary_queued',
        after: { ...counts },
        staffOnly: true,
      })
      sent++
    }
    return ok({ sent })
  })
}
