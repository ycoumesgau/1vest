import { afterAll, beforeAll, expect, it } from 'vitest'
import { shareClassId } from '../domain/seed/funds'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * Through the routes: BO-62's NAV written by the middle office, its text source named
 * `sourceText`, as the wrapper of the domain API keeps `source` for where a write came from. The
 * service's own test holds the rules (`domain/funds/funds.db.test.ts`).
 */
let kit: RouteKit
let middle: string
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')

beforeAll(async () => {
  kit = await openRoutes()
  middle = await kit.signIn('bo-middle', 'backoffice')
}, 120_000)

afterAll(async () => kit?.close())

it('adds and corrects a NAV with its text source, written from the app', async () => {
  const added = await kit.call(
    'POST',
    '[audience]/navs',
    { audience: 'backoffice' },
    {
      token: middle,
      body: {
        shareClassId: VCE3_A,
        date: '2026-11-27',
        value: '158.51',
        sourceText: 'Publication du fonds',
        // Where the write came from, read by the wrapper: no field of the NAV.
        source: 'email',
      },
    },
  )
  expect(added.status).toBe(201)
  expect(added.body).toMatchObject({ value: '158.510000', source: 'Publication du fonds' })
  const corrected = await kit.call(
    'PATCH',
    '[audience]/navs/[id]',
    { audience: 'backoffice', id: added.body.id as string },
    { token: middle, body: { value: '158.52', sourceText: 'Rapport mensuel' } },
  )
  expect(corrected.status).toBe(200)
  expect(corrected.body).toMatchObject({ value: '158.520000', source: 'Rapport mensuel' })
  // A class changed through its route, answered as the fund read shows it.
  const changed = await kit.call(
    'PATCH',
    '[audience]/share-classes/[id]',
    { audience: 'backoffice', id: VCE3_A },
    { token: middle, body: { deliveryDays: 12 } },
  )
  expect(changed.status).toBe(200)
  expect(changed.body).toMatchObject({ id: VCE3_A, deliveryDays: 12 })
})
