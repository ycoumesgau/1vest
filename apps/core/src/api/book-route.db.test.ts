import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { seedId } from '../domain/seed/ids'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * Through the route: `GET /v1/{audience}/book?holders=` (D1 (suite) v64 4 c), its answers as
 * served. The read's own rules are `reads/screens.db.test.ts`'s and the isolation matrix's.
 */
let kit: RouteKit
let client: string
const MINE = seedId('holder', 'client-1')
const OTHER = seedId('holder', 'client-ravier')
const R = '[audience]/book'
const investor = { audience: 'investor' }

beforeAll(async () => {
  kit = await openRoutes()
  client = await kit.signIn('client1', 'investor')
}, 120_000)

afterAll(async () => {
  await kit?.close()
})

const book = (holders: string) =>
  kit.call('GET', R, investor, { token: client, query: { holders } })

it('serves the holders named, each line with its holder', async () => {
  const read = await book(MINE)
  expect(read.status).toBe(200)
  expect(read.body.holderIds).toEqual([MINE])
  const positions = read.body.positions as { holderId: string }[]
  expect(positions.length > 0).toBe(true)
  expect(positions.every((p) => p.holderId === MINE)).toBe(true)
})

it('refuses a malformed list with 400, and a holder not hers or none with 404', async () => {
  expect((await book(`${MINE},not-an-id`)).status).toBe(400)
  const eleven = Array.from({ length: 11 }, () => randomUUID()).join(',')
  expect((await book(eleven)).status).toBe(400)
  expect((await book(`${MINE},${OTHER}`)).status).toBe(404)
  expect((await book('')).status).toBe(404)
})
