import { describe, expect, it } from 'vitest'
import { unitsFor } from '../payments/centralisation'
import {
  accessFloor,
  amountRefusal,
  anEntityTakes,
  conditionsWaived,
  distributionFeeRefusal,
  forLpJourneys,
  forRetailJourneys,
  forRetailOrders,
  kindsOf,
  minimumOf,
  NON_PROFESSIONAL_FLOOR,
  onThePlatform,
  refusal,
} from './eligibility'

const cls = (
  subscriberKinds: string[],
  over: { professionalOnly?: boolean; holdingRoutes?: string[]; inKindOnly?: boolean } = {},
) => ({
  subscriberKinds,
  professionalOnly: false,
  holdingRoutes: [] as string[],
  inKindOnly: false,
  ...over,
})
const person = { type: 'person', mifidCategory: 'retail' }
const company = { type: 'legal_entity', regulatedStatus: null, mifidCategory: 'professional' }
const insurer = { type: 'legal_entity', regulatedStatus: 'insurer', mifidCategory: 'professional' }
const bank = {
  type: 'legal_entity',
  regulatedStatus: 'credit_institution',
  mifidCategory: 'professional',
}

describe('who may subscribe a class (#615)', () => {
  it('takes an order only for a kind that subscribes here, in pure registered form', () => {
    expect(onThePlatform(cls(['natural_person']))).toBe(true)
    expect(onThePlatform(cls(['insurer']))).toBe(true)
    // A bank's or the management team's class is not the platform's.
    expect(onThePlatform(cls(['financial_institution']))).toBe(false)
    expect(onThePlatform(cls(['management_team']))).toBe(false)
    // VFO 3's D2: issued on a « remise en parts » to a policyholder, never subscribed (#619).
    const d2 = { inKindOnly: true }
    expect(onThePlatform(cls(['natural_person', 'legal_person'], d2))).toBe(false)
    expect(refusal(cls(['natural_person'], d2), person)).toBe('not_on_the_platform')
    // VCE 3's L: unit-linked or a bank's securities account, never pure registered.
    expect(
      onThePlatform(
        cls(['natural_person'], { holdingRoutes: ['unit_linked', 'securities_account'] }),
      ),
    ).toBe(false)
    expect(
      onThePlatform(cls(['natural_person'], { holdingRoutes: ['pure_registered', 'pea_pme'] })),
    ).toBe(true)
  })

  it('opens a retail journey to a natural person’s class not reserved, an LP one to an entity’s', () => {
    expect(forRetailJourneys(cls(['natural_person', 'legal_person']))).toBe(true)
    expect(forRetailJourneys(cls(['legal_person']))).toBe(false)
    expect(forRetailJourneys(cls(['natural_person'], { professionalOnly: true }))).toBe(false)
    expect(forLpJourneys(cls(['natural_person', 'legal_person']))).toBe(true)
    expect(forLpJourneys(cls(['legal_person'], { professionalOnly: true }))).toBe(true)
    expect(forLpJourneys(cls(['natural_person']))).toBe(false)
    // An insurers' class is an entity's too: LP_2's entities are insurers.
    expect(forLpJourneys(cls(['insurer']))).toBe(true)
    expect(forLpJourneys(cls(['financial_institution']))).toBe(false)
  })

  it('takes on a retail order a class open to a natural person, reserved or not; an entity’s class is an LP team’s', () => {
    expect(forRetailOrders(cls(['natural_person'], { professionalOnly: true }))).toBe(true)
    expect(forRetailOrders(cls(['natural_person', 'legal_person']))).toBe(true)
    expect(forRetailOrders(cls(['legal_person']))).toBe(false)
    expect(forRetailOrders(cls(['natural_person'], { holdingRoutes: ['unit_linked'] }))).toBe(false)
  })

  it('offers an LP team a class one of its entities may take', () => {
    expect(anEntityTakes(cls(['insurer']), [company, insurer])).toBe(true)
    expect(anEntityTakes(cls(['insurer']), [company])).toBe(false)
    // A group with no entity yet: any entity's class, the entity checked when chosen.
    expect(anEntityTakes(cls(['legal_person']), [])).toBe(true)
    expect(anEntityTakes(cls(['natural_person']), [])).toBe(false)
    const retailCompany = { ...company, mifidCategory: 'retail' }
    expect(anEntityTakes(cls(['legal_person'], { professionalOnly: true }), [retailCompany])).toBe(
      false,
    )
    expect(
      anEntityTakes(cls(['legal_person'], { professionalOnly: true }), [retailCompany, company]),
    ).toBe(true)
    // A person is no LP team's vehicle, though a class for persons would take one.
    expect(anEntityTakes(cls(['natural_person']), [person])).toBe(false)
  })

  it('reads a holder as a person, or an entity and what its organisation is regulated as', () => {
    expect(kindsOf(person)).toEqual(['natural_person'])
    expect(kindsOf(company)).toEqual(['legal_person'])
    expect(kindsOf(insurer)).toEqual(['legal_person', 'insurer'])
    expect(kindsOf(bank)).toEqual(['legal_person', 'financial_institution'])
  })

  it('refuses the holder whose kind the class is closed to, then a non-professional', () => {
    expect(refusal(cls(['insurer']), person)).toBe('holder_kind')
    expect(refusal(cls(['insurer']), company)).toBe('holder_kind')
    expect(refusal(cls(['insurer']), insurer)).toBe(null)
    expect(refusal(cls(['legal_person'], { professionalOnly: true }), company)).toBe(null)
    expect(
      refusal(cls(['legal_person'], { professionalOnly: true }), {
        ...company,
        mifidCategory: 'retail',
      }),
    ).toBe('professional_only')
    // A class the platform takes no order on, whoever asks.
    expect(
      refusal(
        cls(['financial_institution', 'legal_person'], { holdingRoutes: ['unit_linked'] }),
        company,
      ),
    ).toBe('not_on_the_platform')
  })

  it('asks 100 000 € of a non-professional on an FPS or a RAIF, nothing elsewhere', () => {
    expect(NON_PROFESSIONAL_FLOOR).toBe(10_000_000)
    expect(accessFloor('professional_fps', 'retail')).toBe(10_000_000)
    expect(accessFloor('well_informed_raif', 'retail')).toBe(10_000_000)
    expect(accessFloor('professional_fps', 'professional')).toBe(0)
    expect(accessFloor('retail', 'retail')).toBe(0)
    expect(accessFloor('eltif_retail', 'retail')).toBe(0)
    expect(accessFloor(null, 'retail')).toBe(0)
  })

  it('holds the minimum to its basis, and the floor to a first subscription in the fund', () => {
    const none = { inClass: false, inFund: false, subscribedInFund: 0 }
    const holds = { inClass: true, inFund: true, subscribedInFund: 1_500_000 }
    const otherClass = { inClass: false, inFund: true, subscribedInFund: 1_500_000 }
    const on = (minimumBasis: string | null) => ({
      minimumAmount: 2_000_000,
      minimumBasis,
      maximumAmount: null,
      conditionsWaivedFor: [] as string[],
    })
    // Each order, the rules unread.
    expect(amountRefusal(500_000, on(null), 0, holds, [])).toBe('below_minimum')
    expect(amountRefusal(2_000_000, on(null), 0, none, [])).toBe(null)
    // « Première souscription »: the class's holder adds what they like.
    expect(amountRefusal(500_000, on('initial'), 0, holds, [])).toBe(null)
    expect(amountRefusal(500_000, on('initial'), 0, otherClass, [])).toBe('below_minimum')
    expect(amountRefusal(1_999_999, on('initial'), 0, none, [])).toBe('below_minimum')
    // « Total souscrit dans le fonds »: the ledger's subscriptions with the order.
    expect(amountRefusal(499_999, on('cumulated'), 0, otherClass, [])).toBe('below_minimum')
    expect(amountRefusal(500_000, on('cumulated'), 0, otherClass, [])).toBe(null)
    // The fund's floor on a first subscription in the fund only, before the class's minimum.
    expect(amountRefusal(9_999_999, on('initial'), 10_000_000, none, [])).toBe('below_access_floor')
    expect(amountRefusal(10_000_000, on('initial'), 10_000_000, none, [])).toBe(null)
    expect(amountRefusal(500_000, on('initial'), 10_000_000, holds, [])).toBe(null)
    expect(amountRefusal(500_000, on('initial'), 10_000_000, otherClass, [])).toBe('below_minimum')
    // No minimum, no refusal.
    expect(amountRefusal(1, { ...on(null), minimumAmount: null }, 0, none, [])).toBe(null)
  })

  it('holds every holder to the maximum on the minimum’s basis (VFO 3 A, #654)', () => {
    // « Compris entre dix mille (10.000) euros et deux cent quarante-neuf mille neuf cent
    // quatre-vingt-dix-neuf (249.999) euros », the total subscribed in the fund.
    const esoA = {
      minimumAmount: 1_000_000,
      minimumBasis: 'cumulated',
      maximumAmount: 24_999_900,
      conditionsWaivedFor: [] as string[],
    }
    const none = { inClass: false, inFund: false, subscribedInFund: 0 }
    const has = { inClass: true, inFund: true, subscribedInFund: 20_000_000 }
    expect(amountRefusal(24_999_900, esoA, 0, none, [])).toBe(null)
    expect(amountRefusal(24_999_901, esoA, 0, none, [])).toBe('above_maximum')
    expect(amountRefusal(4_999_900, esoA, 0, has, [])).toBe(null)
    expect(amountRefusal(5_000_000, esoA, 0, has, [])).toBe('above_maximum')
    // Off the cumulated basis, each order on its own.
    const each = { ...esoA, minimumBasis: 'initial' }
    expect(amountRefusal(5_000_000, each, 0, has, [])).toBe(null)
    expect(amountRefusal(25_000_000, each, 0, has, [])).toBe('above_maximum')
    // A waived kind is held to it too.
    const waiving = { ...esoA, conditionsWaivedFor: ['aif'] }
    expect(amountRefusal(25_000_000, waiving, 0, none, ['legal_person', 'aif'])).toBe(
      'above_maximum',
    )
  })

  it('opens VFC 3 E to an AIF with no minimum and no distribution condition (#654)', () => {
    const aif = { type: 'legal_entity', regulatedStatus: 'aif', mifidCategory: 'professional' }
    expect(kindsOf(aif)).toEqual(['legal_person', 'aif'])
    // An AIF is a legal person to the class's subscriber kinds: no new kind to choose in BO-61.
    expect(refusal(cls(['natural_person', 'legal_person']), aif)).toBe(null)
    const vfc3E = {
      minimumAmount: 50_000_000,
      minimumBasis: 'initial',
      maximumAmount: null,
      conditionsWaivedFor: ['aif'],
      noDistributionFee: true,
    }
    const none = { inClass: false, inFund: false, subscribedInFund: 0 }
    expect(conditionsWaived(vfc3E, kindsOf(aif))).toBe(true)
    expect(conditionsWaived(vfc3E, kindsOf(company))).toBe(false)
    expect(amountRefusal(100, vfc3E, 0, none, kindsOf(aif))).toBe(null)
    expect(amountRefusal(49_999_999, vfc3E, 0, none, kindsOf(company))).toBe('below_minimum')
    expect(amountRefusal(50_000_000, vfc3E, 0, none, kindsOf(company))).toBe(null)
    // The fund's floor is the law's, not the class's: it holds an AIF too.
    expect(amountRefusal(100, vfc3E, 10_000_000, none, kindsOf(aif))).toBe('below_access_floor')
    // « Sans distributeur ou via un réseau de distributeurs ne facturant pas de frais de
    // commercialisation »: the other investor's condition.
    expect(distributionFeeRefusal(vfc3E, kindsOf(company), 1)).toBe('no_distribution_fee')
    expect(distributionFeeRefusal(vfc3E, kindsOf(company), 0)).toBe(null)
    expect(distributionFeeRefusal(vfc3E, kindsOf(aif), 100)).toBe(null)
    expect(distributionFeeRefusal({ ...vfc3E, noDistributionFee: false }, [], 100)).toBe(null)
  })
})

