// @vitest-environment happy-dom
// PAR-31 step 1 of a draft (the owner, 15 December 2026): « Précédent » from step 2 comes back to
// this draft's step 1, never to « Nouvelle souscription », whose « Continuer » would make a second
// order; and « Modifier le client ou le fonds » (D2 PAR-31) over step 2's summary.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { journeySteps } from '../lib/journey'

const push = vi.fn()
let query = ''
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(query),
}))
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
beforeEach(() => {
  push.mockClear()
  window.history.replaceState(null, '', '/souscriptions/o1/client?suite=1')
})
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
const start = (order: string | null) =>
  render(
    <StartForm
      action={async () => null}
      steps={[]}
      railTitle="Souscription de Lucien Bardoux"
      clients={[{ value: 'h1', label: 'Lucien Bardoux' }]}
      clientId="h1"
      subscriber={null}
      fileDraft={null}
      classes={[{ value: 'a', label: 'VCE 3 · part A', fundId: 'f1' }]}
      classId="a"
      order={order}
      locale="fr"
    />,
  )

describe('PAR-31 step 1 of a draft', () => {
  it('just written: its own address in place in the history, then step 2', () => {
    query = 'suite=1'
    start('o1')
    expect(window.location.pathname + window.location.search).toBe('/souscriptions/o1/client')
    expect(push).toHaveBeenCalledWith('/souscriptions/o1/montant')
    expect((document.querySelector('input[name="order"]') as HTMLInputElement | null)?.value).toBe(
      'o1',
    )
  })

  it('seen again with « Précédent »: it stays, to change the client or the fund', () => {
    query = ''
    start('o1')
    expect(push).not.toHaveBeenCalled()
  })

  it('a new order sends on nowhere, and names no draft', () => {
    query = 'suite=1'
    start(null)
    expect(push).not.toHaveBeenCalled()
    expect(document.querySelector('input[name="order"]')).toBe(null)
  })
})

describe('« Client et fonds » back from step 2', () => {
  it('is a link while the order is a draft, and not after', () => {
    const client = (draft: boolean) =>
      journeySteps('amount', { id: 'o1', female: false, draft }, 'fr')[0]?.href
    expect(client(true)).toBe('/souscriptions/o1/client')
    expect(client(false)).toBe(undefined)
  })

  it('« Modifier le client ou le fonds » over the summary of a draft', () => {
    const amount = (edit: boolean) =>
      render(
        <AmountForm
          action={async () => null}
          steps={[]}
          railTitle="Souscription"
          id="o1"
          initial={{ amount: '', fee: '', method: 'transfer', tax: false }}
          threshold={5_000_000}
          classLine="VCE 3 · part A"
          subscriber="Lucien Bardoux, en nom propre"
          cap={400}
          code="A"
          edit={edit}
          locale="fr"
        />,
      )
    amount(true)
    const link = [...document.querySelectorAll('a')].find(
      (a) => a.textContent === 'Modifier le client ou le fonds',
    )
    expect(link?.getAttribute('href')).toBe('/souscriptions/o1/client')
    act(() => root?.unmount())
    amount(false)
    expect(document.body.textContent?.includes('Modifier le client ou le fonds')).toBe(false)
  })
})

describe('PAR-31 step 2, the fee and the tax question (the owner, 15 December 2026)', () => {
  const amount = (initial: { amount: string; fee: string }, taxed: boolean) =>
    render(
      <AmountForm
        action={async () => null}
        steps={[]}
        railTitle="Souscription"
        id="o1"
        initial={{ ...initial, method: 'transfer', tax: false }}
        threshold={5_000_000}
        classLine="VCE 3 · part A"
        subscriber="Lucien Bardoux, en nom propre"
        cap={400}
        code="A"
        taxed={taxed}
        locale="fr"
      />,
    )
  const said = () => (document.body.textContent ?? '').replace(/[\u00a0\u202f]/g, ' ')

  it('the cap alone before an amount, never « soit » with nothing after it', () => {
    amount({ amount: '', fee: '' }, true)
    expect(said().includes('4 % au plus pour la part A')).toBe(true)
    expect(said().includes('soit')).toBe(false)
  })

  it('« soit » the fees at the rate entered, who pays and who receives them (D2 v211)', () => {
    amount({ amount: '20 000', fee: '3' }, true)
    expect(
      said().includes(
        'Soit 600,00 €. Payés par le client en plus du montant investi, et versés en totalité à votre cabinet. 4 % au plus pour la part A.',
      ),
    ).toBe(true)
    act(() => root?.unmount())
    amount({ amount: '', fee: '3' }, true)
    expect(said().includes('Soit')).toBe(false)
    expect(said().includes('Frais d’entrée pour votre cabinet')).toBe(true)
  })

  it('« Fiscalité » only for a fund with a tax regime of favour', () => {
    amount({ amount: '', fee: '' }, true)
    expect(document.querySelector('input[name="taxToDiscuss"]')).not.toBe(null)
    act(() => root?.unmount())
    amount({ amount: '', fee: '' }, false)
    expect(document.querySelector('input[name="taxToDiscuss"]')).toBe(null)
    expect(said().includes('Fiscalité')).toBe(false)
  })
})
