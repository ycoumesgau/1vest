import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { CODES_PER_VISITOR_PER_HOUR } from '../domain/auth/signIn'
import { memoryStorage } from '../domain/documents/storage'
import { shareClassId } from '../domain/seed/funds'
import { seedId } from '../domain/seed/ids'
import { useStorage } from './domain'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * The guided journeys through the routes (`docs/adr/2026-12-07-guided-journeys.md`): the mark a
 * portal forwards with its key, the limits of the code per visitor (point D), the doors of the
 * demonstration layer, and a mark that never leaves `core` in an answer.
 */
const KEY = 'k'.repeat(40)
let kit: RouteKit
beforeAll(async () => {
  kit = await openRoutes()
  vi.stubEnv('PORTAL_KEY', KEY)
}, 120_000)
afterAll(async () => kit?.close())

const portal = (mark: string | null, ip: string) => ({
  'x-portal-key': KEY,
  'x-client-ip': ip,
  ...(mark ? { 'x-visitor': mark } : {}),
})

describe('the code with a mark (point D)', () => {
  it('counts per visitor, the address ten times higher', async () => {
    const ip = '203.0.113.201'
    const [one, two] = [randomUUID(), randomUUID()]
    const ask = (mark: string | null, n: number) =>
      kit.call(
        'POST',
        'auth/[audience]/code',
        { audience: 'investor' },
        {
          headers: portal(mark, ip),
          body: { email: `nobody-${mark ?? 'none'}-${n}@example.test` },
        },
      )
    for (let n = 0; n < CODES_PER_VISITOR_PER_HOUR; n++)
      expect((await ask(one, n)).status).toBe(202)
    expect((await ask(one, 99)).status).toBe(429)
    // Another visitor behind the same address goes on: the address counts to 200 with a mark.
    expect((await ask(two, 0)).status).toBe(202)
    // Without a mark, the address's own limit of 20 holds, passed here.
    expect((await ask(null, 0)).status).toBe(429)
  })
})

describe('the doors of the demonstration layer', () => {
  it('answer 404 without the portals’ key or a mark, before any database', async () => {
    const asked = [
      await kit.call('GET', 'demo/mailbox', {}),
      await kit.call('GET', 'demo/mailbox', {}, { headers: { 'x-visitor': randomUUID() } }),
      await kit.call('GET', 'demo/runs', {}, { headers: { 'x-portal-key': KEY } }),
    ]
    expect(asked.map((a) => a.status)).toEqual([404, 404, 404])
    const mark = randomUUID()
    const runs = await kit.call('GET', 'demo/runs', {}, { headers: portal(mark, '203.0.113.9') })
    expect([runs.status, runs.body]).toEqual([200, { items: [] }])
  })

  it('hold for every route that reads a visitor, the catalogue included', async () => {
    for (const route of ['demo/journeys', 'demo/mailbox', 'demo/progress', 'demo/runs']) {
      const asked = [
        await kit.call('GET', route, {}, { headers: { 'x-visitor': randomUUID() } }),
        await kit.call('GET', route, {}, { headers: { 'x-portal-key': KEY } }),
        await kit.call(
          'GET',
          route,
          {},
          { headers: { 'x-portal-key': 'x'.repeat(40), 'x-visitor': randomUUID() } },
        ),
      ]
      expect(
        asked.map((a) => a.status),
        route,
      ).toEqual([404, 404, 404])
    }
    const catalogue = await kit.call(
      'GET',
      'demo/journeys',
      {},
      { headers: portal(randomUUID(), '203.0.113.11') },
    )
    expect(catalogue.status).toBe(200)
    expect((catalogue.body.journeys as { id: string }[]).map((j) => j.id)).toEqual([
      'X1',
      'X2',
      'X3',
      'X4',
      'X5',
      'X6',
      'X7',
      'X8',
      'J1',
      'J2',
      'J3',
      'J4',
      'J5',
      'J6',
      'J7',
      'J8',
      'J9',
      'J10',
    ])
  })

  it('never answer a mark, even on a row that carries it', async () => {
    const mark = randomUUID()
    const token = await kit.signIn('cgp-conseillere', 'partner')
    const order = await kit.call(
      'POST',
      '[audience]/subscriptions',
      { audience: 'partner' },
      { token, headers: portal(mark, '203.0.113.10'), body: draftBody },
    )
    expect(order.status).toBe(201)
    const read = await kit.call(
      'GET',
      '[audience]/subscriptions/[id]',
      { audience: 'partner', id: String(order.body.id) },
      { token, headers: portal(mark, '203.0.113.10') },
    )
    expect(read.status).toBe(200)
    expect(JSON.stringify([order.body, read.body]).includes(mark)).toBe(false)
    expect('visitorId' in read.body).toBe(false)
  })
})

