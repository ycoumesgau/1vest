/**
 * Who may subscribe a share class, as the fund's documents define it (#615, product owner's
 * choice of 2 December 2026: an LP team is offered every published class whose legal conditions
 * its entity meets). The class says which kinds of subscriber its rules open it to, whether it
 * is reserved to MiFID professional clients, and the holding routes it is tied to; the fund, who
 * may subscribe it at all from its legal form. An order checks the holder against them.
 */

export const SUBSCRIBER_KINDS = [
  'natural_person',
  'legal_person',
  'insurer',
  'financial_institution',
  'management_team',
] as const
export type SubscriberKind = (typeof SUBSCRIBER_KINDS)[number]

export const HOLDING_ROUTES = [
  'pure_registered',
  'securities_account',
  'unit_linked',
  'lux_unit_linked',
  'pea_pme',
] as const

export const RETROCESSION_KINDS = ['standard', 'reduced', 'none'] as const

/**
 * What a holder may be beside its subscriber kinds, for a class whose rules open it on other
 * terms: an alternative investment fund (« fonds d'investissement alternatif au sens de
 * l'article L. 214-24 du Code monétaire et financier », VFC 3 E, #654), an entity whose
 * organisation is regulated as one (`regulated_status` `aif`).
 */
export const WAIVABLE_KINDS = ['aif'] as const
export type HolderKind = SubscriberKind | (typeof WAIVABLE_KINDS)[number]

export const INVESTOR_ACCESS = [
  'retail',
  'eltif_retail',
  'professional_fps',
  'well_informed_raif',
] as const

/** The kinds a subscription on the platform may come from: no bank, no management team. */
const ON_THE_PLATFORM: readonly string[] = ['natural_person', 'legal_person', 'insurer']

/**
 * RG AMF 423-27 (an FPS) and the law of 23 July 2016, art. 2 (a RAIF): a subscriber who is not a
 * professional client subscribes 100 000 € at least. Minor units.
 */
export const NON_PROFESSIONAL_FLOOR = 10_000_000

type Class = {
  subscriberKinds: readonly string[]
  professionalOnly: boolean
  holdingRoutes: readonly string[]
  /** Issued only on a « remise en parts », never subscribed (VFO 3 D2). */
  inKindOnly: boolean
}

/**
 * Whether the platform takes an order on the class at all: a class that is subscribed, one of
 * its kinds subscribes here, and its units may be registered as the platform registers them
 * (pure registered form).
 */
export const onThePlatform = (c: Class) =>
  !c.inKindOnly &&
  c.subscriberKinds.some((k) => ON_THE_PLATFORM.includes(k)) &&
  (c.holdingRoutes.length === 0 || c.holdingRoutes.includes('pure_registered'))

/**
 * A class an adviser's or a direct order may take: open to a natural person, the investors the
 * retail journeys serve, and to their companies where the class takes legal persons too. A class
 * open to entities only (an FPS's or a RAIF's commitment) is an LP team's (BO-23). The holder is
 * then checked (`refusal`), a professional client for a class reserved to them included.
 */
export const forRetailOrders = (c: Class) =>
  onThePlatform(c) && c.subscriberKinds.includes('natural_person')

/**
 * A class the retail portals show (their catalogues, the introductions): one a retail order may
 * take, not reserved to professional clients, whom a catalogue does not tell apart.
 */
export const forRetailJourneys = (c: Class) => forRetailOrders(c) && !c.professionalOnly

/**
 * A class an LP team may be offered: open to an entity, a legal person or an insurer (an LP
 * team's entity may be one, as LP_2's are). Its offer is narrower: the classes one of its
 * entities may take (`anEntityTakes`); the entity it chooses is checked (`refusal`).
 */
export const forLpJourneys = (c: Class) =>
  onThePlatform(c) && c.subscriberKinds.some((k) => k === 'legal_person' || k === 'insurer')

/** A holder as the class's rules read it: a person or an entity, its regulation, its MiFID. */
export type Entity = { type: string; regulatedStatus?: string | null; mifidCategory: string }

/**
 * Whether one of an LP team's entities may take the class (#615, the product owner: « Toute part
 * dont l'entité est éligible »): its kind, and a class for professional clients only. A group with
 * no entity yet (an opportunity from Salesforce, its vehicle created later) is offered every
 * class an entity may take: the entity is checked when chosen (`select_vehicle`).
 */
export const anEntityTakes = (c: Class, entities: readonly Entity[]) =>
  forLpJourneys(c) && (entities.length === 0 || entities.some((e) => refusal(c, e) === null))

/** The kinds a holder is: a person, or a legal entity and what its organisation is regulated as. */
export function kindsOf(holder: { type: string; regulatedStatus?: string | null }): HolderKind[] {
  if (holder.type === 'person') return ['natural_person']
  const kinds: HolderKind[] = ['legal_person']
  if (holder.regulatedStatus === 'insurer') kinds.push('insurer')
  if (holder.regulatedStatus === 'credit_institution') kinds.push('financial_institution')
  if (holder.regulatedStatus === 'aif') kinds.push('aif')
  return kinds
}

/**
 * Whether the class's rules open it to this holder without its minimum and its distribution
 * condition (VFC 3 E, art. 6.3: « par tout fonds d'investissement alternatif […] ainsi que par
 * tout investisseur prenant un engagement de souscription initial d'au moins cinq cent mille
 * d'euros (500.000 €) et souscrivant (i) sans distributeur ou (ii) via un réseau de
 * distributeurs ne facturant pas de frais de commercialisation »: both conditions are the other
 * investor's, #654).
 */
