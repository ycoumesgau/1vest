import { afterAll, beforeAll, expect, it } from 'vitest'
import * as t from '../domain/db/schema'
import { seedId } from '../domain/seed/ids'
import { PEOPLE } from '../domain/test-kit'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * BO-42 « 1. Détention et contrôle » and « 2. Bénéficiaires effectifs » through their routes
 * (#889), on FPCI Brisenac Sélection's file in review, whose preparer declared no link: compliance
 * adds one, the rules make its holder a candidate, compliance confirms them; no one else reads it.
 */
let kit: RouteKit
let compliance: string
let sales: string
const FILE = seedId('investor_file', 'brisenac-fpci')
const ENTITY = seedId('organisation', 'brisenac-fpci')

beforeAll(async () => {
  kit = await openRoutes()
  compliance = await kit.signIn('bo-compliance', 'backoffice')
  sales = await kit.signIn('bo-sales', 'backoffice')
}, 240_000)
afterAll(async () => kit?.close())

const read = (token?: string) =>
  kit.call(
    'GET',
    '[audience]/files/[id]/ownership',
    { audience: 'backoffice', id: FILE },
    { token },
  )
const act = (action: string, body: Record<string, unknown>) =>
  kit.call(
    'POST',
    '[audience]/files/[id]/actions/[action]',
    { audience: 'backoffice', id: FILE, action },
    { token: compliance, body },
  )

it('reads an empty graph, adds a link, and confirms the owner the rules find', async () => {
  const empty = await read(compliance)
  expect(empty.status).toBe(200)
  expect(empty.body).toMatchObject({
    beneficialOwners: [],
    links: [],
    open: { links: 0, owners: 0 },
  })
  const added = await act('add_link', {
    newPerson: { firstNames: 'Lucien', lastName: 'Brisenac' },
    to: ENTITY,
    type: 'owns_capital',
    percentBp: 3000,
  })
  expect(added.status).toBe(200)
  const owners = added.body.beneficialOwners as { personId: string; decision: string }[]
  expect(owners.map((o) => o.decision)).toEqual(['candidate'])
  const confirmed = await act('confirm_beneficial_owner', { personId: owners[0]?.personId })
  expect(confirmed.status).toBe(200)
  expect((confirmed.body.beneficialOwners as { decision: string }[])[0]?.decision).toBe('confirmed')
})

it('answers nothing of the graph to the rest of the staff, nor to an anonymous caller', async () => {
  const refused = await read(sales)
  expect([403, 404]).toContain(refused.status)
  expect('links' in refused.body).toBe(false)
  expect((await read()).status).toBe(401)
  const gesture = await kit.call(
    'POST',
    '[audience]/files/[id]/actions/[action]',
    { audience: 'backoffice', id: FILE, action: 'add_other_means_control' },
    { token: sales, body: { personId: ENTITY, reason: 'x' } },
  )
  expect([403, 404]).toContain(gesture.status)
})

it('accepts and refuses a link the entity’s team declared (INV-63, D3 v224), compliance only', async () => {
  const owners = ((await read(compliance)).body.beneficialOwners ?? []) as { personId: string }[]
  const person = owners[0]?.personId as string
  const declare = async (type: 'owns_voting_rights' | 'controls') => {
    const [row] = await kit.db
      .insert(t.relationship)
      .values({
        fromPersonId: person,
        toOrganisationId: ENTITY,
        type,
        percentageBp: type === 'controls' ? null : 2000,
        status: 'declared',
        proposedBy: 'client',
        declaredBy: PEOPLE.compliance,
        declaredAt: new Date(),
      })
      .returning({ id: t.relationship.id })
    return row?.id as string
  }
  const votes = await declare('owns_voting_rights')
  const control = await declare('controls')
  const bySales = await kit.call(
    'POST',
    '[audience]/files/[id]/actions/[action]',
    { audience: 'backoffice', id: FILE, action: 'accept_link' },
    { token: sales, body: { linkId: votes } },
  )
  expect([403, 404]).toContain(bySales.status)
  const accepted = await act('accept_link', { linkId: votes })
  expect(accepted.status).toBe(200)
  const links = accepted.body.links as { id: string; status: string }[]
  expect(links.find((l) => l.id === votes)?.status).toBe('validated')
  const refused = await act('refuse_link', {
    linkId: control,
    reason: 'Aucune pièce ne le montre.',
  })
  expect(refused.status).toBe(200)
  expect(
    (refused.body.links as { id: string; status: string }[]).find((l) => l.id === control),
  ).toMatchObject({ status: 'to_correct' })
  expect((await act('accept_link', { linkId: control })).status).toBe(400)
})
