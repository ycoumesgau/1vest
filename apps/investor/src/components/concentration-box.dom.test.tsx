// INV-52, rule 7 (D1 v177 `MontantConseilleSeuil`): the concentration warning's box in a DOM
// (happy-dom), and « Continuer » held until `core` took the answer.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Done } from '@/lib/done'
import { ConcentrationBox } from './concentration-box'
import { Journey, type JourneyTexts } from './journey'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh }) }))

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  refresh.mockClear()
})

const TEXTS: JourneyTexts = {
  railTitle: 'Votre souscription',
  railLabel: 'Étapes',
  later: 'Reprendre plus tard',
  mobile: 'Continuer sur mobile',
  next: 'Continuer',
  handoverTitle: 'Sur mobile',
  handoverBody: 'Scannez ce code.',
  close: 'Fermer',
}

const GAUGE = {
  order: true,
  amount: 150_000,
  base: { amount: 1_000_000, date: '25/11/2026', low: 300_000 },
  threshold: 10,
  accepted: false,
  over: true,
}

const gaugeBox = (accept: () => Promise<Done>, accepted: boolean, over: boolean) => (
  <ConcentrationBox
    gauge={{ ...GAUGE, accepted, over }}
    accept={accept}
    advice={<button type="button">demandez-lui une modification</button>}
    failed="Votre réponse n'a pas pu être enregistrée."
    locale="fr"
  />
)

/** The step as the page renders it; `held` is the page's answer, the box gone when it is not. */
function render(accept: () => Promise<Done>, accepted = false, held = !accepted, over = true) {
  act(() =>
    root?.render(
      <Journey
        steps={[]}
        next={{ href: '/next', held, waitsFor: 'concentration-ack' }}
        texts={TEXTS}
        locale="fr"
      >
        {held || accepted ? gaugeBox(accept, accepted, over) : null}
      </Journey>,
    ),
  )
}

function mount(accept: () => Promise<Done>, accepted = false, over = true) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  render(accept, accepted, !accepted, over)
}

const next = () => document.querySelector<HTMLButtonElement>('.iv-journey__next')
const locked = () => {
  const b = next()
  return Boolean(b?.disabled || b?.getAttribute('aria-disabled') === 'true')
}
const box = () =>
  document.querySelector<HTMLInputElement>('.iv-gauge__ack input') as HTMLInputElement
const flat = (s: string | null | undefined) => (s ?? '').replace(/\s/g, ' ')

describe('ConcentrationBox', () => {
  it('reads as the adviser’s order is drawn: « cette souscription », the band, the advice', () => {
    mount(async () => ({ ok: true }))
    const text = flat(document.querySelector('.iv-gauge__text')?.textContent)
    expect(text.startsWith('Cette souscription représente 15 %')).toBe(true)
    expect(
      text.endsWith(
        'Calcul sur 1 000 000 €, le haut de la tranche déclarée le 25/11/2026 (de 300 000 à 1 000 000 €).',
      ),
    ).toBe(true)
    const banner = flat(document.querySelector('.iv-gauge .iv-banner')?.textContent)
    expect(banner.includes('type de fonds. demandez-lui une modification')).toBe(true)
  })

  it('holds « Continuer » until `core` took the answer, and again once unticked', async () => {
    let settle: (done: Done) => void = () => {}
    const accept = vi.fn(() => new Promise<Done>((resolve) => (settle = resolve)))
    mount(accept)
    expect(locked()).toBe(true)
    act(() => box().click())
    expect(accept).toHaveBeenCalledTimes(1)
    expect(box().checked).toBe(true)
    expect(locked()).toBe(true)
    await act(async () => settle({ ok: true }))
    expect(locked()).toBe(false)
    expect(refresh).toHaveBeenCalled()
    act(() => box().click())
    expect(box().checked).toBe(false)
    expect(locked()).toBe(true)
    // Unticked, nothing is sent: `core` keeps no withdrawal.
    expect(accept).toHaveBeenCalledTimes(1)
  })

  it('names the box it waits for, and says it is saving (D1 v177 `aria-describedby`)', async () => {
    let settle: (done: Done) => void = () => {}
    mount(() => new Promise<Done>((resolve) => (settle = resolve)))
    expect(next()?.getAttribute('aria-describedby')).toBe('concentration-ack')
    expect(box().id).toBe('concentration-ack')
    act(() => box().click())
    expect(next()?.getAttribute('aria-busy')).toBe('true')
    await act(async () => settle({ ok: true }))
    expect(next()?.getAttribute('aria-busy')).toBe(null)
    expect(next()?.getAttribute('aria-describedby')).toBe(null)
  })

  it('keeps « Continuer » held when the box is unticked before `core` answers', async () => {
    let settle: (done: Done) => void = () => {}
    mount(() => new Promise<Done>((resolve) => (settle = resolve)))
    act(() => box().click())
    act(() => box().click())
    await act(async () => settle({ ok: true }))
    expect(box().checked).toBe(false)
    expect(locked()).toBe(true)
  })

  it('follows the page when it no longer holds « Continuer » (the alert gone after a refresh)', () => {
    mount(async () => ({ ok: true }))
    expect(locked()).toBe(true)
    render(async () => ({ ok: true }), false, false)
    expect(document.querySelector('.iv-gauge') === null).toBe(true)
    expect(locked()).toBe(false)
  })

  it('shows the box where `core` reckons the amount over the threshold, not the float', () => {
    mount(async () => ({ ok: true }), false, false)
    expect(document.querySelector('.iv-gauge__ack') === null).toBe(true)
  })

  it('says a refusal and unticks the box, « Continuer » still held', async () => {
    mount(async () => ({ ok: false, status: 500 }))
    await act(async () => box().click())
    expect(box().checked).toBe(false)
    expect(locked()).toBe(true)
    expect(document.querySelector('.iv-banner--error') !== null).toBe(true)
  })

  it('says a refusal of `core` by its class after the click (#897 lot E)', async () => {
    mount(async () => ({ ok: false, status: 409 }))
    await act(async () => box().click())
    expect(document.body.textContent?.includes('pas possible dans la situation actuelle')).toBe(
      true,
    )
  })

  it('starts ticked and free when the amount was accepted already', () => {
    mount(async () => ({ ok: true }), true)
    expect(box().checked).toBe(true)
    expect(locked()).toBe(false)
  })
})
