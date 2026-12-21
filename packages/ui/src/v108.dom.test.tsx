// D0 v108 in a DOM (happy-dom), read against `ViewContainer-epinglage` and `ViewContainer-export`
// (#492): the pin while core answers, its refusal at the maximum, its failures, the export while
// the PDF is prepared and its failure; and the pinned view on a home (D1 v241, D2 v159).
import { type AnchorHTMLAttributes, act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ViewContainer, type ViewNotice } from './business/assistant'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
})
function mount(node: ReactNode) {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(node))
}
const q = <T extends Element = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector) as T
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
const text = (el: Element | null) => (el?.textContent ?? '').replace(/[  ]/g, ' ')
/** The foot's controls and messages, in their order. */
const foot = () =>
  [...q('.iv-view__foot').children].map((el) => `${el.className}: ${text(el)}`.trim())

/** A router's link, standing for Next's. */
function Link(props: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a data-router="" {...props} />
}

const view = (props: Partial<Parameters<typeof ViewContainer>[0]> = {}) => (
  <ViewContainer
    title="Vos principales expositions"
    meta="Chiffres au 30/09/2026."
    onPin={vi.fn()}
    onExport={vi.fn()}
    locale="fr"
    {...props}
  />
)

describe('ViewContainer, D0 v108', () => {
  it('keeps « Épingler à l’accueil » busy while core answers, and runs nothing on a click', () => {
    const onPin = vi.fn()
    mount(view({ onPin, pinning: true }))
    const pin = all('.iv-view__foot button')[0] as HTMLButtonElement
    expect(text(pin)).toBe('Épingler à l’accueil')
    expect(pin.getAttribute('aria-busy')).toBe('true')
    act(() => pin.click())
    expect(onPin).not.toHaveBeenCalled()
  })

  it('says the home holds its maximum, with core’s number and the link to its views; the button stays', () => {
    const onPin = vi.fn()
    mount(view({ onPin, notice: 'max_pins', max: 12, manage: { href: '/#vues', as: Link } }))
    const banner = q('.iv-view__foot .iv-banner.iv-banner--warning.iv-view__msg')
    expect(banner.getAttribute('role')).toBe('status')
    expect(banner.querySelector('.iv-i')?.getAttribute('style')?.includes('--iv-icon-info')).toBe(
      true,
    )
    expect(text(banner.querySelector('b'))).toBe(
      'Votre accueil compte déjà 12 vues épinglées, le maximum.',
    )
    expect(text(banner)).toContain('Cette vue reste ici, dans l’historique de l’assistante.')
    const link = banner.querySelector<HTMLAnchorElement>('.iv-view__msgact a.iv-link')
    expect(link?.getAttribute('href')).toBe('/#vues')
    expect(link?.hasAttribute('data-router')).toBe(true)
    expect(text(link)).toBe('Gérer les vues de l’accueil')
    const pin = all('.iv-view__foot button')[0] as HTMLButtonElement
    act(() => pin.click())
    expect(onPin).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['pin_failed', '--iv-icon-warning', 'La vue n’a pas pu être épinglée.', true],
    ['pin_refused', '--iv-icon-block', 'Cette vue ne peut plus être épinglée.', false],
  ] as const)('%s: an error banner, %s; the pin button stays: %s', (notice, icon, title, stays) => {
    mount(view({ notice }))
    const banner = q('.iv-view__foot .iv-banner.iv-banner--error.iv-view__msg')
    expect(banner.getAttribute('role')).toBe('alert')
    expect(banner.querySelector('.iv-i')?.getAttribute('style')?.includes(icon)).toBe(true)
    expect(text(banner.querySelector('b'))).toBe(title)
    expect(all('.iv-view__foot button').map(text)).toEqual(
      stays ? ['Épingler à l’accueil', 'Exporter en PDF'] : ['Exporter en PDF'],
    )
  })

  it('keeps « Épinglée à l’accueil » and « Retirer » when the unpin failed', () => {
    mount(view({ pinned: true, onUnpin: vi.fn(), notice: 'unpin_failed' }))
    expect(foot()).toEqual([
      'iv-view__meta: Chiffres au 30/09/2026.',
      'iv-banner iv-banner--error iv-view__msg: La vue n’a pas pu être retirée de l’accueil.Elle y est toujours. Vérifiez votre connexion, puis réessayez.',
      'iv-view__pinned: Épinglée à l’accueil',
      'iv-button iv-button--tertiary iv-button--sm: Retirer',
      'iv-button iv-button--secondary iv-button--sm: Exporter en PDF',
    ])
  })

  it('keeps the export button’s place and words while the PDF is prepared, with its wait line', () => {
    const onExport = vi.fn()
    mount(view({ onExport, exporting: true }))
    const busy = q<HTMLButtonElement>('.iv-view__foot .iv-view__busy')
    expect(text(busy)).toBe('Préparation du PDF…')
    expect(busy.getAttribute('aria-disabled')).toBe('true')
    expect(busy.hasAttribute('aria-busy')).toBe(false)
    expect(Boolean(busy.querySelector('.iv-view__spin[aria-hidden="true"]'))).toBe(true)
    act(() => busy.click())
    expect(onExport).not.toHaveBeenCalled()
    const wait = q('.iv-view__foot p.iv-view__wait')
    expect(wait.getAttribute('role')).toBe('status')
    expect(text(wait)).toContain('en général en moins de 30 secondes.')
  })

  it('puts « Réessayer » in the export’s place when the PDF failed', () => {
    const onExport = vi.fn()
    mount(view({ onExport, notice: 'export_failed' }))
    expect(text(q('.iv-view__msg b'))).toBe('Le PDF n’a pas pu être préparé.')
    const buttons = all('.iv-view__foot button')
    expect(buttons.map(text)).toEqual(['Épingler à l’accueil', 'Réessayer'])
    expect(
      buttons[1]?.querySelector('.iv-i')?.getAttribute('style')?.includes('--iv-icon-refresh'),
    ).toBe(true)
    act(() => buttons[1]?.click())
    expect(onExport).toHaveBeenCalledTimes(1)
  })

  it('shows one message at a time, and none without a notice', () => {
    for (const notice of [undefined, 'pin_failed'] as (ViewNotice | undefined)[]) {
      mount(view({ notice }))
      expect(all('.iv-view__msg')).toHaveLength(notice ? 1 : 0)
    }
  })
})

