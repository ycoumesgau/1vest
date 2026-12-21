// @vitest-environment happy-dom
// The kit's three additions for the back office's copilot (#556, D0 v105, D3 v149 and v150): the
// head's « IA Copilote » toggle, a bare full sheet whose content carries its own head, and a
// proposal card's refusal line. Each component without the new props draws as before.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { BottomSheet } from './app/feedback'
import { PageActions } from './app/pageactions'
import { Proposal } from './business/institutional'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

type HappyWindow = {
  happyDOM: { setViewport(viewport: { width: number; height: number }): void }
}

let root: Root | undefined

function width(px: number) {
  act(() => {
    ;(window as unknown as HappyWindow).happyDOM.setViewport({ width: px, height: 800 })
  })
}

function mount(node: React.ReactNode) {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

const q = (selector: string) => document.querySelector<HTMLElement>(selector)
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]

describe('PageActions: the head button that opens the assistant (D0 v105)', () => {
  const head = (expanded?: boolean) => (
    <PageActions
      actions={[
        {
          label: 'Copilote',
          href: '?copilote=1',
          ai: true,
          ...(expanded === undefined ? {} : { expanded }),
        },
        { label: 'Ouvrir une demande', href: '#demande' },
      ]}
      locale="fr"
    />
  )

  it('carries the AI tag before its label: « IA Copilote »', () => {
    width(1280)
    mount(head(false))
    const [copilot, other] = all('.iv-pageactions > a')
    expect(copilot?.firstElementChild?.className).toBe('iv-aitag')
    expect(copilot?.textContent).toBe('IACopilote')
    expect(copilot?.getAttribute('aria-expanded')).toBe('false')
    expect(other?.textContent).toBe('Ouvrir une demande')
    expect(Boolean(other?.querySelector('.iv-aitag'))).toBe(false)
  })

  it('says its panel is open with aria-expanded', () => {
    width(1280)
    mount(head(true))
    expect(q('.iv-pageactions > a')?.getAttribute('aria-expanded')).toBe('true')
  })

  it('folded under 600 px, the menu entry carries the tag in place of an icon', () => {
    width(390)
    mount(head(true))
    act(() => q('.iv-pageactions__toggle')?.click())
    const [entry] = all('[role="menuitem"]')
    expect(entry?.firstElementChild?.className).toBe('iv-aitag')
    // A menu entry is not the panel's toggle: no aria-expanded on it.
    expect(entry?.hasAttribute('aria-expanded')).toBe(false)
  })

  it('an action without them draws as before: no tag, no aria-expanded', () => {
    width(1280)
    mount(<PageActions actions={[{ label: 'Simuler', href: '#s' }]} locale="fr" />)
    const link = q('.iv-pageactions > a')
    expect(link?.hasAttribute('aria-expanded')).toBe(false)
    expect(link?.querySelector('.iv-aitag')).toBe(null)
    expect(link?.textContent).toBe('Simuler')
  })
})

describe('BottomSheet: a bare full sheet (D3 v150 `BO-46-copilote-390`)', () => {
  it('has no head of its own and is named by its title', () => {
    let closed = 0
    mount(
      <BottomSheet
        open
        size="full"
        bare
        className="bo-sheet--chat"
        title="Claire, copilote conformité"
        onClose={() => closed++}
        locale="fr"
      >
        <section className="own-head">{'Le panneau'}</section>
      </BottomSheet>,
    )
    const sheet = q('.iv-sheet')
    expect(sheet?.className).toBe('iv-sheet iv-sheet--full bo-sheet--chat')
    expect(sheet?.getAttribute('aria-label')).toBe('Claire, copilote conformité')
    expect(sheet?.hasAttribute('aria-labelledby')).toBe(false)
    expect(q('.iv-sheet__head')).toBe(null)
    expect(q('.iv-sheet__body')).toBe(null)
    expect(sheet?.firstElementChild?.className).toBe('own-head')
    // The same layer: Escape closes it.
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(closed).toBe(1)
  })

  it('without `bare`, a full sheet keeps its head, its close and its body', () => {
    mount(
      <BottomSheet open size="full" title="Filtres" onClose={() => undefined} locale="fr">
        {'Contenu'}
      </BottomSheet>,
    )
    const sheet = q('.iv-sheet')
    expect(sheet?.className).toBe('iv-sheet iv-sheet--full')
    expect(q('.iv-sheet__head h2')?.textContent).toBe('Filtres')
    expect(sheet?.getAttribute('aria-labelledby')).toBe(q('.iv-sheet__head h2')?.id)
    expect(sheet?.hasAttribute('aria-label')).toBe(false)
    expect(q('.iv-sheet__body')?.textContent).toBe('Contenu')
  })

  it('`bare` on a partial sheet changes nothing', () => {
    mount(
      <BottomSheet open bare title="Trier par" onClose={() => undefined} locale="fr">
        {'Contenu'}
      </BottomSheet>,
    )
    expect(q('.iv-sheet__head h2')?.textContent).toBe('Trier par')
  })
})

describe('Proposal: the refusal of a choice (D3 v149, state 6)', () => {
  const card = (error?: string) => (
    <Proposal
      title="Brouillon de demande"
      source="Rédigé par le copilote."
      {...(error ? { error } : {})}
      locale="fr"
    >
      {'Demander un justificatif.'}
    </Proposal>
  )

  it('sits between the summary and the source, read out at once', () => {
    mount(card('Le brouillon n’a pas pu être écarté. Réessayez.'))
    const error = q('.iv-proposal .iv-field__error')
    expect(error?.getAttribute('role')).toBe('alert')
    expect(error?.previousElementSibling?.textContent).toBe('Demander un justificatif.')
    expect(error?.nextElementSibling?.className).toBe('iv-proposal__src')
  })

  it('without it, the card is as before', () => {
    mount(card())
    expect(q('.iv-proposal .iv-field__error')).toBe(null)
    expect(all('.iv-proposal > p').map((p) => p.className)).toEqual([
      'iv-proposal__head',
      '',
      'iv-proposal__src',
    ])
  })
})
