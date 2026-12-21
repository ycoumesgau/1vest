import { describe, expect, it } from 'vitest'
import { type GroupLine, simulatedFunds } from './group'

// The spreadsheet's mark of a simulated fund (rule 9): one sentence per fund, in the sheet's
// order, by entity then its lines, as the screens print them (D1 v261 `MentionSimuleInstit`).

const line = (holderId: string, name: string, simulated: boolean) =>
  ({ holderId, fund: { id: name, name, shortName: null }, simulated }) as GroupLine
const entity = (holderId: string) => ({ holderId }) as never

describe('simulatedFunds', () => {
  it('names each simulated fund once, in the order of the sheet', () => {
    expect(
      simulatedFunds({
        byEntity: [entity('h1'), entity('h2')],
        lines: [
          line('h2', '1vest Direct Lending VIII', true),
          line('h1', '1vest Scale-up Fund IV', true),
          line('h1', '1vest Direct Lending VIII', true),
          line('h1', '1vest Midcap Value Enhancement 3', false),
        ],
      }),
    ).toEqual(['1vest Scale-up Fund IV', '1vest Direct Lending VIII'])
  })

  it('names none when no fund shown is simulated', () => {
    expect(
      simulatedFunds({
        byEntity: [entity('h1')],
        lines: [line('h1', '1vest Midcap Value Enhancement 3', false)],
      }),
    ).toEqual([])
  })
})
