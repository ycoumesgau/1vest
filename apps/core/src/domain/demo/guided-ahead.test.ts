// How far the guide follows a visitor who went on in the page (the owner, 15 December 2026: « le
// widget du guide se met à jour en live »): through the steps done on the file, never through a
// relay to another application or another profile, never past a step done on the screen.
import { describe, expect, it } from 'vitest'
import { aheadOf } from './guided'
import type { FileCheck } from './steps'

const step = (app: 'partner' | 'investor', profile: string, file?: FileCheck) => ({
  app,
  profile,
  ...(file ? { file } : {}),
})

describe('aheadOf', () => {
  const steps = [
    step('partner', 'adviser', 'ordered'),
    step('partner', 'adviser', 'attested'),
    step('partner', 'adviser', 'sent'),
    step('investor', 'client', 'signed'),
    step('investor', 'client'),
  ]

  it('passes each step done on the file while the next stays in the same seat', () => {
    expect(aheadOf(steps, 1, () => true)).toBe(3)
    expect(aheadOf(steps, 1, (c) => c === 'ordered')).toBe(2)
  })

  it('stays on the step the run is on when it is not done', () => {
    expect(aheadOf(steps, 1, () => false)).toBe(1)
    expect(aheadOf(steps, 2, (c) => c === 'ordered')).toBe(2)
  })

  it('never goes through a relay, nor past a step done on the screen, nor past the last', () => {
    // Step 3 is done, but step 4 is played by the client in the investor portal.
    expect(aheadOf(steps, 3, () => true)).toBe(3)
    // Step 4's next is in the same seat, but step 5 has no check: it ends at 5, the last.
    expect(aheadOf(steps, 4, () => true)).toBe(5)
    expect(aheadOf(steps, 5, () => true)).toBe(5)
    const screen = [step('partner', 'adviser'), step('partner', 'adviser', 'sent')]
    expect(aheadOf(screen, 1, () => true)).toBe(1)
  })
})
