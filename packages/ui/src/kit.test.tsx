import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { keys } from '@1vest/i18n'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { uiEn, uiFr } from '../../i18n/src/ui'
import { gallerySections } from '../gallery/sections'
import { contrastRatio, formatAmount, formatPercent, pluralForm } from './core'
import {
  acceptsFile,
  concentration,
  drawerKey,
  droppedFiles,
  focusableSelector,
  otpTyped,
  rateDecimals,
  rollValue,
  roundCents,
  sideNavMedia,
  sideNavState,
  sideNavTip,
  tabLoop,
} from './helpers'
import { iconNames } from './icons'
import * as kit from './index'
import { logosTs } from './logos-source'

const root = join(import.meta.dirname, '..')
/** Amounts and percentages keep their non-breaking spaces; read them as spaces in an expected string. */
const spaced = (markup: string) => markup.replace(/\u00a0/g, ' ')
const read = (path: string) => readFileSync(join(root, path), 'utf8')

// The kit's own rules (or the cascade of the sheet then the kit), read one by one: `last` gives the value of the last rule that sets a
// property on a selector, as in the cascade. A longhand is also set by its shorthand
// (`overflow: hidden` sets `overflow-y`): within a rule, the later declaration of the two wins.
// Specificity and `@media` are not read: what depends on them is measured in a browser on the
// gallery.
function cssRules(paths = ['styles/kit.css']) {
  const css = paths
    .map((path) => read(path))
    .join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, '')
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selectors: (m[1] ?? '').split(',').map((part) => part.trim()),
    body: m[2] ?? '',
  }))
  const shorthand: Record<string, string> = { 'overflow-x': 'overflow', 'overflow-y': 'overflow' }
  const declared = (body: string, property: string) =>
    [...body.matchAll(new RegExp(`(?:^|[;\\s])${property}\\s*:\\s*([^;]+)`, 'g'))]
      .map((m) => ({ at: m.index ?? 0, value: (m[1] ?? '').trim() }))
      .at(-1)
  const valueIn = (body: string, property: string) => {
    const own = declared(body, property)
    const short = shorthand[property] ? declared(body, shorthand[property]) : undefined
    if (short && (!own || short.at > own.at)) {
      const parts = short.value.split(/\s+/)
      return property.endsWith('-y') ? (parts[1] ?? parts[0]) : parts[0]
    }
    return own?.value
  }
  const last = (selector: string, property: string) =>
    rules
      .filter((rule) => rule.selectors.includes(selector))
      .map((rule) => valueIn(rule.body, property))
      .filter((value) => value !== undefined)
      .at(-1)
  return { rules, last }
}
// The sheets the portals load, in `styles/index.css`'s order, but the tokens: a sheet dropped from
// it leaves its classes undefined here too.
const cascade = [
  ...read('styles/index.css').matchAll(/@import "\.\/(.+?)";|@import "\.\.\/(.+?)";/g),
]
  .map((m) => (m[1] ? `styles/${m[1]}` : (m[2] as string)))
  .filter((file) => !file.includes('tokens'))
const sheets = cascade.map(read).join('\n')

// A portal's own link (Next's Link), standing in for `linkAs`.
const Linked = ({
  href,
  className,
  children,
}: {
  href: string
  className?: string
  children: ReactNode
}) => (
  <a href={href} className={className} data-router="">
    {children}
  </a>
)

describe('the copied design system', () => {
  const source = JSON.parse(read('design-system/SOURCE.json')) as { files: Record<string, string> }

  it('has not changed since it was copied (the hashes of SOURCE.json)', () => {
    const changed = Object.entries(source.files).filter(
      ([path, hash]) =>
        createHash('sha256')
          .update(readFileSync(join(root, 'design-system', path)))
          .digest('hex') !== hash,
    )
    expect(changed.map(([path]) => path)).toEqual([])
  })

  it('holds no file the manifest does not list', () => {
    const walk = (dir: string): string[] =>
      readdirSync(join(root, 'design-system', dir), { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
      )
    const extra = walk('').filter((path) => path !== 'SOURCE.json' && !(path in source.files))
    expect(extra).toEqual([])
  })

  it('is named by the same version in SOURCE.json, the gallery, the README and AGENTS.md', () => {
    const copied = JSON.parse(read('design-system/SOURCE.json')) as {
      version: string
      note: string
    }
    // The note gives the number and the artifact's id together, the id being `version`'s.
    const [, version, id] = /\(version (\d+) of pass D0, ([0-9a-f-]+);/.exec(copied.note) ?? []
    expect(version).toMatch(/^\d+$/)
    expect(id === copied.version).toBe(true)
    const named = {
      gallery: read('gallery/main.tsx').includes(`design system D0 (v${version})`),
      readme: read('README.md').includes(`(artifact v${version})`),
      agents: readFileSync(join(root, '..', '..', 'AGENTS.md'), 'utf8').includes(
        `D0 (v${version}) copied and hashed`,
      ),
    }
    expect(named).toEqual({ gallery: true, readme: true, agents: true })
  })
})

describe('generated files', () => {
  it('src/logos.ts is what scripts/generate-logos.ts writes', () => {
    const logos = logosTs(
      read('design-system/assets/Logos/onevest-logo.svg'),
      read('design-system/assets/Logos/onevest-logo-white.svg'),
    )
    expect(read('src/logos.ts') === logos).toBe(true)
  })

  it('every icon name has its CSS variable', () => {
    const missing = iconNames.filter((name) => !sheets.includes(`--iv-icon-${name}:`))
    expect(missing).toEqual([])
  })
})

describe('the components', () => {
  const components = Object.entries(kit)
    .filter(([name, value]) => typeof value === 'function' && /^[A-Z]/.test(name))
    .map(([name]) => name)

  it('each one appears in the gallery', () => {
    const covered = new Set(
      gallerySections.flatMap((s) => s.specimens.flatMap((x) => x.covers ?? [x.name])),
    )
    expect(components.filter((name) => !covered.has(name))).toEqual([])
    expect(components.length).toBeGreaterThan(120)
  })

  it('every class they write is defined by a stylesheet', () => {
    const files = ['app', 'business', 'site'].flatMap((dir) =>
      readdirSync(join(root, 'src', dir)).map((file) => read(`src/${dir}/${file}`)),
    )
    files.push(read('src/core.tsx'))
    const used = new Set(files.flatMap((text) => text.match(/(?<![\w-])iv-[a-z0-9_-]+/g) ?? []))
    // Defined: the selector names the whole class, not a longer one it is the start of.
    const defined = (name: string) => new RegExp(`\\.${name}(?![\\w-])`).test(sheets)
    // A prefix completed at run time (`iv-banner--${tone}`) ends with "-" or "__".
    const undefinedClasses = [...used].filter(
      (name) => !/(-|__)$/.test(name) && !name.startsWith('iv-icon-') && !defined(name),
    )
    expect(undefinedClasses).toEqual([])
  })

  for (const locale of ['fr', 'en'] as const)
    it(`each specimen renders on the server, in ${locale}, with no raw key`, () => {
      for (const section of gallerySections)
        for (const { name, Demo } of section.specimens) {
          const html = renderToStaticMarkup(<Demo locale={locale} />)
          expect(html.length, name).toBeGreaterThan(20)
          // Any key of the catalogue written as such: `ui.close` as much as `ui.checks.ok`.
          expect(
            keys.filter((key) => html.includes(key)),
            name,
          ).toEqual([])
        }
      // Every specimen against every key: about five seconds by now, longer on a busy runner.
    }, 30_000)

  it('every text of the kit is translated: English differs from French, but for shared words', () => {
    // Not an exception: each of these holds a word that is the same in both languages (a name,
    // « Page », « Sources »…), read by hand.
    const shared = new Set([
      'ui.logo.alt',
      'ui.credit.name',
      'ui.credit.linkedin',
      'ui.date.label',
      'ui.date.time.placeholder',
      'ui.error.code',
      'ui.pagination.page',
      'ui.viewer.page.none',
      'ui.sidenav.open',
      'ui.pageactions',
      'ui.check.info',
      'ui.queue.actions',
      'ui.piece.keys.zoom',
      'ui.person_role.contact',
      'ui.viewer.page.short',
      'ui.chat.sources',
      'ui.flow.dists',
      'ui.color.placeholder',
      'ui.chat.by',
      'ui.tabs.points.and',
      'ui.account.bell',
      'ui.account.panel',
      'ui.line.date',
      'ui.social.linkedin',
      'ui.social.x',
      'ui.social.youtube',
      'ui.social.instagram',
      'ui.perf.gain',
      'ui.perf.multiple',
      'ui.perf.dpi',
      'ui.perf.rvpi',
      'ui.perf.tvpi',
      'ui.perf.tvpi.paren',
      'ui.stmt.pdf',
      'ui.stmt.total',
      'ui.res.abstain',
      'ui.todo.sep',
    ])
    const same = (Object.keys(uiFr) as (keyof typeof uiFr)[]).filter(
      (key) => !shared.has(key) && uiFr[key] === uiEn[key],
    )
    expect(same).toEqual([])
  })

  it('a module marked for the client exports only components and types', () => {
    // A server component that calls a function of a 'use client' module fails the build.
    const client = ['app', 'business', 'site']
      .flatMap((dir) => readdirSync(join(root, 'src', dir)).map((file) => `src/${dir}/${file}`))
      .filter((path) => read(path).startsWith("'use client'"))
    // Every form of export: a declaration, a list (`export { a, b as c }`), a re-export.
    const exported = (text: string) => [
      ...[...text.matchAll(/^export (?:async )?(?:function\*?|const|let|var|class) (\w+)/gm)].map(
        (m) => m[1] as string,
      ),
      ...[...text.matchAll(/^export (?!type )\{([^}]*)\}/gm)].flatMap((m) =>
        (m[1] as string)
          .split(',')
          .map(
            (part) =>
              part
                .trim()
                .split(/\s+as\s+/)
                .pop() as string,
          )
          .filter((name) => name && !name.startsWith('type ')),
      ),
      ...[...text.matchAll(/^export (\*|default)/gm)].map((m) => m[1] as string),
    ]
    const helpers = client.flatMap((path) =>
      exported(read(path))
        .filter((name) => !/^[A-Z]/.test(name))
        .map((name) => `${path}: ${name}`),
    )
    expect(client.length).toBeGreaterThan(5)
    expect(helpers).toEqual([])
  })
})

/** The class of each field of a group, in order (`iv-field`, `iv-field iv-field--error`). */
const fieldClasses = (html: string) =>
  [...html.matchAll(/<div class="(iv-field(?: [^"]*)?)"><label/g)].map((m) => m[1])

describe('controls', () => {
  it('a disabled or busy Button never submits its form: it is written as a plain button', () => {
    const html = (props: { disabled?: boolean; busy?: boolean }) =>
      renderToStaticMarkup(
        <kit.Button type="submit" {...props}>
          {'Envoyer'}
        </kit.Button>,
      )
    expect(html({}).includes('type="submit"')).toBe(true)
    expect(html({ disabled: true }).includes('type="button"')).toBe(true)
    expect(html({ busy: true }).includes('type="button"')).toBe(true)
    expect(html({ disabled: true }).includes('aria-disabled="true"')).toBe(true)
  })

  it('a Mark in the error tone takes the error colour; the others keep the muted one', () => {
    const mark = (tone?: 'error') =>
      renderToStaticMarkup(<kit.Mark icon="error" text={'Refusée'} tone={tone} />)
    expect(
      mark('error').startsWith('<span class="iv-mark" style="color:var(--status-error)">'),
    ).toBe(true)
    expect(mark().startsWith('<span class="iv-mark">')).toBe(true)
  })
})

