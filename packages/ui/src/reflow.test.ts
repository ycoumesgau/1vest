// RGAA 10.11 (WCAG 1.4.10): at 320 px a table's text for screen readers stays inside the box that
// scrolls the table. Seen in Chromium on BO-12 « Pilotage » (the page scrolled to 405 px): the
// `.iv-sr` of a cell, placed absolutely at its place, escaped the scrolling box. A reading of
// the sheet; the layout itself is seen by the accessibility test's pages at their widths.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const kit = readFileSync(join(__dirname, '../styles/kit.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
)

describe('a table that scrolls at 320 px', () => {
  it('places its text for screen readers at the inline start, on its own row', () => {
    const rule = kit.match(/\.iv-datatable-wrap \.iv-sr\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(/inset-inline-start:\s*0/.test(rule)).toBe(true)
    // Not moved up or down: a reader that follows its cursor would leave the row.
    expect(/inset-block|(^|[;\s])top:/.test(rule)).toBe(false)
  })
})
