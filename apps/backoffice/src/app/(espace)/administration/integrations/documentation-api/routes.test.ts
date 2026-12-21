import { describe, expect, it } from 'vitest'
import type { ApiDescription } from '../../../../../lib/core'
import { apiExample, filterRoutes, shownPath } from './routes'

const api: ApiDescription = {
  version: 'v1',
  total: 4,
  generatedAt: '2026-12-15T20:00:00.000Z',
  families: [
    {
      key: 'subscriptions',
      routes: [
        { method: 'GET', path: '/v1/{audience}/subscriptions', what: 'List.' },
        { method: 'POST', path: '/v1/{audience}/subscriptions', what: 'Create.' },
        { method: 'GET', path: '/v1/{audience}/subscriptions/{id}/payments', what: 'Pay.' },
      ],
    },
    { key: 'access', routes: [{ method: 'GET', path: '/v1/health', what: 'Up.' }] },
  ],
}

describe('BO-93 « Documentation de l’API », the page', () => {
  it('writes a path without /v1/{audience}, and in full otherwise', () => {
    expect(shownPath('/v1/{audience}/subscriptions/{id}')).toBe('/subscriptions/{id}')
    expect(shownPath('/v1/health')).toBe('/v1/health')
    expect(shownPath('/v1/{audience}')).toBe('/v1/{audience}')
  })

  it('narrows to a family and to a word of the address, dropping a family left empty', () => {
    expect(filterRoutes(api, '', '').map((f) => f.routes.length)).toEqual([3, 1])
    expect(filterRoutes(api, 'access', '').map((f) => f.key)).toEqual(['access'])
    const paid = filterRoutes(api, '', ' PAYMENTS ')
    expect(paid.map((f) => f.key)).toEqual(['subscriptions'])
    expect(paid[0]?.routes.map((r) => r.path)).toEqual([
      '/v1/{audience}/subscriptions/{id}/payments',
    ])
    expect(filterRoutes(api, 'access', 'payments')).toEqual([])
  })

  it('gives as example the documentation’s own answer, cut to two routes', () => {
    expect(JSON.parse(apiExample(api))).toEqual({
      version: 'v1',
      total: 4,
      generatedAt: '2026-12-15T20:00:00.000Z',
      families: [{ key: 'subscriptions', routes: api.families[0]?.routes.slice(0, 2) }],
    })
  })
})
