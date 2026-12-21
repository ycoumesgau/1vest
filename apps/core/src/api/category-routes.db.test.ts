import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import * as t from '../domain/db/schema'
import { seedId } from '../domain/seed/ids'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * BO-42 « 5. Catégorie d'investisseur » through its route (#889), on FPCI Brisenac Sélection's
 * file, info requested (the review goes on): each action writes its own history row, and
 * « Catégorie demandée » stays what the file asked, whatever was retained after.
 */
let kit: RouteKit
let compliance: string
const FILE = seedId('investor_file', 'brisenac-fpci')
const HOLDER = seedId('holder', 'brisenac-fpci')

beforeAll(async () => {
  kit = await openRoutes()
  compliance = await kit.signIn('bo-compliance', 'backoffice')
}, 240_000)
afterAll(async () => kit?.close())

const act = (action: string, body: Record<string, unknown>) =>
  kit.call(
    'POST',
    '[audience]/files/[id]/actions/[action]',
    { audience: 'backoffice', id: FILE, action },
    { token: compliance, body },
  )
const actions = async () =>
  (
    await kit.db
      .select({ action: t.timelineEvent.action })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.holderId, HOLDER))
      .orderBy(t.timelineEvent.seq)
  )
    .map((r) => r.action)
    .filter((a) => a.startsWith('file.regulated_status_') || a === 'file.category_retained')
const category = async () => {
  const read = await kit.call(
    'GET',
    '[audience]/files/[id]',
    { audience: 'backoffice', id: FILE },
    { token: compliance },
  )
  return (read.body.review as { category: { requested: string; retained: { value: string } } })
    .category
}

it('decides block 5 through its route, info requested too, each action its own row', async () => {
  await kit.db
    .update(t.investorFile)
    .set({ status: 'info_requested' })
    .where(and(eq(t.investorFile.id, FILE)))
  expect((await act('confirm_regulated_status', { reason: 'Règlement lu' })).status).toBe(200)
  expect(await actions()).toEqual(['file.regulated_status_confirmed'])
  expect((await act('set_aside_regulated_status', { reason: 'Attestation périmée' })).status).toBe(
    200,
  )
  expect((await actions()).at(-1)).toBe('file.regulated_status_set_aside')
  // Retained retail, then on request: what the file asked (professional, declared an AIF) stays.
  expect((await act('retain_category', { value: 'retail' })).status).toBe(200)
  expect((await act('retain_category', { value: 'elective_professional' })).status).toBe(200)
  expect((await actions()).slice(-2)).toEqual(['file.category_retained', 'file.category_retained'])
  const c = await category()
  expect([c.requested, c.retained.value]).toEqual(['per_se_professional', 'elective_professional'])
})

it('passes the refusal’s reason to `core` (#1133): one with no request to refuse is refused', async () => {
  // Brisenac's team asked nothing: a reason has nothing to refuse, and nothing is written.
  const before = (await actions()).length
  const answer = await act('retain_category', { value: 'retail', reason: 'Seuils non atteints.' })
  expect(answer.status).toBe(400)
  expect(answer.body).toMatchObject({ fields: { reason: 'not_a_refusal' } })
  expect((await actions()).length).toBe(before)
})
