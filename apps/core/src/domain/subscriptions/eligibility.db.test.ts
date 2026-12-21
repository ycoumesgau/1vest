import { and, desc, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { toMicro } from '../payments/centralisation'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, refusal, value } from '../test-kit'
import { createDraft, fill } from './service'

/**
 * #615: an adviser's order against the class's rules and the fund's access. VCE 3's C is the
 * insurers' (art. 6.3); an FPS or a RAIF asks 100 000 € of a subscriber who is not a
 * professional client (RG AMF 423-27; law of 23 July 2016, art. 2).
 */
let kit: Kit
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const VCE3_C = shareClassId('onevest-capital-europe-3', 'C')
const VCE3_E = shareClassId('onevest-capital-europe-3', 'E')
const VFC3_A = shareClassId('onevest-founders-club-3', 'A')
const AMBITION_A = shareClassId('onevest-momentum-europe-2026', 'A')
let VCE3: string

beforeAll(async () => {
  kit = await openKit()
  const [cls] = await kit.db
    .select({ fundId: t.shareClass.fundId })
    .from(t.shareClass)
    .where(eq(t.shareClass.id, VCE3_A))
  VCE3 = cls?.fundId as string
}, 180_000)
afterAll(async () => kit?.close())

/** A class of the firm's agreement in a fund the client holds nothing of. */
async function freshClass() {
  const held = await kit.db
    .select({ fundId: t.shareClass.fundId })
    .from(t.position)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.position.shareClassId))
    .where(eq(t.position.holderId, CLIENT_HOLDER))
  const classes = await kit.db
    .select({ id: t.shareClass.id, fundId: t.shareClass.fundId })
    .from(t.shareClass)
    .where(inArray(t.shareClass.id, [VFC3_A, AMBITION_A]))
  const fresh = classes.find((c) => !held.some((h) => h.fundId === c.fundId))
  if (!fresh) throw new Error('the client holds every fund of the test')
  return fresh
}

const draft = async (shareClassId: string, amount: number) =>
  createDraft(kit.db, await kit.adviser(), { holderId: CLIENT_HOLDER, shareClassId, amount })

