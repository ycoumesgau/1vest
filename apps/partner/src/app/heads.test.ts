// #184: the partner pages' heads under the shell's title, from 840 px, as D2 draws them. The
// rules are layout, which happy-dom does not draw: they are held here by their text in the sheet.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const here = join(__dirname)
const css = readFileSync(join(here, 'partner.css'), 'utf8')
const flat = (s: string | undefined) => s?.replace(/\s+/g, ' ').trim()
/** The declarations of a selector inside the sheet's `min-width: 840px` blocks. */
function wide(selector: string) {
  const blocks = css.split('@media (min-width: 840px) {').slice(1)
  for (const block of blocks) {
    const at = flat(block)?.split(`${flat(selector)} {`)[1]
    if (at) return flat(at.split('}')[0])
  }
  return undefined
}
const shell = '.iv-webshell--bar:not(.iv-webshell--drawer)'
const first = `${shell} .iv-webshell__body > .par-page > .par-head:first-child:not(.par-head--own)`

describe('#184, the page head under the title', () => {
  it('climbs to 4 px under a section title, its actions beside it, only as the first block', () => {
    expect(wide(first)).toBe('flex-wrap: nowrap; margin-top: -20px;')
    expect(wide(`${first} > :not(:first-child)`)).toBe('flex: none; margin-top: -32px;')
  })

  it('climbs only where the column has the room, in text units, so enlarged text wraps instead', () => {
    expect(flat(css.split('.par-page {')[1]?.split('}')[0])).toBe(
      'container-type: inline-size; gap: 24px;',
    )
    const room = flat(css.split('@container (min-width: 45em) {')[1]?.split('\n  }\n')[0])
    expect([
      room?.includes(`${first} {`),
      room?.includes(`${first} > :not(:first-child) {`),
    ]).toEqual([true, true])
  })

  it('lays the tabs from the underline 16 px before the content to its end, from 840 px only', () => {
    expect(wide('.par-page > .iv-apptabs--nav')).toBe(
      'margin-inline-start: -16px; width: calc(100% + 16px);',
    )
    // The one rule of the sheet on the tabs is that one, under `min-width: 840px`.
    expect(css.split('.iv-apptabs--nav {').length).toBe(2)
  })

  it('draws a data title itself, the shell keeping its h1 for assistive technology', () => {
    expect(wide(`${shell} .par-page > .par-head--own:first-child .par-head__title`)).toBe(
      'display: block; margin: 0;',
    )
    const h1 = wide(
      `${shell} .iv-webshell__main:has(.iv-webshell__body > .par-page > .par-head--own:first-child) .iv-webshell__titles > h1`,
    )
    // Visually hidden, never `display: none`: the page keeps its heading.
    expect([h1?.includes('clip-path: inset(50%);'), h1?.includes('display: none')]).toEqual([
      true,
      false,
    ])
    for (const page of [
      '(espace)/souscriptions/[id]/page.tsx',
      '(espace)/clients/[id]/layout.tsx',
    ]) {
      const source = readFileSync(join(here, page), 'utf8')
      expect(
        [
          source.includes('className="par-head par-head--own'),
          source.includes('<p className="iv-t-title-2 par-head__title" aria-hidden="true">'),
        ],
        page,
      ).toEqual([true, true])
    }
  })

  it('leaves the title hidden in the head under 840 px, where D0 keeps the shell’s', () => {
    expect(flat(css.split('.par-head__title {')[1]?.split('}')[0])).toBe('display: none;')
  })
})
