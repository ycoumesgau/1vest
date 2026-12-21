import { randomBytes } from 'node:crypto'
import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import * as t from '../domain/db/schema'
import {
  authenticateService,
  MACHINE_ROUTES,
  provisionServiceAccount,
  SERVICE_KEY_VARIABLE,
  type ServiceAccount,
} from '../domain/machine/accounts'
import { RUN_ROUTE, runScheduled } from '../domain/machine/scheduler'
import type { Deliver } from '../domain/outbox/delivery'
import { seedId } from '../domain/seed/ids'
import { type Json, openRoutes, type RouteKit } from './route-kit'

/**
 * #332: the platform's scheduler, Vercel's cron calling `/v1/machine/scheduler/…` with
 * `CRON_SECRET` as its bearer (`2026-12-06-scheduler.md`).
 */
/** The action of each call's row on the scheduler's account. */
const RUN_ACTION = {
  outbox: 'scheduler.outbox_delivered',
  summaries: 'scheduler.summaries_run',
  files: 'scheduler.files_run',
  votes: 'scheduler.votes_run',
}
const newKey = () => randomBytes(32).toString('base64url')
const ADVISER = seedId('user', 'adviser')
const PEOPLE_SALES = seedId('user', 'staff-sales')
/** Monday 30 November 2026, 08:05 in Paris. */
const MONDAY_8 = new Date('2026-11-30T07:05:00Z')
/**
 * The clock the routes read in this file: Sunday 29 November 2026, 04:00 in Paris. A route reads
 * the wall clock, as Vercel calls it; pinned, what its run finds due on the seed is the same
 * whatever day and hour the tests run (no summary on a Sunday; the files due that day), and
 * comes before every `now` a test passes (#838).
 */
const ROUTE_CLOCK = new Date('2026-11-29T03:00:00Z')
/** A transport that takes every message. */
const sent: Deliver = async () => ({ status: 'sent', providerMessageId: 'test' })

let kit: RouteKit
let key: string
let service: ServiceAccount

function scheduler(route: string, k: string | null = key) {
  return kit.call(
    'GET',
    `machine/scheduler/${route}`,
    {},
    {
      headers: k === null ? {} : { authorization: `Bearer ${k}` },
    },
  )
}

const callRows = (action: string) =>
  kit.db
    .select({
      subjectType: t.timelineEvent.subjectType,
      subjectId: t.timelineEvent.subjectId,
      user: t.timelineEvent.actorUserId,
      kind: t.timelineEvent.actorServiceKind,
      source: t.timelineEvent.source,
      visible: t.timelineEvent.visibleToClient,
      after: t.timelineEvent.after,
    })
    .from(t.timelineEvent)
    .where(eq(t.timelineEvent.action, action))
    .orderBy(asc(t.timelineEvent.seq))

const admins = () =>
  kit.db.select({ id: t.staffRole.userId }).from(t.staffRole).where(eq(t.staffRole.role, 'admin'))

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: ROUTE_CLOCK })
  kit = await openRoutes()
  key = newKey()
  const secret = process.env.AUTH_SECRET ?? ''
  expect(await provisionServiceAccount(kit.db, secret, 'scheduler', key)).toBe('created')
  const found = await authenticateService(kit.db, secret, 'scheduler', key)
  if (!found) throw new Error('no scheduler account')
  service = found
}, 120_000)

afterAll(async () => {
  vi.useRealTimers()
  await kit?.close()
})

describe('the scheduler’s key', () => {
  it('is CRON_SECRET, the bearer Vercel’s cron sends', () => {
    expect(SERVICE_KEY_VARIABLE.scheduler).toBe('CRON_SECRET')
  })

  it('opens the four runs, and nothing without it', async () => {
    for (const route of ['outbox', 'summaries', 'files', 'votes']) {
      expect((await scheduler(route)).status).toBe(200)
      expect((await scheduler(route, null)).status).toBe(401)
      expect((await scheduler(route, newKey())).status).toBe(401)
    }
    // A session's token is no machine's key.
    const session = await kit.signIn('bo-admin', 'backoffice')
    expect((await scheduler('outbox', session)).status).toBe(401)
  })

  it('belongs to its kind: Salesforce’s key opens no run, and its key no Salesforce route', async () => {
    const salesforce = newKey()
    expect(
      await provisionServiceAccount(
        kit.db,
        process.env.AUTH_SECRET ?? '',
        'salesforce',
        salesforce,
      ),
    ).toBe('created')
    expect((await scheduler('outbox', salesforce)).status).toBe(401)
    const changes = await kit.call(
      'GET',
      'machine/salesforce/changes',
      {},
      {
        headers: { authorization: `Bearer ${key}` },
      },
    )
    expect(changes.status).toBe(401)
  })

  it('reaches only the runs its table names', () => {
    expect([...MACHINE_ROUTES.scheduler].sort()).toEqual(Object.values(RUN_ROUTE).sort())
  })

  it('closes a run taken out of its table, and only that one', async () => {
    const table = MACHINE_ROUTES.scheduler as string[]
    const kept = [...table]
    table.splice(table.indexOf('files.run'), 1)
    try {
      expect((await scheduler('files')).status).toBe(401)
      expect((await scheduler('outbox')).status).toBe(200)
    } finally {
      table.splice(0, table.length, ...kept)
    }
  })

  it('is refused once revoked, without a deploy', async () => {
    await kit.db
      .update(t.serviceAccount)
      .set({ revokedAt: new Date() })
      .where(eq(t.serviceAccount.id, service.id))
    expect((await scheduler('outbox')).status).toBe(401)
    await kit.db
      .update(t.serviceAccount)
      .set({ revokedAt: null })
      .where(eq(t.serviceAccount.id, service.id))
    expect((await scheduler('outbox')).status).toBe(200)
  })
})

