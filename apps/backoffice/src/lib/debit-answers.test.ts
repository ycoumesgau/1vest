import { describe, expect, it } from 'vitest'
import { debitAnswers } from './debit-answers'

describe('the bank’s answers a simulated debit offers (BO-80, #897)', () => {
  const off = (state: 'planned' | 'collected') =>
    debitAnswers(state)
      .filter((a) => a.off)
      .map((a) => a.answer)

  it('never lets a planned debit’s delay pass before it is collected', () => {
    expect(off('planned')).toEqual(['debit_cleared'])
  })

  it('never collects again a debit already collected', () => {
    expect(off('collected')).toEqual(['debit_collected'])
  })
})
