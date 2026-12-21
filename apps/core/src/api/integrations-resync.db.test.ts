import { randomUUID } from 'node:crypto'
import { and, eq, gt, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { loadRights } from '../domain/access/authorize'
import * as t from '../domain/db/schema'
import { setLimit } from '../domain/demo/limit-testing'
import {
  DEMO_PROVIDER,
  type ScreeningProvider,
  ScreeningUnavailable,
} from '../domain/files/screening'
import { REGISTER_PROBE, resyncLink } from '../domain/integrations/resync'
import { PEOPLE } from '../domain/test-kit'
import { writer } from '../domain/write'
import { type Json, openRoutes, type RouteKit } from './route-kit'

/**
 * BO-93 « Resynchroniser » on the screening, the register and push (the owner's choice of
 * 14 December 2026): the administrator's, under the day's cap, each link asked now.
 */

const KEY = 'k'.repeat(40)
let kit: RouteKit
let admin: string
beforeAll(async () => {
  vi.stubEnv('PORTAL_KEY', KEY)
  kit = await openRoutes()
  admin = await kit.signIn('bo-admin', 'backoffice')
  // The calls of this file stay under the day's cap until its own test lowers it.
  await setLimit(kit.db, 'demo.integration_resyncs_per_day', 50)
}, 120_000)
afterAll(async () => kit?.close())

const resync = (token: string, link: string, visitor?: string) =>
  kit.call(
    'POST',
    '[audience]/integrations/[link]/resync',
    { audience: 'backoffice', link },
    { token, ...(visitor ? { headers: { 'x-portal-key': KEY, 'x-visitor': visitor } } : {}) },
  )

/** Two current approved files of the seed, their holders and organisations. */
const approvedFiles = async () =>
  kit.db
    .select({ id: t.investorFile.id, holderId: t.investorFile.holderId })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.isCurrent, 'yes'), eq(t.investorFile.status, 'approved')))
    .limit(3)

/** The runs written on these files since `from`. */
const runsSince = async (from: Date, fileIds: string[]) =>
  (
    await kit.db
      .select({ file: t.screeningRun.investorFileId })
      .from(t.screeningRun)
      .where(
        and(gt(t.screeningRun.createdAt, from), inArray(t.screeningRun.investorFileId, fileIds)),
      )
  ).map((r) => r.file)

/** A failure of the provider on a holder, which makes its screening owed. */
const owe = (holderId: string, provider = 'simulated') =>
  kit.db.insert(t.screeningFailure).values({
    provider,
    at: new Date(),
    trigger: 'scheduled',
    holderId,
    reason: 'unavailable',
  })
const asAdmin = async () =>
  writer(
    await loadRights(kit.db, { sessionId: 'test', userId: PEOPLE.admin, audience: 'backoffice' }),
  )