describe('the outbox’s run', () => {
  it('delivers what waits, and writes the call’s row on the scheduler’s account', async () => {
    const [message] = await kit.db
      .insert(t.outboxMessage)
      .values({
        channel: 'email',
        recipientUserId: ADVISER,
        recipientAddress: 'demo.mailbox+scheduler@example.test',
        template: 'summary',
        persona: 'adviser',
        sendingApp: 'partner',
        params: { locale: 'fr', name: 'Test', subscriptions: '0', requests: '0', unread: '0' },
      })
      .returning()
    const before = (await callRows(RUN_ACTION.outbox)).length
    const report = await runScheduled(kit.db, service, 'outbox', { deliver: sent })
    expect(report.ok && (report.value.sent ?? 0) >= 1).toBe(true)
    const [after] = await kit.db
      .select({ status: t.outboxMessage.status })
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.id, message?.id ?? ''))
    expect(after?.status).toBe('sent')
    const rows = await callRows(RUN_ACTION.outbox)
    expect(rows.length).toBe(before + 1)
    expect(rows.at(-1)).toMatchObject({
      subjectType: 'service_account',
      subjectId: service.id,
      user: null,
      kind: 'scheduler',
      source: 'system',
      visible: 'no',
    })
    expect((rows.at(-1)?.after as Json | null)?.sent).toBe(report.ok ? report.value.sent : -1)
  })
})

describe('the summaries’ run', () => {
  it('queues each adviser due this hour once a day, as the administrator, the machine named', async () => {
    await kit.db.update(t.appUser).set({ dailySummaryHour: 8 }).where(eq(t.appUser.id, ADVISER))
    const first = await runScheduled(kit.db, service, 'summaries', { deliver: sent, now: MONDAY_8 })
    expect(first.ok && (first.value.sent ?? 0) >= 1).toBe(true)
    // What it queued left with the call.
    expect(first.ok && (first.value.delivered ?? 0) >= 1).toBe(true)
    const queued = await kit.db
      .select({ user: t.timelineEvent.actorUserId, kind: t.timelineEvent.actorServiceKind })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, 'user.daily_summary_queued'),
          eq(t.timelineEvent.subjectId, ADVISER),
          // This run's rows only (`occurred_at` is the writer's `now`).
          eq(t.timelineEvent.occurredAt, MONDAY_8),
        ),
      )
    expect(queued.length).toBe(1)
    expect(queued[0]?.kind).toBe('scheduler')
    const adminIds = (await admins()).map((a) => a.id)
    expect(adminIds.includes(queued[0]?.user ?? '')).toBe(true)
    // Vercel may call twice: the second sends nothing.
    const again = await runScheduled(kit.db, service, 'summaries', { deliver: sent, now: MONDAY_8 })
    expect(again.ok && again.value.sent).toBe(0)
    const rows = await callRows(RUN_ACTION.summaries)
    expect(rows.at(-1)).toMatchObject({ user: null, kind: 'scheduler', visible: 'no' })
  })
})

describe('the votes’ run (BO-82)', () => {
  it('starts the votes whose day has come, as the administrator, and writes the call’s row', async () => {
    const before = (await callRows(RUN_ACTION.votes)).length
    const answered = await scheduler('votes')
    expect(answered.status).toBe(200)
    expect(answered.body).toEqual(expect.objectContaining({ started: 0 }))
    expect((await callRows(RUN_ACTION.votes)).length).toBe(before + 1)
    expect((await callRows(RUN_ACTION.votes)).at(-1)?.after).not.toHaveProperty('refused')
  })
})

