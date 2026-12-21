// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { CheckLine } from '../../../../lib/core'
import { formatsOf } from '../../../../lib/formats'

vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined }),
  usePathname: () => '/souscriptions/x',
  useSearchParams: () => new URLSearchParams(),
}))

const { CheckLines } = await import('./parts')
const { UrlRowPanel } = await import('../../_parts/overlay')

/**
 * BO-21's control as a guided journey walks it (J1, J3), in its order: a copy of `CHECK` in core's
 * `steps.ts`, which `steps.test.ts` holds equal to the same literal (core is not imported here).
 */
const WAY = [
  'form:has(input[name="action"][value="check"]) button[type="submit"]:not(:disabled)',
  'button[form="bo21-vu"]:not([data-seen])',
  '.iv-checkrow .bo-ack:not(.bo-ack--done) a.iv-button',
  '.iv-apptab[href*="onglet=controle"]:not([aria-current])',
  // J3 only, once checked: from the control, the way to BO-81.
  'body:has(#bo21-checks):not(:has(input[name="action"][value="check"])) a[href="/operations"]',
] as const

const look = (n: number, seen: boolean): CheckLine => ({
  n,
  code: 'pep',
  result: 'look',
  params: {},
  seen: seen ? { mine: true, byName: null, comment: null, at: '2026-12-09T10:00:00Z' } : null,
})

/**
 * The control tab as the page lays it out (`page.tsx`): the lines, the open line's panel with its
 * « Marquer comme vu » while the session may mark it, the foot's « Contrôler l'ordre », enabled
 * once nothing is left to look at.
 */
/**
 * The open line's panel as the page draws it (`UrlRowPanel`, a side panel that leaves the page
 * usable), its « Marquer comme vu » marked once the line is seen.
 */
const panel = (seen: boolean) =>
  renderToStaticMarkup(
    h(
      UrlRowPanel,
      {
        id: 'bo21-point',
        row: '1',
        close: '/souscriptions/x?onglet=controle',
        title: 'Point',
        of: 'list',
        form: 'bo21-vu',
        actions: h(
          'button',
          { type: 'submit', form: 'bo21-vu', 'data-seen': seen ? '' : undefined },
          'Vu',
        ),
        locale: 'fr',
      } as Parameters<typeof UrlRowPanel>[0],
      h('form', { id: 'bo21-vu' }),
    ),
  )

const TABS = (current: string) =>
  ['controle', 'ordre']
    .map(
      (t) =>
        `<a class="iv-apptab" href="/souscriptions/x?onglet=${t}"${t === current ? ' aria-current="page"' : ''}>${t}</a>`,
    )
    .join('')
const MENU = '<nav><a href="/operations">Opérations</a></nav>'

const show = (lines: CheckLine[], open: number | null) => {
  const ready = lines.every((l) => l.seen)
  document.body.innerHTML = `${MENU}${TABS('controle')}${renderToStaticMarkup(
    h(CheckLines, {
      id: 'bo21-checks',
      lines,
      w: { ...formatsOf('fr'), me: null } as never,
      base: '/souscriptions/x?onglet=controle',
      context: { channel: 'advised', shareClass: 'A' },
      ask: null,
      actions: {},
      open,
      panel: 'bo21-point',
    }),
  )}${open ? panel(lines.some((l) => l.n === open && l.seen)) : ''}
    <form><input type="hidden" name="action" value="check" />
      <button type="submit" ${ready ? '' : 'disabled'}>Contrôler</button></form>`
  const way = WAY.find((s) => document.querySelector(s) !== null)
  const at = way ? document.querySelector(way) : null
  return [way ?? null, at?.getAttribute('href') ?? at?.textContent ?? null]
}

describe('the guide’s way through BO-21’s control', () => {
  it('opens the line to look at, marks it seen, then checks the order', () => {
    expect(show([look(1, true), look(2, false)], null)).toEqual([
      WAY[2],
      '/souscriptions/x?onglet=controle&voir=2',
    ])
    expect(show([look(1, true), look(2, false)], 2)).toEqual([WAY[1], 'Vu'])
    // In a side panel that leaves the page usable: where the guide looks for a step's gesture.
    const vu = document.querySelector(WAY[1])
    expect(vu?.closest('[role="dialog"]')?.getAttribute('aria-modal')).toBe('false')
    // A line seen, its panel still open: not marked again; the order is checked.
    expect(show([look(1, true), look(2, true)], 2)).toEqual([WAY[0], 'Contrôler'])
    // Another line open, seen already, while one is left: that one is opened, never « Revoir ».
    expect(show([look(1, true), look(2, false)], 1)).toEqual([
      WAY[2],
      '/souscriptions/x?onglet=controle&voir=2',
    ])
  })

  it('leads to « Contrôle » from another tab, and to « Opérations » from the control only', () => {
    const first = () => WAY.find((s) => document.querySelector(s) !== null) ?? null
    // On « Ordre »: the control's tab.
    document.body.innerHTML = `${MENU}${TABS('ordre')}`
    expect(first()).toBe(WAY[3])
    // Not checked, « Contrôler l'ordre » held (a blocking line): never « Opérations ».
    show([look(1, true)], null)
    document.querySelector('form button')?.setAttribute('disabled', '')
    expect(first()).toBe(null)
    // Checked: the page draws no check form (`canCheck`), « Opérations ».
    document.querySelector('input[value="check"]')?.closest('form')?.remove()
    expect(first()).toBe(WAY[4])
    // On BO-81 the menu's link is never the way: its form is (`CENTRALISE`).
    document.body.innerHTML = `${MENU}<main><form><select name="part"></select></form></main>`
    expect(first()).toBe(null)
  })

  it('is the page’s markup: the check’s form, the panel’s button', () => {
    const page = readFileSync(join(import.meta.dirname, 'page.tsx'), 'utf8')
    expect(
      /name="action" value="check"[\s\S]{0,400}<SubmitOnce[^>]*disabled=\{!ready\}/.test(page),
    ).toBe(true)
    expect(page.includes('id="bo21-checks"')).toBe(true)
    // BO-81's run (`RUN_GO`, J1 and J3): its form, sent by `SubmitOnce`, a submit button.
    const run = readFileSync(
      join(import.meta.dirname, '../../operations/centralisation/page.tsx'),
      'utf8',
    )
    expect(/className="iv-run__go"[\s\S]{0,1200}<SubmitOnce/.test(run)).toBe(true)
    expect(/form="bo21-vu"[\s\S]{0,120}data-seen=\{line\.seen \? '' : undefined\}/.test(page)).toBe(
      true,
    )
    expect(page.includes('id="bo21-vu"')).toBe(true)
  })
})
