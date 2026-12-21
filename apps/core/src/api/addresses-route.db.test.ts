import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * Through the route: `POST /v1/{investor|partner}/addresses` with `{ q }`, its answers as served.
 * The service's own test holds the rules (`files/addresses.db.test.ts`).
 */
let kit: RouteKit
let client: string
let adviser: string
let middle: string

beforeAll(async () => {
  kit = await openRoutes()
  client = await kit.signIn('client1', 'investor')
  adviser = await kit.signIn('cgp-conseillere', 'partner')
  middle = await kit.signIn('bo-middle', 'backoffice')
}, 120_000)

afterAll(async () => {
  vi.restoreAllMocks()
  await kit?.close()
})

it('answers the lookup from its body, to an investor and an adviser, never to staff', async () => {
  const asked: string[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    asked.push(String(url))
    return new Response(
      JSON.stringify({
        features: [
          {
            properties: {
              label: '12 Rue de la Paix 75002 Paris',
              name: '12 Rue de la Paix',
              postcode: '75002',
              city: 'Paris',
              citycode: '75102',
              type: 'housenumber',
            },
          },
        ],
      }),
    )
  })
  const post = (token: string, audience: string, body: unknown) =>
    kit.call('POST', '[audience]/addresses', { audience }, { token, body })
  for (const [token, audience] of [
    [client, 'investor'],
    [adviser, 'partner'],
  ] as const) {
    expect(await post(token, audience, { q: '12 rue de la paix' })).toEqual({
      status: 200,
      body: {
        status: 'found',
        addresses: [
          {
            label: '12 Rue de la Paix 75002 Paris',
            line: '12 Rue de la Paix',
            postcode: '75002',
            city: 'Paris',
            cityCode: '75102',
          },
        ],
      },
    })
  }
  expect(new URL(asked[0] as string).searchParams.get('q')).toBe('12 rue de la paix')
  expect(await post(client, 'investor', { q: '12' })).toEqual({
    status: 400,
    body: { error: 'invalid', fields: { q: 'too_short' } },
  })
  expect((await post(middle, 'backoffice', { q: '12 rue' })).status).toBe(404)
  expect(asked.length).toBe(2)
})
