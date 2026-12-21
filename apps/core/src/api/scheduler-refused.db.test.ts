import { randomBytes } from 'node:crypto'
import { asc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import * as t from '../domain/db/schema'
import { authenticateService, provisionServiceAccount } from '../domain/machine/accounts'
import { runScheduled } from '../domain/machine/scheduler'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * #332: a run refused after its administrator was chosen (a role revoked in between) still
 * leaves the call's row (`2026-12-06-scheduler.md`). The refusal is forced by `authorize`.
 */
const deny = vi.hoisted(() => ({ on: false }))
vi.mock('../domain/access/authorize', async (original) => {
  const real = await original<typeof import('../domain/access/authorize')>()
  return {
    ...real,
    authorize: (...args: Parameters<typeof real.authorize>) =>
      deny.on && args[2] === 'schedule.run'
        ? Promise.resolve({ allowed: false as const, status: 404 as const })
        : real.authorize(...args),
  }
})

let kit: RouteKit

beforeAll(async () => {
  kit = await openRoutes()
}, 120_000)

afterAll(async () => {
  await kit?.close()
})

describe('a scheduled run refused', () => {
  it('answers the refusal and writes the call’s row with it', async () => {
    const secret = process.env.AUTH_SECRET ?? ''
    const key = randomBytes(32).toString('base64url')
    expect(await provisionServiceAccount(kit.db, secret, 'scheduler', key)).toBe('created')
    const service = await authenticateService(kit.db, secret, 'scheduler', key)
    if (!service) throw new Error('no scheduler account')
    deny.on = true
    try {
      const outcome = await runScheduled(kit.db, service, 'files', {
        deliver: async () => ({ status: 'sent', providerMessageId: 'test' }),
      })
      expect(outcome).toMatchObject({ ok: false, status: 404 })
    } finally {
      deny.on = false
    }
    const rows = await kit.db
      .select({ after: t.timelineEvent.after, kind: t.timelineEvent.actorServiceKind })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'scheduler.files_run'))
      .orderBy(asc(t.timelineEvent.seq))
    expect(rows.at(-1)).toEqual({ after: { refused: 404 }, kind: 'scheduler' })
  })
})
