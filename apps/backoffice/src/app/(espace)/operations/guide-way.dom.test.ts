// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { formatsOf } from '../../../lib/formats'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined }),
  usePathname: () => '/operations',
  useSearchParams: () => new URLSearchParams(),
}))

const { OpsTabs } = await import('./tabs')

/**
 * BO-80's payment as a guided journey walks it (J1 step 7, J3 step 6), the run's order `o1`: core's
 * `SETTLE` (`steps.ts`), ids filled; `steps.test.ts` reads these literals (core is not imported
 * here).
 */
const WAY = [
  'body:has(a[data-paid][href$="ordre=o1"]) .iv-apptab[href="/operations/centralisation"]',
  'a[href$="ordre=o1&simuler=virement"]',
  'a[data-awaits][href$="ordre=o1"]',
] as const

const w = { ...formatsOf('fr'), me: null } as never
/** A row's link: offered to the simulation, paid, or neither (not yet approved). */
const row = (id: string, mark: 'awaits' | 'paid' | null) =>
  `<tr><td><a href="/operations?ordre=${id}"${mark ? ` data-${mark}=""` : ''}>${id}</a></td></tr>`

/** An order's panel opened (D3 v214): its action while the order awaits its transfer. */
const panel = (id: string) =>
  `<div id="bo80-order"><div class="bo-actions"><a href="/operations?ordre=${id}&simuler=virement">Simuler un virement reçu</a></div></div>`

/**
 * The payments' tab as the page lays it out: its tabs, its head's simulation (any order), its
 * rows, and the panel of the order opened, if any.
 */
const show = (current: 'pai' | 'cen', rows: string, opened = '') => {
  document.body.innerHTML = `${renderToStaticMarkup(h(OpsTabs, { current, toCheck: 0, w }))}<main>${
    current === 'pai'
      ? `<div class="bo-head"><a href="/operations?simuler=virement">Simuler un virement reçu</a></div><table><tbody>${rows}</tbody></table>${opened}`
      : ''
  }</main>`
  const way = WAY.find((s) => document.querySelector(s) !== null)
  const at = way ? document.querySelector(way) : null
  return at?.getAttribute('href') ?? null
}

describe('the guide’s way through BO-80’s payment', () => {
  it('opens the order, simulates its transfer from its panel, then goes to « Centralisation »', () => {
    // The order first: never the head's simulation, whose dialog would make the visitor look
    // for the order in a list (the owner, 12 December 2026).
    expect(show('pai', row('o2', 'paid') + row('o1', 'awaits'))).toBe('/operations?ordre=o1')
    // Its panel open: its own simulation, the dialog opened with the order chosen.
    expect(show('pai', row('o2', 'paid') + row('o1', 'awaits'), panel('o1'))).toBe(
      '/operations?ordre=o1&simuler=virement',
    )
    // Another order's panel open: back to the run's order.
    expect(show('pai', row('o2', 'awaits') + row('o1', 'awaits'), panel('o2'))).toBe(
      '/operations?ordre=o1',
    )
    // Paid: never the simulation again, even while another order awaits one.
    expect(show('pai', row('o2', 'awaits') + row('o1', 'paid'))).toBe('/operations/centralisation')
    // Not yet approved (J3 before BO-21's check), or not shown (a filter): nothing of this way.
    expect(show('pai', row('o2', 'paid') + row('o1', null))).toBe(null)
    expect(show('pai', row('o2', 'paid'))).toBe(null)
    // On « Centralisation »: nothing of this way (BO-81's run, `RUN_GO`).
    expect(show('cen', '')).toBe(null)
  })

  it('is the page’s markup: the rows the simulation offers and the paid ones, marked', () => {
    const page = readFileSync(join(import.meta.dirname, 'page.tsx'), 'utf8')
    expect(page.includes("data-awaits={awaitsTransfer(r.s) ? '' : undefined}")).toBe(true)
    expect(page.includes("data-paid={paid(r.s) ? '' : undefined}")).toBe(true)
    // The dialog offers the same orders (`transfers`).
    expect(page.includes('const transfers = rows.filter((r) => awaitsTransfer(r.s))')).toBe(true)
    expect(page.includes('href={`${list}${join}ordre=${r.s.id}`}')).toBe(true)
    // The panel's action, for an order the simulation offers, and its dialog with it chosen.
    expect(page.includes('sims.buttons && awaitsTransfer(open.s)')).toBe(true)
    expect(page.includes('? `${list}${join}ordre=${open.s.id}&simuler=virement`')).toBe(true)
    expect(
      page.includes('const fromOrder = open && awaitsTransfer(open.s) ? open : undefined'),
    ).toBe(true)
    expect(page.includes("defaultValue={fromOrder?.s.id ?? ''}")).toBe(true)
  })
})
