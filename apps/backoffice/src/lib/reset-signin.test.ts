import { describe, expect, it } from 'vitest'
import { sayer } from './formats'
import { resetSignIn } from './reset-signin'

const say = sayer('fr')

describe('BO-01 after a reset (D3 v237, state 5)', () => {
  it('says the reset the address names, by its words', () => {
    expect(resetSignIn(say, { remise: 'full' }).asked?.title).toBe(
      'La démo vient d’être entièrement remise à zéro.',
    )
    expect(resetSignIn(say, { reprise: 'retail_funded' }).asked?.title).toContain(
      'Souscription prête à centraliser',
    )
  })

  it('names no other text: a key that is not a checkpoint says nothing', () => {
    for (const reprise of ['restore', 'confirm', 'demo', '__proto__', 'retail_funded.text'])
      expect(resetSignIn(say, { reprise }).asked).toBe(undefined)
    expect(resetSignIn(say, { remise: 'retail_funded' }).asked).toBe(undefined)
  })

  it('gives the sign-in every reset’s words, for a tab that saw its end', () => {
    expect(Object.keys(resetSignIn(say, {}).variants).sort()).toEqual(
      ['demo', 'full', 'institutional_in_progress', 'retail_funded', 'retail_to_check'].sort(),
    )
  })
})