describe('an order against who may subscribe the class and the fund (#615)', () => {
  it('refuses a class held through life insurance, a person the insurers’ class, and takes « tout investisseur »', async () => {
    // C: unit-linked contracts only, never registered by the platform.
    expect(refusal(await draft(VCE3_C, 10_000_000))).toMatchObject({
      status: 400,
      fields: { shareClassId: 'not_on_the_platform' },
    })
    // A class for insurers alone: a person is not one.
    await kit.db
      .update(t.shareClass)
      .set({ subscriberKinds: ['insurer'] })
      .where(eq(t.shareClass.id, VCE3_E))
    try {
      expect(refusal(await draft(VCE3_E, 2_000_000))).toMatchObject({
        status: 400,
        fields: { shareClassId: 'holder_kind' },
      })
    } finally {
      await kit.db
        .update(t.shareClass)
        .set({ subscriberKinds: ['financial_institution', 'natural_person', 'legal_person'] })
        .where(eq(t.shareClass.id, VCE3_E))
    }
    expect((await draft(VCE3_A, 2_000_000)).ok).toBe(true)
  })

  it('takes no order on a class issued only on a « remise en parts », as VFO 3’s D2 (#619)', async () => {
    // VCE 3 is open; its E made in-kind as D2 is, everything else the same.
    await kit.db.update(t.shareClass).set({ inKindOnly: true }).where(eq(t.shareClass.id, VCE3_E))
    try {
      expect(refusal(await draft(VCE3_E, 2_000_000))).toMatchObject({
        status: 400,
        fields: { shareClassId: 'not_on_the_platform' },
      })
    } finally {
      await kit.db
        .update(t.shareClass)
        .set({ inKindOnly: false })
        .where(eq(t.shareClass.id, VCE3_E))
    }
  })

  it('takes no class open to entities only on an adviser’s or a direct order: it is an LP team’s', async () => {
    // VCE 3's A for legal persons alone: a company client's holder is of its kind, but an FPS's
    // or a RAIF's commitment of entities is started by BO-23, not as a retail draft.
    const company = { id: seedId('holder', 'lp3-entity') }
    await kit.db
      .update(t.shareClass)
      .set({ subscriberKinds: ['legal_person'] })
      .where(eq(t.shareClass.id, VCE3_A))
    try {
      expect(refusal(await draft(VCE3_A, 2_000_000))).toMatchObject({
        status: 400,
        fields: { shareClassId: 'holder_kind' },
      })
      const direct = await createDraft(kit.db, await kit.middle(), {
        holderId: company.id,
        shareClassId: VCE3_A,
        amount: 2_000_000,
      })
      expect(refusal(direct)).toMatchObject({
        status: 400,
        fields: { shareClassId: 'not_eligible' },
      })
    } finally {
      await kit.db
        .update(t.shareClass)
        .set({ subscriberKinds: ['natural_person', 'legal_person'] })
        .where(eq(t.shareClass.id, VCE3_A))
    }
  })

  it('takes a class reserved to professional clients for a professional client only, on an adviser’s order too', async () => {
    const [holder] = await kit.db
      .select({ mifid: t.holder.mifidCategory })
      .from(t.holder)
      .where(eq(t.holder.id, CLIENT_HOLDER))
    await kit.db
      .update(t.shareClass)
      .set({ professionalOnly: true })
      .where(eq(t.shareClass.id, VCE3_A))
    try {
      // #617: the holder's MiFID category decides, not the journey the order comes by.
      expect(refusal(await draft(VCE3_A, 2_000_000))).toMatchObject({
        status: 400,
        fields: { shareClassId: 'professional_only' },
      })
      await kit.db
        .update(t.holder)
        .set({ mifidCategory: 'professional' })
        .where(eq(t.holder.id, CLIENT_HOLDER))
      expect((await draft(VCE3_A, 2_000_000)).ok).toBe(true)
    } finally {
      await kit.db
        .update(t.shareClass)
        .set({ professionalOnly: false })
        .where(eq(t.shareClass.id, VCE3_A))
      await kit.db
        .update(t.holder)
        .set({ mifidCategory: holder?.mifid ?? 'retail' })
        .where(eq(t.holder.id, CLIENT_HOLDER))
    }
  })

  it('asks 100 000 € of a client who is not professional on a first subscription in an FPS', async () => {
    const fresh = await freshClass()
    const [holder] = await kit.db
      .select({ mifid: t.holder.mifidCategory })
      .from(t.holder)
      .where(eq(t.holder.id, CLIENT_HOLDER))
    expect(holder?.mifid).not.toBe('professional')
    const [fund] = await kit.db
      .select({ access: t.fund.investorAccess })
      .from(t.fund)
      .where(eq(t.fund.id, fresh.fundId))
    await kit.db
      .update(t.fund)
      .set({ investorAccess: 'professional_fps' })
      .where(eq(t.fund.id, fresh.fundId))
    try {
      expect(refusal(await draft(fresh.id, 5_000_000))).toMatchObject({
        status: 400,
        fields: { amount: 'below_access_floor' },
      })
      const order = value(await draft(fresh.id, 10_000_000))
      expect(
        refusal(await fill(kit.db, await kit.adviser(), order.id, { amount: 9_999_999 })),
      ).toMatchObject({ status: 400, fields: { amount: 'below_access_floor' } })
      // A professional client is held to the class's minimum alone.
      await kit.db
        .update(t.holder)
        .set({ mifidCategory: 'professional' })
        .where(eq(t.holder.id, CLIENT_HOLDER))
      expect((await draft(fresh.id, 5_000_000)).ok).toBe(true)
      value(await fill(kit.db, await kit.adviser(), order.id, { amount: 9_999_999 }))
    } finally {
      await kit.db
        .update(t.fund)
        .set({ investorAccess: fund?.access ?? null })
        .where(eq(t.fund.id, fresh.fundId))
      await kit.db
        .update(t.holder)
        .set({ mifidCategory: holder?.mifid ?? 'retail' })
        .where(eq(t.holder.id, CLIENT_HOLDER))
    }
    // The fund's own access again: the class's minimum only.
    expect((await draft(fresh.id, 5_000_000)).ok).toBe(true)
  })

  it('asks no floor of a holder who already holds units of the fund (« souscription initiale »)', async () => {
    const [vce3] = await kit.db
      .select({ access: t.fund.investorAccess })
      .from(t.fund)
      .where(eq(t.fund.id, VCE3))
    await kit.db
      .update(t.fund)
      .set({ investorAccess: 'professional_fps' })
      .where(eq(t.fund.id, VCE3))
    try {
      expect((await draft(VCE3_A, 2_000_000)).ok).toBe(true)
    } finally {
      await kit.db
        .update(t.fund)
        .set({ investorAccess: vce3?.access ?? null })
        .where(eq(t.fund.id, VCE3))
    }
  })
})

