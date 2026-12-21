// D0 v67 to v70: a list whose whole row opens its record (BO-20), its hover painted once, the
// tab's point lowered, and the narrow side panel (BO-41).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DataTable } from './app/content'

const sheet = readFileSync(join(__dirname, '../design-system/components/bundle.css'), 'utf8')
const kit = readFileSync(join(__dirname, '../styles/kit.css'), 'utf8')

/**
 * The kit's selectors that could make a containing block between a row and its link's `::after`:
 * a declaration that does (a position other than static, a transform, a filter, `contain`,
 * `will-change`, a perspective) on a selector that names a table part, a link, `iv-link`,
 * `iv-rowlink` or `iv-datatable`, or that sits inside a cell. A reading of the text, not of the
 * cascade: a wrapper with a class of its own inside a cell is caught only by its `td` or `th`.
 */
function containingParts() {
  const css = kit.replace(/\/\*[\s\S]*?\*\//g, '')
  const contains =
    /(^|[;\s{])(position\s*:\s*(relative|absolute|sticky|fixed)|transform\s*:|filter\s*:|backdrop-filter\s*:|contain\s*:|will-change\s*:|perspective\s*:)/
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap((rule) =>
    contains.test(rule[2] ?? '')
      ? (rule[1] ?? '')
          .split(',')
          .map((selector) => selector.trim())
          .filter((selector) => {
            const last = selector.split(/[\s>+~]+/).at(-1) ?? ''
            return (
              /(^|[^\w-])(table|thead|tbody|tfoot|tr|td|th|a)\b/.test(last) ||
              /iv-(datatable|link|rowlink)/.test(selector) ||
              /(^|[\s>+~])(td|th|tr)\b/.test(selector)
            )
          })
      : [],
  )
}

describe('a row that opens its record (D0 v67)', () => {
  const rows = [
    { id: 'a', name: 'Camille Vasseur' },
    { id: 'b', name: 'Hélianthe Patrimoine' },
  ]
  const table = (rowLink?: boolean) =>
    renderToStaticMarkup(
      <DataTable
        id="t"
        caption="Souscriptions"
        rows={rows}
        rowKey={(row) => row.id}
        rowLink={rowLink}
        columns={[
          {
            key: 'name',
            header: 'Souscripteur',
            cell: (row) => (
              <a className="iv-link iv-rowlink" href={`#${row.id}`}>
                {row.name}
              </a>
            ),
          },
          {
            key: 'more',
            header: 'Actions',
            cell: () => <button type="button">{'Actions'}</button>,
          },
        ]}
      />,
    )

  it('the table takes `iv-datatable--rowlink`; each row keeps one real link, its one tab stop', () => {
    expect(table(true).includes('<table class="iv-datatable iv-datatable--rowlink">')).toBe(true)
    expect(table().includes('iv-datatable--rowlink')).toBe(false)
    expect(table(true).match(/<a class="iv-link iv-rowlink" href="#[ab]">/g)?.length).toBe(2)
  })

  it('the sheet stretches the link over its row, rings the row, keeps the other controls over it', () => {
    for (const rule of [
      '.iv-datatable--rowlink tbody tr{position:relative}',
      '.iv-datatable--rowlink tbody tr:has(.iv-rowlink){cursor:pointer}',
      '.iv-datatable--rowlink .iv-rowlink::after{content:"";position:absolute;inset:0}',
      '.iv-datatable--rowlink tbody tr:has(.iv-rowlink:focus-visible){outline:var(--focus-width,2px) solid var(--focus-ring);outline-offset:calc(-1 * var(--focus-width,2px))}',
      '.iv-datatable--rowlink tbody tr :is(a,button,input,select,textarea,label,summary,[tabindex]):not(.iv-rowlink){position:relative;z-index:1}',
    ]) {
      expect(sheet.includes(rule)).toBe(true)
    }
    // D0 v69: only the cells paint the hover; the row under them stays clear (two layers made 4.34:1).
    expect(sheet.includes('.iv-datatable--rowlink tbody tr:hover{background:transparent}')).toBe(
      true,
    )
    // The kit names no `rowlink` rule, and makes no containing block of a table part, a link or
    // what sits in a cell: one would hold the link's `::after` inside it instead of the row.
    expect(kit.includes('rowlink')).toBe(false)
    expect(containingParts()).toEqual([])
  })
})

describe('the tab’s point (D0 v68)', () => {
  it('sits 1.5 px lower, on the middle of the lower-case letters', () => {
    expect(sheet.includes('.iv-apptab__dot{top:1.5px}')).toBe(true)
  })
})

describe('the narrow side panel (D0 v70)', () => {
  it('372 px at most, in the sheet and in the kit’s fixed frame; on the phone, the whole width', () => {
    const rule = '.iv-sidepanel--narrow{max-width:372px}'
    expect(sheet.includes(rule)).toBe(true)
    expect(kit.includes('.iv-rowpanel--narrow {\n  width: min(372px, 100%);\n}')).toBe(true)
    // The kit's frame gives way under 600 px and in a compact frame, so the sheet's rule can apply.
    expect(
      kit.includes(
        '@media (max-width: 599.98px) {\n  .iv-rowpanel--narrow {\n    width: 100%;\n  }\n}',
      ),
    ).toBe(true)
    expect(kit.includes('.iv-compact .iv-rowpanel--narrow {\n  width: 100%;\n}')).toBe(true)
    // The narrow and wide frames come after the base one, at its weight, so they win.
    const base = kit.indexOf('.iv-rowpanel {')
    expect(base >= 0 && kit.indexOf('.iv-rowpanel--wide {') > base).toBe(true)
    expect(kit.indexOf('.iv-rowpanel--narrow {') > base).toBe(true)
    // Under 600 px (inside the media block, after a `}`) and in a compact frame, `max-width:none`
    // comes after it at the same weight or more.
    for (const compact of [
      '}.iv-sidepanel{max-width:none',
      '.iv-compact .iv-sidepanel{max-width:none',
    ])
      expect(sheet.indexOf(rule) < sheet.lastIndexOf(compact)).toBe(true)
  })
})