describe('ViewContainer on a home (D1 v241, D2 v159)', () => {
  it('marks the view pinned in its head, then « Exporter en PDF » and « Retirer », secondary', () => {
    const onUnpin = vi.fn()
    mount(view({ onPin: undefined, pinned: true, pinnedHead: true, onUnpin }))
    expect(text(q('.iv-view__head .iv-view__pinned'))).toBe('Épinglée à l’accueil')
    expect(foot()).toEqual([
      'iv-view__meta: Chiffres au 30/09/2026.',
      'iv-button iv-button--secondary iv-button--sm: Exporter en PDF',
      'iv-button iv-button--secondary iv-button--sm: Retirer',
    ])
    act(() => all('.iv-view__foot button')[1]?.click())
    expect(onUnpin).toHaveBeenCalledTimes(1)
  })

  it('draws D1’s export tertiary, and a badge in the mark’s place', () => {
    mount(
      view({
        onPin: undefined,
        pinned: true,
        pinnedHead: true,
        onUnpin: vi.fn(),
        quietExport: true,
        badge: <span className="iv-badge iv-badge--plain">Plus disponible</span>,
      }),
    )
    expect(q('.iv-view__head .iv-view__pinned')).toBeNull()
    expect(text(q('.iv-view__head .iv-badge'))).toBe('Plus disponible')
    expect(q('.iv-view__foot button').className).toBe('iv-button iv-button--tertiary iv-button--sm')
  })
})
