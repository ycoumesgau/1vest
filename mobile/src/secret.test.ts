// The shell's rules on the phone's secret (#426).
import { describe, expect, it } from 'vitest'
import { drawsOnSession, mayProve, secretToSend } from './secret'

describe('the phone’s secret', () => {
  it('goes with the device only when drawn, with Face ID chosen and available', () => {
    expect(secretToSend('k', true, true)).toBe('k')
    expect([
      secretToSend(null, true, true),
      secretToSend(undefined, true, true),
      secretToSend('k', false, true),
      secretToSend('k', true, false),
    ]).toEqual([undefined, undefined, undefined, undefined])
  })

  it('is drawn again for a new session only', () => {
    expect(drawsOnSession(false, true, true)).toBe(true)
    expect([
      drawsOnSession(true, true, true),
      drawsOnSession(false, false, true),
      drawsOnSession(false, true, false),
    ]).toEqual([false, false, false])
  })

  it('proves nothing when Face ID was not chosen', () => {
    expect([mayProve(true), mayProve(false)]).toEqual([true, false])
  })
})
