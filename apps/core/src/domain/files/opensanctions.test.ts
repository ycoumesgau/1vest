import { describe, expect, it } from 'vitest'
import { catalogListsAsOf, matchOf, openSanctionsProvider, queryOf } from './opensanctions'
import type { ScreeningUnavailable } from './screening'

type Call = { url: string; init: RequestInit }

/** A fetch that records each call and answers with `body` and `status`. */
function fake(body: unknown, status = 200) {
  const calls: Call[] = []
  const fetchImpl = (async (url: URL | string, init: RequestInit) => {
    calls.push({ url: String(url), init })
    return new Response(JSON.stringify(body), { status })
  }) as typeof fetch
  return { calls, fetchImpl }
}

const person = { kind: 'person' as const, id: 'p1', name: 'Jean Dupont', birthDate: '1960-03-04' }
const company = { kind: 'organisation' as const, id: 'o1', name: 'Corbélie Participations SAS' }

const candidate = {
  id: 'Q123',
  caption: 'Jean DUPONT',
  schema: 'Person',
  score: 0.8312,
  match: true,
  properties: {
    name: ['Jean DUPONT'],
    birthDate: ['1958-01-01'],
    birthPlace: ['Lyon'],
    nationality: ['fr'],
    position: ['Maire (2001-2008)'],
    topics: ['role.pep'],
  },
}

describe('the OpenSanctions provider', () => {
  it('asks the match endpoint with the key, the pinned algorithm and threshold', async () => {
    const { calls, fetchImpl } = fake({ responses: { q: { status: 200, results: [] } } })
    await openSanctionsProvider('k-123', { fetchImpl }).match(person)
    const [call] = calls
    const url = new URL(call?.url ?? '')
    expect([
      url.origin + url.pathname,
      url.searchParams.get('algorithm'),
      url.searchParams.get('threshold'),
      call?.init.method,
      (call?.init.headers as Record<string, string> | undefined)?.authorization,
    ]).toEqual([
      'https://api.opensanctions.org/match/default',
      'logic-v2',
      '0.7',
      'POST',
      'ApiKey k-123',
    ])
    expect(JSON.parse(String(call?.init.body))).toEqual({
      queries: {
        q: { schema: 'Person', properties: { name: ['Jean Dupont'], birthDate: ['1960-03-04'] } },
      },
    })
  })

  it('asks a company by its name, and a person with no birth date by name alone', () => {
    expect(queryOf(company)).toEqual({
      schema: 'Company',
      properties: { name: ['Corbélie Participations SAS'] },
    })
    expect(queryOf({ ...person, birthDate: null }).properties).toEqual({ name: ['Jean Dupont'] })
  })

  it('keeps what the list says of a match, its score in basis points and its topics', async () => {
    const { fetchImpl } = fake({ responses: { q: { status: 200, results: [candidate] } } })
    const [m, ...rest] = await openSanctionsProvider('k', { fetchImpl }).match(person)
    expect(rest.length).toBe(0)
    expect(m).toEqual({
      providerEntityId: 'Q123',
      name: 'Jean DUPONT',
      scoreBp: 8312,
      topics: ['role.pep'],
      details: {
        birthDate: '1958-01-01',
        birthPlace: 'Lyon',
        nationality: 'fr',
        position: 'Maire (2001-2008)',
      },
    })
  })

  it('drops a candidate the matcher does not call a match', () => {
    expect(matchOf({ ...candidate, match: false })).toBe(null)
    expect(matchOf({ ...candidate, id: undefined })).toBe(null)
  })

  it('throws on a refused answer, never answering « none »', async () => {
    for (const [body, status] of [
      [{ detail: 'Invalid API key' }, 401],
      [{ detail: 'Out of credits' }, 429],
      [{ responses: { q: { status: 400, results: [] } } }, 200],
      [{ responses: {} }, 200],
      [{ responses: { q: { status: 200 } } }, 200],
    ] as const) {
      const { fetchImpl } = fake(body, status)
      const failed = await openSanctionsProvider('k', { fetchImpl })
        .match(person)
        .then(
          () => false,
          () => true,
        )
      expect(failed).toBe(true)
    }
  })

  it('never puts the body of a refusal in its error', async () => {
    const { fetchImpl } = fake({ detail: 'secret detail' }, 403)
    const message = await openSanctionsProvider('k', { fetchImpl })
      .match(person)
      .catch((e: Error) => e.message)
    expect([message, String(message).includes('secret')]).toEqual(['opensanctions: 403', false])
  })

  it('gives up on a query that takes longer than its time', async () => {
    const slow = ((_: URL | string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(init.signal?.reason))
      })) as unknown as typeof fetch
    const failed = await openSanctionsProvider('k', { fetchImpl: slow, timeoutMs: 20 })
      .match(person)
      .catch((e: unknown) => e)
    expect((failed as ScreeningUnavailable).reason).toBe('timeout')
  })

  it('gives up as well on a body that comes too slowly', async () => {
    const slowBody = ((_: URL | string, init: RequestInit) =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => reject(init.signal?.reason))
          }),
      })) as unknown as typeof fetch
    const failed = await openSanctionsProvider('k', { fetchImpl: slowBody, timeoutMs: 20 })
      .match(person)
      .catch((e: unknown) => e)
    expect((failed as ScreeningUnavailable).reason).toBe('timeout')
  })

  it('names the lists that hold a match and its last change, for BO-43', () => {
    const m = matchOf({
      ...candidate,
      // A code is the provider's slug: anything else is not a list's code, and is left out.
      datasets: ['fr_maires', 'Not a code', 'wd_peps', 7],
      last_change: '2026-11-28T04:12:00',
    })
    expect([m?.details?.lists, m?.details?.updatedOn]).toEqual([
      ['fr_maires', 'wd_peps'],
      '2026-11-28',
    ])
  })
})

describe('the date of the lists (#808)', () => {
  const catalog = (version: unknown) => ({
    datasets: [
      { name: 'sanctions', index_version: '20200101000000-aaa' },
      { name: 'default', index_version: version },
    ],
  })

  it('reads the default collection’s index version from the catalogue, in UTC', async () => {
    // The version the API answered on 7 December 2026, without a key.
    const { calls, fetchImpl } = fake(catalog('20261207065438-byw'))
    const at = await catalogListsAsOf({ fetchImpl })
    expect(at?.toISOString()).toBe('2026-12-07T06:54:38.000Z')
    expect(calls[0]?.url).toBe('https://api.opensanctions.org/catalog')
    // The provider offers the same read, and never sends its key with it: no credit counted.
    const again = await openSanctionsProvider('k-123', { fetchImpl }).listsAsOf?.()
    expect(again?.toISOString()).toBe('2026-12-07T06:54:38.000Z')
    expect(calls.length).toBe(2)
    expect(calls.some((c) => JSON.stringify(c.init?.headers ?? {}).includes('k-123'))).toBe(false)
  })

  it('is null when the catalogue fails or names no readable version', async () => {
    for (const { fetchImpl } of [
      fake({}, 503),
      // A refused answer is null, whatever its body says.
      fake(catalog('20261207005440-mvw'), 503),
      fake(catalog(null)),
      fake(catalog('latest')),
      fake(catalog('20261340005440-mvw')),
      // No 31 November: not read as 1 December.
      fake(catalog('20261131005440-mvw')),
      fake({ datasets: [] }),
    ]) {
      expect(await catalogListsAsOf({ fetchImpl })).toBe(null)
    }
    const broken = (async () => {
      throw new TypeError('fetch failed')
    }) as typeof fetch
    expect(await catalogListsAsOf({ fetchImpl: broken })).toBe(null)
  })
})
