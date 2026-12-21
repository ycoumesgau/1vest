// The tab bar's real height is read on every signed-in page, and the assistant's page keeps its
// field above the bar (#482).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(join(__dirname, path), 'utf8')

describe('the tab bar’s lift, where it is used', () => {
  it('is mounted by the signed-in layout', () => {
    expect(read('app/(espace)/layout.tsx').includes('<TabBarLift />')).toBe(true)
  })

  it('shortens the assistant’s chat at phone width without the tab bar (with it, the page scrolls it)', () => {
    const css = read('app/(espace)/assistante/assistante.css')
    expect(css.includes('height: calc(100dvh - 180px - var(--iv-sticky-bottom, 0px));')).toBe(true)
  })
})
