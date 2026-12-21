// INV-23 in a DOM (happy-dom): the phone's list by year, a link only to an order still open, and
// the filters sent again as soon as a choice changes.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
const { operationRow } = await import('../lib/operations')
const { texts } = await import('../lib/text')
const { ExportFailed, FilterForm, OperationsEvents } = await import('./operations')

import type { OperationLine } from '../lib/core'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

function mount(node: React.ReactNode) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(node))
}

const x = texts('fr')
const line = (id: string, date: string, over: Partial<OperationLine> = {}): OperationLine => ({
  id,
  date,
  type: 'subscription',
  fund: { id: 'f-vce', name: '1vest Capital Europe 3' },
  positionId: 'pos-1',
  entity: null,
  subscriptionId: `sub-${id}`,
  requestId: null,
  status: null,
  unitsScaled: 50_000,
  heldScaled: null,
  unitDecimals: 3,
  navValue: null,
  amount: null,
  currency: 'EUR',
  cumulative: null,
  example: false,
  navKind: null,
  ...over,
})

describe('« Vos opérations » on a phone', () => {
  it('groups the lines by year, and links only an order still open to its tracking', () => {
    const rows = [
      line('a', '2026-11-24', { status: 'awaiting_signature', unitsScaled: null }),
      line('b', '2026-06-30'),
      line('c', '2025-11-14'),
    ].map((o) => operationRow(o, x))
    mount(<OperationsEvents rows={rows} labelledBy="h-ops" locale="fr" />)
    const heads = [...document.querySelectorAll('.iv-events__group h3')].map((h) => h.textContent)
    expect(heads).toEqual(['2026', '2025'])
    const links = [...document.querySelectorAll<HTMLAnchorElement>('.iv-event a')]
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/souscriptions/sub-a'])
    // The link names its fund and its date for a screen reader, the chevron is drawn once.
    expect(links[0]?.textContent).toBe('Souscription, 1vest Capital Europe 3, 24/11/2026')
    expect(document.querySelectorAll('.iv-event__go').length).toBe(1)
    const days = [...document.querySelectorAll('time')].map((t) => t.getAttribute('datetime'))
    expect(days).toEqual(['2026-11-24', '2026-06-30', '2025-11-14'])
  })
})

describe('the filters', () => {
  it('are sent again as soon as a choice changes', () => {
    mount(
      <FilterForm>
        <select name="annee" defaultValue="">
          <option value="">-</option>
          <option value="2025">2025</option>
        </select>
      </FilterForm>,
    )
    const form = document.querySelector('form') as HTMLFormElement
    const sent = vi.fn((event: Event) => event.preventDefault())
    form.addEventListener('submit', sent)
    const select = form.querySelector('select') as HTMLSelectElement
    select.value = '2025'
    act(() => select.dispatchEvent(new Event('change', { bubbles: true })))
    expect(sent).toHaveBeenCalledTimes(1)
    expect(form.method).toBe('get')
  })
})

describe('INV-23 the banner of a failed export (D1 v221 `OperationsExportEchec`)', () => {
  it('goes away, with its mark in the address, once an export is asked again', () => {
    history.replaceState(null, '', '/portefeuille/operations?fonds=f-vce&export=failed&format=pdf')
    mount(
      <>
        <ExportFailed>
          <p id="failed">L’export PDF n’a pas abouti</p>
        </ExportFailed>
        <a href="/portefeuille/operations?fonds=f-vce">Toutes</a>
        <a href="/portefeuille/operations/export?fonds=f-vce&format=pdf">Réessayer</a>
      </>,
    )
    const links = [...document.querySelectorAll('a')]
    const press = (link: Element | undefined) =>
      act(() => {
        link?.addEventListener('click', (event) => event.preventDefault(), { once: true })
        link?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      })
    // Another link of the page leaves it as it is.
    press(links[0])
    expect(document.getElementById('failed') !== null).toBe(true)
    expect(location.search).toBe('?fonds=f-vce&export=failed&format=pdf')
    press(links[1])
    expect(document.getElementById('failed')).toBe(null)
    expect(`${location.pathname}${location.search}`).toBe('/portefeuille/operations?fonds=f-vce')
  })
})
