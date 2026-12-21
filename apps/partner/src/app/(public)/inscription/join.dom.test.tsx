// @vitest-environment happy-dom
// PAR-03 « Inscription du cabinet » (D2 v172): three steps that save nothing, each held until its
// fields are given, then the demonstration's notice (state 4).
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
const { JoinJourney } = await import('./join')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  push.mockReset()
})
function show(node: ReactNode) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(node))
  return host
}
const title = () => document.querySelector('h1')?.textContent
const button = (name: string) => {
  const found = [...document.querySelectorAll('button, a')].find(
    (b) => b.textContent?.trim() === name,
  )
  if (!found) throw new Error(`no button « ${name} »`)
  return found as HTMLElement
}
const click = (name: string) => act(() => button(name).click())
const errors = () => [...document.querySelectorAll('.iv-field__error')].map((e) => e.textContent)
/** The Select posts through its hidden `<select>`, whose `change` it forwards. */
function choose(label: string, value: string) {
  const field = [...document.querySelectorAll('.iv-field')].find((f) =>
    f.textContent?.startsWith(label),
  )
  const select = field?.querySelector('select')
  if (!select) throw new Error(`no Select « ${label} »`)
  act(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set
    set?.call(select, value)
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
}
/** The OtpField takes a whole code pasted, or typed, in its first box. */
function type(code: string, at = 0) {
  const box = document.querySelectorAll<HTMLInputElement>('.iv-otp input')[at]
  if (!box) throw new Error('no code')
  act(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    set?.call(box, code)
    box.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('PAR-03, the firm’s registration', () => {
  it('opens on the firm from the register, its name and seat read-only', () => {
    show(<JoinJourney locale="fr" year={2026} />)
    expect(title()).toBe('Le cabinet')
    expect(document.body.textContent).toContain(
      'Démonstration : vous pouvez parcourir l’inscription, rien n’est enregistré ni envoyé.',
    )
    const name = document.querySelector<HTMLInputElement>('input[value="Corvelle Patrimoine"]')
    expect(name?.readOnly).toBe(true)
    const siren = document.querySelector<HTMLInputElement>('input[value="999 000 007"]')
    expect(siren?.readOnly).toBe(false)
    expect(document.body.textContent).toContain('Ensuite')
    // No native list: the kit's Select (D0 v98).
    expect(document.querySelectorAll('[role="combobox"]').length).toBe(2)
    click('Annuler')
    expect(push).toHaveBeenCalledWith('/connexion')
  })

  it('holds each step until it is given, then ends on the demonstration’s notice', () => {
    show(<JoinJourney locale="fr" year={2026} />)
    click('Continuer')
    // The association is the one field the register does not give.
    expect(title()).toBe('Le cabinet')
    expect(errors()).toEqual(['Renseignez ce champ.'])
    choose('Association professionnelle', 'CNCGP')
    click('Continuer')
    expect(title()).toBe('Vous, dirigeant du cabinet')
    click('Continuer')
    expect(errors()).toEqual(['Saisissez les six chiffres du code.'])
    type('305812')
    click('Continuer')
    expect(title()).toBe('La convention de distribution')
    expect(document.body.textContent).toContain('Hugo Tervaneau, dirigeant de Corvelle Patrimoine')
    expect(document.body.textContent).toContain(
      'Envoyé à h•••••@corvelle-patrimoine.example. Recevoir un nouveau code',
    )
    click('Signer et envoyer à 1vest')
    expect(errors()).toEqual([
      'Cochez la case pour accepter la convention.',
      'Saisissez les six chiffres du code.',
    ])
    expect(document.querySelector('[role="dialog"]')).toBe(null)
    act(() => document.querySelector<HTMLInputElement>('.iv-check input')?.click())
    type('123456')
    click('Signer et envoyer à 1vest')
    const dialog = document.querySelector('[role="dialog"]')
    expect(dialog?.textContent).toContain('Inscription de démonstration')
    expect(dialog?.textContent).toContain('votre saisie n’a pas été enregistrée')
    expect(button('Choisir un profil de démonstration').getAttribute('href')).toBe(
      '/connexion#profils-demo',
    )
    click('Fermer')
    expect(push).toHaveBeenCalledWith('/connexion')
  })

  it('goes back a step, and « Modifier » reopens the firm with what was typed', () => {
    show(<JoinJourney locale="fr" year={2026} start={3} />)
    expect(title()).toBe('La convention de distribution')
    click('Étape précédente')
    expect(title()).toBe('Vous, dirigeant du cabinet')
    click('Continuer')
    type('000000')
    click('Continuer')
    click('Modifier')
    expect(title()).toBe('Le cabinet')
  })

  it('reads the model of the agreement before any account, in the viewer', () => {
    const read = vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise<Response>(() => {}))
    show(<JoinJourney locale="en" year={2026} start={3} />)
    expect(document.body.textContent).toContain('1vest distribution agreement, 2026 model')
    act(() =>
      document
        .querySelector<HTMLButtonElement>('.iv-docrow button[aria-label^="Preview"]')
        ?.click(),
    )
    // D2 v213 PAR-visionneuse: the model opens in the viewer, which reads the file itself.
    expect(read).toHaveBeenCalledWith('/inscription/convention?voir', expect.anything())
    expect(document.querySelector('[role="dialog"] .iv-docviewer__title')?.textContent).toContain(
      '1vest distribution agreement, 2026 model',
    )
    read.mockRestore()
  })
})