describe('a run of the guide (DL-04 to DL-07)', () => {
  const start = (mark: string, body: unknown) =>
    kit.call('POST', 'demo/runs', {}, { headers: portal(mark, '203.0.113.12'), body })

  it('starts an offered journey from one of its entries, and nothing else', async () => {
    const mark = randomUUID()
    const refused = [
      // Every journey is offered: one from an entry it does not have.
      await start(mark, { journey: 'X3', entry: 'client' }),
      await start(mark, { journey: 'X1', entry: 'adviser' }),
      await start(mark, { journey: 'X1', entry: 'constructor' }),
      await start(mark, { journey: 'X9', entry: 'client' }),
      await start(mark, {}),
    ]
    expect(refused.map((r) => [r.status, r.body.error])).toEqual(
      Array.from({ length: 5 }, () => [404, 'not_offered']),
    )
    const started = await start(mark, { journey: 'X1', entry: 'client' })
    expect(started.status).toBe(201)
    expect(started.body).toMatchObject({ journey: 'X1', entry: 'client', step: 1 })
  })

  it('reads the run with its steps for the visitor who holds it, 404 for another', async () => {
    const [mark, other] = [randomUUID(), randomUUID()]
    const run = await start(mark, { journey: 'X7', entry: 'compliance' })
    const read = (who: string) =>
      kit.call(
        'GET',
        'demo/runs/[id]',
        { id: String(run.body.id) },
        { headers: portal(who, '203.0.113.12') },
      )
    const mine = await read(mark)
    expect(mine.status).toBe(200)
    expect(mine.body.run).toMatchObject({ id: run.body.id, journey: 'X7', entry: 'compliance' })
    expect(
      (mine.body.steps as { app: string; profile: string }[]).map((s) => [s.app, s.profile]),
    ).toEqual([
      ['partner', 'other-adviser'],
      ['backoffice', 'staff-admin'],
      ['backoffice', 'staff-admin'],
      ['backoffice', 'staff-admin'],
    ])
    const theirs = await read(other)
    expect([theirs.status, theirs.body]).toEqual([404, { error: 'not_found' }])
  })

  it('moves one step forward, no further than the last, and ends on the last only', async () => {
    const mark = randomUUID()
    const run = await start(mark, { journey: 'X5', entry: 'head' })
    const patch = (body: Record<string, unknown>) =>
      kit.call(
        'PATCH',
        'demo/runs/[id]',
        { id: String(run.body.id) },
        { headers: portal(mark, '203.0.113.12'), body },
      )
    const refused = async (body: Record<string, unknown>) => {
      const answer = await patch(body)
      return [answer.status, answer.body.error]
    }
    // A skip, a step back, the same step, and an end before the last step.
    expect(await refused({ step: 3 })).toEqual([400, 'invalid'])
    expect(await refused({ step: 1 })).toEqual([400, 'invalid'])
    expect(await refused({ state: 'ended' })).toEqual([400, 'invalid'])
    expect((await patch({ step: 2 })).status).toBe(200)
    // A tab still on step 1 cannot write it again over step 2.
    expect(await refused({ step: 2 })).toEqual([400, 'invalid'])
    expect((await patch({ step: 3 })).status).toBe(200)
    expect(await refused({ step: 4 })).toEqual([400, 'invalid'])
    expect((await patch({ state: 'ended' })).status).toBe(200)
  })

  it('serves a sample piece of the run’s client to the visitor who plays it, and to no one else', async () => {
    vi.stubEnv('DEMO_MAILBOX', 'demo.mailbox@example.test')
    useStorage(memoryStorage())
    try {
      const [mark, other] = [randomUUID(), randomUUID()]
      const run = await start(mark, { journey: 'J1', entry: 'adviser' })
      expect(run.status).toBe(201)
      const piece = (who: string, kind: string, id = String(run.body.id)) =>
        kit.call(
          'GET',
          'demo/runs/[id]/pieces/[kind]',
          { id, kind },
          { headers: portal(who, '203.0.113.12') },
        )
      const mine = await piece(mark, 'identity')
      expect([mine.status, mine.body.type]).toEqual([200, 'application/pdf'])
      const refused = [
        await piece(other, 'identity'),
        await piece(mark, 'passport'),
        await piece(mark, 'identity', randomUUID()),
      ]
      expect(refused.map((r) => r.status)).toEqual([404, 404, 404])
      // J8's notice is a J8 run's only.
      expect((await piece(mark, 'notice')).status).toBe(404)
      const j8 = await start(other, { journey: 'J8', entry: 'middle' })
      expect(j8.status).toBe(201)
      const notice = await piece(other, 'notice', String(j8.body.id))
      expect([notice.status, notice.body.type]).toEqual([200, 'application/pdf'])
      expect((await piece(mark, 'notice', String(j8.body.id))).status).toBe(404)
      await kit.call(
        'PATCH',
        'demo/runs/[id]',
        { id: String(j8.body.id) },
        { headers: portal(other, '203.0.113.12'), body: { state: 'abandoned' } },
      )
      expect((await piece(other, 'notice', String(j8.body.id))).status).toBe(404)
      // A run left is no longer played: its pieces go with it.
      await kit.call(
        'PATCH',
        'demo/runs/[id]',
        { id: String(run.body.id) },
        { headers: portal(mark, '203.0.113.12'), body: { state: 'abandoned' } },
      )
      expect((await piece(mark, 'identity')).status).toBe(404)

      // J2 from the adviser: no piece before the client exists, then theirs once created.
      const j2 = await start(mark, { journey: 'J2', entry: 'adviser' })
      expect(j2.status).toBe(201)
      const id = String(j2.body.id)
      expect((await piece(mark, 'identity', id)).status).toBe(404)
      const adviser = await kit.signIn('cgp-conseillere', 'partner')
      const created = await kit.call(
        'POST',
        '[audience]/clients',
        { audience: 'partner' },
        {
          token: adviser,
          headers: portal(mark, '203.0.113.12'),
          body: {
            entryMode: 'type',
            civility: 'mr',
            firstNames: 'Étienne',
            lastName: 'Rouvière',
            email: String(j2.body.clientEmail),
            mobilePhone: '+33639980043',
          },
        },
      )
      expect(created.status, JSON.stringify(created.body)).toBe(201)
      const theirs = await piece(mark, 'identity', id)
      expect([theirs.status, theirs.body.type]).toEqual([200, 'application/pdf'])
      expect((await piece(other, 'identity', id)).status).toBe(404)
    } finally {
      useStorage(undefined)
      vi.unstubAllEnvs()
      vi.stubEnv('PORTAL_KEY', KEY)
    }
  })
})

const draftBody = {
  holderId: seedId('holder', 'client-1'),
  shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
  amount: 2_500_000,
  entryFeeBp: 200,
}
