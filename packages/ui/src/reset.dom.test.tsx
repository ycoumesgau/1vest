// D0 v160 and v161 (issue #1229): the reset while it runs. The open pages' toast loses its
// seconds and its button, the card's dialog keeps its title and has no button left, and once it
// ended a demo profile is sent to the sign-in while a real account reloads its page.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ResetDialog, type ResetDialogState, ResetDoneToast, ResetToast } from './business/reset'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
let host: HTMLElement

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  host?.remove()
})

/** French texts hold non-breaking spaces; the tests read them as spaces. */
const said = (el: Element | null | undefined) => el?.textContent?.replaceAll('\u00a0', ' ')

function mount(node: React.ReactNode) {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(node))
  return host
}

describe('the reset while it runs', () => {
  it('shows the open pages a toast with no seconds and no button, in the reader’s words', () => {
    const demo = mount(<ResetToast seconds={0} running locale="fr" />)
    expect(said(demo.querySelector('.iv-toast--running'))).toBe(
      'Remise à zéro en cours…La démo repart de son état de départ. Cela prend quelques secondes, puis vous vous reconnectez.',
    )
    expect(demo.querySelector('.iv-reset__spin') !== null).toBe(true)
    expect(demo.querySelector('.iv-toast__timer--run') !== null).toBe(true)
    expect(demo.querySelectorAll('button, a').length).toBe(0)
    act(() => root?.render(<ResetToast seconds={0} running reader="kept" locale="fr" />))
    expect(demo.textContent).toContain('Vos données et votre session sont gardées.')
    act(() => root?.render(<ResetToast seconds={0} running reader="erased" locale="fr" />))
    expect(demo.textContent).toContain('Le compte que vous avez créé ici est effacé')
  })

  it('ends on « Se reconnecter » for a demo profile, « Recharger la page » for a real account', () => {
    const page = mount(<ResetDoneToast href="/connexion" locale="fr" />)
    const link = page.querySelector('a.iv-toast__action')
    expect([link?.textContent, link?.getAttribute('href')]).toEqual([
      'Se reconnecter',
      '/connexion',
    ])
    const reload = vi.fn()
    act(() => root?.render(<ResetDoneToast href="/ici" onReload={reload} locale="fr" />))
    const again = page.querySelector('a.iv-toast__action') as HTMLAnchorElement
    expect(again.textContent).toBe('Recharger la page')
    expect(page.textContent).toContain('Rechargez la page pour voir la démo à jour.')
    act(() => again.click())
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('keeps the card’s dialog with no button, its status focused, and nothing closes it', () => {
    const noop = () => undefined
    const left = vi.fn()
    const at = (state: ResetDialogState) => (
      <ResetDialog
        open
        journey="Annoncer et payer une distribution"
        state={state}
        onConfirm={noop}
        onClose={left}
        onAbort={left}
        locale="fr"
      />
    )
    // It was counting; at 0 it runs.
    mount(at({ phase: 'counting', seconds: 1 }))
    act(() => root?.render(at({ phase: 'running' })))
    const dialog = document.querySelector('.iv-reset') as HTMLElement
    expect(said(dialog)).toContain('Remettre la démo à zéro et rejouer ?')
    const status = dialog.querySelector('.iv-reset__count') as HTMLElement
    expect(said(status)).toBe(
      'Remise à zéro en cours…Cela prend quelques secondes. Ensuite, « Annoncer et payer une distribution » commence à l’étape 1.',
    )
    expect(document.activeElement === status).toBe(true)
    expect(dialog.querySelector('.iv-reset__fill--run') !== null).toBe(true)
    const labels = [...dialog.querySelectorAll('button')].map((b) => b.textContent)
    expect(labels.includes('Annuler la remise à zéro')).toBe(false)
    // Neither Escape nor the scrim leaves it while it runs.
    act(() => {
      dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      document
        .querySelector('.iv-scrim')
        ?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect(left).toHaveBeenCalledTimes(0)
  })
})
