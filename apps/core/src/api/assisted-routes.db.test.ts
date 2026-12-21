import { and, eq, ne } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import * as t from '../domain/db/schema'
import { seedId } from '../domain/seed/ids'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * Through the routes: BO-26's read of a contact request (`GET tasks/{id}`), for the middle office
 * alone, and the test's draft (`PUT subscriptions/{id}/appropriateness/draft`), its body handed
 * to the service. The services' own tests hold the rules (`assisted.db`, `direct.db`).
 */
const HOLDER = seedId('holder', 'client-1')

let kit: RouteKit
let client: string
let middle: string
let compliance: string

beforeAll(async () => {
  kit = await openRoutes()
  client = await kit.signIn('client1', 'investor')
  middle = await kit.signIn('bo-middle', 'backoffice')
  compliance = await kit.signIn('bo-compliance', 'backoffice')
}, 120_000)

afterAll(async () => {
  await kit?.close()
})

it('reads a contact request for the middle office alone (BO-26)', async () => {
  const asked = await kit.call(
    'POST',
    '[audience]/holders/[id]/actions/request-contact',
    { audience: 'investor', id: HOLDER },
    { token: client, body: { case: 'joint', channel: 'email', message: 'Rappelez-moi.' } },
  )
  expect(asked.status).toBe(201)
  const id = asked.body.taskId as string
  const read = await kit.call(
    'GET',
    '[audience]/tasks/[id]',
    { audience: 'backoffice', id },
    { token: middle },
  )
  expect([read.status, read.body.status, read.body.holderId]).toEqual([200, 'open', HOLDER])
  expect(read.body.request).toMatchObject({
    case: 'joint',
    channel: 'email',
    message: 'Rappelez-moi.',
    phone: null,
  })
  for (const [token, audience] of [
    [compliance, 'backoffice'],
    [client, 'investor'],
  ] as const) {
    const refused = await kit.call('GET', '[audience]/tasks/[id]', { audience, id }, { token })
    expect(refused.status).toBe(404)
  }
})

it('hands the draft of the test to the service, which checks it (D1 Test « Enregistré à »)', async () => {
  const [advised] = await kit.db
    .select({ id: t.subscription.id })
    .from(t.subscription)
    .where(
      and(
        eq(t.subscription.holderId, HOLDER),
        eq(t.subscription.channel, 'advised'),
        ne(t.subscription.status, 'draft'),
      ),
    )
    .limit(1)
  const put = (body: unknown) =>
    kit.call(
      'PUT',
      '[audience]/subscriptions/[id]/appropriateness/draft',
      { audience: 'investor', id: advised?.id as string },
      { token: client, body },
    )
  expect(await put({ answers: { Z9: 'a' } })).toEqual({
    status: 400,
    body: { error: 'invalid', fields: { Z9: 'unknown' } },
  })
  expect((await put({ answers: { K1: 'a' } })).status).toBe(409)
})