describe('the files’ daily run', () => {
  it('answers its report, and writes the call’s row', async () => {
    const before = (await callRows(RUN_ACTION.files)).length
    const answered = await scheduler('files')
    expect(answered.status).toBe(200)
    expect(Object.keys(answered.body)).toEqual(
      expect.arrayContaining(['updatesDue', 'screened', 'conversationsPurged', 'delivered']),
    )
    expect((await callRows(RUN_ACTION.files)).length).toBe(before + 1)
  })

  it('is safe to call twice: the second call finds nothing due', async () => {
    const night = new Date('2028-01-10T02:15:00Z')
    const first = await runScheduled(kit.db, service, 'files', { deliver: sent, now: night })
    const second = await runScheduled(kit.db, service, 'files', { deliver: sent, now: night })
    expect(first.ok && second.ok).toBe(true)
    if (!first.ok || !second.ok) return
    // A year on, the seed's files are due: the first call acts (reviews, escalation, screening).
    const { delivered: __, ...done } = first.value
    expect(Object.values(done).some((n) => n > 0)).toBe(true)
    const { delivered: _, ...counts } = second.value
    expect(Object.values(counts).every((n) => n === 0)).toBe(true)
  })

  it('acts as the oldest administrator whose role is live, the same from run to run', async () => {
    const [oldest] = await kit.db
      .select({ id: t.appUser.id, createdAt: t.appUser.createdAt })
      .from(t.appUser)
      .innerJoin(t.staffRole, eq(t.staffRole.userId, t.appUser.id))
      .where(and(eq(t.staffRole.role, 'admin'), isNull(t.staffRole.revokedAt)))
      .orderBy(asc(t.appUser.createdAt), asc(t.appUser.id))
      .limit(1)
    if (!oldest) throw new Error('no administrator in the seed')
    // A second, younger administrator: two live candidates at once.
    const [sales] = await kit.db
      .select({ createdAt: t.appUser.createdAt })
      .from(t.appUser)
      .where(eq(t.appUser.id, PEOPLE_SALES))
    await kit.db
      .update(t.appUser)
      .set({ createdAt: new Date(oldest.createdAt.getTime() + 86_400_000) })
      .where(eq(t.appUser.id, PEOPLE_SALES))
    await kit.db.insert(t.staffRole).values({ userId: PEOPLE_SALES, role: 'admin' })
    await kit.db.update(t.appUser).set({ dailySummaryHour: 8 }).where(eq(t.appUser.id, ADVISER))
    const actorOn = async (iso: string) => {
      const queued = await runScheduled(kit.db, service, 'summaries', {
        deliver: sent,
        now: new Date(iso),
      })
      expect(queued.ok && (queued.value.sent ?? 0) >= 1).toBe(true)
      const [line] = await kit.db
        .select({ user: t.timelineEvent.actorUserId })
        .from(t.timelineEvent)
        .where(
          and(
            eq(t.timelineEvent.action, 'user.daily_summary_queued'),
            eq(t.timelineEvent.subjectId, ADVISER),
          ),
        )
        .orderBy(desc(t.timelineEvent.seq))
        .limit(1)
      return line?.user
    }
    try {
      // Wednesday 2 December, 08:05 in Paris: both live, the oldest acts.
      expect(await actorOn('2026-12-02T07:05:00Z')).toBe(oldest.id)
      // The oldest loses the role: on Thursday the younger acts.
      await kit.db
        .update(t.staffRole)
        .set({ revokedAt: new Date() })
        .where(and(eq(t.staffRole.userId, oldest.id), eq(t.staffRole.role, 'admin')))
      expect(await actorOn('2026-12-03T07:05:00Z')).toBe(PEOPLE_SALES)
      expect((await callRows(RUN_ACTION.summaries)).at(-1)?.after).not.toHaveProperty('refused')
    } finally {
      await kit.db
        .update(t.staffRole)
        .set({ revokedAt: null })
        .where(and(eq(t.staffRole.userId, oldest.id), eq(t.staffRole.role, 'admin')))
      await kit.db
        .delete(t.staffRole)
        .where(and(eq(t.staffRole.userId, PEOPLE_SALES), eq(t.staffRole.role, 'admin')))
      if (sales)
        await kit.db
          .update(t.appUser)
          .set({ createdAt: sales.createdAt })
          .where(eq(t.appUser.id, PEOPLE_SALES))
    }
  })

  it('does not start without an active administrator, and says so', async () => {
    const ids = (await admins()).map((a) => a.id)
    await kit.db.update(t.appUser).set({ disabledAt: new Date() }).where(inArray(t.appUser.id, ids))
    try {
      const refused = await scheduler('files')
      expect(refused.status).toBe(409)
      expect(refused.body).toEqual({ error: 'gate', gate: 'administrator' })
      expect((await callRows(RUN_ACTION.files)).at(-1)?.after).toEqual({ administrator: 0 })
    } finally {
      await kit.db.update(t.appUser).set({ disabledAt: null }).where(inArray(t.appUser.id, ids))
    }
  })
})
