// @vitest-environment happy-dom
// PAR-31 before the click (#897): step 1 for a client asked for by URL whom `core` refuses
// (D2 v202 1 c, #1057) and a class this subscriber cannot take (D2 v197 PAR-avant-clic 4), step 2
// at the class's maximum and on a class without distribution fee (D2 v186 `PAR-31-plafond` 5 d and 6).
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AmountLimits } from '../lib/amount'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

const { AmountForm, StartForm } = await import('./journey-forms')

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
const render = (node: ReactNode) => {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const next = () =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
    b.textContent?.includes('Continuer'),
  )
const text = () => (document.body.textContent ?? '').replace(/[  ]/g, ' ')
const said = (el: Element | null | undefined) =>
  (el?.getAttribute('aria-describedby')?.split(' ') ?? [])
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ')

const classes = [
  { value: 'a', label: 'VCE 3 · part A', fundId: 'f1' },
  {
    value: 'c',
    label: 'VCE 3 · part C',
    reason: 'Réservée aux clients professionnels',
    disabled: true,
    fundId: 'f1',
  },
]
const start = (refused: string | null) =>
  render(
    <StartForm
      action={async () => null}
      steps={[]}
      railTitle="Nouvelle souscription"
      clients={[{ value: 'h1', label: 'Lucien Bardoux' }]}
      clientId={refused ? null : 'h1'}
      subscriber={null}
      fileDraft={null}
      classes={classes}
      refused={refused}
      locale="fr"
    />,
  )

describe('PAR-31 step 1 before the click (D2 v197)', () => {
  it('keeps a class this subscriber cannot take, greyed with its reason, and chooses an open one', () => {
    start(null)
    const options = [...document.querySelectorAll('option')]
    const c = options.find((o) => o.value === 'c')
    expect(c?.disabled).toBe(true)
    expect(text().includes('Réservée aux clients professionnels')).toBe(true)
    expect(document.querySelector<HTMLSelectElement>('select[name="shareClass"]')?.value).toBe('a')
    expect(next()?.getAttribute('aria-disabled')).toBe(null)
  })
  it('opens on no client asked for by URL whom `core` refuses, and says why under the field (D2 v202 1 c)', () => {
    const why =
      'Camille Vasseur ne peut pas souscrire : dossier refusé par 1vest le 03/12/2026. Choisissez un autre client.'
    start(why)
    // The field stays empty, « Choisir un client », the line under it announced.
    expect(document.querySelector<HTMLSelectElement>('select[name="client"]')?.value).toBe('')
    const line = document.querySelector('.iv-field__help [role="status"]')
    expect(line?.textContent?.includes(why)).toBe(true)
    expect(document.querySelector('select[name="shareClass"]')).toBe(null)
    expect(next()?.getAttribute('aria-disabled')).toBe('true')
    expect(said(next()).includes(why)).toBe(true)
  })
})

const limits = (over: Partial<AmountLimits>): AmountLimits => ({
  minimum: 10_000_00,
  minimumUnits: null,
  minimumBasis: 'initial',
  floor: 0,
  maximum: null,
  subscribedInFund: 0,
  pendingInFund: 0,
  inClass: false,
  inFund: false,
  waived: false,
  least: 10_000_00,
  most: null,
  noDistributionFee: false,
  ...over,
})
const amount = (l: AmountLimits, fee = '2,00') =>
  render(
    <AmountForm
      action={async () => null}
      steps={[]}
      railTitle="Nouvelle souscription"
      id="s1"
      initial={{ amount: '20 000', fee, method: 'transfer', tax: false }}
      threshold={10_000_000}
      classLine="VFO 3, part E"
      subscriber="Florent"
      cap={null}
      code="E"
      limits={l}
      fund="VFO 3"
      locale="fr"
    />,
  )
const field = (name: string) => document.querySelector<HTMLInputElement>(`input[name="${name}"]`)

describe('PAR-31 step 2 before the entry (D2 v186)', () => {
  it('disables the amount and « Continuer » once the maximum is reached (5 d)', () => {
    amount(limits({ maximum: 100_000_00, subscribedInFund: 100_000_00, most: 0 }))
    expect(field('amount')?.disabled).toBe(true)
    expect(next()?.getAttribute('aria-disabled')).toBe('true')
    expect(said(next()).length > 0).toBe(true)
    expect(document.querySelector('[role="alert"]')).toBe(null)
  })
  it('keeps them open below the maximum', () => {
    amount(limits({ maximum: 100_000_00, most: 100_000_00 }))
    expect(field('amount')?.disabled).toBe(false)
    expect(next()?.getAttribute('aria-disabled')).toBe(null)
  })
  it('sets the fee at 0 %, read only, with no retrocession, on a class without fee (6)', () => {
    amount(limits({ noDistributionFee: true }), '0')
    expect(field('entryFee')?.readOnly).toBe(true)
    expect(field('entryFee')?.value).toBe('0')
    expect(text().includes('Rétrocession du cabinet')).toBe(true)
    expect(text().includes('Aucune sur la part E')).toBe(true)
  })
  it('leaves the fee open otherwise', () => {
    amount(limits({}))
    expect(field('entryFee')?.readOnly).toBe(false)
    expect(text().includes('Rétrocession du cabinet')).toBe(false)
  })
})
