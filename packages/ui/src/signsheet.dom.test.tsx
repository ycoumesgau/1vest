// The phone's sign sheet hosted by the kit (D0 v103, #458), in a DOM (happy-dom): a modal sheet
// that Escape and the scrim close, neither while Face ID or `core` answers nor once done; the
// waiting line; the note hidden once done; the rows of a mandate (D1 v239, #455) and the code in
// the same sheet.
import { act, type ReactNode, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SignSheet } from './business/subscription'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined

const setAttribute = Element.prototype.setAttribute
beforeEach(() => {
  // A browser drops the focus from an element made inert; happy-dom keeps it.
  vi.spyOn(Element.prototype, 'setAttribute').mockImplementation(function (
    this: Element,
    name: string,
    value: string,
  ) {
    if (name === 'inert' && this.contains(document.activeElement))
      (document.activeElement as HTMLElement).blur()
    setAttribute.call(this, name, value)
  })
})

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

function mount(node: ReactNode) {
  if (!root) {
    document.body.innerHTML = '<div class="iv-app"></div>'
    root = createRoot(document.body.lastElementChild as HTMLElement)
  }
  act(() => root?.render(node))
}
const q = (selector: string) => document.querySelector<HTMLElement>(selector)
const plain = (node: Element | null | undefined) => node?.textContent?.replace(/ /g, ' ').trim()
const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('.iv-signsheet button')].find(
    (b) => plain(b) === name,
  )
function pressEscape() {
  act(() => {
    ;(document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
  })
}
function tapScrim() {
  act(() => {
    q('.iv-scrim')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  })
}

const MANDATE = {
  title: 'Signer votre mandat de prélèvement',
  rows: [
    { label: 'Créancier', value: '1vest Demo SAS' },
    { label: 'Compte prélevé', value: 'FR76 •••• 017 (fictif), à votre nom' },
  ],
  note: 'Vous signez seulement ce mandat. Votre bulletin de souscription ne change pas.',
}

// A page holding the sheet, its trigger in the page (module level: a component per render resets state).
function HeldPage() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <main id="page">
        <button type="button" id="trigger" aria-expanded={open} onClick={() => setOpen(true)}>
          {'Régler par prélèvement'}
        </button>
      </main>
      <SignSheet open={open} onClose={() => setOpen(false)} {...MANDATE} locale="fr" />
    </>
  )
}