describe('BO-93 « Resynchroniser » on the other links', () => {
  it('is the administrator’s, on the three links only', async () => {
    const middle = await kit.signIn('bo-middle', 'backoffice')
    expect((await resync(middle, 'push')).status).toBe(403)
    expect((await resync(admin, 'payments')).status).toBe(403)
  })

  it('queues again the pushes the service refused, never an app removed from its phone', async () => {
    const row = (lastError: string) => ({
      channel: 'push' as const,
      recipientAddress: 'device-test',
      template: 'test',
      sendingApp: 'core',
      status: 'failed' as const,
      lastError,
      attempts: 3,
    })
    await kit.db
      .insert(t.outboxMessage)
      .values([row('expo_error'), row('expo_device_not_registered'), row('no_device')])
    const answer = await resync(admin, 'push')
    expect([answer.status, (answer.body as Json).n]).toEqual([200, 1])
    const rows = await kit.db.select().from(t.outboxMessage)
    expect(
      rows
        .filter((r) => r.recipientAddress === 'device-test' && r.status === 'pending')
        .map((r) => r.lastError),
    ).toEqual(['expo_error'])
  })

  it('queues again only the visitor’s own pushes, and its line says how many', async () => {
    const [mine, theirs] = [randomUUID(), randomUUID()]
    const row = (visitorId: string, recipientAddress: string) => ({
      channel: 'push' as const,
      recipientAddress,
      template: 'test',
      sendingApp: 'core',
      status: 'failed' as const,
      lastError: 'expo_error',
      attempts: 3,
      visitorId,
    })
    await kit.db.insert(t.outboxMessage).values([
      row(mine, 'device-mine'),
      row(theirs, 'device-theirs'),
      // Refused two days ago: past the window, left as it is.
      { ...row(mine, 'device-old'), createdAt: new Date(Date.now() - 48 * 3_600_000) },
    ])
    const answer = await resync(admin, 'push', mine)
    expect([answer.status, (answer.body as Json).n]).toEqual([200, 1])
    const pending = (await kit.db.select().from(t.outboxMessage))
      .filter((r) => r.recipientAddress.startsWith('device-') && r.status === 'pending')
      .map((r) => r.recipientAddress)
    expect(pending).not.toContain('device-theirs')
    expect(pending).not.toContain('device-old')
    expect(pending).toContain('device-mine')
    const read = await kit.call(
      'GET',
      '[audience]/integrations',
      { audience: 'backoffice' },
      { token: admin, headers: { 'x-portal-key': KEY, 'x-visitor': mine } },
    )
    const line = (read.body.exchanges as Json[]).find(
      (e) => e.what === 'resync' && e.link === 'push',
    )
    expect(line?.n).toBe(1)
    // Another visitor's request is not a line of this visitor's exchanges.
    const since = new Date().toISOString()
    expect((await resync(admin, 'push', theirs)).status).toBe(200)
    const seen = (
      await kit.call(
        'GET',
        '[audience]/integrations',
        { audience: 'backoffice' },
        { token: admin, headers: { 'x-portal-key': KEY, 'x-visitor': mine } },
      )
    ).body.exchanges as Json[]
    expect(seen.filter((e) => e.what === 'resync' && String(e.at) >= since)).toEqual([])
  })

  it('screens the files owed since a failure, never one due by its age, of the visitor', async () => {
    const [owed, aged, other] = await approvedFiles()
    if (!owed || !aged || !other) throw new Error('seed: three approved files')
    // `aged` is due by its age only: its runs are two years old, nothing failed on it.
    await kit.db
      .update(t.screeningRun)
      .set({ ranAt: new Date(Date.now() - 730 * 86_400_000) })
      .where(eq(t.screeningRun.investorFileId, aged.id))
    // `other` is owed too, but another visitor made it.
    const [mine, theirs] = [randomUUID(), randomUUID()]
    await kit.db.update(t.holder).set({ visitorId: theirs }).where(eq(t.holder.id, other.holderId))
    await owe(owed.holderId)
    await owe(other.holderId)
    const from = new Date()
    try {
      const answer = await resync(admin, 'screening', mine)
      expect([answer.status, (answer.body as Json).n]).toEqual([200, 1])
      expect(await runsSince(from, [owed.id, aged.id, other.id])).toEqual([owed.id])
    } finally {
      await kit.db.update(t.holder).set({ visitorId: null }).where(eq(t.holder.id, other.holderId))
    }
  })

  it('says when the provider still fails, not when only its night’s quota stops it', async () => {
    const [owed] = await approvedFiles()
    if (!owed) throw new Error('seed: an approved file')
    const failing = (reason: 'unavailable' | 'quota'): ScreeningProvider => ({
      name: 'simulated',
      simulated: true,
      match: async () => {
        throw new ScreeningUnavailable(reason)
      },
    })
    await owe(owed.holderId)
    const down = await resyncLink(kit.db, await asAdmin(), 'screening', {
      provider: failing('unavailable'),
    })
    expect(down.ok ? 200 : down.status).toBe(503)
    await owe(owed.holderId)
    const capped = await resyncLink(kit.db, await asAdmin(), 'screening', {
      provider: failing('quota'),
    })
    expect(capped.ok ? 200 : capped.status).toBe(200)
  })

  it('asks the register its probe, and says when it does not answer', async () => {
    const asked: string[] = []
    const answering = {
      lookup: async (siren: string) => {
        asked.push(siren)
        return null
      },
      search: async () => [],
    }
    const down = {
      lookup: async () => {
        throw new Error('down')
      },
      search: async () => [],
    }
    const deps = { provider: DEMO_PROVIDER }
    const fine = await resyncLink(kit.db, await asAdmin(), 'register', {
      ...deps,
      register: answering,
    })
    expect(fine.ok).toBe(true)
    expect(asked).toEqual([REGISTER_PROBE])
    const refused = await resyncLink(kit.db, await asAdmin(), 'register', {
      ...deps,
      register: down,
    })
    expect(refused.ok ? 200 : refused.status).toBe(503)
    const calls = await kit.db.select().from(t.registerCall)
    expect(calls.map((c) => c.ok).sort()).toEqual([false, true])
  })

  it('stops at the day’s cap, shared by the three links, and the page says it', async () => {
    await setLimit(kit.db, 'demo.integration_resyncs_per_day', 1)
    expect((await resync(admin, 'push')).status).toBe(429)
    const read = await kit.call(
      'GET',
      '[audience]/integrations',
      { audience: 'backoffice' },
      { token: admin },
    )
    const links = read.body.links as Json[]
    expect(links.filter((l) => l.capped).map((l) => l.key)).toEqual([
      'screening',
      'register',
      'push',
    ])
    const asked = (read.body.exchanges as Json[]).filter((e) => e.what === 'resync')
    expect(asked.length).toBeGreaterThan(0)
  })
})
