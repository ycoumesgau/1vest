import { describe, expect, it } from 'vitest'
import { isDemoIban } from './demo-iban'

describe('isDemoIban', () => {
  it('reads as fictitious what core seeds and what cannot be an IBAN', () => {
    expect(isDemoIban('FR00 0000 0000 0000 0000 0000 000')).toBe(true)
    expect(isDemoIban('FR76 0000 DEMO 0000 0000 0000 017')).toBe(true)
    expect(isDemoIban('FR7600000000000000000000017')).toBe(true)
  })

  it('reads a value of no IBAN shape as fictitious, without failing as she types', () => {
    for (const typed of ['FR76.3000', 'FR76 3000 6000 0112 3456 7890 18é', 'F', 'FR'])
      expect(isDemoIban(typed)).toBe(true)
  })

  it('reads as real an IBAN whose check digits hold, and nothing as fictitious when empty', () => {
    expect(isDemoIban('FR76 3000 6000 0112 3456 7890 189')).toBe(false)
    expect(isDemoIban('')).toBe(false)
  })
})
