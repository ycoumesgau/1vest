import { describe, expect, it } from 'vitest'
import { type AmountLimits, amountSay } from './amount'

/** #897: the amount step's sentences (D2 v170 PAR-31-minimum 3, D2 v186 PAR-31-plafond 5, 6). */
const none: AmountLimits = {
  minimum: 2_000_000,
  minimumUnits: null,
  minimumBasis: 'initial',
  floor: 0,
  maximum: null,
  subscribedInFund: 0,
  pendingInFund: 0,
  inClass: false,
  inFund: false,
  waived: false,
  least: 2_000_000,
  most: null,
  noDistributionFee: false,
}
const vce = { code: 'A', fund: '1vest Capital Europe 3', female: true }
const eso = { code: 'A', fund: 'VFO 3', female: false }
const nbsp = (s: string | null | undefined) => s?.replace(/ | /g, ' ')

describe('amountSay', () => {
  it('3 a, 3 b: the minimum of a first subscription, then none', () => {
    expect(nbsp(amountSay(none, vce, 'fr').help)).toBe(
      '20 000 € au moins pour une première souscription en part A',
    )
    const held = { ...none, inClass: true, inFund: true, least: 0 }
    expect(nbsp(amountSay(held, vce, 'fr').help)).toBe(
      'La cliente détient déjà la part A de 1vest Capital Europe 3 : pas de minimum pour cette nouvelle souscription.',
    )
  })

  it('3 c, 3 d: on the total, what is left, and the refusal says it', () => {
    const left = {
      ...none,
      minimumBasis: 'cumulated' as const,
      subscribedInFund: 1_200_000,
      inFund: true,
      least: 800_000,
    }
    const said = amountSay(left, vce, 'fr')
    expect(nbsp(said.help)).toBe(
      'La cliente a déjà souscrit 12 000 € dans cette part : 8 000 € au moins pour atteindre le minimum de 20 000 € souscrits au total dans le fonds.',
    )
    expect(nbsp(said.errors.below_minimum)).toBe(
      '8 000 € au moins pour atteindre le minimum de 20 000 € souscrits au total dans le fonds.',
    )
  })

  it('3 f: the fund’s floor, its refusal the same sentence', () => {
    const fps = { ...none, floor: 10_000_000, least: 10_000_000 }
    const said = amountSay(fps, vce, 'fr')
    expect(nbsp(said.help)).toBe(
      '100 000 € au moins pour une première souscription : c’est le seuil d’accès de ce fonds pour un client non professionnel.',
    )
    expect(said.errors.below_access_floor).toBe(said.help)
  })

  it('5 a to 5 c: the range on the total, what is left, and the refusal with its reason', () => {
    const range = {
      ...none,
      minimum: 1_000_000,
      minimumBasis: 'cumulated' as const,
      maximum: 24_999_900,
      least: 1_000_000,
      most: 24_999_900,
    }
    expect(nbsp(amountSay(range, eso, 'fr').help)).toBe(
      'Entre 10 000 € et 249 999 € souscrits au total dans le fonds, hors droit d’entrée.',
    )
    const held = { ...range, subscribedInFund: 18_000_000, inFund: true, least: 0, most: 6_999_900 }
    const said = amountSay(held, eso, 'fr')
    expect(nbsp(said.help)).toBe(
      'Le client a déjà souscrit 180 000 € dans ce fonds : 69 999 € au plus pour rester sous le maximum de 249 999 € souscrits au total, hors droit d’entrée.',
    )
    expect(nbsp(said.errors.above_maximum)).toBe(
      '69 999 € au plus : le règlement de VFO 3 limite la part A à 249 999 € souscrits au total dans le fonds, hors droit d’entrée, et le client en a déjà souscrit 180 000 €.',
    )
    expect(said.reached).toBe(false)
  })

  it('5 d: the maximum reached disables the entry, not an error', () => {
    const reached = {
      ...none,
      minimumBasis: 'cumulated' as const,
      maximum: 24_999_900,
      subscribedInFund: 24_999_900,
      inFund: true,
      least: 0,
      most: 0,
    }
    const said = amountSay(reached, eso, 'fr')
    expect(said.reached).toBe(true)
    expect(nbsp(said.help)).toBe(
      'Le client a déjà souscrit 249 999 € dans ce fonds, le maximum de la part A : une nouvelle souscription dans cette part n’est pas possible.',
    )
  })

  it('6: a class without distribution fee says so', () => {
    expect(amountSay({ ...none, noDistributionFee: true }, { ...eso, code: 'E' }, 'fr').noFee).toBe(
      'Aucun frais d’entrée sur la part E : son règlement la réserve aux souscriptions sans frais de commercialisation.',
    )
  })

  it('says nothing without core’s answer', () => {
    expect(amountSay(null, eso, 'fr')).toEqual({
      help: null,
      reached: false,
      errors: {},
      noFee: null,
    })
  })
})