describe('the minimum on its basis (#616, D3 v163; #619 point 4)', () => {
  const setA = (values: Partial<typeof t.shareClass.$inferInsert>) =>
    kit.db.update(t.shareClass).set(values).where(eq(t.shareClass.id, VCE3_A))

  it('holds VCE 3 A’s minimum to a first subscription only: its holder adds 5 000 €', async () => {
    const [position] = await kit.db
      .select({ cost: t.position.cost })
      .from(t.position)
      .where(and(eq(t.position.holderId, CLIENT_HOLDER), eq(t.position.shareClassId, VCE3_A)))
    if (!position) throw new Error('the client holds no VCE 3 A')
    const [a] = await kit.db
      .select({ basis: t.shareClass.minimumBasis, minimum: t.shareClass.minimumAmount })
      .from(t.shareClass)
      .where(eq(t.shareClass.id, VCE3_A))
    expect(a).toEqual({ basis: 'initial', minimum: 2_000_000 })
    expect((await draft(VCE3_A, 500_000)).ok).toBe(true)
    // At `fill` too: an amount lowered under the minimum, for the class's holder.
    const lowered = value(await draft(VCE3_A, 2_000_000))
    expect((await fill(kit.db, await kit.adviser(), lowered.id, { amount: 500_000 })).ok).toBe(true)
    try {
      // On each order, as a class whose rules were not read.
      await setA({ minimumBasis: null })
      expect(refusal(await draft(VCE3_A, 500_000))).toMatchObject({
        status: 400,
        fields: { amount: 'below_minimum' },
      })
      // On the total subscribed in the fund: the ledger's subscriptions, with the order.
      const inFund = await kit.db
        .select({ amount: t.operation.amount })
        .from(t.operation)
        .innerJoin(t.shareClass, eq(t.shareClass.id, t.operation.shareClassId))
        .where(
          and(
            eq(t.operation.holderId, CLIENT_HOLDER),
            eq(t.shareClass.fundId, VCE3),
            eq(t.operation.type, 'subscription'),
          ),
        )
      const subscribed = inFund.reduce((n, o) => n + o.amount, 0)
      expect(subscribed > 0).toBe(true)
      await setA({ minimumBasis: 'cumulated', minimumAmount: subscribed + 500_000 })
      expect(refusal(await draft(VCE3_A, 499_999))).toMatchObject({
        status: 400,
        fields: { amount: 'below_minimum' },
      })
      expect((await draft(VCE3_A, 500_000)).ok).toBe(true)
      // A redemption or a distribution is not subscribed: the total stays the subscriptions'.
      const others = await kit.db
        .insert(t.operation)
        .values(
          (['redemption', 'distribution'] as const).map((type) => ({
            holderId: CLIENT_HOLDER,
            shareClassId: VCE3_A,
            type,
            unitsScaled: 0,
            amount: 1_000_000,
            valueDate: '2026-11-30',
          })),
        )
        .returning({ id: t.operation.id })
      try {
        expect(refusal(await draft(VCE3_A, 499_999))).toMatchObject({
          status: 400,
          fields: { amount: 'below_minimum' },
        })
      } finally {
        await kit.db.delete(t.operation).where(
          inArray(
            t.operation.id,
            others.map((o) => o.id),
          ),
        )
      }
    } finally {
      await setA({ minimumBasis: 'initial', minimumAmount: 2_000_000 })
    }
  })

  it('holds a first subscription of the class to its minimum', async () => {
    const fresh = await freshClass()
    const [c] = await kit.db
      .select({ basis: t.shareClass.minimumBasis, minimum: t.shareClass.minimumAmount })
      .from(t.shareClass)
      .where(eq(t.shareClass.id, fresh.id))
    await kit.db
      .update(t.shareClass)
      .set({ minimumBasis: 'initial', minimumAmount: 3_000_000 })
      .where(eq(t.shareClass.id, fresh.id))
    try {
      expect(refusal(await draft(fresh.id, 2_999_999))).toMatchObject({
        status: 400,
        fields: { amount: 'below_minimum' },
      })
      expect((await draft(fresh.id, 3_000_000)).ok).toBe(true)
    } finally {
      await kit.db
        .update(t.shareClass)
        .set({ minimumBasis: c?.basis ?? null, minimumAmount: c?.minimum ?? null })
        .where(eq(t.shareClass.id, fresh.id))
    }
  })

  it('reads a minimum in units at the class’s last NAV, and takes no order without one (#617)', async () => {
    const fresh = await freshClass()
    const [c] = await kit.db
      .select({
        basis: t.shareClass.minimumBasis,
        minimum: t.shareClass.minimumAmount,
        units: t.shareClass.minimumUnits,
      })
      .from(t.shareClass)
      .where(eq(t.shareClass.id, fresh.id))
    const navs = await kit.db
      .select()
      .from(t.nav)
      .where(eq(t.nav.shareClassId, fresh.id))
      .orderBy(desc(t.nav.date))
    const last = navs[0]
    if (!last) throw new Error('the class has no NAV')
    // 10 units at the last NAV, rounded up to the cent: the least amount that buys them.
    const least = Number((10n * toMicro(last.value) + 9_999n) / 10_000n)
    await kit.db
      .update(t.shareClass)
      .set({ minimumBasis: null, minimumAmount: null, minimumUnits: 10 })
      .where(eq(t.shareClass.id, fresh.id))
    try {
      expect(refusal(await draft(fresh.id, least - 1))).toMatchObject({
        status: 400,
        fields: { amount: 'below_minimum' },
      })
      const taken = value(await draft(fresh.id, least))
      // At `fill` too.
      expect(
        refusal(await fill(kit.db, await kit.adviser(), taken.id, { amount: least - 1 })),
      ).toMatchObject({ status: 400, fields: { amount: 'below_minimum' } })
      // No NAV yet: the minimum cannot be read, the order is not taken.
      await kit.db.delete(t.nav).where(eq(t.nav.shareClassId, fresh.id))
      try {
        expect(refusal(await draft(fresh.id, least * 10))).toMatchObject({
          status: 400,
          fields: { amount: 'minimum_unknown' },
        })
      } finally {
        await kit.db.insert(t.nav).values(navs)
      }
    } finally {
      await kit.db
        .update(t.shareClass)
        .set({
          minimumBasis: c?.basis ?? null,
          minimumAmount: c?.minimum ?? null,
          minimumUnits: c?.units ?? null,
        })
        .where(eq(t.shareClass.id, fresh.id))
    }
  })
})