describe('pure helpers', () => {
  it('pageWindow keeps the first, the last and the neighbours of the current page', () => {
    expect(kit.pageWindow(1, 1)).toEqual([1])
    expect(kit.pageWindow(4, 12)).toEqual([1, 'gap', 3, 4, 5, 'gap', 12])
    expect(kit.pageWindow(2, 5)).toEqual([1, 2, 3, 'gap', 5])
    expect(kit.pageWindow(5, 5)).toEqual([1, 'gap', 4, 5])
  })

  it('treemapAreas tiles the 12 by 12 grid without overlap, larger values first', () => {
    const values = [28, 24, 18, 16, 14]
    const cells = kit.treemapAreas(values, 1.6)
    const grid = new Map<string, number>()
    cells.forEach((cell, i) => {
      expect(cell.c1 >= 1 && cell.r1 >= 1 && cell.c2 <= 13 && cell.r2 <= 13).toBe(true)
      for (let c = cell.c1; c < cell.c2; c++)
        for (let r = cell.r1; r < cell.r2; r++) {
          expect(grid.has(`${c}/${r}`), `cell ${i} overlaps`).toBe(false)
          grid.set(`${c}/${r}`, i)
        }
    })
    expect(grid.size).toBe(144)
    const size = (i: number) => {
      const cell = cells[i] as { c1: number; c2: number; r1: number; r2: number }
      return (cell.c2 - cell.c1) * (cell.r2 - cell.r1)
    }
    expect(size(0) >= size(4)).toBe(true)
    // In real proportions: two halves of a tall area are two rows.
    expect(kit.treemapAreas([50, 50], 0.5)[0]).toEqual({ c1: 1, r1: 1, c2: 13, r2: 7 })
  })

  it('cycles a chart through the data colours the tokens define, never one they lack', () => {
    const tokens = readFileSync(join(root, 'design-system/exports/web/onevest-tokens.css'), 'utf8')
    const defined = new Set([...tokens.matchAll(/--data-(\d+):/g)].map((m) => Number(m[1])))
    expect(Math.max(...defined)).toBe(kit.DATA_COLOURS)
    const html = renderToStaticMarkup(
      <kit.ChartTreemap
        title="Par secteur"
        label="Par secteur"
        asOf="30/06/2026"
        labelHeader="Secteur"
        items={Array.from({ length: 9 }, (_, i) => ({
          label: `S${i}`,
          value: 9 - i,
          display: `${9 - i}`,
        }))}
      />,
    )
    const used = [...html.matchAll(/var\(--data-(\d+)\)/g)].map((m) => Number(m[1]))
    expect(used.length).toBe(9)
    expect(used.every((n) => defined.has(n))).toBe(true)
  })

  it('treemapAreas reads largest first: left to right, then down, the whole grid tiled', () => {
    // Claire's « Par secteur » of 8 December 2026, unsorted as a dataset may come.
    const values = [739, 27546, 7593, 20069, 4961, 19272, 10712, 9221, 8865, 7757, 4722, 3000]
    const cells = kit.treemapAreas(values, 16 / 9)
    const order = values.map((v, i) => ({ v, i })).sort((a, b) => b.v - a.v)
    const at = (i: number) => cells[i] as { c1: number; r1: number; c2: number; r2: number }
    for (let k = 1; k < order.length; k++) {
      const before = at((order[k - 1] as { i: number }).i)
      const after = at((order[k] as { i: number }).i)
      const read = after.r1 > before.r1 || (after.r1 === before.r1 && after.c1 > before.c1)
      expect(read, `share ${k} is read before share ${k - 1}`).toBe(true)
    }
    const covered = cells.reduce((s, c) => s + (c.c2 - c.c1) * (c.r2 - c.r1), 0)
    expect(covered).toBe(144)
    // Forty shares, the most a component draws: each still has a tile of its own.
    const many = kit.treemapAreas(
      Array.from({ length: 40 }, (_, i) => 40 - i),
      16 / 9,
    )
    expect(many.every((c) => c.c2 > c.c1 && c.r2 > c.r1 && c.c2 <= 13 && c.r2 <= 13)).toBe(true)
    expect(many.reduce((s, c) => s + (c.c2 - c.c1) * (c.r2 - c.r1), 0)).toBe(144)
  })

  it('treemapAreas keeps every tile in the grid, a row of equal shares or a narrow area', () => {
    const tiled = (cells: { c1: number; r1: number; c2: number; r2: number }[]) => {
      const seen = new Set<string>()
      for (const c of cells) {
        // Each share a tile of its own, one line and one column at least.
        expect(c.c2 > c.c1 && c.r2 > c.r1).toBe(true)
        for (let x = c.c1; x < c.c2; x++)
          for (let y = c.r1; y < c.r2; y++) {
            expect(x >= 1 && x <= 12 && y >= 1 && y <= 12).toBe(true)
            expect(seen.has(`${x}/${y}`)).toBe(false)
            seen.add(`${x}/${y}`)
          }
      }
      return seen.size
    }
    // Forty equal shares across a very wide area: no row of more than twelve columns.
    expect(tiled(kit.treemapAreas(Array(40).fill(1), 20))).toBe(144)
    // Forty shares in a very narrow area: no more rows than the grid has lines.
    expect(tiled(kit.treemapAreas(Array(40).fill(1), 0.05))).toBe(144)
  })

  it('layoutGraph centres each row, keeps rows apart and grows past 780 px', () => {
    const node = (id: string, level: number) => ({
      id,
      name: id,
      kind: { icon: 'entity' as const, label: 'SA' },
      level,
    })
    const small = kit.layoutGraph(
      [node('a', 0), node('b', 1)],
      [{ from: 'a', to: 'b', label: '100 %' }],
    )
    expect(small.width).toBe(780)
    const a = small.placed.find((n) => n.id === 'a')
    const b = small.placed.find((n) => n.id === 'b')
    expect(a?.x === b?.x && (b?.y ?? 0) > (a?.y ?? 0)).toBe(true)
    const wide = kit.layoutGraph(
      Array.from({ length: 6 }, (_, i) => node(`n${i}`, 1)),
      [],
    )
    expect(wide.width > 780).toBe(true)
    const xs = wide.placed.map((n) => n.x).sort((p, q) => p - q)
    expect(xs.every((x, i) => i === 0 || x - (xs[i - 1] as number) >= 184)).toBe(true) // Two nodes of one row: the level line runs between their facing sides, its label halfway on
    // it, whichever way the edge goes.
    for (const [from, to] of [
      ['p', 'e'],
      ['e', 'p'],
    ] as const) {
      const row = kit.layoutGraph([node('p', 0), node('e', 0)], [{ from, to, label: 'Signataire' }])
      const [left, right] = [...row.placed].sort((m, n) => m.x - n.x)
      const line = row.lines[0]
      const [x1, y, x2] = (line?.d.match(/[\d.]+/g) ?? []).map(Number) as [number, number, number]
      expect(line?.d).toBe(`M${x1} ${y} H${x2}`)
      expect([x1 > (left?.x ?? 0), x2]).toEqual([true, right?.x])
      expect(line?.labelAt).toEqual({ x: (x1 + x2) / 2, y })
      // Room for a long role between the two (« Administrateur de l’équipe »), not the plain gap.
      expect(x2 - x1 >= 200).toBe(true)
    }
    // Two holders on one row: each runs its links to the next row at its own height.
    const two = kit.layoutGraph(
      [node('g', 0), node('e1', 1), node('e2', 1), node('c1', 2), node('c2', 2), node('c3', 2)],
      [
        { from: 'e1', to: 'c1', label: '' },
        { from: 'e1', to: 'c2', label: '' },
        { from: 'e2', to: 'c3', label: '' },
      ],
    )
    const runs = two.lines.map((l) => Number(l.d.match(/V([\d.]+) H/)?.[1]))
    expect(runs[0] === runs[1] && runs[1] !== runs[2]).toBe(true)
    // A row with no link inside keeps the plain gap.
    const plain = kit.layoutGraph([node('a', 0), node('b', 0)], [])
    const [p1, p2] = [...plain.placed].sort((m, n) => m.x - n.x)
    expect((p2?.x ?? 0) - (p1?.x ?? 0) - 184 < 200).toBe(true)
  })

  it('acceptsFile and droppedFiles apply `accept` and `multiple` as the file picker does', () => {
    const pdf = { name: 'Avis.PDF', type: 'application/pdf' }
    const photo = { name: 'recto.heic', type: 'image/heic' }
    const sheet = { name: 'notes.xlsx', type: 'application/vnd.ms-excel' }
    const accept = '.pdf,image/*'
    expect(acceptsFile(pdf, accept)).toBe(true)
    expect(acceptsFile(photo, accept)).toBe(true)
    expect(acceptsFile(sheet, accept)).toBe(false)
    expect(acceptsFile(sheet, 'application/vnd.ms-excel')).toBe(true)
    expect(acceptsFile(sheet, undefined)).toBe(true)
    expect(droppedFiles([sheet, pdf, photo], accept, false)).toEqual({ kept: [pdf], refused: 2 })
    expect(droppedFiles([sheet, pdf, photo], accept, true)).toEqual({
      kept: [pdf, photo],
      refused: 1,
    })
    // Past the size limit a file is refused, whatever its type.
    const big = { ...pdf, size: 21 * 1024 * 1024 }
    expect(droppedFiles([big, photo], accept, true, 20 * 1024 * 1024)).toEqual({
      kept: [photo],
      refused: 1,
    })
  })

  it('otpTyped keeps every digit in its box', () => {
    // A whole code typed or autofilled into the first box.
    expect(otpTyped('', 0, '482913', 6)).toEqual({ value: '482913', focus: 5 })
    // A digit typed into a filled box replaces it.
    expect(otpTyped('4829', 1, '87', 6)).toEqual({ value: '4729', focus: 2 })
    expect(otpTyped('4829', 1, '78', 6)).toEqual({ value: '4729', focus: 2 })
    // A digit typed past the end lands at the end.
    expect(otpTyped('48', 4, '2', 6)).toEqual({ value: '482', focus: 3 })
    // A box emptied by a cut empties those after it.
    expect(otpTyped('4829', 1, '', 6)).toEqual({ value: '4', focus: 1 })
    // Letters are dropped, and the code never exceeds its length.
    expect(otpTyped('48291', 5, '3a7', 6)).toEqual({ value: '482913', focus: 5 })
  })

  it('sideNavState folds the side menu as D0 v14 draws it, and makes it a drawer under 840 px', () => {
    // Under 840 px (D0 v17): a drawer, never folded, whatever was stored.
    expect(sideNavState({ stored: true, narrow: true, drawer: true })).toEqual({
      drawer: true,
      collapsed: false,
    })
    // With no stored choice: folded under 1200 px, open above.
    expect(sideNavState({ stored: undefined, narrow: true, drawer: false }).collapsed).toBe(true)
    expect(sideNavState({ stored: undefined, narrow: false, drawer: false }).collapsed).toBe(false)
    // The stored choice wins at both widths.
    expect(sideNavState({ stored: false, narrow: true, drawer: false }).collapsed).toBe(false)
    expect(sideNavState({ stored: true, narrow: false, drawer: false })).toEqual({
      drawer: false,
      collapsed: true,
    })
  })

  it('tabLoop keeps Tab inside the open drawer', () => {
    expect(tabLoop(4, 5, false)).toBe(0)
    expect(tabLoop(0, 5, true)).toBe(4)
    expect(tabLoop(2, 5, false) === undefined).toBe(true)
    expect(tabLoop(2, 5, true) === undefined).toBe(true)
    // Focus outside the menu (index -1) comes back to its last stop on Shift+Tab.
    expect(tabLoop(-1, 5, true)).toBe(4)
    expect(tabLoop(0, 0, false) === undefined).toBe(true)
    expect(tabLoop(-1, 0, true) === undefined).toBe(true)
  })

  it('drawerKey: Escape closes the drawer unless a menu inside is open, Tab loops', () => {
    const at = (index: number, menuOpen = false) => ({ index, count: 5, menuOpen })
    expect(drawerKey('Escape', false, at(2))).toBe('close')
    // The scope's open menu takes Escape first: the drawer stays open.
    expect(drawerKey('Escape', false, at(2, true)) === undefined).toBe(true)
    expect(drawerKey('Tab', false, at(4))).toEqual({ focus: 0 })
    expect(drawerKey('Tab', true, at(0))).toEqual({ focus: 4 })
    expect(drawerKey('Tab', false, at(2)) === undefined).toBe(true)
    expect(drawerKey('Enter', false, at(4)) === undefined).toBe(true)
    // Tab's stops include every kind of control, not links and buttons only.
    for (const kind of ['summary', 'input:not', 'select:not', 'textarea:not', '[tabindex]'])
      expect(focusableSelector.includes(kind)).toBe(true)
    expect(focusableSelector.includes('button:not([disabled])')).toBe(true)
  })

  it('the script and the stylesheet switch to the drawer at the same width', () => {
    expect(read('styles/kit.css').includes(`@media ${sideNavMedia.drawer} {`)).toBe(true)
    expect(sideNavMedia.drawer).toBe('(max-width: 839.98px)')
    expect(sideNavMedia.narrow).toBe('(max-width: 1199.98px)')
  })

  it('the side menu is one markup at every width: a column holding a named navigation', () => {
    const html = renderToStaticMarkup(
      <kit.SideNav id="menu" label="Navigation principale" groups={[{ items: [] }]} />,
    )
    expect(html.startsWith('<div id="menu" class="iv-sidenav iv-sidenav--kit">')).toBe(true)
    expect(
      html.includes(
        '<nav class="iv-sidenav__nav iv-sidenav__entries" aria-label="Navigation principale">',
      ),
    ).toBe(true)
  })

  it('the skip link leads past the menu and the top bar to the main region (D0 v21)', () => {
    const shell = (
      frame: boolean,
      drawer?: { open: boolean; menuId: string; onOpen: () => void },
    ) =>
      renderToStaticMarkup(
        <kit.WebShell nav={<span />} title="Accueil" mainId="x" frame={frame} drawer={drawer}>
          <p />
        </kit.WebShell>,
      )
    // Framed (gallery), the shell draws it first, as D0's preview does.
    expect(
      shell(true).startsWith(
        '<div class="iv-webshell"><a class="iv-skiplink" href="#x">Aller au contenu</a><span></span>',
      ),
    ).toBe(true)
    // On a page the layout renders SkipLink before the banner: the shell writes none.
    expect(shell(false).includes('iv-skiplink')).toBe(false)
    // The target is the main region, under the top bar, never the block that holds the top bar.
    expect(shell(false).includes('<main class="iv-webshell__body" id="x" tabindex="-1">')).toBe(
      true,
    )
    expect(/class="iv-webshell__main"[^>]*id=/.test(shell(false))).toBe(false)
    const open = shell(true, { open: true, menuId: 'm', onOpen: () => undefined })
    expect(open.includes('<a class="iv-skiplink" href="#x" inert="">')).toBe(true)
    // The page's own link, and the phone's region.
    expect(renderToStaticMarkup(<kit.SkipLink />)).toBe(
      '<a class="iv-skiplink" href="#contenu">Aller au contenu</a>',
    )
    expect(renderToStaticMarkup(<kit.SkipLink target="y" locale="en" />)).toBe(
      '<a class="iv-skiplink" href="#y">Skip to content</a>',
    )
    expect(
      renderToStaticMarkup(
        <kit.AppShell top={<span />} mainId="z">
          <p />
        </kit.AppShell>,
      ).includes('<main class="iv-phone__content" id="z" tabindex="-1">'),
    ).toBe(true)
    // The folding shell hands its id on: its link and its region name the same one.
    const fold = renderToStaticMarkup(
      <kit.CollapsibleWebShell
        nav={{ label: 'Navigation', groups: [] }}
        title="Accueil"
        mainId="w"
        frame
      >
        <p />
      </kit.CollapsibleWebShell>,
    )
    expect(fold.includes('<a class="iv-skiplink" href="#w">')).toBe(true)
    expect(fold.includes('<main class="iv-webshell__body" id="w" tabindex="-1">')).toBe(true)
    // The target takes focus without a ring: the sheet's rule (D0 v24), which no kit rule undoes.
    const { last } = cssRules(cascade)
    expect(last('.iv-webshell__body:focus', 'outline')).toBe('none')
    expect(last('.iv-phone__content:focus', 'outline')).toBe('none')
  })

  it('the drawer: a modal dialog closed by its top button, opened by « Menu » in the top bar', () => {
    const nav = renderToStaticMarkup(
      <kit.SideNav
        id="menu"
        label="Navigation principale"
        groups={[{ items: [{ href: '#a', label: 'Accueil', icon: 'home' }] }]}
        collapsed
        drawer={{ onClose: () => undefined }}
      />,
    )
    const open = /<div[^>]*iv-sidenav[^>]*>/.exec(nav)?.[0] ?? ''
    // The entries stay a navigation landmark, named by the caller, inside the dialog.
    expect(
      nav.includes(
        '<nav class="iv-sidenav__nav iv-sidenav__entries" aria-label="Navigation principale">',
      ),
    ).toBe(true)
    expect(open.includes('role="dialog"')).toBe(true)
    expect(open.includes('aria-modal="true"')).toBe(true)
    expect(open.includes('aria-label="Menu principal"')).toBe(true)
    // Never folded in a drawer.
    expect(open.includes('iv-sidenav--collapsed')).toBe(false)
    const close = /<button[^>]*iv-sidenav__toggle[^>]*>/.exec(nav)?.[0] ?? ''
    expect(close.includes('aria-label="Fermer le menu"')).toBe(true)
    expect(close.includes('aria-expanded')).toBe(false)
    const shell = (open: boolean) =>
      renderToStaticMarkup(
        <kit.WebShell
          nav={null}
          title="Portefeuille"
          drawer={{ open, menuId: 'menu', onOpen: () => undefined }}
        >
          {null}
        </kit.WebShell>,
      )
    const closed = shell(false)
    const button = /<button[^>]*iv-webshell__menu[^>]*>/.exec(closed)?.[0] ?? ''
    expect(button.includes('aria-label="Menu"')).toBe(true)
    expect(button.includes('aria-haspopup="dialog"')).toBe(true)
    expect(button.includes('aria-expanded="false"')).toBe(true)
    expect(button.includes('aria-controls="menu"')).toBe(true)
    expect(button.includes('id="menu-open"')).toBe(true)
    expect(closed.includes('iv-webshell__scrim')).toBe(true)
    expect(/<div class="iv-webshell__main"[^>]*inert/.test(closed)).toBe(false)
    // The title stays in the top bar after « Menu », the page's one h1; the logo heads the
    // drawer (D0 v57, in place of D0 v17's title at the top of the content).
    expect(/<header[^>]*>(?:(?!<\/header>).)*<h1[^>]*>Portefeuille<\/h1>/.test(closed)).toBe(true)
    expect(closed.match(/<h1/g)?.length).toBe(1)
    expect(/<main class="iv-webshell__body"[^>]*><h1/.test(closed)).toBe(false)
    const opened = shell(true)
    expect(opened.includes('iv-webshell--drawer is-open')).toBe(true)
    expect(/<div class="iv-webshell__main"[^>]*inert/.test(opened)).toBe(true)
    expect(/iv-webshell__menu[^>]*aria-expanded="true"/.test(opened)).toBe(true)
  })

  it('the scope sits under the logo, before the entries, and says the end of access folded', () => {
    const nav = (collapsed: boolean, until: { until?: string; untilShort?: string }) =>
      renderToStaticMarkup(
        <kit.SideNav
          label="Navigation principale"
          groups={[{ items: [{ href: '#a', label: 'Accueil', icon: 'home' }] }]}
          collapsed={collapsed}
          scope={
            <kit.EntitySwitcher
              label="Périmètre"
              perimeters={[
                {
                  id: 's',
                  icon: 'document',
                  name: 'Souscription',
                  sub: 'Montclar',
                  group: 'Accès',
                },
              ]}
              value="s"
              {...until}
            />
          }
        />,
      )
    const html = nav(false, { untilShort: 'Accès jusqu’au 31/03/2027' })
    expect(html.indexOf('iv-sidenav__scope') < html.indexOf('iv-sidenav__entries')).toBe(true)
    expect(html.indexOf('iv-sidenav__scope') > 0).toBe(true)
    expect(/<small class="iv-entityswitch__until">Accès jusqu/.test(html)).toBe(true)
    // Without the short form, the tooltip says the full mention: the date is never lost folded.
    const long = nav(true, { until: 'Accès limité à cette souscription, jusqu’au 31/03/2027' })
    expect(/<small class="iv-entityswitch__until">Accès limité/.test(long)).toBe(true)
    // Folded, the plain block takes focus for its tooltip; unfolded, it is not a tab stop.
    const face = (markup: string) =>
      /<div class="iv-entityswitch__btn[^>]*>/.exec(markup)?.[0] ?? ''
    expect(face(long).includes('tabindex="0"')).toBe(true)
    expect(face(html).includes('tabindex')).toBe(false)
  })

  it('a shell that becomes a drawer keeps its column out of the flow under 840 px until loaded', () => {
    const shell = (adaptive: boolean) =>
      renderToStaticMarkup(
        <kit.WebShell nav={null} title="Portefeuille" adaptive={adaptive}>
          {null}
        </kit.WebShell>,
      )
    expect(shell(true).includes('iv-webshell--adaptive')).toBe(true)
    expect(shell(false).includes('iv-webshell--adaptive')).toBe(false)
    const css = readFileSync(join(root, 'styles/kit.css'), 'utf8')
    expect(
      /@media \(max-width: 839\.98px\) \{\s*\.iv-webshell--adaptive:not\(\.iv-webshell--drawer\) > \.iv-sidenav,\s*\.iv-webshell--adaptive:not\(\.iv-webshell--drawer\) \.iv-webshell__row > \.iv-sidenav \{\s*display: none;/.test(
        css,
      ),
    ).toBe(true)
    // The partner space's menu is in the bar shell's row (D0 v56).
    expect(
      renderToStaticMarkup(
        <kit.WebShell
          nav={<nav className="iv-sidenav" />}
          title="Clients"
          adaptive
          bar={{ firm: { name: 'Cabinet' }, search: <i /> }}
        >
          {null}
        </kit.WebShell>,
      ).includes('<div class="iv-webshell__row"><nav class="iv-sidenav"></nav>'),
    ).toBe(true)
  })

  it('the partner space spaces its pages as D2 from 840 px, and its account button leaves the bar under it (#184)', () => {
    const css = readFileSync(join(root, 'styles/kit.css'), 'utf8')
    // Under 840 px, before the script knows the width: the account's entries are the drawer's.
    expect(
      /@media \(max-width: 839\.98px\) \{[^@]*\.iv-webshell--adaptive:not\(\.iv-webshell--drawer\) \.iv-webshell__end > \.iv-accountbtn \{\s*display: none;/.test(
        css,
      ),
    ).toBe(true)
    // From 840 px, in the page's bar shell only: D2's `main` (padding 32, gap 24).
    const wide = css.match(/@media \(min-width: 840px\) \{((?:[^{}]*\{[^{}]*\})*)\s*\}/g) ?? []
    const block = wide.find((b) => b.includes('.iv-webshell__titles')) ?? ''
    const shell = '.iv-webshell--bar.iv-webshell--page:not(.iv-webshell--drawer)'
    const rule = (part: string) =>
      block.split(`${shell} ${part} {`)[1]?.split('}')[0]?.replace(/\s+/g, ' ').trim()
    expect([
      rule('.iv-webshell__top'),
      rule('.iv-webshell__titles'),
      rule('.iv-webshell__body'),
    ]).toEqual(['padding: 32px 32px 0;', 'gap: 24px; padding: 0;', 'padding: 24px 32px 32px;'])
  })

  it('the full pagination also holds its compact status, which the sheet shows under 600 px', () => {
    const page = (compact: boolean) =>
      renderToStaticMarkup(
        <kit.Pagination
          label="Pages"
          current={3}
          total={12}
          href={(n) => `#${n}`}
          compact={compact}
        />,
      )
    const full = page(false)
    expect(full.includes('iv-pagination iv-pagination--fluid')).toBe(true)
    expect(
      /<li class="iv-pagination__pos"><span class="iv-pagination__status" aria-current="page">Page 3 sur 12/.test(
        full,
      ),
    ).toBe(true)
    // The status sits before the next arrow, as D0 draws it.
    const pos = full.indexOf('iv-pagination__pos')
    expect(pos > full.lastIndexOf('>12<') && pos < full.indexOf('aria-label="Page suivante"')).toBe(
      true,
    )
    expect(page(true).includes('iv-pagination__pos')).toBe(false)
    expect(full.includes('is-near')).toBe(false)
  })

  it('the stepper’s dot is not read before the step’s name', () => {
    const html = renderToStaticMarkup(
      <kit.Stepper label="Étapes" current={1} steps={[{ label: 'Profil' }, { label: 'Pièces' }]} />,
    )
    const dots = [...html.matchAll(/<span class="iv-hsteps__dot"[^>]*>/g)].map((m) => m[0])
    expect(dots.length).toBe(2)
    expect(dots.every((dot) => dot.includes('aria-hidden="true"'))).toBe(true)
  })

  it('a period writes its error under both dates and ties it to the date it concerns', () => {
    const html = renderToStaticMarkup(
      <kit.DateRangeField
        legend="Période"
        from={{ defaultValue: '01/01/2026' }}
        to={{ defaultValue: '31/12/2025', error: 'La date de fin suit le 01/01/2026.' }}
      />,
    )
    const inputs = [...html.matchAll(/<input[^>]*>/g)].map((m) => m[0])
    const to = inputs[1] ?? ''
    const errorId = /<p class="iv-field__error" id="([^"]+)">La date de fin/.exec(html)?.[1]
    expect(errorId !== undefined).toBe(true)
    expect(to.includes(`aria-describedby="${errorId}"`)).toBe(true)
    expect(to.includes('aria-invalid="true"')).toBe(true)
    expect((inputs[0] ?? '').includes('aria-invalid')).toBe(false)
    // Only the field of the date in error is drawn in error.
    expect(fieldClasses(html)).toEqual(['iv-field', 'iv-field iv-field--error'])
    // The error replaces the help, and sits after the row, not inside a field.
    expect(html.includes('iv-field__help')).toBe(false)
    expect(html.indexOf('iv-field__error') > html.lastIndexOf('<input')).toBe(true)
  })

  it('a period with two errors writes both, each tied to its own date', () => {
    const html = renderToStaticMarkup(
      <kit.DateRangeField
        legend="Période"
        from={{ defaultValue: '31/02/2026', error: 'Cette date n’existe pas.' }}
        to={{ defaultValue: '01/01/2025', error: 'La date de fin suit la date de début.' }}
      />,
    )
    const inputs = [...html.matchAll(/<input[^>]*>/g)].map((m) => m[0])
    const idOf = (text: string) =>
      new RegExp(`<p class="iv-field__error" id="([^"]+)">${text}`).exec(html)?.[1]
    const first = idOf('Cette date')
    const second = idOf('La date de fin')
    expect(first !== undefined && second !== undefined && first !== second).toBe(true)
    expect((inputs[0] ?? '').includes(`aria-describedby="${first}"`)).toBe(true)
    expect((inputs[1] ?? '').includes(`aria-describedby="${second}"`)).toBe(true)
    expect(fieldClasses(html)).toEqual(['iv-field iv-field--error', 'iv-field iv-field--error'])
  })

  it('a date and time ties the time’s error to the time field, and the keyboard has a colon', () => {
    const html = renderToStaticMarkup(
      <kit.DateTimeField
        legend="Rendez-vous"
        date={{ defaultValue: '04/12/2026' }}
        time={{ defaultValue: '25:00', error: 'Saisissez une heure entre 00:00 et 23:59.' }}
      />,
    )
    const inputs = [...html.matchAll(/<input[^>]*>/g)].map((m) => m[0])
    const errorId = /<p class="iv-field__error" id="([^"]+)">Saisissez/.exec(html)?.[1]
    const time = inputs[1] ?? ''
    expect(errorId !== undefined).toBe(true)
    expect(time.includes(`aria-describedby="${errorId}"`)).toBe(true)
    expect(time.includes('aria-invalid="true"')).toBe(true)
    expect((inputs[0] ?? '').includes('aria-invalid')).toBe(false)
    expect(time.includes('inputMode') || time.includes('inputmode')).toBe(false)
    expect(fieldClasses(html)).toEqual(['iv-field', 'iv-field iv-field--error'])
    expect(html.includes('iv-field__help')).toBe(false)
  })

  it('the side menu’s toggle says its state and names the menu it controls', () => {
    const items = [{ href: '#a', label: 'Accueil', icon: 'home' as const, current: true }]
    const toggleOf = (collapsed: boolean) => {
      const html = renderToStaticMarkup(
        <kit.SideNav
          id="menu"
          label="Navigation"
          groups={[{ items }]}
          collapsed={collapsed}
          onToggle={() => undefined}
        />,
      )
      return /<button[^>]*iv-sidenav__toggle[^>]*>/.exec(html)?.[0] ?? ''
    }
    expect(toggleOf(false).includes('aria-expanded="true"')).toBe(true)
    expect(toggleOf(true).includes('aria-expanded="false"')).toBe(true)
    expect(toggleOf(true).includes('aria-controls="menu"')).toBe(true)
  })

  it('the side menu keeps scrolling, its tooltips fixed, its drawer and scrim held to the window', () => {
    // The column itself no longer clips (the scope's menu passes over the page, D0 v17): the
    // entries scroll inside themselves, so the last entries of a short window stay reachable.
    const { rules, last } = cssRules()
    // The column itself never clips: no kit rule on the side menu's root hides its overflow.
    expect(
      rules.some(
        (rule) =>
          rule.selectors.some((selector) => /\.iv-sidenav(--kit)?$/.test(selector)) &&
          /(^|[;\s])overflow(-[xy])?\s*:\s*[^;]*(hidden|clip)/.test(rule.body),
      ),
    ).toBe(false)
    expect(last('.iv-sidenav__entries', 'overflow-y')).toBe('auto')
    expect(last('.iv-sidenav__entries', 'min-height')).toBe('0')
    expect(last('.iv-sidenav--kit.iv-sidenav--collapsed .iv-sidenav__label', 'position')).toBe(
      'fixed',
    )
    // A portal page scrolls: its drawer and its scrim hold to the window, not to the shell's top.
    expect(last('.iv-webshell--page.iv-webshell--drawer > .iv-sidenav', 'position')).toBe('fixed')
    expect(last('.iv-webshell--page.iv-webshell--drawer > .iv-webshell__scrim', 'position')).toBe(
      'fixed',
    )
    // In the drawer the scope's menu fits the column: the sheet's rule since D0 v21, which no kit
    // rule overrides.
    expect(
      read('design-system/components/bundle.css').includes(
        '.iv-webshell--drawer .iv-sidenav__scope .iv-menu{inset-inline:0;width:auto;min-width:0}',
      ),
    ).toBe(true)
    // No kit rule sizes a menu, or pins its end, whatever selector reaches it.
    expect(
      rules.some(
        (rule) =>
          rule.selectors.some((selector) => /\.iv-menu$/.test(selector)) &&
          /(^|[;\s])((min|max)-)?(width|inline-size)\s*:|(^|[;\s])(inset(-inline)?(-end)?|right)\s*:/.test(
            rule.body,
          ),
      ),
    ).toBe(false)
  })

  it('a side menu without `onToggle` writes no toggle', () => {
    const html = renderToStaticMarkup(
      <kit.SideNav
        id="menu"
        label="Navigation"
        groups={[{ items: [{ href: '#a', label: 'Accueil', icon: 'home' }] }]}
      />,
    )
    expect(html.includes('iv-sidenav__toggle')).toBe(false)
    expect(html.includes('iv-sidenav--collapsed')).toBe(false)
  })

  it('sideNavTip puts a folded entry’s name 8 px beside it, centred, in both directions', () => {
    const entry = { top: 100, height: 44, left: 12, right: 60 }
    expect(sideNavTip(entry, false, 1280)).toEqual({ x: 68, y: 122 })
    // Right to left, the start edge is the window's right edge: 1280 - 12 + 8.
    expect(sideNavTip(entry, true, 1280)).toEqual({ x: 1276, y: 122 })
  })

  it('the donut takes the smaller figure from ten characters', () => {
    const donut = (value: string) =>
      renderToStaticMarkup(
        <kit.ChartDonut
          id="d"
          title="Répartition"
          slices={[{ label: 'VCE 3', value: 1, display: '1 €' }]}
          center={{ value, sub: '1 fonds' }}
          asOf="au 30/09/2026"
          labelHeader="Fonds"
          valueHeader="Montant (€)"
        />,
      ).includes('iv-donut--long')
    expect(donut('125 000 €')).toBe(false)
    // Ten characters, the first length past the ring's nine.
    expect(donut('12 345,6 €')).toBe(true)
  })

  it('the donut’s setting sits between its caption and its ring (D1 `Portefeuille`)', () => {
    const html = renderToStaticMarkup(
      <kit.ChartDonut
        id="d"
        title="Répartition"
        control={<span id="by">Par fonds</span>}
        slices={[{ label: 'VCE 3', value: 1, display: '1 €' }]}
        center={{ value: '1 €', sub: '1 fonds' }}
        asOf="au 30/09/2026"
        labelHeader="Fonds"
        valueHeader="Montant (€)"
      />,
    )
    expect(
      /<\/figcaption><div class="iv-chart__control"><span id="by">Par fonds<\/span><\/div><div class="iv-donut/.test(
        html,
      ),
    ).toBe(true)
  })

  it('the donut writes its shares with the decimal the frame asks (D1 `Portefeuille`)', () => {
    const shares = (decimals?: 0 | 1) =>
      renderToStaticMarkup(
        <kit.ChartDonut
          id="d"
          title="Répartition"
          decimals={decimals}
          slices={[
            { label: 'A', value: 285, display: '285 €' },
            { label: 'B', value: 715, display: '715 €' },
          ]}
          center={{ value: '1 000 €', sub: '2 fonds' }}
          asOf="au 30/09/2026"
          labelHeader="Fonds"
          valueHeader="Montant (€)"
          locale="fr"
        />,
      ).replace(/\u202f|\u00a0/g, ' ')
    expect(shares(1).includes('28,5 %')).toBe(true)
    expect(shares(1).includes('71,5 %')).toBe(true)
    // By default, whole numbers, as D2 and D3 draw them.
    expect(
      shares()
        .match(/[0-9,]+ %/g)
        ?.every((p) => !p.includes(',')),
    ).toBe(true)
  })

  it('the donut leaves out « Voir les données » where the frame draws none (D1 `Portefeuille`)', () => {
    const html = (table?: boolean) =>
      renderToStaticMarkup(
        <kit.ChartDonut
          id="d"
          title="Répartition"
          table={table}
          slices={[{ label: 'VCE 3', value: 1, display: '1 €' }]}
          center={{ value: '1 €', sub: '1 fonds' }}
          asOf="au 30/09/2026"
          labelHeader="Fonds"
          valueHeader="Montant (€)"
        />,
      ).includes('<details>')
    expect(html()).toBe(true)
    expect(html(false)).toBe(false)
  })

  it('the phone’s step bar names the last step on a journey ended, never the first', () => {
    const bar = (states: ('done' | 'current' | 'todo')[]) =>
      renderToStaticMarkup(
        <kit.JourneyShell
          railTitle="Votre souscription"
          railLabel="Étapes"
          steps={states.map((state, i) => ({ label: `Étape ${i}`, state }))}
          locale="fr"
        >
          {null}
        </kit.JourneyShell>,
      ).match(/iv-stepbar__name">([^<]*)</)?.[1]
    expect(bar(['done', 'done', 'done'])).toBe('Étape 2')
    expect(bar(['done', 'current', 'todo'])).toBe('Étape 1')
  })

  it('a table’s total names each value by its column, for the stacked rows', () => {
    const html = renderToStaticMarkup(
      <kit.DataTable
        id="t"
        caption="Engagements"
        columns={[
          { key: 'fund', header: 'Fonds', cell: (row: { fund: string }) => row.fund },
          { key: 'amount', header: 'Engagé (€)', cell: () => '1', numeric: true },
        ]}
        rows={[{ fund: 'VCE 3' }]}
        rowKey={(row) => row.fund}
        total={{ label: 'Total', values: { amount: '1' } }}
      />,
    )
    const foot = /<tfoot>.*<\/tfoot>/.exec(html)?.[0] ?? ''
    expect(foot.includes('data-label="Engagé (€)"')).toBe(true)
  })

  it('a skeleton table keeps the sheet’s four columns, and widens the first of another count', () => {
    const style = (columns: number) =>
      /iv-skeletontable__row[^>]*style="([^"]*)"/.exec(
        renderToStaticMarkup(<kit.SkeletonTable label="Chargement" columns={columns} />),
      )?.[1]
    expect(style(4) === undefined).toBe(true)
    expect(style(3)).toBe('grid-template-columns:2fr repeat(2, 1fr)')
  })

  it('a tab’s count and dot use the tab bar’s own badge', () => {
    const html = renderToStaticMarkup(
      <kit.TabBar
        label="Navigation"
        items={[
          { href: '#a', label: 'Accueil', icon: 'home', count: 3 },
          { href: '#b', label: 'Messages', icon: 'mail', dot: true },
        ]}
      />,
    )
    expect(html.includes('iv-iconbtn__badge')).toBe(false)
    // D0 v85: always a level, neutral for unread.
    expect(
      html.includes(
        '<span class="iv-tabbar__badge iv-tabbar__badge--neutral" aria-hidden="true">3</span>',
      ),
    ).toBe(true)
    expect(html.includes('iv-tabbar__badge iv-tabbar__badge--dot iv-tabbar__badge--neutral')).toBe(
      true,
    )
  })

  it('a download’s state can take focus when it replaces the button', () => {
    for (const download of ['busy', 'done'] as const) {
      const html = renderToStaticMarkup(
        <kit.DocumentRow title="Brochure" type="PDF" meta="PDF" download={download} />,
      )
      expect(/<span class="iv-docrow__state[^"]*" role="status" tabindex="-1"/.test(html)).toBe(
        true,
      )
    }
  })

  it('a document row that opens: the whole row, or its title beside its buttons (D0 v18)', () => {
    const whole = renderToStaticMarkup(
      <kit.DocumentRow title="Rapport annuel" type="PDF" meta="PDF" href="#r" />,
    )
    // With no action the row is the link, ended by its chevron, and holds no other control.
    expect(whole.includes('<a class="iv-docrow" href="#r">')).toBe(true)
    expect(whole.includes('<span class="iv-docrow__go">')).toBe(true)
    expect(whole.includes('<button')).toBe(false)
    expect(whole.includes('iv-docrow__link')).toBe(false)
    const both = renderToStaticMarkup(
      <kit.DocumentRow
        title="Rapport annuel"
        type="PDF"
        meta="PDF"
        href="#r"
        onDownload={() => undefined}
        downloadLabel="Télécharger Rapport annuel (PDF, 2 Mo)"
      />,
    )
    // With an action the row stays a block, the title holds the link, the button stays.
    expect(both.includes('<div class="iv-docrow">')).toBe(true)
    expect(
      both.includes(
        '<span class="iv-docrow__title"><a class="iv-docrow__link" href="#r">Rapport annuel</a>',
      ),
    ).toBe(true)
    expect(both.includes('aria-label="Télécharger Rapport annuel (PDF, 2 Mo)"')).toBe(true)
    // Without its label the button is never named as the title link is.
    const unnamed = (locale?: 'en') =>
      renderToStaticMarkup(
        <kit.DocumentRow
          title="Rapport annuel"
          type="PDF"
          meta="PDF"
          href="#r"
          onDownload={() => undefined}
          locale={locale}
        />,
      )
    expect(unnamed().includes('aria-label="Télécharger Rapport annuel"')).toBe(true)
    expect(unnamed('en').includes('aria-label="Download Rapport annuel"')).toBe(true)
    expect(both.includes('iv-docrow__go')).toBe(false)
    const preview = renderToStaticMarkup(
      <kit.DocumentRow title="R" type="PDF" meta="PDF" href="#r" onPreview={() => undefined} />,
    )
    expect(preview.includes('iv-docrow__link')).toBe(true)
  })

  it('a document row’s other state is a badge at its end, outside the title’s link (D0 v24)', () => {
    const status = <kit.Badge tone="success">{'Signé'}</kit.Badge>
    const row = (extra: object) =>
      renderToStaticMarkup(
        <kit.DocumentRow title="Lettre" type="PDF" meta="PDF" status={status} {...extra} />,
      )
    expect(
      row({}).includes('</span></span><span class="iv-badge iv-badge--success">Signé</span></div>'),
    ).toBe(true)
    // Beside an action it goes before the buttons, outside the title's link.
    const signed =
      '</span></span><span class="iv-badge iv-badge--success">Signé</span><button type="button" class="iv-iconbtn" aria-label="Aperçu de Lettre">'
    expect(
      row({ href: '#l', onPreview: () => undefined, onDownload: () => undefined }).includes(signed),
    ).toBe(true)
    expect(
      row({ onDownload: () => undefined }).includes(
        '<span class="iv-badge iv-badge--success">Signé</span><button type="button" class="iv-iconbtn" aria-label="Télécharger Lettre">',
      ),
    ).toBe(true)
    // A row that is a link keeps it, before its chevron, inside the link.
    expect(
      row({ href: '#l' }).includes(
        '<span class="iv-badge iv-badge--success">Signé</span><span class="iv-docrow__go">',
      ),
    ).toBe(true)
    // While it downloads, the state stays and the spinner takes the button's place.
    expect(
      row({ onDownload: () => undefined, download: 'busy' }).includes(
        'Signé</span><span class="iv-docrow__state"',
      ),
    ).toBe(true)
    // A row can carry both: the reading state in the title, this one at the end.
    const both = row({ href: '#l', onDownload: () => undefined, reading: 'unread' })
    expect(
      both.includes(
        '<a class="iv-docrow__link" href="#l">Lettre <span class="iv-badge iv-badge--info">Non lu</span></a>',
      ),
    ).toBe(true)
    expect(both.includes('Signé</span><button')).toBe(true)
  })

  it('a row’s title link is the portal’s link, as the whole row is', () => {
    const both = renderToStaticMarkup(
      <kit.DocumentRow
        title="R"
        type="PDF"
        meta="PDF"
        href="#r"
        linkAs={Linked}
        onDownload={() => undefined}
      />,
    )
    expect(both.includes('<a href="#r" class="iv-docrow__link" data-router="">R</a>')).toBe(true)
  })

  it('a document’s reading state follows its title: « Non lu » or « Lu »', () => {
    const row = (reading?: 'unread' | 'read', locale?: 'en') =>
      renderToStaticMarkup(
        <kit.DocumentRow title="DIC" type="PDF" meta="PDF" reading={reading} locale={locale} />,
      )
    expect(
      row('unread').includes(
        '<span class="iv-docrow__title">DIC <span class="iv-badge iv-badge--info">Non lu</span></span>',
      ),
    ).toBe(true)
    expect(row('read').includes('DIC <span class="iv-badge iv-badge--success">Lu</span>')).toBe(
      true,
    )
    expect(row('read', 'en').includes('>Read</span>')).toBe(true)
    expect(row().includes('iv-badge')).toBe(false)
  })

  it('the phone’s sign sheet asks Face ID, says a failure, then says the signature (D0 v23)', () => {
    const sheet = (state: 'ask' | 'failed' | 'done', locale?: 'en') =>
      renderToStaticMarkup(
        <kit.SignSheet
          fund="VCE 3"
          amount={20_000}
          total={20_800}
          state={state}
          signedAt={{ date: '26/11/2026', time: '10:52' }}
          locale={locale}
        />,
      )
    const ask = sheet('ask')
    expect(ask.includes('role="dialog" aria-modal="true"')).toBe(true)
    // The sheet fixes its content and its order: the fund, the amount invested, the total.
    expect(
      spaced(ask).includes(
        '<dt>Fonds</dt><dd>VCE 3</dd><dt>Montant investi</dt><dd><span class="iv-tnum">20 000,00 €</span></dd><dt>Total à régler</dt><dd><span class="iv-tnum">20 800,00 €</span></dd></dl><div class="iv-signsheet__face">',
      ),
    ).toBe(true)
    expect(ask.includes('>Signer avec Face\u00a0ID</button>')).toBe(true)
    expect(ask.includes('role="alert"')).toBe(false)
    const failed = sheet('failed')
    expect(failed.includes('<p class="iv-signsheet__msg" role="alert">')).toBe(true)
    expect(failed.includes('>Réessayer avec Face\u00a0ID</button>')).toBe(true)
    const done = sheet('done')
    expect(done.includes('Signature enregistrée le 26/11/2026 à 10:52.')).toBe(true)
    expect(done.includes('<button')).toBe(false)
    expect(sheet('done', 'en').includes('Signature recorded on 26/11/2026 at 10:52.')).toBe(true)
  })

  it('a file head counts documents provided, one or several (D0 v25)', () => {
    const head = (done: number, locale?: 'en') =>
      renderToStaticMarkup(
        <kit.FileHead title="Dossier" done={done} total={13} remains={[]} locale={locale} />,
      )
    expect(head(9).includes('<b>9 pièces sur 13</b> sont fournies.')).toBe(true)
    expect(head(1).includes('<b>1 pièce sur 13</b> est fournie.')).toBe(true)
    expect(head(0).includes('<b>0 pièce sur 13</b> est fournie.')).toBe(true)
    expect(head(9).includes('aria-label="Pièces fournies"')).toBe(true)
    expect(head(1, 'en').includes('<b>1 of 13 documents</b> is provided.')).toBe(true)
    // English counts 0 as plural, French as singular.
    expect(head(0, 'en').includes('<b>0 of 13 documents</b> are provided.')).toBe(true)
    expect([pluralForm(0), pluralForm(0, 'en'), pluralForm(2, 'en')]).toEqual([
      'one',
      'many',
      'many',
    ])
  })

  it('a page of cards by pairs leaves their pairs to the sheet, and a banner with the action makes the bar’s secondary (D0 v25, v28)', () => {
    const page = (props: { pairs?: boolean; bannerAction?: boolean; banner?: boolean }) =>
      renderToStaticMarkup(
        <kit.ConfirmPage
          pairs={props.pairs}
          banner={props.banner ? <p>{'Bandeau'}</p> : undefined}
          bannerAction={props.bannerAction}
          summary={{ title: 'T', text: 'x' }}
          onConfirm={() => undefined}
        >
          <kit.ConfirmCard
            id="c"
            title="Identité"
            status={{ tone: 'success', label: 'À jour' }}
            items={[{ label: 'Nom', value: 'C' }]}
            onEdit={() => undefined}
          />
        </kit.ConfirmPage>,
      )
    const pairs = page({ pairs: true, banner: true, bannerAction: true })
    expect(
      pairs.startsWith('<div class="iv-confirmpage iv-confirmpage--pairs"><p>Bandeau</p><section'),
    ).toBe(true)
    // The sheet stacks a card's pairs by its width (D0 v28): the kit sets no class for it.
    expect(pairs.includes('<dl class="iv-kv">')).toBe(true)
    expect(pairs.includes('iv-kv--stacked')).toBe(false)
    const sheet = read('design-system/components/bundle.css')
    expect(
      sheet.includes('.iv-confirm:not(.iv-confirm--open){container:iv-confirm/inline-size}'),
    ).toBe(true)
    expect(sheet.includes('@container iv-confirm (max-width:487.98px){.iv-confirm .iv-kv{')).toBe(
      true,
    )
    expect(/\.iv-confirm(?![\w-])/.test(read('styles/kit.css'))).toBe(false)
    expect(pairs.includes('class="iv-button iv-button--secondary"><span class="iv-i')).toBe(true)
    const plain = page({})
    expect(plain.includes('<dl class="iv-kv">')).toBe(true)
    expect(plain.includes('class="iv-button iv-button--primary"><span class="iv-i')).toBe(true)
    // A card alone in its screen keeps its pairs on two columns.
    const alone = renderToStaticMarkup(
      <kit.ConfirmCard id="a" title="A" status={{ tone: 'success', label: 'À jour' }} items={[]} />,
    )
    expect(alone.includes('<dl class="iv-kv">')).toBe(true)
    // A banner with no action of its own leaves the bar's button primary.
    expect(page({ banner: true }).includes('iv-button--primary"><span class="iv-i')).toBe(true)
    // A banner above the page holds the action (D1 `Dossier`): the bar's button is secondary.
    expect(page({ bannerAction: true }).includes('iv-button--secondary"><span class="iv-i')).toBe(
      true,
    )
  })

  it('a card says its own confirmation, weighs its edit button, and opens on a body and actions of its own (D1 v219 `Dossier`, `DossierCompte`)', () => {
    const card = (props: Partial<Parameters<typeof kit.ConfirmCard>[0]>) =>
      renderToStaticMarkup(
        <kit.ConfirmPage summary={{ title: 'T', text: 'x' }} onConfirm={() => undefined}>
          <kit.ConfirmCard
            id="c"
            title="Résidence fiscale"
            status={{ tone: 'success', label: 'À jour' }}
            items={[{ label: 'Pays', value: 'France' }]}
            confirmedOn="12/03/2026"
            onEdit={() => undefined}
            {...props}
          />
        </kit.ConfirmPage>,
      )
    const signed = card({ doneText: 'Auto-certification signée par vous le 12/03/2026' })
    expect(signed.includes('Auto-certification signée par vous le 12/03/2026</p>')).toBe(true)
    expect(signed.includes('Confirmé par vous')).toBe(false)
    expect(card({}).includes('Confirmé par vous le 12/03/2026</p>')).toBe(true)
    expect(card({ editVariant: 'secondary' }).includes('iv-button--secondary iv-button--sm')).toBe(
      true,
    )
    expect(card({}).includes('iv-button--tertiary iv-button--sm')).toBe(true)
    const open = card({
      editing: true,
      form: <input aria-label="f" />,
      editBody: <p>{'Corps'}</p>,
      editActions: <button type="button">{'Recevoir le code'}</button>,
    })
    expect(
      open.includes(
        '</h3></div><p>Corps</p><div class="iv-box__foot"><button type="button">Recevoir le code</button></div>',
      ),
    ).toBe(true)
    expect(open.includes('iv-confirm__form')).toBe(false)
    // D1 v233 `InfosAJourCompteSaisi`: a banner above the foot, under the values.
    const above = card({ aboveFoot: <p>{'Au-dessus'}</p> })
    expect(above.includes('</dl><p>Au-dessus</p><div class="iv-box__foot"')).toBe(true)
    const plain = card({ editing: true, form: <input aria-label="f" /> })
    expect(plain.includes('<div class="iv-confirm__form"><input aria-label="f"/></div>')).toBe(true)
    expect(plain.includes('Enregistrer')).toBe(true)
  })

  it('the search under the entity cards stays in their group, shown only while chosen (D0 v25)', () => {
    const group = (more?: ReactNode) =>
      renderToStaticMarkup(
        <kit.RadioCards legend="Quelle entité ?" more={more}>
          <kit.RadioCard name="e" label="Une autre société" />
        </kit.RadioCards>,
      )
    expect(
      group(<input aria-label="q" />).includes(
        '</label><div class="iv-radiocards__more"><input aria-label="q"/></div></fieldset>',
      ),
    ).toBe(true)
    expect(group(false).includes('iv-radiocards__more')).toBe(false)
    expect(group().includes('iv-radiocards__more')).toBe(false)
  })

  it('a fee bar says the amount, the fee in rate and euros, and the total; dashes before the amount (D0 v23)', () => {
    const bar = (amount: number | undefined, rate: number, locale?: 'en') =>
      spaced(renderToStaticMarkup(<kit.FeeBar amount={amount} rate={rate} locale={locale} />))
    const four = bar(20_000, 4)
    expect(
      four.includes(
        '<div class="iv-feebar__track" aria-hidden="true"><span style="flex-grow:20000"></span><span class="is-fee" style="flex-grow:800"></span></div>',
      ),
    ).toBe(true)
    expect(four.includes('Frais d’entrée, 4 %</dt><dd>800,00 €</dd>')).toBe(true)
    expect(four.includes('<dt>Total à régler</dt><dd>20 800,00 €</dd>')).toBe(true)
    // The status after the list holds the sentence from the first render, as D0 draws it; empty
    // before the amount.
    expect(
      four.includes(
        '</dl><p class="iv-sr iv-feebar__say" role="status">Total à régler : 20 800,00 €, dont 800,00 € de frais d’entrée.</p>',
      ),
    ).toBe(true)
    const before = bar(undefined, 4)
    expect(before.includes('</dl><p class="iv-sr iv-feebar__say" role="status"></p>')).toBe(true)
    expect(before.includes('<div class="iv-feebar__track" aria-hidden="true"></div>')).toBe(true)
    expect((before.match(/<dd>—<\/dd>/g) ?? []).length).toBe(3)
    const none = bar(100_000, 0)
    expect(none.includes('<span style="flex-grow:100000"></span></div>')).toBe(true)
    expect(none.includes('Frais d’entrée, 0 %</dt><dd>0,00 €</dd>')).toBe(true)
    expect(bar(50_000, 2.5).includes('Frais d’entrée, 2,5 %</dt><dd>1 250,00 €</dd>')).toBe(true)
    // The fee is kept to the cent, never rounded to the euro.
    const cents = bar(12_345, 2.5)
    expect(cents.includes('<dd>308,63 €</dd>')).toBe(true)
    expect(cents.includes('<dt>Total à régler</dt><dd>12 653,63 €</dd>')).toBe(true)
    expect(bar(20_000, 4, 'en').includes('Entry fee, 4%</dt><dd>€800.00</dd>')).toBe(true)
    // A half cent is rounded up on what was meant, not on its binary float (51 922,499…).
    expect(bar(45_150, 1.15).includes('<dd>519,23 €</dd>')).toBe(true)
    expect(bar(45_150, 1.15).includes('<dd>45 669,23 €</dd>')).toBe(true)
    expect(roundCents(51_922.49999999999)).toBe(51_923)
  })

  it('a fee bar at a ceiling says « au plus » on the rate, the fee and the total (D1 v236)', () => {
    const most = spaced(
      renderToStaticMarkup(<kit.FeeBar amount={20_000} rate={4} atMost locale="fr" />),
    )
    expect(most.includes('Frais d’entrée, 4 % au plus</dt><dd>800,00 € au plus</dd>')).toBe(true)
    expect(most.includes('<dt>Total à régler, au plus</dt><dd>20 800,00 €</dd>')).toBe(true)
    expect(
      most.includes(
        'role="status">Total à régler : 20 800,00 € au plus, dont 800,00 € de frais d’entrée au plus.</p>',
      ),
    ).toBe(true)
    // Before the amount, the dashes stand alone.
    const before = spaced(renderToStaticMarkup(<kit.FeeBar rate={4} atMost locale="fr" />))
    expect((before.match(/<dd>—<\/dd>/g) ?? []).length).toBe(3)
  })

  it('the figures roll by the cent and end on their value; a rate keeps its own decimals', () => {
    expect(rollValue(800, 1250, 0)).toBe(800)
    expect(rollValue(800, 1250, 1)).toBe(1250)
    expect(rollValue(800, 1250, 2)).toBe(1250)
    const mid = rollValue(800, 1250, 0.5)
    expect(mid > 1025 && mid < 1250).toBe(true)
    expect(Math.round(mid * 100) / 100).toBe(mid)
    expect([rateDecimals(4), rateDecimals(2.5), rateDecimals(2.25), rateDecimals(1.125)]).toEqual([
      0, 1, 2, 2,
    ])
  })

  it('the gauge compares the order with the declared band, and warns over the threshold (D0 v23)', () => {
    const gauge = (amount?: number, accepted?: boolean) =>
      spaced(
        renderToStaticMarkup(
          <kit.ConcentrationGauge
            amount={amount}
            base={{ amount: 300_000, date: '20/11/2026' }}
            accepted={accepted}
          />,
        ),
      )
    const under = gauge(20_000)
    expect(under.startsWith('<div class="iv-gauge"><p class="iv-gauge__label">')).toBe(true)
    expect(under.includes('style="--v:23.3%"')).toBe(true)
    expect(under.includes('représente <b>7 %</b> de vos placements')).toBe(true)
    expect(
      under.includes('Calcul sur 300 000 €, le haut de la tranche déclarée le 20/11/2026.'),
    ).toBe(true)
    expect(under.includes('iv-banner')).toBe(false)
    const over = gauge(50_000)
    expect(over.startsWith('<div class="iv-gauge iv-gauge--over">')).toBe(true)
    expect(over.includes('style="--v:56.7%"')).toBe(true)
    expect(over.includes('<b>Ce montant dépasse 10 % de vos placements financiers</b>')).toBe(true)
    expect(over.includes('<label class="iv-check iv-gauge__ack"><input type="checkbox"/>')).toBe(
      true,
    )
    expect(gauge(50_000, true).includes('<input type="checkbox" checked=""/>')).toBe(true)
    expect(gauge().includes('Saisissez un montant pour le comparer')).toBe(true)
    expect(gauge().includes('style="--v')).toBe(false)
    // Just over the threshold, the share keeps a decimal rather than read « 10 % ».
    expect(concentration(31_200, 300_000, 10)).toEqual({
      share: 10.4,
      shown: 10.4,
      over: true,
      decimals: 1,
      fill: (10.4 / 30) * 100,
    })
    // Never rounded down to the threshold: 30 001 € on 300 000 € is 10,0003 %, written 10,1 %.
    expect(concentration(30_001, 300_000, 10).shown).toBe(10.1)
    // Above that, to the nearest tenth: 10,41 % is « 10,4 % », not raised to « 10,5 % ».
    expect(concentration(31_230, 300_000, 10).shown).toBe(10.4)
    expect(concentration(31_203, 300_000, 10).shown).toBe(10.4)
    expect(gauge(30_001).includes('représente <b>10,1 %</b> de vos placements')).toBe(true)
    expect(gauge(30_001).includes('style="--v:33.7%"')).toBe(true)
    expect(concentration(30_000, 300_000, 10).over).toBe(false)
    expect(concentration(200_000, 300_000, 10).fill).toBe(100)
  })

  it('the app’s full screens show no data, one question each, the reminder on the lock (D0 v23)', () => {
    const lock = (props: { kind?: kit.AppLockKind; cover?: boolean }) =>
      renderToStaticMarkup(<kit.AppLock {...props} />)
    const locked = lock({ kind: 'lock' })
    expect(locked.includes('<h2 class="iv-applock__title">Application verrouillée</h2>')).toBe(true)
    expect(locked.includes('>Déverrouiller avec Face ID</button>')).toBe(true)
    expect(locked.includes('>Se connecter avec un code</button>')).toBe(true)
    expect(locked.includes('<p class="iv-applock__legal">1vest ne vous demandera jamais')).toBe(
      true,
    )
    const failures = lock({ kind: 'failures' })
    expect((failures.match(/<button/g) ?? []).length).toBe(1)
    expect(failures.includes('iv-applock__legal')).toBe(true)
    const faceid = lock({ kind: 'faceid' })
    expect(faceid.includes('>Plus tard</button>')).toBe(true)
    expect(faceid.includes('<p class="iv-t-footnote">Vous pourrez changer ce choix')).toBe(true)
    expect(faceid.includes('iv-applock__legal')).toBe(false)
    const update = lock({ kind: 'update' })
    expect((update.match(/<button/g) ?? []).length).toBe(1)
    expect(update.includes('>Mettre à jour</button>')).toBe(true)
    const cover = lock({ cover: true })
    expect(
      cover.startsWith(
        '<div class="iv-applock iv-applock--cover"><div class="iv-applock__main"><img',
      ),
    ).toBe(true)
    expect(cover.includes('<h2')).toBe(false)
  })

  it('a questionnaire writes its position, its hint, its error, and its foot’s buttons (D0 v23)', () => {
    const quiz = (props: Partial<Parameters<typeof kit.Questionnaire>[0]>, question?: object) =>
      renderToStaticMarkup(
        <kit.Questionnaire
          label="Test"
          part="Connaissances"
          position={{ n: 2, total: 12 }}
          onNext={() => undefined}
          {...props}
        >
          <kit.QuizQuestion legend="Le capital est-il garanti ?" {...question}>
            <kit.RadioCard name="q" label="Non" />
          </kit.QuizQuestion>
        </kit.Questionnaire>,
      )
    const one = quiz({ onPrevious: () => undefined })
    expect(one.startsWith('<section class="iv-quiz" aria-label="Test">')).toBe(true)
    expect(one.includes('<span class="iv-ring" style="--p:16.7" aria-hidden="true">')).toBe(true)
    expect(one.includes('<span class="iv-ring__n">2/12</span>')).toBe(true)
    expect(one.includes('<span class="iv-quiz__count">Question 2 sur 12</span>')).toBe(true)
    expect(
      one.includes(
        '<legend tabindex="-1"><span class="iv-sr">Question 2 sur 12. </span>Le capital est-il garanti ?</legend><p class="iv-quiz__hint">Choisissez une réponse pour passer à la question suivante.</p>',
      ),
    ).toBe(true)
    // D0 v30: on a single-answer question the choice advances, « Suivant » stays, secondary.
    expect(
      one.includes(
        '>Précédent</button><button type="button" class="iv-button iv-button--secondary">Suivant</button>',
      ),
    ).toBe(true)
    // The first question has no « Précédent »; the last says « Voir le résultat », primary, and
    // never advances by itself.
    expect(quiz({}).includes('Précédent')).toBe(false)
    const last = quiz({ next: 'result' })
    expect(
      last.includes(
        '<button type="button" class="iv-button iv-button--primary">Voir le résultat</button>',
      ),
    ).toBe(true)
    expect(last.includes('<p class="iv-quiz__hint">Une seule réponse.</p>')).toBe(true)
    // Several answers: the hint says so and « Suivant » is the primary button.
    const many = quiz({ multiple: true })
    expect(many.includes('<p class="iv-quiz__hint">Plusieurs réponses possibles.</p>')).toBe(true)
    expect(many.includes('class="iv-button iv-button--primary">Suivant</button>')).toBe(true)
    // Said on the question only, the foot reads it too.
    const asked = quiz({}, { multiple: true })
    expect(asked.includes('Plusieurs réponses possibles.')).toBe(true)
    expect(asked.includes('class="iv-button iv-button--primary">Suivant</button>')).toBe(true)
    const empty = quiz({}, { unanswered: true })
    const described = empty.match(/<fieldset class="iv-quiz__q" aria-describedby="([^"]+)">/)?.[1]
    expect(Boolean(described)).toBe(true)
    expect(
      empty.includes(
        `<p class="iv-field__error" id="${described}">Choisissez une réponse pour continuer.</p>`,
      ),
    ).toBe(true)
    expect(quiz({}).includes('aria-describedby')).toBe(false)
    const grouped = quiz({ grouped: true, position: { n: 6, to: 9, total: 12 } }, { number: 7 })
    expect(grouped.startsWith('<section class="iv-quiz iv-quiz--grouped"')).toBe(true)
    expect(grouped.includes('Questions 6 à 9 sur 12')).toBe(true)
    expect(grouped.includes('<legend tabindex="-1"><span class="iv-quiz__n">7.</span>')).toBe(true)
    expect(grouped.includes('iv-quiz__hint')).toBe(false)
    expect(grouped.includes('</legend><div><label class="iv-radiocard">')).toBe(true)
    expect(quiz({ fill: true }).startsWith('<section class="iv-quiz iv-quiz--fill"')).toBe(true)
    const review = renderToStaticMarkup(
      <kit.QuizReview
        title="À revoir"
        items={[{ question: 'Q', answer: 'Je ne sais pas', explanation: 'E' }]}
        onRetry={() => undefined}
      />,
    )
    expect(
      review.includes('<li><b>Q</b><span>Votre réponse : « Je ne sais pas ».</span><p>E</p></li>'),
    ).toBe(true)
    expect(review.includes('>Reprendre le test</button>')).toBe(true)
  })

  it('the viewer’s toolbar is named, the first page has no previous, and loading or failure keep « Télécharger » (D0 v23)', () => {
    const viewer = (props: Partial<Omit<Parameters<typeof kit.DocumentViewer>[0], 'read'>>) =>
      spaced(
        renderToStaticMarkup(
          <kit.DocumentViewer
            title="DIC"
            meta="PDF · 3 pages"
            pages={3}
            onDownload={() => undefined}
            {...props}
          />,
        ),
      )
    const ready = viewer({})
    expect(ready.includes('role="toolbar" aria-label="Outils du document"')).toBe(true)
    expect(ready.includes('aria-label="Page précédente" aria-disabled="true"')).toBe(true)
    expect(ready.includes('aria-label="Page suivante"><span')).toBe(true)
    expect(ready.includes('<span class="iv-docviewer__page">Page 1 sur 3</span>')).toBe(true)
    expect(
      ready.includes('<span class="iv-docviewer__page iv-docviewer__phone">1 / 3</span>'),
    ).toBe(true)
    expect(ready.includes('<span class="iv-docviewer__zoom">100 %</span>')).toBe(true)
    expect(
      ready.includes(
        '<section class="iv-docviewer__stage" tabindex="0" aria-label="Pages du document"',
      ),
    ).toBe(true)
    expect((ready.match(/role="img" aria-label="Page \d du document"/g) ?? []).length).toBe(3)
    expect(ready.includes('Fermer le document')).toBe(false)
    expect(viewer({ onClose: () => undefined }).includes('aria-label="Fermer le document"')).toBe(
      true,
    )
    const loading = viewer({ state: 'loading' })
    expect(
      loading.includes(
        '<div class="iv-docviewer__state" role="status"><span class="iv-spinner" aria-hidden="true"></span><span>Chargement du document…</span></div>',
      ),
    ).toBe(true)
    expect(loading.includes('iv-docviewer__sheet')).toBe(false)
    // D0 v115: nothing drawn, « Page – », no phone count, no full screen; the stage is busy.
    expect(loading.includes('<span class="iv-docviewer__page">Page –</span>')).toBe(true)
    expect(loading.includes('iv-docviewer__phone')).toBe(false)
    expect(loading.includes('iv-docviewer__fullbtn')).toBe(false)
    expect(loading.includes('aria-busy="true"')).toBe(true)
    const failed = viewer({ state: 'failed', onRetry: () => undefined })
    expect(
      failed.includes('<div class="iv-docviewer__state iv-docviewer__fail" role="alert">'),
    ).toBe(true)
    // « Réessayer » first and primary, « Télécharger » second (D0 v115).
    expect(
      /<div class="iv-docviewer__acts"><button[^>]*iv-button--primary[^>]*>.*?Réessayer<\/button><button[^>]*iv-button--secondary[^>]*>.*?Télécharger<\/button><\/div>/.test(
        failed,
      ),
    ).toBe(true)
    // A new try: the message stays, « Nouvel essai… » busy in place of « Réessayer ».
    const retrying = viewer({ state: 'loading', failures: 1, onRetry: () => undefined })
    expect(retrying.includes('Le document ne s’affiche pas')).toBe(true)
    expect(
      /<button[^>]*iv-button--primary iv-button--sm iv-docviewer__busy[^>]*aria-disabled="true"[^>]*><span class="iv-spinner iv-spinner--sm" aria-hidden="true"><\/span>Nouvel essai…<\/button>/.test(
        retrying,
      ),
    ).toBe(true)
    expect(retrying.includes('Chargement du document…')).toBe(false)
    // The second failure: its own words, « Télécharger » first and primary.
    const again = viewer({ state: 'failed', failures: 2, onRetry: () => undefined })
    expect(again.includes('<b>Le document ne s’affiche toujours pas</b>')).toBe(true)
    expect(again.includes('Téléchargez-le pour le lire, ou réessayez plus tard.')).toBe(true)
    expect(
      /<div class="iv-docviewer__acts"><button[^>]*iv-button--primary[^>]*>.*?Télécharger<\/button><button[^>]*iv-button--secondary[^>]*>.*?Réessayer<\/button><\/div>/.test(
        again,
      ),
    ).toBe(true)
    // A page still to draw: hidden, its spinner and « Page 3 sur 12 ».
    expect(renderToStaticMarkup(<kit.ViewerPage n={3} pending={12} />)).toBe(
      '<div class="iv-docviewer__sheet iv-docviewer__sheet--pending" aria-hidden="true"><span class="iv-docviewer__pending"><span class="iv-spinner iv-spinner--sm"></span>Page 3 sur 12</span></div>',
    )
    const opened = renderToStaticMarkup(
      <kit.DocumentOpened date="26/11/2026" time="10:41" version="01/07/2026" />,
    )
    expect(
      opened.includes(
        '<b>Document ouvert le 26/11/2026 à 10:41.</b> La version du 01/07/2026 est enregistrée dans votre dossier.',
      ),
    ).toBe(true)
  })

  it('the help marks the topic its link answers, and asks the assistant only when it can (D0 v23)', () => {
    const help = (onAssistant?: () => void) =>
      renderToStaticMarkup(
        <kit.HelpPanel
          title="Aide"
          target="t2"
          onClose={() => undefined}
          onAssistant={onAssistant}
          topics={[
            { id: 't1', title: 'Un', children: <p>{'a'}</p> },
            { id: 't2', title: 'Deux', children: <p>{'b'}</p> },
          ]}
        />,
      )
    const panel = help(() => undefined)
    const title = panel.match(/<aside class="iv-help" aria-labelledby="([^"]+)">/)?.[1]
    expect(panel.includes(`<h3 class="iv-help__title" id="${title}" tabindex="-1">Aide</h3>`)).toBe(
      true,
    )
    expect(panel.includes('aria-label="Fermer l’aide"')).toBe(true)
    expect(panel.includes('<section id="t1"><h4 tabindex="-1">Un</h4>')).toBe(true)
    expect(panel.includes('<section id="t2" class="is-target"><h4 tabindex="-1">Deux</h4>')).toBe(
      true,
    )
    expect(panel.includes('<span>Vous ne trouvez pas ?</span>')).toBe(true)
    expect(help().includes('iv-help__foot')).toBe(false)
    // Where the help sends to no assistant, its foot may say what it is (D1 INV-44).
    const noted = renderToStaticMarkup(
      <kit.HelpPanel
        title="Aide"
        onClose={() => undefined}
        note="Cette aide vous informe."
        topics={[{ id: 't1', title: 'Un', children: <p>{'a'}</p> }]}
      />,
    )
    expect(
      noted.includes('<div class="iv-help__foot"><span>Cette aide vous informe.</span></div>'),
    ).toBe(true)
    const link = renderToStaticMarkup(
      <kit.HelpLink open={false} controls="t2" onClick={() => undefined}>
        {'Où trouver ce numéro ?'}
      </kit.HelpLink>,
    )
    expect(
      link.includes(
        'class="iv-button iv-button--tertiary iv-button--sm" aria-expanded="false" aria-controls="t2"',
      ),
    ).toBe(true)
  })

  it('a read notification is flat; an unread one says so to screen readers (D0 v26)', () => {
    const notif = (read?: boolean) =>
      renderToStaticMarkup(
        <kit.Notification href="#n" when="Hier" read={read}>
          {'Un document vous attend.'}
        </kit.Notification>,
      )
    expect(notif().includes('<a class="iv-notif" href="#n">')).toBe(true)
    expect(
      notif().includes(
        '<span class="iv-notif__text"><span class="iv-sr">Non lue. </span>Un document',
      ),
    ).toBe(true)
    expect(notif(true).includes('<a class="iv-notif iv-notif--read" href="#n">')).toBe(true)
    expect(notif(true).includes('iv-sr')).toBe(false)
    const summary = renderToStaticMarkup(<kit.SummaryCard id="s" label="L" value="1" small />)
    expect(summary.includes('class="iv-summary iv-summary--sm"')).toBe(true)
    // D0 v30: the 8 px radius by default, the brand shape on request.
    const brand = renderToStaticMarkup(<kit.SummaryCard id="s" label="L" value="1" brand />)
    expect(brand.includes('class="iv-summary iv-summary--brand"')).toBe(true)
  })

  it('draws four values on the card’s own grid, with their shared date under it (D0 v106)', () => {
    const values = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ label: `L${i}`, value: `${i} €` }))
    const four = renderToStaticMarkup(
      <kit.SummaryCard id="s" label="L" values={values(4)} meta="au 30/09/2026" />,
    )
    expect(four.includes('class="iv-summary iv-summary--four"')).toBe(true)
    expect(four.includes('</dl><div class="iv-summary__meta">au 30/09/2026</div></section>')).toBe(
      true,
    )
    const three = renderToStaticMarkup(<kit.SummaryCard id="s" label="L" values={values(3)} />)
    expect(three.includes('class="iv-summary"')).toBe(true)
    expect(three.includes('iv-summary__meta')).toBe(false)
  })

  it('a link alone on its line is marked for its 44 px target', () => {
    const link = (alone?: boolean) =>
      renderToStaticMarkup(
        <kit.Link href="#a" alone={alone}>
          {'Voir tout'}
        </kit.Link>,
      )
    expect(link(true).includes('class="iv-link iv-link--alone"')).toBe(true)
    expect(link().includes('iv-link--alone')).toBe(false)
  })

  it('the kit leaves the phone targets to the sheet (D0 v19)', () => {
    // The kit's own hit area on every link would cover the next line's link inside a sentence.
    // Any selector that names a link and a pseudo-element, whatever stands between them.
    const { rules } = cssRules()
    const selectors = rules.flatMap((rule) => rule.selectors)
    expect(selectors.some((s) => /\.iv-link(?!\w)/.test(s) && /::?(before|after)/.test(s))).toBe(
      false,
    )
    expect(
      selectors.some(
        (s) =>
          (/\.iv-source(?!\w)/.test(s) && /::?after/.test(s)) ||
          /\.iv-datatable--stack td a/.test(s),
      ),
    ).toBe(false)
    expect(selectors.some((s) => s.includes('iv-docrow--link'))).toBe(false)
    // A row with a title link is its link area's frame without `:has()` too: the sheet's rule
    // since D0 v23, which no kit rule undoes.
    expect(cssRules(cascade).last('.iv-docrow', 'position')).toBe('relative')
    // The demonstration banner scrolls away and a modal covers it (the owner, 27/11/2026; the
    // sheet since D0 v46): no rule pins it, under a modal or anywhere else.
    const pinned = cssRules(cascade).rules.filter(
      (rule) =>
        rule.selectors.some((s) => s.includes('iv-demobanner')) &&
        /position\s*:\s*(-webkit-)?(sticky|fixed)/.test(rule.body),
    )
    expect(pinned.map((rule) => rule.selectors.join(','))).toEqual([])
    // Nor does any sheet push the modals under it: no stylesheet gives `--iv-modal-top` a length.
    const pushed = cssRules([...cascade, 'gallery/gallery.css']).rules.flatMap((rule) =>
      [...rule.body.matchAll(/--iv-modal-top\s*:\s*([^;]+)/g)]
        .map((m) => (m[1] ?? '').trim())
        .filter((value) => value !== '0px' && value !== '0')
        .map((value) => `${rule.selectors.join(',')}: ${value}`),
    )
    expect(pushed).toEqual([])
  })

  it('the kit completes D0 v46 where its preview sets a style inline, or its cascade slips', () => {
    const { last } = cssRules(cascade)
    // The firm's totals under the head of « Prochaines échéances » take a line of their own.
    expect(last('.iv-nextevents__head > .iv-events__totals', 'flex-basis')).toBe('100%')
    // « Trop récent » in a cell of the complete view, on the cell's line.
    expect(last('.iv-perf__table .iv-perf__sub', 'margin')).toBe('0')
    // « Trop récent pour être calculé » stays at 15 px under the sheet's narrow rule.
    expect(last('.iv-perf__value.iv-perf__value--na', 'font-size')).toBe('0.9375rem')
  })

  it('niceTicks gives round steps inside the range', () => {
    expect(kit.niceTicks(100, 128)).toEqual([100, 110, 120])
    expect(kit.niceTicks(0, 1)).toEqual([0, 0.5, 1])
    expect(kit.niceTicks(0, 6)).toEqual([0, 2, 4, 6])
  })

  it('contrastRatio and the formats follow the design system', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 5)
    expect(contrastRatio('#23282f', '#ffffff') >= 4.5).toBe(true)
    expect(formatAmount(50_000, { locale: 'fr', decimals: 0 })).toBe('50 000 €')
    expect(formatAmount(50_000, { locale: 'en', decimals: 0 })).toBe('€50,000')
    expect(formatPercent(-4.2, { locale: 'fr', signed: true })).toBe('−4,2 %')
  })
})

