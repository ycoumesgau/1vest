import { describe, expect, it } from 'vitest'
import { clampShare, RESIZE_EVEN } from './share'

describe('the conversation’s share beside a view', () => {
  it('stays within its bounds', () => {
    expect(clampShare(20, 37, 59)).toBe(37)
    expect(clampShare(80, 37, 59)).toBe(59)
    expect(clampShare(45, 37, 59)).toBe(45)
  })

  it('is the even share when the bounds cross, a window too narrow for both', () => {
    expect(clampShare(20, 60, 40)).toBe(RESIZE_EVEN)
    expect(clampShare(45, 60, 40)).toBe(RESIZE_EVEN)
  })
})
