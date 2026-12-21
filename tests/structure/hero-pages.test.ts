import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { root } from './helpers'

// The investor shell's body (`main.iv-webshell__body`) is an auto-fit grid of 260 px tracks. A
// page hero spans it, so its tracks no longer collapse: a sibling of the hero falls into the
// first track, the fund page on one narrow column (14 December 2026). A page with a hero is one
// child of the body that spans it: `inv-page` (or the home's `inv-home`). happy-dom has no
// layout, so the rule is held on the source.

const SPACE = join(root, 'apps/investor/src/app/(espace)')

function pages(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return pages(path)
    return name === 'page.tsx' ? [path] : []
  })
}

describe('an investor page with a hero', () => {
  const withHero = pages(SPACE).filter((file) => readFileSync(file, 'utf8').includes('<PageHero'))

  it('is found (the fund page and the home at least)', () => {
    expect(withHero.length >= 2).toBe(true)
  })

  it.each(withHero.map((file) => [relative(root, file), file]))(
    '%s is one child of the shell that spans it',
    (_name, file) => {
      const source = readFileSync(file, 'utf8')
      expect(/className="inv-(page|home)"/.test(source)).toBe(true)
    },
  )

  it("lets the home's update card (the kit's Outcome, 520 px at most) fill its column", () => {
    const css = readFileSync(join(root, 'apps/investor/src/app/investor.css'), 'utf8')
    expect(/\.inv-home \.inv-stack > \.iv-outcome \{\s*max-width: none;/.test(css)).toBe(true)
  })
})
