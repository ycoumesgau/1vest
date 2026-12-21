// @vitest-environment happy-dom
// PAR-31 step 2 for a class whose minimum is in units and which has no NAV yet (#617, #656; D2
// v170 `PAR-31-minimum`, state 3 g): a help, not an error; the field and « Continuer » disabled
// from the step's opening.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

const { AmountForm } = await import('./journey-forms')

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
const mount = (unitsWithoutNav: number | null) => {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() =>
    root?.render(
      <AmountForm
        action={async () => null}
        steps={[]}
        railTitle="Nouvelle souscription"
        id="s1"
        initial={{ amount: '20 000', fee: '2,00', method: 'transfer', tax: false }}
        threshold={10_000_000}
        classLine="VCE 3, part A"
        subscriber="Florent"
        cap={null}
        code="A"
        unitsWithoutNav={unitsWithoutNav}
        locale="fr"
      />,
    ),
  )
}
const amount = () => document.querySelector<HTMLInputElement>('input[name="amount"]')
const next = () =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
    b.textContent?.includes('Continuer'),
  )
const text = () => (document.body.textContent ?? '').replace(/[\u00a0\u202f]/g, ' ')
const help = () => {
  const ids = amount()?.getAttribute('aria-describedby')?.split(' ') ?? []
  return ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ')
}

describe('PAR-31, a minimum in units with no NAV (D2 v170, state 3 g)', () => {
  it('disables the amount and « Continuer », and says why under the field', () => {
    mount(10)
    expect(amount()?.disabled).toBe(true)
    expect(amount()?.value).toBe('')
    // The kit's disabled button stays focusable: `aria-disabled`, a click that does nothing.
    expect(next()?.getAttribute('aria-disabled')).toBe('true')
    expect(next()?.getAttribute('aria-describedby')).toBe(
      amount()?.getAttribute('aria-describedby'),
    )
    expect(help()).toContain(
      '10 parts au moins, et cette part n’a pas encore de valeur liquidative : le montant qui les atteint n’est pas connu. L’ordre ne peut pas être pris avant sa première valeur publiée.',
    )
    expect(document.querySelector('[role="alert"]')).toBe(null)
    // The saved amount is not counted beside the empty field.
    expect(text().includes('20 000')).toBe(false)
  })
  it('says one unit in the singular', () => {
    mount(1)
    expect(help()).toContain('1 part au moins')
  })
  it('leaves the field as it was otherwise', () => {
    mount(null)
    expect(amount()?.disabled).toBe(false)
    expect(amount()?.value).toBe('20 000')
    expect(text().includes('20 000,00')).toBe(true)
    expect(next()?.getAttribute('aria-disabled')).toBe(null)
  })
})
