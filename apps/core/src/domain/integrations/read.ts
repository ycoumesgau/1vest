import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  like,
  ne,
  or,
  sql,
} from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { capReached } from '../demo/caps'
import { visible, visibleEvent, visibleHolder } from '../demo/visitors'
import type { ScreeningProvider } from '../files/screening'
import { forbidden, type Outcome, ok } from '../outcome'
import { providerState } from '../reads/screening'
import { resyncPending } from '../salesforce/service'

/**
 * BO-93 « Intégrations » (back-office PRD, section 10; D3 `BO-93-integrations`), the
 * administrator's: each link with its state and its last exchange, then the last exchanges of all
 * links together. Nothing of a file is read here: counts, times and who asked.
 *
 * - Salesforce reads `core` (`GET /v1/machine/salesforce/changes`, every two minutes): connected
 *   while its last read is under an hour old, failed past it or before any read. « Resynchroniser »
 *   (`integrations/salesforce/resync`) asks it to read again.
 * - « Resynchroniser » on the screening, the register and push (`integrations/resync.ts`) is
 *   listed as an exchange of its link, the request written before the link is asked.
 * - The screening is the provider's state as BO-44 shows it (`providerState`).
 * - The company register is asked at each lookup of a real company (`register_call`): failed
 *   when its last call failed, with its last success.
 * - The payments are always simulated: their last simulated receipt.
 * - The push notifications: the outbox's push lines, sent and failed since the day before.
 */

/** Past this, Salesforce has stopped reading: its line says « En échec ». */
export const SALESFORCE_SILENCE_MS = 60 * 60 * 1000
/** The last exchanges listed under the links. */
export const EXCHANGES = 10

export type LinkState = 'connected' | 'failed' | 'simulated' | 'limited'
export type LinkKey = 'salesforce' | 'screening' | 'register' | 'payments' | 'push'

export type Link = {
  key: LinkKey
  state: LinkState
  /** The last exchange, failed or not; null before any. */
  lastAt: string | null
  /** The last exchange that succeeded, given while the link fails. */
  lastSuccessAt: string | null
  /** What the line's second row counts or names, by link. */
  detail: Record<string, string | number | null>
  /** Whether « Resynchroniser » is offered: a link `core` can ask to read again. */
  resync: boolean
  /** A resynchronisation asked and not yet served by a read: the button waits (D3 v226). */
  requested: { at: string; by: string | null } | null
  /** The reader's resynchronisations of the day are spent (`CAPS.salesforce_resync` for
   * Salesforce, `CAPS.integration_resync` for the screening, the register and push). */
  capped: boolean
}

export type Exchange = {
  at: string
  link: LinkKey
  /** What happened, as a key the screen words (`bo.int.ex.{what}`). */
  what: string
  ok: boolean
  /** Who asked it, for an exchange a person caused; null for the machines. */
  by: string | null
  n: number | null
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null)

async function userNames(db: Database, ids: (string | null)[]) {
  const wanted = [...new Set(ids.filter((v): v is string => !!v))]
  if (wanted.length === 0) return new Map<string, string>()
  const rows = await db
    .select({ id: t.appUser.id, name: t.appUser.displayName })
    .from(t.appUser)
    .where(inArray(t.appUser.id, wanted))
  return new Map(rows.map((r) => [r.id, r.name]))
}

/** Salesforce's timeline rows as the exchanges' words (`bo.int.ex.{what}`). */
const SALESFORCE_WHAT: Record<string, string> = {
  'salesforce.changes_read': 'salesforce_read',
  'salesforce.contact_requests_read': 'salesforce_contacts',
  'salesforce.resync_requested': 'salesforce_resync',
  'salesforce.links_written': 'salesforce_links',
  'salesforce.account_owner_set': 'salesforce_owner',
  'subscription.salesforce.started': 'salesforce_started',
  'client_group.created': 'salesforce_group',
}