describe('a minimum in units, read at the last NAV (#616, #617)', () => {
  it('is the least amount that buys the units as `unitsFor` rounds them', () => {
    // 658 units at 158,70 €: 104 424,60 €, exactly; at 158,700001 €, one cent more.
    expect(minimumOf({ minimumAmount: null, minimumUnits: 658 }, 158_700_000n)).toBe(10_442_460)
    expect(minimumOf({ minimumAmount: null, minimumUnits: 658 }, 158_700_001n)).toBe(10_442_461)
    // Both set, the larger; in euros only, the amount; neither, none.
    expect(minimumOf({ minimumAmount: 20_000_000, minimumUnits: 658 }, 158_700_000n)).toBe(
      20_000_000,
    )
    expect(minimumOf({ minimumAmount: 2_000_000, minimumUnits: null }, null)).toBe(2_000_000)
    expect(minimumOf({ minimumAmount: null, minimumUnits: null }, null)).toBe(0)
    // In units with no NAV: unknown.
    expect(minimumOf({ minimumAmount: null, minimumUnits: 658 }, null)).toBe(null)
  })

  it('agrees with `unitsFor` on either side of it', () => {
    for (const [units, nav, decimals] of [
      [658, 158_700_000n, 3],
      [1, 1_234_567n, 0],
      [37, 99_999_999n, 6],
    ] as const) {
      const least = minimumOf({ minimumAmount: null, minimumUnits: units }, nav) as number
      const scale = 10 ** decimals
      expect(unitsFor(least, decimals, nav).unitsScaled >= units * scale).toBe(true)
      expect(unitsFor(least - 1, decimals, nav).unitsScaled >= units * scale).toBe(false)
    }
  })
})
