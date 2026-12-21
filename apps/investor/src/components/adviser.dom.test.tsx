// INV-102 in a DOM (happy-dom): her switch for the subscriptions she made on her own (D1 v219
// `MonConseillerAncienneDirecte`) and « Être mis en relation » (v186, v219 `MonConseillerDirect`).

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DirectOrdersSwitch, IntroductionButton } from './adviser'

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

const mount = (node: React.ReactNode) => {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const text = () => document.body.textContent ?? ''
const settle = async () => {
  for (let i = 0; i < 5; i += 1) await act(async () => undefined)
}
const SWITCH = {
  label: 'Montrer à mon cabinet mes souscriptions faites seule',
  help: 'Vous changez ce choix quand vous voulez.',
  on: 'Choix activé : votre cabinet voit aussi vos souscriptions faites seule.',
  off: 'Choix désactivé : votre cabinet ne voit pas vos souscriptions faites seule.',
  failed: 'Votre choix n’a pas pu être enregistré.',
}
const box = () => document.querySelector('input[role=switch]') as HTMLInputElement

describe('INV-102 her switch (D1 v219 `MonConseillerAncienneDirecte`, v227 `…Non`)', () => {
  it('saves each change, and says where the choice stands, on or off', async () => {
    const save = vi.fn(async () => ({ ok: true }))
    mount(<DirectOrdersSwitch shown={false} texts={SWITCH} save={save} locale="fr" />)
    expect(text().includes('Choix activé')).toBe(false)
    expect(text().includes('Choix désactivé')).toBe(true)
    expect(box().getAttribute('aria-describedby')).toBe(
      document.querySelector('p[id]')?.getAttribute('id'),
    )
    await act(async () => box().click())
    await settle()
    expect(save).toHaveBeenLastCalledWith(true)
    expect(box().checked).toBe(true)
    expect(text().includes('Choix activé')).toBe(true)
    expect(text().includes('Choix désactivé')).toBe(false)
    await act(async () => box().click())
    await settle()
    expect(save).toHaveBeenLastCalledWith(false)
    expect(text().includes('Choix activé')).toBe(false)
    expect(text().includes('Choix désactivé')).toBe(true)
  })

  it('puts the switch back and says so when core refuses', async () => {
    mount(
      <DirectOrdersSwitch shown texts={SWITCH} save={async () => ({ ok: false })} locale="fr" />,
    )
    await act(async () => box().click())
    await settle()
    expect(box().checked).toBe(true)
    expect(text().includes('n’a pas pu être enregistré')).toBe(true)
  })
})

const ASK = {
  ask: 'Être mis en relation',
  sent: 'Demande envoyée',
  body: 'Notre équipe vous écrira à {{to}} pour vous proposer un conseiller.',
  failed: 'Votre demande n’a pas pu être envoyée.',
}
const button = () => [...document.querySelectorAll('button')].find((b) => b.textContent === ASK.ask)

describe('« Être mis en relation » (D1 v186, v219)', () => {
  it('sends the request, then names the address 1vest writes to in place of the button', async () => {
    const ask = vi.fn(async () => ({ ok: true as const, to: 'ines.kervella@exemple.fr' }))
    mount(<IntroductionButton texts={ASK} ask={ask} locale="fr" />)
    expect(button()?.className.includes('iv-button--primary')).toBe(true)
    await act(async () => button()?.click())
    await settle()
    expect(ask).toHaveBeenCalledTimes(1)
    expect(button()).toBe(undefined)
    expect(text().includes('Demande envoyée')).toBe(true)
    expect(text().includes('à ines.kervella@exemple.fr pour')).toBe(true)
  })

  it('keeps the button and says the failure; in a side column it is secondary at full width', async () => {
    mount(<IntroductionButton texts={ASK} ask={async () => ({ ok: false })} side locale="fr" />)
    expect(button()?.className.includes('iv-button--secondary')).toBe(true)
    expect(button()?.className.includes('iv-button--block')).toBe(true)
    await act(async () => button()?.click())
    await settle()
    expect(Boolean(button())).toBe(true)
    expect(text().includes('n’a pas pu être envoyée')).toBe(true)
  })

  it('says why after the click when core refuses for a reason trying again cannot change (#897 lot E)', async () => {
    const said = async (status: number) => {
      mount(
        <IntroductionButton texts={ASK} ask={async () => ({ ok: false, status })} locale="fr" />,
      )
      await act(async () => button()?.click())
      await settle()
      const shown = text()
      act(() => root?.unmount())
      root = undefined
      return shown
    }
    const changed = await said(409)
    expect(changed.includes('pas possible dans la situation actuelle')).toBe(true)
    expect(changed.includes('n’a pas pu être envoyée')).toBe(false)
    expect((await said(403)).includes('Votre profil ne permet pas cette action')).toBe(true)
    expect((await said(503)).includes('n’a pas pu être envoyée')).toBe(true)
  })
})