async function salesforce(db: Database, now: Date, userId: string) {
  const [account] = await db
    .select({ id: t.serviceAccount.id })
    .from(t.serviceAccount)
    .where(and(eq(t.serviceAccount.kind, 'salesforce'), isNull(t.serviceAccount.revokedAt)))
    .limit(1)
  const reads = account
    ? await db
        .select({ at: t.timelineEvent.occurredAt, after: t.timelineEvent.after })
        .from(t.timelineEvent)
        .where(
          and(
            eq(t.timelineEvent.subjectId, account.id),
            eq(t.timelineEvent.action, 'salesforce.changes_read'),
          ),
        )
        .orderBy(desc(t.timelineEvent.occurredAt))
        .limit(1)
    : []
  const last = reads[0]
  // Every call Salesforce made that `core` answered (the ADR's « every answered call writes a
  // staff-only timeline row, which BO-93 reads »), and the resynchronisations asked; the reads
  // every two minutes that bring nothing would fill the list, so they are left out of it.
  const answered = and(
    eq(t.timelineEvent.actorServiceKind, 'salesforce'),
    sql`NOT (${t.timelineEvent.action} IN ('salesforce.changes_read', 'salesforce.contact_requests_read') AND coalesce((${t.timelineEvent.after}->>'items')::int, 0) = 0)`,
  )
  const events = await db
    .select({
      at: t.timelineEvent.occurredAt,
      action: t.timelineEvent.action,
      after: t.timelineEvent.after,
      by: t.timelineEvent.actorUserId,
    })
    .from(t.timelineEvent)
    .where(
      and(
        or(answered, eq(t.timelineEvent.action, 'salesforce.resync_requested')),
        // A resynchronisation another visitor asked is that visitor's (the timeline's rule).
        visibleEvent(t.timelineEvent.id),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(EXCHANGES)
  const [lastCall] = await db
    .select({ at: t.timelineEvent.occurredAt })
    .from(t.timelineEvent)
    .where(eq(t.timelineEvent.actorServiceKind, 'salesforce'))
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(1)
  const fresh = last && now.getTime() - last.at.getTime() < SALESFORCE_SILENCE_MS
  const items = Number((last?.after as { items?: unknown } | null)?.items ?? 0)
  const link: Link = {
    key: 'salesforce',
    state: fresh ? 'connected' : 'failed',
    lastAt: iso(lastCall?.at ?? last?.at),
    // Success is the pull of the changes, the one call that says the link holds.
    lastSuccessAt: iso(last?.at),
    detail: { items: last ? items : null },
    resync: account !== undefined,
    requested: null,
    capped: account !== undefined && (await capReached(db, userId, 'salesforce_resync', now)),
  }
  if (account && (await resyncPending(db))) {
    const [asked] = events.filter((e) => e.action === 'salesforce.resync_requested')
    // The latest request this visitor sees, still waiting: no read served one after it.
    const [served] = asked
      ? await db
          .select({ at: t.timelineEvent.occurredAt })
          .from(t.timelineEvent)
          .where(
            and(
              eq(t.timelineEvent.subjectId, account.id),
              eq(t.timelineEvent.action, 'salesforce.changes_read'),
              sql`${t.timelineEvent.after}->>'resyncServed' = 'true'`,
              gte(t.timelineEvent.occurredAt, asked.at),
            ),
          )
          .limit(1)
      : []
    if (asked && !served) {
      const names = await userNames(db, [asked.by])
      link.requested = { at: asked.at.toISOString(), by: names.get(asked.by ?? '') ?? null }
    }
  }
  const exchanges = events.map((e): Omit<Exchange, 'by'> & { userId: string | null } => {
    const n = Number((e.after as { items?: unknown } | null)?.items ?? 0)
    const what = SALESFORCE_WHAT[e.action] ?? 'salesforce_call'
    return {
      at: e.at.toISOString(),
      link: 'salesforce',
      what,
      ok: true,
      userId: what === 'salesforce_resync' ? e.by : null,
      n: what === 'salesforce_read' || what === 'salesforce_contacts' ? n : null,
    }
  })
  return { link, exchanges }
}

async function screening(db: Database, provider: ScreeningProvider) {
  const state = await providerState(db, provider)
  const passes = await db
    .select({ at: t.screeningPass.startedAt, screened: t.screeningPass.screened })
    .from(t.screeningPass)
    .orderBy(desc(t.screeningPass.startedAt))
    .limit(EXCHANGES)
  const failures = await db
    .select({ at: t.screeningFailure.at })
    .from(t.screeningFailure)
    // A query the day's quota held is a limit, not a failure, as `providerState` reads it.
    .where(
      and(eq(t.screeningFailure.provider, provider.name), ne(t.screeningFailure.reason, 'quota')),
    )
    .orderBy(desc(t.screeningFailure.at))
    .limit(EXCHANGES)
  const link: Link = {
    key: 'screening',
    state: state.state,
    lastAt: iso(state.lastExchangeAt),
    lastSuccessAt: iso(state.lastSuccessAt),
    detail: {
      provider: provider.name,
      listsAsOf: iso(state.listsAsOf),
      reason: state.lastFailure?.reason ?? null,
    },
    resync: false,
    requested: null,
    capped: false,
  }
  const exchanges = [
    ...passes.map((p) => ({
      at: p.at.toISOString(),
      link: 'screening' as const,
      what: 'screening_pass',
      ok: true,
      userId: null,
      n: p.screened,
    })),
    ...failures.map((f) => ({
      at: f.at.toISOString(),
      link: 'screening' as const,
      what: 'screening_failed',
      ok: false,
      userId: null,
      n: null,
    })),
  ]
  return { link, exchanges }
}

async function register(db: Database) {
  const calls = await db
    .select({ at: t.registerCall.at, kind: t.registerCall.kind, ok: t.registerCall.ok })
    .from(t.registerCall)
    .orderBy(desc(t.registerCall.at))
    .limit(EXCHANGES)
  const [success] = await db
    .select({ at: sql<Date | null>`max(${t.registerCall.at})` })
    .from(t.registerCall)
    .where(eq(t.registerCall.ok, true))
  const last = calls[0]
  const link: Link = {
    key: 'register',
    // Never asked yet: nothing failed, the register answers at the first lookup.
    state: last && !last.ok ? 'failed' : 'connected',
    lastAt: iso(last?.at),
    lastSuccessAt: success?.at ? new Date(success.at).toISOString() : null,
    detail: {},
    resync: false,
    requested: null,
    capped: false,
  }
  const exchanges = calls.map((c) => ({
    at: c.at.toISOString(),
    link: 'register' as const,
    what: c.kind === 'search' ? 'register_search' : 'register_lookup',
    ok: c.ok,
    userId: null,
    n: null,
  }))
  return { link, exchanges }
}

async function payments(db: Database, now: Date) {
  const received = and(
    eq(t.timelineEvent.subjectType, 'payment'),
    eq(t.timelineEvent.action, 'payment.received'),
    visibleHolder(t.timelineEvent.holderId),
    // A payment another visitor simulated on a seed order is that visitor's (the timeline's rule).
    visibleEvent(t.timelineEvent.id),
  )
  const rows = await db
    .select({
      at: t.timelineEvent.occurredAt,
      by: t.timelineEvent.actorUserId,
      after: t.timelineEvent.after,
    })
    .from(t.timelineEvent)
    .where(received)
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(EXCHANGES)
  const [today] = await db
    .select({ n: count() })
    .from(t.timelineEvent)
    .where(and(received, gte(t.timelineEvent.occurredAt, dayBefore(now))))
  const debit = (after: unknown) =>
    (after as { method?: unknown } | null)?.method === 'direct_debit'
  const link: Link = {
    key: 'payments',
    state: 'simulated',
    lastAt: iso(rows[0]?.at),
    lastSuccessAt: null,
    detail: { received: today?.n ?? 0 },
    resync: false,
    requested: null,
    capped: false,
  }
  const exchanges = rows.map((r) => ({
    at: r.at.toISOString(),
    link: 'payments' as const,
    what: debit(r.after) ? 'payment_debit' : 'payment_transfer',
    ok: true,
    userId: r.by,
    n: null,
  }))
  return { link, exchanges }
}

const dayBefore = (now: Date) => new Date(now.getTime() - 24 * 60 * 60 * 1000)

/** An exchange with the push service: sent, or refused by it (`expo_…`), as the visitor sees it. */
const PUSH_EXCHANGES = () =>
  and(
    eq(t.outboxMessage.channel, 'push'),
    or(
      eq(t.outboxMessage.status, 'sent'),
      and(
        eq(t.outboxMessage.status, 'failed'),
        like(t.outboxMessage.lastError, 'expo\\_%'),
        // An app removed from its phone is the device's end, not the link's (#728).
        ne(t.outboxMessage.lastError, 'expo_device_not_registered'),
      ),
    ),
    visible([t.outboxMessage.visitorId]),
  )

async function push(db: Database, now: Date) {
  // An exchange with the push service: sent, or refused by it (`expo_…`). A push with no device,
  // with the demo's device away, past its cap or to a device the service no longer knows never
  // reached the service as a failure of the link: it is not one (#728).
  const pushes = PUSH_EXCHANGES()
  const rows = await db
    .select({
      at: sql<Date>`coalesce(${t.outboxMessage.sentAt}, ${t.outboxMessage.createdAt})`,
      status: t.outboxMessage.status,
    })
    .from(t.outboxMessage)
    .where(pushes)
    .orderBy(desc(sql`coalesce(${t.outboxMessage.sentAt}, ${t.outboxMessage.createdAt})`))
    .limit(EXCHANGES)
  const since = await db
    .select({ status: t.outboxMessage.status, n: count() })
    .from(t.outboxMessage)
    .where(
      and(
        pushes,
        gte(sql`coalesce(${t.outboxMessage.sentAt}, ${t.outboxMessage.createdAt})`, dayBefore(now)),
      ),
    )
    .groupBy(t.outboxMessage.status)
  const sent = since.find((s) => s.status === 'sent')?.n ?? 0
  const failed = since.find((s) => s.status === 'failed')?.n ?? 0
  const [lastSent] = await db
    .select({ at: sql<Date | null>`max(${t.outboxMessage.sentAt})` })
    .from(t.outboxMessage)
    .where(and(pushes, isNotNull(t.outboxMessage.sentAt), eq(t.outboxMessage.status, 'sent')))
  const last = rows[0]
  const link: Link = {
    key: 'push',
    state: last && last.status === 'failed' ? 'failed' : 'connected',
    lastAt: last ? new Date(last.at).toISOString() : null,
    lastSuccessAt: lastSent?.at ? new Date(lastSent.at).toISOString() : null,
    detail: { sent, failed },
    resync: false,
    requested: null,
    capped: false,
  }
  const exchanges = rows.map((r) => ({
    at: new Date(r.at).toISOString(),
    link: 'push' as const,
    what: 'push_sent',
    ok: r.status === 'sent',
    userId: null,
    n: null,
  }))
  return { link, exchanges }
}

/** `GET /v1/backoffice/integrations`: the links and the last exchanges, for an administrator. */
export async function getIntegrations(
  db: Database,
  rights: Rights,
  provider: ScreeningProvider,
  now: Date = new Date(),
): Promise<Outcome<{ at: string; links: Link[]; exchanges: Exchange[] }>> {
  if (rights.audience !== 'backoffice' || !rights.staffRoles.includes('admin')) return forbidden()
  const parts = [
    await salesforce(db, now, rights.userId),
    await screening(db, provider),
    await register(db),
    await payments(db, now),
    await push(db, now),
  ]
  // « Resynchroniser » on the links `core` asks itself (`resync.ts`), under their shared cap.
  const spent = await capReached(db, rights.userId, 'integration_resync', now)
  for (const part of parts)
    if (part.link.key === 'screening' || part.link.key === 'register' || part.link.key === 'push')
      Object.assign(part.link, { resync: true, capped: spent })
  const asked = await db
    .select({
      at: t.timelineEvent.occurredAt,
      after: t.timelineEvent.after,
      by: t.timelineEvent.actorUserId,
    })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.action, 'integration.resync_requested'),
        visibleEvent(t.timelineEvent.id),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt))
    .limit(EXCHANGES)
  const resyncs = asked.map((r) => ({
    at: r.at.toISOString(),
    link: String((r.after as { link?: unknown } | null)?.link ?? 'screening') as LinkKey,
    what: 'resync',
    ok: true,
    userId: r.by,
    // Push says how many it queued again; the others are only asked.
    n:
      typeof (r.after as { n?: unknown } | null)?.n === 'number'
        ? (r.after as { n: number }).n
        : null,
  }))
  const merged = [...parts.flatMap((p) => p.exchanges), ...resyncs]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, EXCHANGES)
  const names = await userNames(
    db,
    merged.map((e) => e.userId),
  )
  return ok({
    at: now.toISOString(),
    links: parts.map((p) => p.link),
    exchanges: merged.map(({ userId, ...e }) => ({
      ...e,
      by: userId ? (names.get(userId) ?? null) : null,
    })),
  })
}