describe('SignSheet hosted by the kit (D0 v103)', () => {
  it('is a modal sheet in the layer, titled by its h2, that Escape and the scrim close', () => {
    const onClose = vi.fn()
    mount(<SignSheet open onClose={onClose} {...MANDATE} locale="fr" />)
    const sheet = q('[data-iv-modals] .iv-scrim--modal > .iv-signsheet[role="dialog"]')
    expect(sheet?.getAttribute('aria-modal')).toBe('true')
    expect(q('.iv-signsheet h2')?.id).toBe(sheet?.getAttribute('aria-labelledby'))
    expect(plain(q('.iv-signsheet h2'))).toBe(MANDATE.title)
    expect([...document.querySelectorAll('.iv-signsheet dt')].map(plain)).toEqual([
      'Créancier',
      'Compte prélevé',
    ])
    expect(plain(q('.iv-signsheet__face + .iv-signsheet__note'))).toBe(MANDATE.note)
    pressEscape()
    tapScrim()
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('renders nothing closed', () => {
    mount(<SignSheet open={false} {...MANDATE} locale="fr" />)
    expect(q('.iv-signsheet')).toBe(null)
  })

  it('holds while Face ID or core answers: busy button, the waiting line, the code disabled', () => {
    const onClose = vi.fn()
    mount(<SignSheet open onClose={onClose} {...MANDATE} waiting="biometric" locale="fr" />)
    const face = button('Signer avec Face ID')
    expect([face?.getAttribute('aria-busy'), face?.getAttribute('aria-disabled')]).toEqual([
      'true',
      'true',
    ])
    expect(q('.iv-signsheet__status[role="status"]')?.textContent).toBe('Face ID en cours…')
    expect(button('Recevoir un code par e-mail')?.getAttribute('aria-disabled')).toBe('true')
    pressEscape()
    tapScrim()
    mount(<SignSheet open onClose={onClose} {...MANDATE} waiting="saving" locale="fr" />)
    expect(q('.iv-signsheet__status')?.textContent).toBe('Enregistrement de la signature…')
    pressEscape()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('once done: its title, rows and button, the note gone, and held', () => {
    const onClose = vi.fn()
    const onClick = vi.fn()
    mount(
      <SignSheet
        open
        onClose={onClose}
        {...MANDATE}
        state="done"
        texts={{ done: 'Mandat signé avec Face ID le 27/11/2026 à 14:32.' }}
        doneTitle="Votre mandat de prélèvement"
        doneRows={[{ label: 'Mandat', value: 'Signé' }]}
        doneAction={{ label: 'Fermer', onClick }}
        locale="fr"
      />,
    )
    expect(plain(q('.iv-signsheet h2'))).toBe('Votre mandat de prélèvement')
    expect(plain(q('.iv-signsheet__msg--ok[role="status"]'))).toBe(
      'Mandat signé avec Face ID le 27/11/2026 à 14:32.',
    )
    expect([...document.querySelectorAll('.iv-signsheet dt')].map(plain)).toEqual(['Mandat'])
    expect(q('.iv-signsheet__note')).toBe(null)
    expect(button('Signer avec Face ID')).toBe(undefined)
    pressEscape()
    tapScrim()
    expect(onClose).not.toHaveBeenCalled()
    act(() => button('Fermer')?.click())
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('shows the code in the same sheet, in the buttons’ place', () => {
    mount(
      <SignSheet
        open
        {...MANDATE}
        state="code"
        code={<p className="the-code">Code</p>}
        locale="fr"
      />,
    )
    expect(q('.iv-signsheet .the-code') !== null).toBe(true)
    expect(q('.iv-signsheet__face')).toBe(null)
  })

  it('takes a page’s words for the button and the failure', () => {
    mount(
      <SignSheet
        open
        {...MANDATE}
        state="failed"
        texts={{ retry: 'Réessayer', failed: 'Face ID ne vous a pas reconnue.' }}
        locale="fr"
      />,
    )
    expect(plain(q('.iv-signsheet [role="alert"]'))).toBe('Face ID ne vous a pas reconnue.')
    expect(Boolean(button('Réessayer'))).toBe(true)
  })

  it('keeps its look under 300 ms (`waitShown`), held all the same', () => {
    const onClose = vi.fn()
    mount(
      <SignSheet
        open
        onClose={onClose}
        {...MANDATE}
        waiting="biometric"
        waitShown={false}
        locale="fr"
      />,
    )
    expect(q('.iv-signsheet__status')).toBe(null)
    expect(button('Signer avec Face ID')?.hasAttribute('aria-busy')).toBe(false)
    pressEscape()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('says the page’s line while core records', () => {
    mount(<SignSheet open {...MANDATE} waiting="saving" saving="Enregistrement…" locale="fr" />)
    expect(q('.iv-signsheet__status')?.textContent).toBe('Enregistrement…')
  })

  it('once done, its button alone, as a block, in the page’s variant', () => {
    mount(
      <SignSheet
        open
        {...MANDATE}
        state="done"
        doneAction={{ label: 'Fermer', onClick: () => undefined, variant: 'secondary' }}
        locale="fr"
      />,
    )
    const close = button('Fermer')
    expect([
      close?.classList.contains('iv-button--secondary'),
      close?.classList.contains('iv-button--block'),
    ]).toEqual([true, true])
    expect(q('.iv-signsheet__face')).toBe(null)
  })

  it('says « Face ID » with a non-breaking space when it fails', () => {
    mount(<SignSheet open {...MANDATE} state="failed" locale="fr" />)
    expect(q('.iv-signsheet [role="alert"]')?.textContent?.startsWith('Face\u00a0ID ne')).toBe(true)
  })

  it('says 1vest refused Face ID, the code by e-mail its one way on (D1 v256)', () => {
    const onCode = vi.fn()
    const refused =
      'Votre demande n’a pas pu être confirmée avec Face ID. Confirmez-la avec un code reçu par e-mail.'
    mount(
      <SignSheet
        open
        {...MANDATE}
        state="refused"
        texts={{ refused }}
        onCode={onCode}
        locale="fr"
      />,
    )
    expect(plain(q('.iv-signsheet__msg[role="alert"]'))).toBe(refused)
    const only = [...document.querySelectorAll('.iv-signsheet__face button')].map(plain)
    expect(only).toEqual(['Recevoir un code par e-mail'])
    expect(q('.iv-signsheet__face .iv-button--primary.iv-button--lg') !== null).toBe(true)
    expect(q('.iv-signsheet__face .iv-sign__faceicon')).toBe(null)
    act(() => button('Recevoir un code par e-mail')?.click())
    expect(onCode).toHaveBeenCalledTimes(1)
  })

  it('in place of its buttons, the waiting line while core records (D1 v254, v256)', () => {
    mount(
      <SignSheet
        open
        {...MANDATE}
        waiting="saving"
        saving="Enregistrement de votre demande…"
        savingInPlace
        locale="fr"
      />,
    )
    const line = q('.iv-signsheet__msg[role="status"]')
    expect(plain(line)).toBe('Enregistrement de votre demande…')
    expect(line?.firstElementChild?.className).toBe('iv-spinner iv-spinner--sm')
    expect([q('.iv-signsheet__face'), q('.iv-signsheet__status')]).toEqual([null, null])
    expect(plain(q('.iv-signsheet__msg + .iv-signsheet__note'))).toBe(MANDATE.note)
    // Face ID asked, or under 300 ms, the kit's busy button as before.
    mount(<SignSheet open {...MANDATE} waiting="biometric" savingInPlace locale="fr" />)
    expect(q('.iv-signsheet__msg')).toBe(null)
    mount(
      <SignSheet open {...MANDATE} waiting="saving" waitShown={false} savingInPlace locale="fr" />,
    )
    expect([q('.iv-signsheet__msg'), q('.iv-signsheet__face') !== null]).toEqual([null, true])
  })

  it('once done, the rows first, then its line, when the page draws it so (D1 v256)', () => {
    const order = (after: boolean) => {
      mount(
        <SignSheet
          open
          {...MANDATE}
          state="done"
          texts={{ done: 'Demande confirmée.' }}
          doneAfterRows={after}
          locale="fr"
        />,
      )
      return [...document.querySelectorAll('.iv-signsheet > *')]
        .map((e) => e.className)
        .filter((c) => c === 'iv-kv' || c.includes('msg--ok'))
    }
    expect(order(true)).toEqual(['iv-kv', 'iv-signsheet__msg iv-signsheet__msg--ok'])
    expect(order(false)).toEqual(['iv-signsheet__msg iv-signsheet__msg--ok', 'iv-kv'])
  })

  it('holds the page: inert, the focus on its first button, then back to the trigger', () => {
    mount(<HeldPage />)
    const trigger = q('#trigger') as HTMLButtonElement
    act(() => trigger.focus())
    act(() => trigger.click())
    expect(q('#page')?.closest('[inert]') !== null).toBe(true)
    expect(document.activeElement).toBe(button('Signer avec Face ID'))
    pressEscape()
    expect(q('.iv-signsheet')).toBe(null)
    expect(q('#page')?.closest('[inert]')).toBe(null)
    expect(document.activeElement?.id).toBe('trigger')
  })
})
