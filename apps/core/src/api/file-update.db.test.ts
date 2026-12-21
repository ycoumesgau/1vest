import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import * as t from '../domain/db/schema'
import { seedId } from '../domain/seed/ids'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * INV-106 through the routes (S-E; ADR file-update): the holder declares a move, the answer is
 * the file as she reads it, its read gives the update, and « nothing has changed » is refused.
 */
const HOLDER = seedId('holder', 'client-1')
const FILE = seedId('investor_file', 'client-1')
const HIDDEN = ['vigilanceLevel', 'riskScore', 'riskReasons', 'noteToCompliance']

let kit: RouteKit
let client: string
let adviser: string

beforeAll(async () => {
  kit = await openRoutes()
  client = await kit.signIn('client1', 'investor')
  adviser = await kit.signIn('cgp-conseillere', 'partner')
}, 240_000)
afterAll(async () => kit?.close())

const act = (token: string, audience: string, action: string, body: Record<string, unknown>) =>
  kit.call(
    'POST',
    '[audience]/files/[id]/actions/[action]',
    { audience, id: FILE, action },
    { token, body },
  )

it('opens the update from the holder’s declaration and reads it back', async () => {
  await kit.db.update(t.investorFile).set({ riskScore: 12 }).where(eq(t.investorFile.id, FILE))
  expect((await act(client, 'investor', 'declare_change', { residenceCountry: 'XX' })).status).toBe(
    400,
  )
  const declared = await act(client, 'investor', 'declare_change', { residenceCountry: 'BE' })
  expect(declared.status).toBe(200)
  expect(declared.body.status).toBe('update_due')
  expect(HIDDEN.filter((f) => declared.body[f] !== undefined && declared.body[f] !== null)).toEqual(
    [],
  )
  const read = await kit.call(
    'GET',
    '[audience]/holders/[id]/file',
    {
      audience: 'investor',
      id: HOLDER,
    },
    { token: client },
  )
  expect(read.status).toBe(200)
  expect((read.body.update as { change?: unknown } | null)?.change).toMatchObject({
    residenceCountry: 'BE',
    previousCountry: 'FR',
  })
  // The declared change goes with the holder's code, never as « nothing has changed ».
  expect((await act(client, 'investor', 'confirm_unchanged', {})).status).toBe(409)
  // The adviser may enter it on her behalf (8.4, rule 2); she is told (N16).
  const told = async () =>
    (
      await kit.db
        .select({ id: t.notification.id })
        .from(t.notification)
        .where(and(eq(t.notification.subjectId, FILE), eq(t.notification.code, 'N16')))
    ).length
  const before = await told()
  expect((await act(adviser, 'partner', 'declare_change', { residenceCountry: 'LU' })).status).toBe(
    200,
  )
  expect(await told()).toBe(before + 1)
})