describe('the parts D0 v23 to v25 added to earlier components', () => {
  const html = (node: ReactNode) => renderToStaticMarkup(node)

  it('a banner holds its actions in its body, after the text', () => {
    const banner = html(
      <kit.StatusBanner tone="info" title="T" actions={<button type="button">{'A'}</button>}>
        {'x'}
      </kit.StatusBanner>,
    )
    expect(
      banner.includes(
        '<b>T</b>x<div class="iv-banner__actions"><button type="button">A</button></div></div>',
      ),
    ).toBe(true)
  })

  it('a modal is drawn by the client in its layer: the server draws only an empty anchor (D0 v29)', () => {
    const dialog = html(
      <kit.Dialog
        open
        wide
        onClose={() => undefined}
        title="Ajouter"
        actions={<button type="button">{'OK'}</button>}
      >
        {'corps'}
      </kit.Dialog>,
    )
    expect(dialog).toBe('<span hidden=""></span>')
  })

  it('a radio card can carry a meta line, and be a checkbox for several answers', () => {
    const card = html(<kit.RadioCard name="n" label="L" meta="M" multiple />)
    expect(card.startsWith('<label class="iv-radiocard"><input type="checkbox" name="n"/>')).toBe(
      true,
    )
    expect(card.includes('<span class="iv-radiocard__meta">M</span>')).toBe(true)
    expect(html(<kit.RadioCard name="n" label="L" />).includes('type="radio"')).toBe(true)
  })

  it('a person card names its roles’ list and its actions after the person; a pending role says why', () => {
    const card = html(
      <kit.PersonCard
        name="Hugues Montclar"
        fn="Président"
        roles={[{ kind: 'legal_rep' }, { kind: 'ubo', pending: 'pouvoirs en cours de contrôle' }]}
        facts={[]}
        need={{ text: 'Il manque la pièce d’identité.' }}
        onActions={() => undefined}
      />,
    )
    expect(card.includes('aria-label="Actions pour Hugues Montclar"')).toBe(true)
    // What is missing has its fixed button, « Fournir ».
    expect(card.includes('iv-button--sm">Fournir</button></div>')).toBe(true)
    expect(card.includes('<ul class="iv-roletags" aria-label="Rôles dans l’entité">')).toBe(true)
    expect(
      card.includes(
        '<li class="iv-roletag iv-roletag--pending"><span class="iv-i" style="--i:var(--iv-icon-graph)" aria-hidden="true"></span><span>Bénéficiaire effectif · pouvoirs en cours de contrôle</span></li>',
      ),
    ).toBe(true)
    expect(card.includes('<li class="iv-roletag"><span')).toBe(true)
  })

  it('a requirement given to a person names them after its state, then its text', () => {
    const item = html(
      <kit.RequirementItem title="KBIS" meta="PDF" assignee="Hugues Montclar" state="todo" />,
    )
    expect(
      item.includes(
        '<span class="iv-req__meta"><span class="iv-badge iv-badge--warning">À fournir</span><span><span class="iv-req__who"><span class="iv-avatar iv-avatar--sm" aria-hidden="true">HM</span>Hugues Montclar</span> · PDF</span></span>',
      ),
    ).toBe(true)
    expect(
      html(<kit.RequirementItem title="KBIS" meta="PDF" state="todo" />).includes('iv-req__who'),
    ).toBe(false)
  })

  it('the state opens the line under the title; the side holds the button alone, or nothing (D0 v56)', () => {
    const refused = html(
      <kit.RequirementItem
        title="Justificatif"
        meta="Demandé à vous"
        state="refused"
        action={<button type="button">{'Remplacer'}</button>}
      />,
    )
    expect(
      refused.includes(
        '<span class="iv-req__meta"><span class="iv-badge iv-badge--error">Refusé</span><span>Demandé à vous</span></span></div><div class="iv-req__side"><button type="button">Remplacer</button></div>',
      ),
    ).toBe(true)
    // No « · » after the Badge, and no empty side without a button.
    const accepted = html(<kit.RequirementItem title="Pièce" meta="Reçue" state="accepted" />)
    expect(/iv-req__side|Accepté<\/span> ·/.test(accepted)).toBe(false)
  })

  it('a line carries its anchor, and opens under it across its width, after the reason (D1 (suite) v29)', () => {
    const line = html(
      <kit.RequirementItem
        id="piece-r-1"
        title="Comptes"
        meta="Avant le 18/12/2026"
        state="refused"
        reason={{ title: 'Incomplet.', text: 'Les annexes manquent.' }}
        below={<div className="iv-drop">{'zone'}</div>}
      />,
    )
    expect(line.startsWith('<li id="piece-r-1"><div class="iv-req">')).toBe(true)
    expect(
      line.includes(
        'Les annexes manquent.</span></p><div class="iv-req__below"><div class="iv-drop">zone</div></div></div></li>',
      ),
    ).toBe(true)
    // Nothing open: no empty slot.
    expect(
      html(<kit.RequirementItem title="P" meta="m" state="todo" />).includes('iv-req__below'),
    ).toBe(false)
    const css = readFileSync(join(__dirname, '../styles/kit.css'), 'utf8')
    expect(/\.iv-req__below \{\s*grid-column: 1 \/ -1;/.test(css)).toBe(true)
  })

  it('in a ConfirmPage, a card to confirm carries « Confirmer » then « Modifier » (D0 v34)', () => {
    const page = (card: ReactNode) =>
      html(
        <kit.ConfirmPage summary={{ title: 'T', text: 'x' }} onConfirm={() => undefined}>
          {card}
        </kit.ConfirmPage>,
      )
    const foot = (text: string) => text.slice(text.indexOf('<div class="iv-box__foot">'))
    const toConfirm = page(
      <kit.ConfirmCard
        id="a"
        title="A"
        status={{ tone: 'warning', label: 'À confirmer' }}
        items={[]}
        onConfirm={() => undefined}
        onEdit={() => undefined}
      />,
    )
    expect(
      foot(toConfirm).startsWith(
        '<div class="iv-box__foot"><button type="button" class="iv-button iv-button--secondary iv-button--sm"><span class="iv-i iv-i--sm" style="--i:var(--iv-icon-check)" aria-hidden="true"></span>Confirmer</button><button type="button" class="iv-button iv-button--tertiary iv-button--sm">Modifier</button></div>',
      ),
    ).toBe(true)
    const toComplete = page(
      <kit.ConfirmCard
        id="b"
        title="B"
        status={{ tone: 'info', label: 'À compléter' }}
        items={[]}
        onConfirm={() => undefined}
        onEdit={() => undefined}
      />,
    )
    expect(
      foot(toComplete).startsWith(
        '<div class="iv-box__foot"><button type="button" class="iv-button iv-button--secondary iv-button--sm">Compléter</button></div>',
      ),
    ).toBe(true)
    const confirmed = page(
      <kit.ConfirmCard
        id="c"
        title="C"
        status={{ tone: 'success', label: 'À jour' }}
        items={[{ label: 'Nom', value: 'X', from: { icon: 'edit', text: 'Saisi par vous' } }]}
        confirmedNow
        onEdit={() => undefined}
      />,
    )
    expect(
      foot(confirmed).startsWith(
        '<div class="iv-box__foot"><p class="iv-confirm__done" role="status" style="flex:1"><span class="iv-i" style="--i:var(--iv-icon-check-circle)" aria-hidden="true"></span>Confirmé par vous à l’instant</p><button type="button" class="iv-button iv-button--tertiary iv-button--sm">Modifier</button></div>',
      ),
    ).toBe(true)
    expect(confirmed.includes('iv-mark')).toBe(false)
    // Alone and confirmed earlier: « Confirmé par vous le … », no role, « Modifier » tertiary
    // after it (D0's preview, state « Confirmée »).
    const done = html(
      <kit.ConfirmCard
        id="e"
        title="E"
        status={{ tone: 'success', label: 'À jour' }}
        items={[]}
        confirmedOn="25/11/2026"
        onEdit={() => undefined}
      />,
    )
    expect(
      foot(done).startsWith(
        '<div class="iv-box__foot"><p class="iv-confirm__done" style="flex:1"><span class="iv-i" style="--i:var(--iv-icon-check-circle)" aria-hidden="true"></span>Confirmé par vous le 25/11/2026</p><button type="button" class="iv-button iv-button--tertiary">Modifier</button></div>',
      ),
    ).toBe(true)
    // Alone in its screen, the card keeps « Tout est exact », primary, and « Modifier » beside it.
    const alone = html(
      <kit.ConfirmCard
        id="d"
        title="D"
        status={{ tone: 'warning', label: 'À confirmer' }}
        items={[]}
        onConfirm={() => undefined}
        onEdit={() => undefined}
      />,
    )
    expect(
      foot(alone).startsWith(
        '<div class="iv-box__foot"><button type="button" class="iv-button iv-button--primary"><span class="iv-i iv-i--sm" style="--i:var(--iv-icon-check)" aria-hidden="true"></span>Tout est exact</button><button type="button" class="iv-button iv-button--secondary">Modifier</button></div>',
      ),
    ).toBe(true)
  })

  it('a PaymentCard offers « Télécharger le RIB » between its rows and its state (D0 v34)', () => {
    const card = (rib: boolean) =>
      html(
        <kit.PaymentCard
          id="p"
          title="Virement"
          status={{ tone: 'warning', label: 'Attendu' }}
          amount="20 000,00 €"
          rows={[{ label: 'IBAN (fictif)', value: 'FR76 DEMO' }]}
          state={<p className="state">{'Attendu'}</p>}
          onDownloadRib={rib ? () => undefined : undefined}
        />,
      )
    expect(
      card(true).includes(
        '</p><div class="iv-pay__actions"><button type="button" class="iv-button iv-button--secondary iv-button--sm"><span class="iv-i iv-i--sm" style="--i:var(--iv-icon-download)" aria-hidden="true"></span>Télécharger le RIB</button></div><p class="state">',
      ),
    ).toBe(true)
    expect(card(false).includes('iv-pay__actions')).toBe(false)
  })

  it('a PaymentCard keeps an impossible switch, inactive, with its reason (D1 suite v10)', () => {
    const card = (off: boolean) =>
      html(
        <kit.PaymentCard
          id="p"
          title="Virement"
          status={{ tone: 'warning', label: 'Attendu' }}
          amount="20 000,00 €"
          rows={[]}
          switchTo="direct_debit"
          onSwitch={off ? undefined : () => undefined}
          switchOff={off ? 'Compte en vérification.' : undefined}
        />,
      )
    const off = card(true)
    expect(off.includes('aria-disabled="true" aria-describedby="p-switch-why"')).toBe(true)
    expect(off.includes('id="p-switch-why">Compte en vérification.</p>')).toBe(true)
    expect(card(false).includes('aria-disabled')).toBe(false)
    expect(card(false).includes('p-switch-why')).toBe(false)
  })

  it('a PaymentCard’s own actions follow the RIB in the same row (D1 v236 `EcheanceAppel`)', () => {
    const card = (rib: boolean) =>
      html(
        <kit.PaymentCard
          id="p"
          title="Virement"
          status={{ tone: 'warning', label: 'Attendu' }}
          amount="20 000,00 €"
          onDownloadRib={rib ? () => undefined : undefined}
          actions={<a href="#agenda">{'Ajouter à mon agenda'}</a>}
        />,
      )
    expect(
      card(true).includes(
        'Télécharger le RIB</button><a href="#agenda">Ajouter à mon agenda</a></div>',
      ),
    ).toBe(true)
    expect(
      card(false).includes(
        '<div class="iv-pay__actions"><a href="#agenda">Ajouter à mon agenda</a></div>',
      ),
    ).toBe(true)
  })

  it('a PaymentCard with neither actions nor a RIB draws no actions row', () => {
    const card = html(
      <kit.PaymentCard
        id="p"
        title="Virement"
        status={{ tone: 'warning', label: 'Attendu' }}
        amount="20 000,00 €"
      />,
    )
    expect(card.includes('iv-pay__actions')).toBe(false)
  })

  it('the back link of a page head leads with its chevron, mirrored right to left (D0 v34)', () => {
    expect(
      html(
        <kit.Link href="#s" back>
          {'Souscriptions'}
        </kit.Link>,
      ),
    ).toBe(
      '<a class="iv-link iv-link--back" href="#s"><span class="iv-i iv-i--dir" style="--i:var(--iv-icon-chevron-left)" aria-hidden="true"></span>Souscriptions</a>',
    )
  })

  it('a lone card with nothing to confirm has a small secondary « Modifier », or « Compléter » when it is to complete', () => {
    const card = (tone: 'info' | 'success') =>
      html(
        <kit.ConfirmCard
          id="c"
          title="C"
          status={{ tone, label: 'État' }}
          items={[]}
          onEdit={() => undefined}
        />,
      )
    expect(
      card('info').includes(
        '<button type="button" class="iv-button iv-button--secondary iv-button--sm">Compléter</button>',
      ),
    ).toBe(true)
    expect(
      card('success').includes(
        '<button type="button" class="iv-button iv-button--secondary iv-button--sm">Modifier</button>',
      ),
    ).toBe(true)
  })
})

describe('the kit’s fixes to the copied sheet in a dialog and on a button link', () => {
  const { last } = cssRules(cascade)
  it('keeps a field’s error in its tone and margin inside a dialog, over `.iv-dialog p`', () => {
    expect(last('.iv-dialog p', 'color')).toBe('var(--text-muted)')
    expect(last('.iv-dialog .iv-field__error', 'color')).toBe('var(--status-error)')
    expect(last('.iv-dialog .iv-field__error', 'margin')).toBe('0')
    expect(last('.iv-dialog .iv-field__help', 'margin')).toBe('0')
  })
  it('keeps the footnote size on a button link, over `button.iv-link`’s inherited font', () => {
    expect(last('button.iv-link', 'font')).toBe('inherit')
    expect(last('button.iv-link.iv-t-footnote', 'font-size')).toBe('0.8125rem')
  })
})

describe('StatusBanner’s own icon (kit addition, D1 v176 `SuiviASigner`)', () => {
  it('draws the icon it is given, else its tone’s', async () => {
    const kit = await import('./index')
    const signed = renderToStaticMarkup(
      <kit.StatusBanner tone="warning" title="T" icon="signature">
        {'x'}
      </kit.StatusBanner>,
    )
    const plain = renderToStaticMarkup(
      <kit.StatusBanner tone="warning" title="T">
        {'x'}
      </kit.StatusBanner>,
    )
    expect(signed.includes('--iv-icon-signature')).toBe(true)
    expect(plain.includes('--iv-icon-signature')).toBe(false)
  })
})
