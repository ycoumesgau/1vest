// @vitest-environment happy-dom
// The stored-document viewer (D2 v213 PAR-visionneuse, D3 BO-41-visionneuse): arrows only through
// a list of more than one, a file it cannot draw said with its download, « Pivoter » for an image
// only, the zoom from the keys, and Escape that closes.
import { act, type ComponentProps } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DocumentPanel } from './app/docpanel'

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

type Props = ComponentProps<typeof DocumentPanel>

function show(props: Partial<Props> = {}) {
  const host = document.createElement('div')
  document.body.append(host)
  const all: Props = {
    open: true,
    onClose: vi.fn(),
    docKey: 'a',
    title: 'Bulletin de souscription',
    kind: 'pages',
    state: 'ready',
    pages: 3,
    onDownload: vi.fn(),
    locale: 'fr',
    children: <div className="iv-docviewer__sheet" />,
    ...props,
  }
  root = createRoot(host)
  act(() => root?.render(<DocumentPanel {...all} />))
  return all
}

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
const button = (label: string) =>
  document.querySelector<HTMLButtonElement>(`[role="dialog"] button[aria-label="${label}"]`)
const press = (key: string) =>
  act(() => {
    dialog()?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
  })

describe('DocumentPanel', () => {
  it('goes through the list it was opened from, and shows no arrows for a list of one', () => {
    const onNext = vi.fn()
    show({ position: { n: 2, total: 3, onNext, onPrevious: vi.fn() } })
    expect(dialog()?.querySelector('.iv-docviewer__title b')?.textContent).toBe(
      'Bulletin de souscription',
    )
    expect(dialog()?.textContent).toContain('2 sur 3')
    act(() => button('Document suivant')?.click())
    expect(onNext).toHaveBeenCalledTimes(1)
    act(() => root?.unmount())
    show({ position: { n: 1, total: 1 } })
    expect(button('Document suivant') === null).toBe(true)
    expect(button('Document précédent') === null).toBe(true)
  })

  it('says a file it cannot draw, with « Télécharger le fichier », and no zoom', () => {
    const props = show({ kind: 'other', other: 'Un classeur se lit avec le tableur.' })
    expect(dialog()?.textContent).toContain('Ce fichier ne s’affiche pas dans l’espace')
    expect(dialog()?.textContent).toContain('Un classeur se lit avec le tableur.')
    expect(button('Agrandir') === null).toBe(true)
    const save = [...(dialog()?.querySelectorAll('button') ?? [])].find(
      (b) => b.textContent === 'Télécharger le fichier',
    )
    act(() => save?.click())
    expect(props.onDownload).toHaveBeenCalledTimes(1)
  })

  it('offers no « Télécharger » for a file it could not have, only « Réessayer »', () => {
    show({ state: 'failed', onDownload: undefined, onRetry: vi.fn() })
    const labels = [...(dialog()?.querySelectorAll('button') ?? [])].map((b) => b.textContent)
    expect(labels).toContain('Réessayer')
    expect(labels.some((l) => l?.includes('Télécharger'))).toBe(false)
  })

  it('turns an image, never a PDF', () => {
    show({ kind: 'image', children: <img alt="" /> })
    expect(button('Pivoter') !== null).toBe(true)
    act(() => root?.unmount())
    show()
    expect(button('Pivoter') === null).toBe(true)
  })

  it('zooms from the keys and closes on Escape', () => {
    const props = show()
    const zoom = () =>
      dialog()?.querySelector('.iv-docviewer__zoom')?.textContent?.replace(/\s/g, '')
    expect(zoom()).toBe('100%')
    press('+')
    expect(zoom()).toBe('125%')
    press('0')
    expect(zoom()).toBe('100%')
    press('Escape')
    expect(props.onClose).toHaveBeenCalled()
  })
})
