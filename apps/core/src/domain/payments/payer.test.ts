import { describe, expect, it } from 'vitest'
import type { Database } from '../db/client'
import { payerTolerance, samePayer } from './payer'

describe('the payer of a transfer is the holder (BO-80, BO-94)', () => {
  it('reads the same words, whatever their case, accents, punctuation and order', () => {
    for (const [payer, holder] of [
      ['ROUVIERE Etienne', 'Étienne Rouvière'],
      ['rouvière, étienne', 'Étienne Rouvière'],
      ['VASSEUR Camille', 'Camille Vasseur'],
      ['  Camille   Vasseur ', 'Camille Vasseur'],
    ])
      expect(samePayer(payer as string, holder as string, 'same_words'), payer).toBe(true)
    for (const [payer, holder] of [
      ['Jean Martin', 'Camille Vasseur'],
      ['C. Vasseur', 'Camille Vasseur'],
      ['Camille Vasseur Martin', 'Camille Vasseur'],
    ])
      expect(samePayer(payer as string, holder as string, 'same_words'), payer).toBe(false)
  })

  it('reads the name as written only when exact', () => {
    expect(samePayer(' Camille Vasseur ', 'Camille Vasseur', 'exact')).toBe(true)
    expect(samePayer('VASSEUR Camille', 'Camille Vasseur', 'exact')).toBe(false)
    expect(samePayer('Etienne Rouviere', 'Étienne Rouvière', 'exact')).toBe(false)
  })

  it('reads the same words when the parameter is not set (the owner, 29 November 2026)', async () => {
    const rows = (value: unknown) =>
      ({
        select: () => ({
          from: () => ({ where: async () => (value === undefined ? [] : [{ value }]) }),
        }),
      }) as unknown as Database
    expect(await payerTolerance(rows(undefined))).toBe('same_words')
    expect(await payerTolerance(rows('initials'))).toBe('same_words')
    expect(await payerTolerance(rows('exact'))).toBe('exact')
  })
})
