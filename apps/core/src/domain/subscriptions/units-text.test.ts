import { describe, expect, it } from 'vitest'
import { microUnits, unitsText } from './held'

// BO-21's « Déjà souscrit : N parts » (#656, D3 v165): units of classes of 0 to 6 decimals,
// added in millionths, said exactly.
describe('the units subscribed, as an exact decimal', () => {
  it('scales each class by its own decimals', () => {
    expect(microUnits(3n, 0)).toBe(3_000_000n)
    expect(microUnits(1_234_567n, 3)).toBe(1_234_567_000n)
    expect(microUnits(1n, 6)).toBe(1n)
    expect(unitsText(microUnits(3n, 0) + microUnits(1_500n, 3) + microUnits(7n, 6))).toBe(
      '4.500007',
    )
  })
  it('keeps the zeros a small fraction needs, and drops the trailing ones', () => {
    expect(unitsText(50_000n)).toBe('0.05')
    expect(unitsText(1_234_567_000n)).toBe('1234.567')
    expect(unitsText(126_023_000n)).toBe('126.023')
  })
  it('says a whole number without a fraction', () => {
    expect(unitsText(0n)).toBe('0')
    expect(unitsText(400_000_000n)).toBe('400')
  })
})
