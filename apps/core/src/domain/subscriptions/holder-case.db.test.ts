import { randomUUID } from 'node:crypto'
import { and, eq, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import * as t from '../db/schema'
import { getSubscription } from '../reads'
import { shareClassId } from '../seed/funds'
import { requestSignatureCode } from '../signing/service'
import { type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import {
  acceptDeclarations,
  act,
  availableActions,
  createDraft,
  DECLARATION_GROUPS,
  fill,
  openKid,
} from './service'

/**
 * A holder the platform takes no direct order from online (investor PRD 10, section 5; INV-45,
 * D1 v214): a United States person, an account outside the EU and the EEA. The file keeps them
 * as warnings; the order's writes refuse them, and its read says why.
 */
let kit: Kit
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const USER = randomUUID()
const HOLDER = randomUUID()
let fileId: string

beforeAll(async () => {
  kit = await openKit()
  const personId = randomUUID()
  await kit.db
    .insert(t.person)
    .values({ id: personId, firstNames: 'Camille', lastName: 'Démo-Cas', nationalities: ['FR'] })
  await kit.db.insert(t.appUser).values({
    id: USER,
    email: 'demo.mailbox+holdercase@example.test',
    audience: 'investor',
    displayName: 'Camille Démo-Cas',
    personId,
  })
  await kit.db
    .insert(t.holder)
    .values({ id: HOLDER, type: 'person', personId, channelOfOrigin: 'direct' })
  await kit.db.insert(t.accessGrant).values({
    userId: USER,
    scope: 'holder',
    holderId: HOLDER,
    role: 'signatory',
    startsAt: new Date(Date.now() - 60_000),
  })
  const [file] = await kit.db
    .insert(t.investorFile)
    .values({
      holderId: HOLDER,
      version: 1,
      isCurrent: 'yes',
      status: 'approved',
      vigilanceLevel: 'standard',
      approvedBy: PEOPLE.compliance,
      approvedAt: new Date('2026-01-10'),
      nextReviewAt: '2029-01-10',
    })
    .returning()
  fileId = file?.id as string
}, 180_000)
afterAll(async () => kit?.close())

const investor = () => kit.as(USER, 'investor')
let version = 0
/** The block as it now stands in her file, the one before superseded. */
async function block(
  kind: 'identity' | 'tax_residence' | 'bank_details',
  data: Record<string, unknown>,
) {
  await kit.db
    .update(t.fileBlock)
    .set({ supersededAt: new Date() })
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        eq(t.fileBlock.kind, kind),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  version += 1
  await kit.db
    .insert(t.fileBlock)
    .values({ investorFileId: fileId, kind, version, data, source: 'holder', status: 'up_to_date' })
}
const FRANCE = { residences: [{ country: 'FR', tin: '1234567890123' }], usPerson: false }
const IN_EEA = { iban: 'FR76 3000 6000 0112 3456 7890 189', accountHolder: 'Camille Démo-Cas' }

/** A direct order of hers, the file as it stands. */
async function draft() {
  return value(
    await createDraft(kit.db, await investor(), {
      holderId: HOLDER,
      shareClassId: VCE3_A,
      amount: 2_500_000,
    }),
  )
}
const blockedBy = async (id: string, w = investor) => {
  const read = value(await getSubscription(kit.db, (await w()).rights, id))
  return 'blockedBy' in read ? read.blockedBy : 'absent'
}
const held = { status: 409, error: 'holder_case', case: 'us_person' }

it('holds her online writes on the order once her file says she is a United States person', async () => {
  await block('identity', { nationalities: ['FR'] })
  await block('tax_residence', FRANCE)
  await block('bank_details', IN_EEA)
  const order = await draft()
  expect(await blockedBy(order.id)).toEqual([])
  value(await fill(kit.db, await investor(), order.id, { amount: 3_000_000 }))

  await block('tax_residence', { ...FRANCE, usPerson: true })
  // The order she chose stays: a new one is still recorded (D1 6.108, « rien n'est perdu »).
  const kept = await draft()
  expect(await blockedBy(kept.id)).toEqual(['us_person'])
  expect(refusal(await fill(kit.db, await investor(), order.id, { amount: 2_000_000 }))).toEqual({
    ok: false,
    ...held,
  })
  // The same amount, sent with the form, and what is not the order's terms are still written.
  value(
    await fill(kit.db, await investor(), order.id, {
      amount: 3_000_000,
      answers: { paymentMethod: 'transfer' },
    }),
  )
  value(await openKid(kit.db, await investor(), order.id, '2026-02'))
  expect(
    refusal(await acceptDeclarations(kit.db, await investor(), order.id, DECLARATION_GROUPS)),
  ).toMatchObject(held)
  // The last steps: not offered, and refused.
  await kit.db
    .update(t.subscription)
    .set({ status: 'awaiting_investor' })
    .where(eq(t.subscription.id, order.id))
  // The middle office still writes it: the order is handled with the team.
  value(await fill(kit.db, await kit.middle(), order.id, { amount: 2_000_000 }))
  const [sub] = await kit.db.select().from(t.subscription).where(eq(t.subscription.id, order.id))
  const actions = await availableActions(kit.db, (await investor()).rights, sub as never)
  expect(actions.includes('complete')).toBe(false)
  expect(refusal(await act(kit.db, await investor(), order.id, 'complete'))).toMatchObject(held)
  await kit.db
    .update(t.subscription)
    .set({ status: 'awaiting_signature' })
    .where(eq(t.subscription.id, order.id))
  expect(
    refusal(await requestSignatureCode(kit.db, await investor(), order.id, 'sign', TEST_SECRET)),
  ).toMatchObject(held)
  // Face ID asks no code: the act holds it too.
  const device = await kit.faceIdDevice(USER)
  expect(
    refusal(
      await act(
        kit.db,
        await investor(),
        order.id,
        'sign',
        await kit.faceId(await investor(), device, 'sign', order.id),
      ),
    ),
  ).toMatchObject(held)
  // An advised order is held the same for her (« avec votre conseiller ou avec notre équipe »).
  await kit.db
    .update(t.subscription)
    .set({ channel: 'advised' })
    .where(eq(t.subscription.id, kept.id))
  expect(await blockedBy(kept.id)).toEqual(['us_person'])
  expect(
    refusal(await acceptDeclarations(kit.db, await investor(), kept.id, DECLARATION_GROUPS)),
  ).toMatchObject(held)
  // An order that ended is held by nothing.
  await kit.db
    .update(t.subscription)
    .set({ status: 'cancelled' })
    .where(eq(t.subscription.id, kept.id))
  expect(await blockedBy(kept.id)).toEqual([])
})

it('reads each case from her current blocks, in their order', async () => {
  const order = await draft()
  await block('tax_residence', FRANCE)
  expect(await blockedBy(order.id)).toEqual([])
  await block('identity', { nationalities: ['FR', 'US'] })
  expect(await blockedBy(order.id)).toEqual(['us_person'])
  await block('identity', { nationalities: ['FR'] })
  await block('tax_residence', { residences: [{ country: 'US', tin: '123456789' }] })
  expect(await blockedBy(order.id)).toEqual(['us_person'])
  await block('bank_details', { iban: 'GB33 BUKB 2020 1555 5555 55', accountHolder: 'Camille' })
  expect(await blockedBy(order.id)).toEqual(['us_person', 'outside_eea'])
  await block('tax_residence', FRANCE)
  expect(await blockedBy(order.id)).toEqual(['outside_eea'])
  await block('bank_details', IN_EEA)
  expect(await blockedBy(order.id)).toEqual([])
})

it('tells the cases only to a session that reads her file', async () => {
  await block('tax_residence', { ...FRANCE, usPerson: true })
  const order = await draft()
  const viewer = randomUUID()
  await kit.db.insert(t.appUser).values({
    id: viewer,
    email: 'demo.mailbox+holdercase-viewer@example.test',
    audience: 'investor',
    displayName: 'Lecteur Démo',
  })
  await kit.db.insert(t.accessGrant).values({
    userId: viewer,
    scope: 'holder',
    holderId: HOLDER,
    role: 'viewer',
    startsAt: new Date(Date.now() - 60_000),
  })
  // Out of her draft, so that the house reads it too.
  await kit.db
    .update(t.subscription)
    .set({ status: 'awaiting_investor' })
    .where(eq(t.subscription.id, order.id))
  expect(await blockedBy(order.id)).toEqual(['us_person'])
  expect(await blockedBy(order.id, () => kit.as(viewer, 'investor'))).toBe('absent')
  for (const staff of [PEOPLE.sales, PEOPLE.admin, PEOPLE.middle]) {
    expect(await blockedBy(order.id, () => kit.as(staff, 'backoffice'))).toBe('absent')
  }
})