describe('VFO 3 A’s ceiling and VFC 3 E’s conditions on an order (#654)', () => {
  const setA = (values: Partial<typeof t.shareClass.$inferInsert>) =>
    kit.db.update(t.shareClass).set(values).where(eq(t.shareClass.id, VCE3_A))
  const RESET: Partial<typeof t.shareClass.$inferInsert> = {
    maximumAmount: null,
    conditionsWaivedFor: [],
    noDistributionFee: false,
    minimumBasis: 'initial',
    minimumAmount: 2_000_000,
  }

  it('refuses an amount above the class’s maximum, on the minimum’s basis, at the draft and at `fill`', async () => {
    // VCE 3 is open: its A carries VFO 3 A's kind of ceiling, first on each order.
    await setA({ maximumAmount: 3_000_000 })
    try {
      expect(refusal(await draft(VCE3_A, 3_000_001))).toMatchObject({
        status: 400,
        fields: { amount: 'above_maximum' },
      })
      const order = value(await draft(VCE3_A, 3_000_000))
      expect(
        refusal(await fill(kit.db, await kit.adviser(), order.id, { amount: 3_000_001 })),
      ).toMatchObject({ status: 400, fields: { amount: 'above_maximum' } })
      // On the total subscribed in the fund: what the ledger has, with the order.
      const inFund = await kit.db
        .select({ amount: t.operation.amount })
        .from(t.operation)
        .innerJoin(t.shareClass, eq(t.shareClass.id, t.operation.shareClassId))
        .where(
          and(
            eq(t.operation.holderId, CLIENT_HOLDER),
            eq(t.shareClass.fundId, VCE3),
            eq(t.operation.type, 'subscription'),
          ),
        )
      const subscribed = inFund.reduce((n, o) => n + o.amount, 0)
      expect(subscribed > 0).toBe(true)
      await setA({
        minimumBasis: 'cumulated',
        minimumAmount: 1_000_000,
        maximumAmount: subscribed + 2_000_000,
      })
      expect((await draft(VCE3_A, 2_000_000)).ok).toBe(true)
      expect(refusal(await draft(VCE3_A, 2_000_001))).toMatchObject({
        status: 400,
        fields: { amount: 'above_maximum' },
      })
      // An order signed and not issued counts: « une souscription totale dans le Fonds ». A draft
      // does not, nor the order being filled.
      const signed = value(await draft(VCE3_A, 1_500_000))
      await kit.db
        .update(t.subscription)
        .set({ status: 'under_review' })
        .where(eq(t.subscription.id, signed.id))
      try {
        expect((await draft(VCE3_A, 500_000)).ok).toBe(true)
        expect(refusal(await draft(VCE3_A, 500_001))).toMatchObject({
          status: 400,
          fields: { amount: 'above_maximum' },
        })
        const open = value(await draft(VCE3_A, 500_000))
        expect((await fill(kit.db, await kit.adviser(), open.id, { amount: 500_000 })).ok).toBe(
          true,
        )
      } finally {
        await kit.db
          .update(t.subscription)
          .set({ status: 'cancelled' })
          .where(eq(t.subscription.id, signed.id))
      }
    } finally {
      await setA(RESET)
    }
  })

  it('takes no entry fee for a distributor on a class subscribed without one, a fee of 0 % yes', async () => {
    await setA({ noDistributionFee: true })
    try {
      const advised = async (entryFeeBp: number) =>
        createDraft(kit.db, await kit.adviser(), {
          holderId: CLIENT_HOLDER,
          shareClassId: VCE3_A,
          amount: 2_000_000,
          entryFeeBp,
        })
      expect(refusal(await advised(100))).toMatchObject({
        status: 400,
        fields: { entryFeeBp: 'no_distribution_fee' },
      })
      const free = value(await advised(0))
      expect(
        refusal(await fill(kit.db, await kit.adviser(), free.id, { entryFeeBp: 50 })),
      ).toMatchObject({ status: 400, fields: { entryFeeBp: 'no_distribution_fee' } })
    } finally {
      await setA(RESET)
    }
  })

  it('holds an AIF to neither the minimum nor the distribution condition, but to the class’s kinds', async () => {
    // Ormelune Investissements, a company, as an AIF; a direct order of the middle office.
    const entity = seedId('holder', 'lp3-entity')
    const [org] = await kit.db
      .select({ id: t.organisation.id, status: t.organisation.regulatedStatus })
      .from(t.organisation)
      .innerJoin(t.holder, eq(t.holder.organisationId, t.organisation.id))
      .where(eq(t.holder.id, entity))
    if (!org) throw new Error('no organisation for the entity')
    const direct = async (amount: number) =>
      createDraft(kit.db, await kit.middle(), { holderId: entity, shareClassId: VCE3_A, amount })
    await setA({ conditionsWaivedFor: ['aif'], minimumAmount: 50_000_000 })
    try {
      // Not an AIF yet: held to the minimum.
      expect(refusal(await direct(100_000))).toMatchObject({
        status: 400,
        fields: { amount: 'below_minimum' },
      })
      await kit.db
        .update(t.organisation)
        .set({ regulatedStatus: 'aif' })
        .where(eq(t.organisation.id, org.id))
      const order = value(await direct(60_000_000))
      expect((await fill(kit.db, await kit.middle(), order.id, { amount: 100_000 })).ok).toBe(true)
      // Its kind still counts: a class for natural persons alone takes no AIF.
      await setA({ subscriberKinds: ['natural_person'] })
      expect(refusal(await direct(100_000))).toMatchObject({
        status: 400,
        fields: { shareClassId: 'holder_kind' },
      })
    } finally {
      await setA({ ...RESET, subscriberKinds: ['natural_person', 'legal_person'] })
      await kit.db
        .update(t.organisation)
        .set({ regulatedStatus: org.status })
        .where(eq(t.organisation.id, org.id))
    }
  })
})
