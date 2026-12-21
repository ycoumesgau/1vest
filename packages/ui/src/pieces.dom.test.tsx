// D3 v123 (BO-21 « Demandes »): a message's pieces. « Refuser » given as a link opens the screen's
// panel with the screen's link; a piece someone else decides says who, with no button; « Accepter »
// waits once pressed. The narrow panel's main action may be drawn red.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FormActions } from './app/formactions'
import { ThreadPieces } from './index'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

function mount(node: ReactNode) {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}

const Linked = ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
  <a href={href} data-linked="yes" {...rest}>
    {children}
  </a>
)

describe('a message’s pieces', () => {
  it('draws « Refuser » as the screen’s link when it is given as one', () => {
    const accept = vi.fn()
    mount(
      <ThreadPieces
        pieces={[
          {
            name: 'acte.pdf',
            href: '/piece/d1',
            review: { onAccept: accept, refuseHref: '/s?refuser-piece=i1' },
          },
        ]}
        linkAs={Linked}
        locale="fr"
      />,
    )
    const refuse = document.querySelector<HTMLAnchorElement>('.iv-piece__actions a')
    expect(refuse?.getAttribute('href')).toBe('/s?refuser-piece=i1')
    expect(refuse?.dataset.linked).toBe('yes')
    expect(refuse?.getAttribute('aria-label')).toBe('Refuser acte.pdf')
  })

  it('says who decides a piece the viewer cannot, with no button', () => {
    mount(
      <ThreadPieces
        pieces={[
          {
            name: 'domicile.pdf',
            href: '/piece/d2',
            wait: { label: 'À décider par la conformité', detail: 'Pièce du dossier.' },
          },
        ]}
        locale="fr"
      />,
    )
    const line = document.querySelector('.iv-piece__verdict--wait')
    expect(line?.textContent).toBe('À décider par la conformité Pièce du dossier.')
    expect(line?.querySelector<HTMLElement>('.iv-i')?.style.getPropertyValue('--i')).toBe(
      'var(--iv-icon-clock)',
    )
    expect(document.querySelectorAll('.iv-piece button, .iv-piece__actions').length).toBe(0)
  })

  it('accepts once: the button waits after the first press', () => {
    const accept = vi.fn()
    mount(
      <ThreadPieces
        pieces={[{ name: 'a.pdf', href: '/piece/d3', review: { onAccept: accept } }]}
        locale="fr"
      />,
    )
    const button = document.querySelector<HTMLButtonElement>('.iv-piece__actions button')
    act(() => button?.click())
    act(() => button?.click())
    expect(accept).toHaveBeenCalledTimes(1)
    expect(button?.getAttribute('aria-busy') === 'true' || button?.disabled === true).toBe(true)
  })
})

describe('a panel’s foot', () => {
  it('draws the main action red when it cannot be taken back', () => {
    mount(
      <FormActions
        onCancel={() => undefined}
        submit={{ label: 'Refuser la pièce', onClick: () => undefined, danger: true }}
        locale="fr"
      />,
    )
    const buttons = [...document.querySelectorAll('button')]
    expect(buttons.map((b) => b.textContent)).toEqual(['Annuler', 'Refuser la pièce'])
    expect(buttons[1]?.className.includes('iv-button--danger')).toBe(true)
  })

  it('puts a secondary action between « Annuler » and a held main one, with its reason', () => {
    mount(
      <FormActions
        onCancel={() => undefined}
        submit={{
          label: 'Corriger',
          onClick: () => undefined,
          disabled: true,
          cancel: 'tertiary',
          between: <a href="/demande">Demander une pièce</a>,
          reason: 'Aucune pièce sur laquelle corriger.',
        }}
        locale="fr"
      />,
    )
    const row = document.querySelector('.iv-formpanel__actions') as HTMLElement
    expect([...row.children].map((c) => c.textContent)).toEqual([
      'Annuler',
      'Demander une pièce',
      'Corriger',
    ])
    const main = [...row.querySelectorAll('button')].at(-1) as HTMLElement
    const why = document.getElementById(main.getAttribute('aria-describedby') ?? '')
    expect(why?.className).toBe('iv-sr')
    expect(why?.textContent).toBe('Aucune pièce sur laquelle corriger.')
  })
})
