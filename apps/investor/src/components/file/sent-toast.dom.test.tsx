// « Votre dossier est envoyé. » (D1 v206 `AccueilDossierEnvoye`): shown once, closed for good.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SentToast } from './sent-toast'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const replace = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace, push: vi.fn() }) }))

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

describe('SentToast', () => {
  it('says the file is sent, and closing it drops the mark from the address', () => {
    document.body.innerHTML = '<div class="iv-app"><div></div></div>'
    root = createRoot(document.querySelector('.iv-app > div') as HTMLElement)
    act(() => root?.render(<SentToast text="Votre dossier est envoyé." locale="fr" />))
    act(() => undefined)
    const toast = document.querySelector('.iv-toast')
    expect(toast?.textContent?.includes('Votre dossier est envoyé.')).toBe(true)
    const close = toast?.querySelector('button')
    if (!close) throw new Error('no close button')
    act(() => close.click())
    expect(document.querySelector('.iv-toast')).toBe(null)
    expect(replace).toHaveBeenCalledWith('/', { scroll: false })
  })
})