export const conditionsWaived = (
  c: { conditionsWaivedFor: readonly string[] },
  kinds: readonly string[],
) => c.conditionsWaivedFor.some((k) => kinds.includes(k))

/**
 * Why an advised order's entry fee breaks the class's distribution condition, or null: a class
 * subscribed « sans distributeur ou via un réseau de distributeurs ne facturant pas de frais de
 * commercialisation » (VFC 3 E, art. 6.3) takes no entry fee for the distributor
 * (`no_distribution_fee`), unless its rules waive the condition for the holder.
 */
export const distributionFeeRefusal = (
  c: { noDistributionFee: boolean; conditionsWaivedFor: readonly string[] },
  kinds: readonly string[],
  entryFeeBp: number,
): 'no_distribution_fee' | null =>
  c.noDistributionFee && entryFeeBp > 0 && !conditionsWaived(c, kinds)
    ? 'no_distribution_fee'
    : null

/**
 * Why the holder may not subscribe the class, or null, each refusal its own code (#617): a class
 * the platform takes no order on (`not_on_the_platform`), a holder of a kind the class's rules do
 * not open it to (`holder_kind`), or a class for professional clients only (`professional_only`).
 * The journey the order comes by is not one of them: the holder's legal conditions are.
 */
export function refusal(
  c: Class,
  holder: Entity,
): 'not_on_the_platform' | 'holder_kind' | 'professional_only' | null {
  if (!onThePlatform(c)) return 'not_on_the_platform'
  const kinds = kindsOf(holder)
  if (!c.subscriberKinds.some((k) => (kinds as readonly string[]).includes(k))) return 'holder_kind'
  if (c.professionalOnly && holder.mifidCategory !== 'professional') return 'professional_only'
  return null
}

/** The least an order of this holder subscribes in the fund, from the fund's access (minor units). */
export const accessFloor = (investorAccess: string | null, mifidCategory: string) =>
  (investorAccess === 'professional_fps' || investorAccess === 'well_informed_raif') &&
  mifidCategory !== 'professional'
    ? NON_PROFESSIONAL_FLOOR
    : 0

export const MINIMUM_BASES = ['initial', 'cumulated'] as const

/** What the holder already has, for the minimum's basis and the fund's floor (minor units). */
export type Held = {
  /** Units of the class held. */
  inClass: boolean
  /** Units of any class of the fund held. */
  inFund: boolean
  /** What the holder subscribed in the fund in all, every class, from the ledger. */
  subscribedInFund: number
  /**
   * The holder's other orders in the fund signed and not yet issued, for the maximum only (#654):
   * a ceiling on « une souscription totale dans le Fonds » counts what is subscribed, issued or
   * not; a minimum is met by what was issued.
   */
  pendingInFund?: number
}
export const NOTHING_HELD: Held = { inClass: false, inFund: false, subscribedInFund: 0 }

/**
 * A class's minimum in minor units (#616, #617): its amount, or its minimum in units at the
 * class's last NAV, the least amount that buys them as `unitsFor` rounds them (down): units ×
 * NAV, rounded up to the cent. Both set, the larger. Null when the minimum is in units and the
 * class has no NAV yet: an order cannot be checked (`minimum_unknown`).
 */
export function minimumOf(
  c: { minimumAmount: number | null; minimumUnits: number | null },
  navMicro: bigint | null,
): number | null {
  const amount = c.minimumAmount ?? 0
  if (!c.minimumUnits) return amount
  if (navMicro === null) return null
  // units × NAV (micro-euros) ÷ 10 000 = cents; unitsFor(amount) ≥ units ⇔ amount ≥ this.
  const inUnits = Number((BigInt(c.minimumUnits) * navMicro + 9_999n) / 10_000n)
  return Math.max(amount, inUnits)
}

/**
 * Why an order's amount is outside what the class and the fund allow, or null (#616, D3 v163;
 * #619 point 4; #654). The fund's floor (`accessFloor`) applies to the holder's first
 * subscription in the fund, as RG AMF 423-27 and the RAIF law say « souscription initiale »
 * (`below_access_floor`). The class's minimum (`below_minimum`) and maximum (`above_maximum`,
 * VFO 3 A: « un montant total de souscription dans le Fonds compris entre dix mille (10.000)
 * euros et deux cent quarante-neuf mille neuf cent quatre-vingt-dix-neuf (249.999) euros »)
 * follow its basis: `initial`, the minimum on the first subscription of the class only, the
 * maximum on each order; `cumulated`, what the holder subscribed in the fund with this order,
 * and for the maximum its other orders signed and not issued yet;
 * null, each order. A holder the class's rules open it to without its minimum (`conditionsWaived`)
 * is not held to it; the maximum holds every holder.
 */
export function amountRefusal(
  amount: number,
  c: {
    minimumAmount: number | null
    minimumBasis: string | null
    maximumAmount: number | null
    conditionsWaivedFor: readonly string[]
  },
  floor: number,
  held: Held,
  kinds: readonly string[],
): 'below_access_floor' | 'below_minimum' | 'above_maximum' | null {
  if (floor > 0 && !held.inFund && amount < floor) return 'below_access_floor'
  const total = c.minimumBasis === 'cumulated' ? held.subscribedInFund + amount : amount
  const atMost = c.minimumBasis === 'cumulated' ? total + (held.pendingInFund ?? 0) : amount
  if (c.maximumAmount != null && atMost > c.maximumAmount) return 'above_maximum'
  const minimum = c.minimumAmount ?? 0
  if (minimum <= 0 || conditionsWaived(c, kinds)) return null
  if (c.minimumBasis === 'initial')
    return held.inClass || amount >= minimum ? null : 'below_minimum'
  return total >= minimum ? null : 'below_minimum'
}
