// INV-04's lower half in a DOM (happy-dom): the language reloads the card, the acceptance names it,
// and a failure stays on the card.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WelcomeForm, WelcomeLanguageForm } from './welcome'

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

const texts = {
  language: 'Langue',
  french: 'Français',
  english: 'English',
  noticeTitle: 'À lire avant d’entrer',
  notice: 'Ceci est une démonstration.',
  accept: 'J’ai lu et j’accepte',
  once: 'Une seule fois.',
  failed: 'Votre accord n’a pas pu être enregistré.',
}

function mount(
  accept: (locale: 'fr' | 'en') => Promise<{ failed: true }>,
  shown: typeof texts | Omit<typeof texts, 'noticeTitle' | 'notice' | 'once'> = texts,
) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  // As the page renders it: inside the kit's `SignIn`, a form, and the language's form beside it.
  act(() =>
    root?.render(
      <>
        <form className="iv-signin">
          <WelcomeForm accept={accept} texts={shown} locale="fr" />
        </form>
        <WelcomeLanguageForm />
      </>,
    ),
  )
}

const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === label) as HTMLButtonElement
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })

describe('INV-04 « Bienvenue » (D1 Bienvenue)', () => {
  it('posts the language chosen to the portal’s language route, back to the card', async () => {
    const submit = vi.spyOn(HTMLFormElement.prototype, 'requestSubmit').mockImplementation(() => {})
    mount(async () => ({ failed: true }))
    await act(async () => button('English').click())
    await settle()
    const form = document.querySelector('form[action="/auth/langue"]') as HTMLFormElement
    expect(submit).toHaveBeenCalledTimes(1)
    expect((submit.mock.contexts[0] as HTMLFormElement).id).toBe(form.id)
    const data = new FormData(form)
    expect(data.get('locale')).toBe('en')
    expect(data.get('back')).toBe('/bienvenue')
  })

  it('nests no form in the card, which is one (a nested form breaks the page’s hydration)', () => {
    mount(async () => ({ failed: true }))
    expect(document.querySelector('form form') === null).toBe(true)
    expect(document.querySelector('.iv-signin form') === null).toBe(true)
  })

  it('accepts the notice in the card’s language, and says so when it could not', async () => {
    const accept = vi.fn(async () => ({ failed: true as const }))
    mount(accept)
    expect(document.body.textContent?.includes(texts.failed)).toBe(false)
    await act(async () => button(texts.accept).click())
    await settle()
    expect(accept).toHaveBeenCalledWith('fr')
    expect(document.querySelector('.iv-banner--error')?.textContent?.includes(texts.failed)).toBe(
      true,
    )
  })
})

describe('INV-04 for an LP team (D1 v270 `BienvenueInstit`)', () => {
  it('shows no notice and no caption, and « Continuer » answers in the card’s language', async () => {
    const accept = vi.fn(async () => ({ failed: true as const }))
    const { noticeTitle: _t, notice: _n, once: _o, ...lp } = texts
    mount(accept, { ...lp, accept: 'Continuer' })
    expect(document.body.textContent?.includes(texts.notice)).toBe(false)
    expect(document.body.textContent?.includes(texts.noticeTitle)).toBe(false)
    expect(document.querySelector('.iv-banner')).toBe(null)
    expect(document.querySelector('.iv-t-caption')).toBe(null)
    await act(async () => button('Continuer').click())
    await settle()
    expect(accept).toHaveBeenCalledWith('fr')
  })
})
