// #345: what INV-50's « Tout est exact » confirms, and what waits for her code (D1 v233).

import { describe, expect, it } from 'vitest'
import { confirmedByAllCorrect } from './blocks'

const block = (more: Record<string, unknown>) => ({
  kind: 'bank_details',
  data: { iban: 'FR51 0000 0000 0000 0000 0000 741' },
  confirmedByHolderAt: null,
  source: 'backoffice_from_post',
  ...more,
})

describe('confirmedByAllCorrect', () => {
  it('leaves an account awaiting her code apart, and takes any other block to confirm', () => {
    expect(confirmedByAllCorrect(block({ awaitsCode: true }))).toBe(false)
    expect(confirmedByAllCorrect(block({ awaitsCode: false }))).toBe(true)
    expect(confirmedByAllCorrect(block({}))).toBe(true)
    // Hers, or confirmed already: nothing to confirm.
    expect(confirmedByAllCorrect(block({ source: 'holder' }))).toBe(false)
    expect(confirmedByAllCorrect(block({ confirmedByHolderAt: '2026-12-01T10:00:00Z' }))).toBe(
      false,
    )
  })
})
