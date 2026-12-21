// @vitest-environment happy-dom
// PAR-24 (D2 v120/v121): steps 2 and 3 offer BO-94's lists as `core` serves them
// (`GET file-choices`), and step 5 says in place that the holder's name differs a little
// (PAR-24 · états des étapes, state 7).
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock('../app/(parcours)/clients/[id]/remplir/actions', () => ({ saveFileDraft: vi.fn() }))

const { BankStep, SituationStep, labelled, proofAge } = await import('./client-file-steps')
const { FILE_CHOICES, bankValues, situationValues } = await import('../lib/file-blocks')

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

const common = {
  action: (async () => null) as never,
  steps: [],
  railTitle: 'Dossier',
  name: 'Étienne Rouvière',
  female: false,
  hidden: { holderId: 'h1', fileId: 'f1', step: 'x' },
  documents: {},
  locale: 'fr' as const,
}

function mount(node: ReactNode) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(node))
  return host
}

const radios = (host: HTMLElement, name: string) =>
  [...host.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)].map((i) => i.value)

describe('PAR-24, BO-94’s lists', () => {
  it('offers the bands core serves, not the portal’s own', () => {
    const choices = {
      ...FILE_CHOICES,
      bands: { ...FILE_CHOICES.bands, income: ['under_25k', 'over_300k'] },
    }
    const host = mount(
      <SituationStep {...common} initial={situationValues(undefined)} choices={choices} />,
    )
    expect(radios(host, 'incomeBand')).toEqual(['under_25k', 'over_300k'])
  })

  it('leaves out a code it has no words for, and says the age BO-94 sets', () => {
    expect(labelled(['none', 'not_a_band'], 'partner.file.band', 'fr').map((o) => o.value)).toEqual(
      ['none'],
    )
    expect(proofAge(3, 'fr')).toBe('De moins de trois mois à l’envoi du dossier.')
    expect(proofAge(6, 'fr')).toBe('De moins de 6 mois à l’envoi du dossier.')
    expect(proofAge(3, 'fr', 12)).toBe(
      'De moins de 3 mois à l’envoi du dossier, 12 pour une attestation d’assurance habitation.',
    )
  })
})

describe('PAR-24-situation after PAR-23 (D2 v208 `PAR-23-situation-etats` state 3)', () => {
  const help = (host: HTMLElement, legend: string) => {
    const set = [...host.querySelectorAll('fieldset')].find((f) =>
      f.querySelector('legend')?.textContent?.startsWith(legend),
    )
    return [...(set?.querySelectorAll('.iv-field__help') ?? [])].at(-1)?.textContent
  }

  it('marks each answer the reading gave « Lu sur le document déposé », the others as typed', () => {
    const host = mount(
      <SituationStep
        {...common}
        fromReading="all"
        initial={situationValues({
          incomeBand: '150k_to_300k',
          sourceOfFunds: ['professional_income'],
        })}
        choices={FILE_CHOICES}
      />,
    )
    expect(help(host, 'Revenus annuels du foyer')).toBe('Lu sur le document déposé')
    expect(help(host, 'D’où vient')).toBe('Lu sur le document déposé')
    expect(help(host, 'Patrimoine net')).toBe('Saisi par vous')
    // Changed by the adviser, the answer is theirs.
    const other = host.querySelector<HTMLInputElement>(
      'input[name="incomeBand"][value="over_300k"]',
    )
    act(() => other?.click())
    expect(help(host, 'Revenus annuels du foyer')).toBe('Saisi par vous')
  })

  it('marks only the answers accepted as read when the others were not', () => {
    const host = mount(
      <SituationStep
        {...common}
        fromReading={['netWealthBand']}
        initial={situationValues({ incomeBand: '150k_to_300k', netWealthBand: 'over_1m' })}
        choices={FILE_CHOICES}
      />,
    )
    expect(help(host, 'Patrimoine net')).toBe('Lu sur le document déposé')
    expect(help(host, 'Revenus annuels du foyer')).toBe('Saisi par vous')
  })

  it('marks nothing read when the situation was not saved from a reading', () => {
    const host = mount(
      <SituationStep
        {...common}
        initial={situationValues({ incomeBand: '150k_to_300k' })}
        choices={FILE_CHOICES}
      />,
    )
    expect(help(host, 'Revenus annuels du foyer')).toBe('Saisi par vous')
  })
})

describe('PAR-24 step 5, state 7', () => {
  const warning = 'Le nom lu diffère un peu de son identité.'
  it('warns in place when core finds the holder’s name a little different', () => {
    const host = mount(
      <BankStep
        {...common}
        initial={bankValues(undefined)}
        points={[{ field: 'accountHolder', code: 'holder_name' }]}
      />,
    )
    expect(host.textContent?.includes(warning)).toBe(true)
  })
  it('says nothing for another point, even on the holder’s field', () => {
    const host = mount(
      <BankStep
        {...common}
        initial={bankValues(undefined)}
        points={[
          { field: 'iban', code: 'outside_eea' },
          { field: 'accountHolder', code: 'required' },
        ]}
      />,
    )
    expect(host.textContent?.includes(warning)).toBe(false)
  })
})

describe('PAR-24 step 3, state 5', () => {
  it('shows the evidence 1vest asks, to provide, and carries its request', () => {
    const host = mount(
      <SituationStep
        {...common}
        initial={situationValues(undefined)}
        choices={FILE_CHOICES}
        evidence={{ id: 'req-1', reason: null }}
      />,
    )
    expect(host.textContent?.includes('Justificatif de l’origine du patrimoine')).toBe(true)
    expect(host.textContent?.includes('À fournir')).toBe(true)
    expect(host.querySelector<HTMLInputElement>('input[name="evidence.requirement"]')?.value).toBe(
      'req-1',
    )
  })
  it('says only where it would appear while none is asked', () => {
    const host = mount(
      <SituationStep {...common} initial={situationValues(undefined)} choices={FILE_CHOICES} />,
    )
    expect(host.textContent?.includes('À fournir')).toBe(false)
    expect(host.querySelector('input[name="evidence.requirement"]')).toBe(null)
  })
})

describe('PAR-24 step 5, state 6', () => {
  it('refuses the company’s account in place', () => {
    const host = mount(
      <BankStep
        {...common}
        initial={bankValues(undefined)}
        points={[{ field: 'accountHolder', code: 'company_account' }]}
      />,
    )
    expect(host.textContent?.includes('Ce compte est celui de la société.')).toBe(true)
    expect(host.textContent?.includes('Le nom lu diffère un peu')).toBe(false)
  })
})
