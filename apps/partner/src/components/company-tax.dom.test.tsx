// @vitest-environment happy-dom
// PAR-22 step 4 (D2 v198 `PAR-22-societe-etats` 3): « Entité américaine ? » answered « Oui » holds
// « Continuer » with its reason, as no US entity subscribes online; the status is chosen before.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('../app/(parcours)/clients/[id]/societe/actions', () => ({ saveCompanyTax: vi.fn() }))

const { CompanyTaxStep } = await import('./company-tax')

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

function show(status: 'passive_nfe' | null) {
  const host = document.createElement('div')
  host.className = 'iv-app'
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <CompanyTaxStep
        clientId="c1"
        companyId="co1"
        frame={{
          steps: [],
          railTitle: 'Société',
          title: 'Auto-certification fiscale',
          savedAt: null,
          backHref: '/clients/c1/societe/co1/personnes',
          nextHref: '/clients/c1/societe/co1/origine',
          update: null,
        }}
        country="France"
        countryHelp="D'après le registre"
        tin="900 000 025 (fictif)"
        tinHelp="SIREN"
        us="no"
        status={status}
        giin=""
        confirmed={null}
        proposal={{ from: 'kind', status: 'passive_nfe', kind: 'holding' }}
        controlling={[]}
        editable
        locale="fr"
      />,
    ),
  )
}
const button = () =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.includes('Continuer'))
// The kit's button keeps its focus when held: `aria-disabled`, its click taken away.
const next = () => ({
  disabled: button()?.getAttribute('aria-disabled') === 'true',
  getAttribute: (name: string) => button()?.getAttribute(name) ?? null,
})
const usCard = (value: 'yes' | 'no') =>
  document.querySelector(`input[name="us"][value="${value}"]`) as HTMLInputElement

describe('PAR-22 step 4', () => {
  it('holds « Continuer » with its reason once the company is said American', () => {
    show('passive_nfe')
    expect(next()?.disabled).toBe(false)
    act(() => usCard('yes').click())
    const held = next()
    expect(held?.disabled).toBe(true)
    const reason = held?.getAttribute('aria-describedby')
    expect(Boolean(reason && document.getElementById(reason)?.textContent)).toBe(true)
    act(() => usCard('no').click())
    expect(next()?.disabled).toBe(false)
  })

  it('holds « Continuer » until a status is chosen', () => {
    show(null)
    expect(next()?.disabled).toBe(true)
  })
})