/**
 * The links in failure, for the count of « Administration » and of its tab « Intégrations »
 * (D3 v172 `BO-93-integrations`, v168 `BO-90-administration`): only the states, read with the
 * fewest queries, since the menu asks it on every page an administrator opens.
 */
export async function failingLinks(
  db: Database,
  provider: ScreeningProvider,
  now: Date = new Date(),
): Promise<LinkKey[]> {
  const failing: LinkKey[] = []
  const [account] = await db
    .select({ id: t.serviceAccount.id })
    .from(t.serviceAccount)
    .where(and(eq(t.serviceAccount.kind, 'salesforce'), isNull(t.serviceAccount.revokedAt)))
    .limit(1)
  // As `getIntegrations` reads it: the active account's last pull, by the subject's index.
  const [read] = account
    ? await db
        .select({ at: t.timelineEvent.occurredAt })
        .from(t.timelineEvent)
        .where(
          and(
            eq(t.timelineEvent.subjectType, 'service_account'),
            eq(t.timelineEvent.subjectId, account.id),
            eq(t.timelineEvent.action, 'salesforce.changes_read'),
          ),
        )
        .orderBy(desc(t.timelineEvent.occurredAt))
        .limit(1)
    : []
  const lastRead = read?.at ?? null
  if (!lastRead || now.getTime() - lastRead.getTime() >= SALESFORCE_SILENCE_MS)
    failing.push('salesforce')
  if ((await providerState(db, provider)).state === 'failed') failing.push('screening')
  const [call] = await db
    .select({ ok: t.registerCall.ok })
    .from(t.registerCall)
    .orderBy(desc(t.registerCall.at))
    .limit(1)
  if (call && !call.ok) failing.push('register')
  const [pushed] = await db
    .select({ status: t.outboxMessage.status })
    .from(t.outboxMessage)
    .where(PUSH_EXCHANGES())
    .orderBy(desc(sql`coalesce(${t.outboxMessage.sentAt}, ${t.outboxMessage.createdAt})`))
    .limit(1)
  if (pushed?.status === 'failed') failing.push('push')
  return failing
}
