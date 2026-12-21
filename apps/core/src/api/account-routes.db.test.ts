import { and, desc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import * as t from '../domain/db/schema'
import { seedId } from '../domain/seed/ids'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * Through the routes: INV-103 « Sécurité et préférences » and INV-100 « Changer d'e-mail », as
 * served. The service's own test holds the rules (`domain/account/account.db.test.ts`).
 */
let kit: RouteKit
let client: string
const CLIENT = seedId('user', 'client-1')

beforeAll(async () => {
  kit = await openRoutes()
  client = await kit.signIn('client1', 'investor')
}, 120_000)
afterAll(async () => kit?.close())

const call = (method: string, route: string, body?: unknown, params = {}) =>
  kit.call(
    method,
    `[audience]/me/${route}`,
    { audience: 'investor', ...params },
    {
      token: client,
      body,
    },
  )

it('lists the sessions with the caller marked, and refuses to end another one', async () => {
  const listed = await call('GET', 'sessions')
  expect(listed.status).toBe(200)
  const sessions = listed.body.sessions as { id: string; current: boolean; kind: string }[]
  expect(sessions.filter((s) => s.current)).toHaveLength(1)
  expect(
    (await call('DELETE', 'sessions/[id]', undefined, { id: crypto.randomUUID() })).status,
  ).toBe(404)
  // A demo profile is shared by its visitors: it never signs out another one.
  expect(await call('POST', 'sessions/actions/sign-out-others', {})).toEqual({
    status: 409,
    body: { error: 'wrong_status', status: 'demo_profile' },
  })
})

it('reads and changes the preferences and the switches, security locked on', async () => {
  expect(await call('PATCH', 'preferences', { appearance: 'dark' })).toMatchObject({
    status: 200,
    body: { appearance: 'dark', locale: 'fr', detailedPortfolio: false },
  })
  expect((await call('GET', 'preferences')).body).toMatchObject({ appearance: 'dark' })
  // And on the session's own read, for the portal to set the theme on every device.
  const me = await kit.call('GET', '[audience]/me', { audience: 'investor' }, { token: client })
  expect((me.body.user as { appearance: string }).appearance).toBe('dark')
  const off = await call('PUT', 'notification-preferences', {
    category: 'documents',
    channel: 'email',
    enabled: false,
  })
  expect(off.status).toBe(200)
  expect(
    (off.body.categories as { category: string; email: boolean }[]).find(
      (c) => c.category === 'documents',
    ),
  ).toMatchObject({ email: false, push: true, locked: false })
  expect(
    await call('PUT', 'notification-preferences', {
      category: 'security',
      channel: 'push',
      enabled: false,
    }),
  ).toMatchObject({ status: 400, body: { fields: { category: 'locked' } } })
})

it('sends a code to a new address without answering it, refused to a demo profile', async () => {
  expect(await call('POST', 'email-change', { email: 'camille.route@exemple.test' })).toEqual({
    status: 409,
    body: { error: 'wrong_status', status: 'demo_profile' },
  })
  await kit.db.insert(t.timelineEvent).values({
    subjectType: 'user',
    subjectId: CLIENT,
    actorUserId: CLIENT,
    source: 'in_app',
    action: 'auth.account_created',
    after: { by: 'sign_up' },
    visibleToClient: 'no',
    occurredAt: new Date(),
  })
  const asked = await call('POST', 'email-change', { email: 'camille.route@exemple.test' })
  expect(asked.status).toBe(201)
  // Where the code went and until when, never the code.
  expect(Object.keys(asked.body).sort()).toEqual(['expiresAt', 'to'])
  const [row] = await kit.db
    .select({ id: t.outboxMessage.id })
    .from(t.outboxMessage)
    .where(
      and(
        eq(t.outboxMessage.recipientAddress, 'camille.route@exemple.test'),
        eq(t.outboxMessage.template, 'signature-code'),
      ),
    )
    .orderBy(desc(t.outboxMessage.createdAt))
  expect(Boolean(row)).toBe(true)
  expect(await call('POST', 'email-change/confirm', { code: '12' })).toMatchObject({
    status: 400,
  })
})

it('refuses to erase an advised client, even one born of the sign-up since the e-mail change above (#1105)', async () => {
  // The firm keeps her file and her orders: her erasure is asked by e-mail, never here.
  expect(await call('POST', 'erase', {})).toMatchObject({
    status: 409,
    body: { error: 'wrong_status', status: 'linked_account' },
  })
  const me = await kit.call('GET', '[audience]/me', { audience: 'investor' }, { token: client })
  expect(me.status).toBe(200)
})
