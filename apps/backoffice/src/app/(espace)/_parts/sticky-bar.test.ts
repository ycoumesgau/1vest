import { describe, expect, it } from 'vitest'
import { barBottom } from './sticky-bar'

const bar = (bottom: number) => ({ getBoundingClientRect: () => ({ bottom }) as DOMRect })

describe('the top bar a panel starts under (#219)', () => {
  it('is the bar under the banner at the top of the page (D3: 36 + 64 px)', () => {
    expect(barBottom(bar(100))).toBe('100px')
  })
  it('is the bar alone once the banner has scrolled away', () => {
    expect(barBottom(bar(64))).toBe('64px')
  })
  it('rounds to a whole pixel and never goes above the window', () => {
    expect(barBottom(bar(100.4))).toBe('100px')
    expect(barBottom(bar(-12))).toBe('0px')
  })
  it('is nothing without a bar', () => {
    expect(barBottom(null)).toBe(null)
  })
})
