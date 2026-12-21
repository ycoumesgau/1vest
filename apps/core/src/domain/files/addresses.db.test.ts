import { afterAll, beforeAll, expect, it } from 'vitest'
import { listParameters, updateParameter } from '../parameters/service'
import { type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { writer } from '../write'
import { ADDRESS_DEFAULTS, ADDRESS_PROVIDERS_PARAMETER, searchAddresses } from './addresses'

/**
 * The address lookup (investor PRD 1.10, #210 point 3): called from `core`, the national address
 * base for France, five at most, none when the provider fails, none when BO-94 sets France to
 * manual entry. The provider is stubbed: what is asked of it, and what is kept of its answer.
 */
let kit: Kit

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const feature = (properties: Record<string, unknown>) => ({ properties })
const RUE = {
  label: '12 Rue de la Paix 75002 Paris',
  name: '12 Rue de la Paix',
  postcode: '75002',
  city: 'Paris',
  citycode: '75102',
  type: 'housenumber',
}

function provider(body: unknown, status = 200) {
  const asked: string[] = []
  const fetcher = (async (url: string | URL | Request) => {
    asked.push(String(url))
    return new Response(JSON.stringify(body), { status })
  }) as typeof fetch
  return { asked, fetcher }
}

it('asks the national address base for France and keeps five addresses at most', async () => {
  const many = Array.from({ length: 7 }, (_, i) =>
    feature({ ...RUE, label: `${i} ${RUE.label}`, name: `${i} Rue de la Paix` }),
  )
  const { asked, fetcher } = provider({
    features: [
      feature({ ...RUE, type: 'municipality' }),
      feature({ ...RUE, citycode: undefined }),
      ...many,
    ],
  })
  for (const [userId, audience] of [
    [PEOPLE.client, 'investor'],
    [PEOPLE.adviser, 'partner'],
  ] as const) {
    const found = value(
      await searchAddresses(kit.db, await kit.rights(userId, audience), ' 12 rue de la ', fetcher),
    )
    expect([found.status, found.addresses.length]).toEqual(['found', 5])
    expect(found.addresses[0]).toEqual({
      label: `0 ${RUE.label}`,
      line: '0 Rue de la Paix',
      postcode: '75002',
      city: 'Paris',
      cityCode: '75102',
    })
  }
  const url = new URL(asked[0] as string)
  expect([
    url.origin + url.pathname,
    url.searchParams.get('q'),
    url.searchParams.get('limit'),
  ]).toEqual(['https://data.geopf.fr/geocodage/search', '12 rue de la', '5'])
})

it('refuses a query too short or too long, and staff, before asking anyone', async () => {
  const { asked, fetcher } = provider({ features: [feature(RUE)] })
  const client = await kit.rights(PEOPLE.client, 'investor')
  expect(refusal(await searchAddresses(kit.db, client, ' 12 ', fetcher))).toMatchObject({
    status: 400,
    fields: { q: 'too_short' },
  })
  expect(refusal(await searchAddresses(kit.db, client, null, fetcher))).toMatchObject({
    fields: { q: 'too_short' },
  })
  expect(refusal(await searchAddresses(kit.db, client, 'x'.repeat(201), fetcher))).toMatchObject({
    fields: { q: 'too_long' },
  })
  expect(
    refusal(
      await searchAddresses(
        kit.db,
        await kit.rights(PEOPLE.middle, 'backoffice'),
        '12 rue',
        fetcher,
      ),
    ),
  ).toMatchObject({ status: 404 })
  expect(asked).toEqual([])
  // Three characters, once trimmed, are enough.
  expect(value(await searchAddresses(kit.db, client, ' 12r ', fetcher)).status).toBe('found')
  expect(asked.length).toBe(1)
})

it('gives none, said unavailable, when the provider fails, is slow or redirects', async () => {
  const client = await kit.rights(PEOPLE.client, 'investor')
  const down = provider({ features: [feature(RUE)] }, 503)
  expect(value(await searchAddresses(kit.db, client, '12 rue', down.fetcher))).toEqual({
    status: 'unavailable',
    addresses: [],
  })
  const asked: RequestInit[] = []
  const slow = (async (_url: string | URL | Request, init?: RequestInit) => {
    asked.push(init as RequestInit)
    return new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))
    })
  }) as typeof fetch
  const started = Date.now()
  expect(value(await searchAddresses(kit.db, client, '12 rue', slow))).toEqual({
    status: 'unavailable',
    addresses: [],
  })
  expect(Date.now() - started).toBeLessThan(4500)
  expect(asked[0]?.redirect).toBe('error')
  // The longest query is asked.
  const long = provider({ features: [] })
  expect(value(await searchAddresses(kit.db, client, 'x'.repeat(200), long.fetcher)).status).toBe(
    'found',
  )
}, 10_000)

it('asks none when BO-94 sets manual entry, a value its check accepts', async () => {
  const client = await kit.rights(PEOPLE.client, 'investor')
  const admin = writer(await kit.rights(PEOPLE.admin, 'backoffice'))
  const seeded = value(await listParameters(kit.db, admin)).find(
    (p) => p.key === ADDRESS_PROVIDERS_PARAMETER,
  )
  expect(seeded?.value).toEqual(ADDRESS_DEFAULTS)
  for (const wrong of [{ FR: 'BAN' }, 'ban', { FR: 'ban', DE: 'ban' }, [], null]) {
    expect(
      refusal(await updateParameter(kit.db, admin, ADDRESS_PROVIDERS_PARAMETER, wrong)),
    ).toMatchObject({ fields: { value: 'provider_by_country' } })
  }
  value(await updateParameter(kit.db, admin, ADDRESS_PROVIDERS_PARAMETER, { FR: 'manual' }))
  const manual = provider({ features: [feature(RUE)] })
  expect(value(await searchAddresses(kit.db, client, '12 rue', manual.fetcher))).toEqual({
    status: 'manual',
    addresses: [],
  })
  expect(manual.asked).toEqual([])
})
