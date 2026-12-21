import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import * as t from '../domain/db/schema'
import { setLimit } from '../domain/demo/limit-testing'
import { SALESFORCE_SILENCE_MS } from '../domain/integrations/read'
import { lookupCompany } from '../domain/registry/companies'
import { type Json, openRoutes, type RouteKit } from './route-kit'

/**
 * BO-93 « Intégrations » (`GET /v1/backoffice/integrations`): the administrator's only; each
 * link's state from what `core` keeps of it; the register's calls kept by `lookupCompany`.
 */

const KEY = 'k'.repeat(40)
let kit: RouteKit
let admin: string
const others: Record<string, string> = {}
beforeAll(async () => {
  vi.stubEnv('PORTAL_KEY', KEY)
  kit = await openRoutes()
  admin = await kit.signIn('bo-admin', 'backoffice')
}, 120_000)
afterAll(async () => kit?.close())

const read = (token: string, visitor?: string) =>
  kit.call(
    'GET',
    '[audience]/integrations',
    { audience: 'backoffice' },
    { token, ...(visitor ? { headers: { 'x-portal-key': KEY, 'x-visitor': visitor } } : {}) },
  )
const link = (body: Json, key: string) => (body.links as Json[]).find((l) => l.key === key) as Json

/** A real SIREN (its check passes), asked of the register. */
const REAL = '552100554'

describe('BO-93 « Intégrations »', () => {
  it('is read by an administrator only', async () => {
    for (const persona of ['bo-sales', 'bo-middle', 'bo-compliance'] as const) {
      const other = await kit.signIn(persona, 'backoffice')
      others[persona] = other
      expect((await read(other)).status).toBe(403)
    }
    const answer = await read(admin)
    expect(answer.status).toBe(200)
    expect((answer.body.links as Json[]).map((l) => l.key)).toEqual([
      'salesforce',
      'screening',
      'register',
      'payments',
      'push',
    ])
    expect(link(answer.body, 'payments').state).toBe('simulated')
  })

  it('says Salesforce failed before any read or past an hour, connected after a fresh read', async () => {
    const before = link((await read(admin)).body, 'salesforce')
    expect(before.state).toBe('failed')
    expect(before.lastAt).toBe(null)
    const [account] = await kit.db
      .insert(t.serviceAccount)
      .values({ kind: 'salesforce', name: 'salesforce-test', keyHash: 'x' })
      .returning()
    if (!account) throw new Error('no account')
    const old = new Date(Date.now() - SALESFORCE_SILENCE_MS - 60_000)
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'service_account',
      subjectId: account.id,
      actorServiceKind: 'salesforce',
      source: 'system',
      action: 'salesforce.changes_read',
      after: { items: 2 },
      visibleToClient: 'no',
      occurredAt: old,
    })
    const stale = link((await read(admin)).body, 'salesforce')
    expect(stale.state).toBe('failed')
    expect(stale.lastAt).toBe(old.toISOString())
    expect(stale.resync).toBe(true)
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'service_account',
      subjectId: account.id,
      actorServiceKind: 'salesforce',
      source: 'system',
      action: 'salesforce.changes_read',
      after: { items: 0 },
      visibleToClient: 'no',
    })
    const body = (await read(admin)).body
    expect(link(body, 'salesforce').state).toBe('connected')
    expect(link(body, 'salesforce').detail).toEqual({ items: 0 })
    // The read that brought nothing is not an exchange of the list; the one that brought two is.
    const reads = (body.exchanges as Json[]).filter((e) => e.what === 'salesforce_read')
    expect(reads.map((e) => e.n)).toEqual([2])
  })

  it('says a resynchronisation asked until a read serves it, and the day spent', async () => {
    const resync = () =>
      kit.call(
        'POST',
        '[audience]/integrations/salesforce/resync',
        { audience: 'backoffice' },
        { token: admin },
      )
    expect(link((await read(admin)).body, 'salesforce').requested).toBe(null)
    await setLimit(kit.db, 'demo.salesforce_resyncs_per_day', 1)
    expect((await resync()).status).toBe(202)
    const asked = link((await read(admin)).body, 'salesforce')
    expect((asked.requested as Json).by).not.toBe(null)
    expect(asked.capped).toBe(true)
    const [account] = await kit.db.select().from(t.serviceAccount)
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'service_account',
      subjectId: account?.id ?? '',
      actorServiceKind: 'salesforce',
      source: 'system',
      action: 'salesforce.changes_read',
      after: { items: 0, resyncServed: true },
      visibleToClient: 'no',
    })
    expect(link((await read(admin)).body, 'salesforce').requested).toBe(null)
  })

  it('keeps each call to the register, failed or not, and none for a demo company', async () => {
    expect(link((await read(admin)).body, 'register').state).toBe('connected')
    const answering = { lookup: async () => null, search: async () => [] }
    const down = {
      lookup: async () => {
        throw new Error('down')
      },
      search: async () => [],
    }
    await lookupCompany(kit.db, REAL, 'all', answering)
    const fine = link((await read(admin)).body, 'register')
    expect(fine.state).toBe('connected')
    expect(fine.lastSuccessAt).toBe(fine.lastAt)
    expect((await lookupCompany(kit.db, REAL, 'all', down)).found).toBe(null)
    const failed = (await read(admin)).body
    expect(link(failed, 'register').state).toBe('failed')
    expect(link(failed, 'register').lastSuccessAt).toBe(fine.lastAt)
    const calls = (failed.exchanges as Json[]).filter((e) => e.link === 'register')
    expect(calls.map((e) => e.ok)).toEqual([false, true])
    // A fictitious number is the demo's: the register is not asked, nothing is kept.
    await lookupCompany(kit.db, '900000017', 'all', down)
    expect(await kit.db.select().from(t.registerCall)).toHaveLength(2)
  })

  it('counts as a push failure only what the push service refused', async () => {
    const row = (status: 'sent' | 'failed', lastError: string | null) => ({
      channel: 'push' as const,
      recipientAddress: 'device-test',
      template: 'test',
      sendingApp: 'core',
      status,
      lastError,
      sentAt: status === 'sent' ? new Date() : null,
    })
    await kit.db
      .insert(t.outboxMessage)
      .values([
        row('sent', null),
        row('failed', 'no_device'),
        row('failed', 'demo_device_away'),
        row('failed', 'daily_cap'),
        row('failed', 'expo_device_not_registered'),
      ])
    const fine = link((await read(admin)).body, 'push')
    expect([fine.state, fine.detail]).toEqual(['connected', { sent: 1, failed: 0 }])
    await kit.db.insert(t.outboxMessage).values(row('failed', 'expo_error'))
    const refused = link((await read(admin)).body, 'push')
    expect([refused.state, refused.detail]).toEqual(['failed', { sent: 1, failed: 1 }])
  })

  it('shows a visitor only the payments its own requests simulated', async () => {
    const [one, two] = [randomUUID(), randomUUID()]
    const [event] = await kit.db
      .insert(t.timelineEvent)
      .values({
        subjectType: 'payment',
        subjectId: randomUUID(),
        source: 'system',
        action: 'payment.received',
        after: { method: 'transfer' },
        visibleToClient: 'no',
      })
      .returning()
    if (!event) throw new Error('no event')
    await kit.db.insert(t.visitorAction).values({
      eventId: event.id,
      visitorId: two,
      action: 'payment.received',
      occurredAt: new Date(),
    })
    const payments = async (visitor: string) => {
      const body = (await read(admin, visitor)).body
      return [
        link(body, 'payments').detail,
        (body.exchanges as Json[]).filter((e) => e.link === 'payments').length,
      ]
    }
    expect(await payments(one)).toEqual([{ received: 0 }, 0])
    expect(await payments(two)).toEqual([{ received: 1 }, 1])
  })

  it('keeps each visitor’s pushes to that visitor', async () => {
    const [one, two] = [randomUUID(), randomUUID()]
    const failedFor = async (visitor: string) =>
      Number((link((await read(admin, visitor)).body, 'push').detail as Json).failed)
    const before = await failedFor(one)
    await kit.db.insert(t.outboxMessage).values({
      channel: 'push',
      recipientAddress: 'device-test',
      template: 'test',
      sendingApp: 'core',
      status: 'failed',
      lastError: 'expo_error',
      visitorId: two,
    })
    expect(await failedFor(one)).toBe(before)
    expect(await failedFor(two)).toBe(Number(before) + 1)
  })

  it('counts the links in failure on the administrator’s menu only', async () => {
    const failing = async (token: string) => {
      const answer = await kit.call(
        'GET',
        '[audience]/counts',
        { audience: 'backoffice' },
        { token },
      )
      const kinds = (answer.body.sections as Record<string, { kinds: Record<string, number> }>)
        .admin?.kinds
      return kinds?.['integration.failed'] ?? 0
    }
    const failedLinks = (await read(admin)).body.links as Json[]
    const before = await failing(admin)
    expect(before).toBe(failedLinks.filter((l) => l.state === 'failed').length)
    expect(failedLinks.some((l) => l.key === 'register' && l.state === 'failed')).toBe(true)
    await kit.db.insert(t.registerCall).values({ at: new Date(), kind: 'lookup', ok: true })
    expect(await failing(admin)).toBe(before - 1)
    expect(await failing(others['bo-middle'] ?? '')).toBe(0)
  })
})
