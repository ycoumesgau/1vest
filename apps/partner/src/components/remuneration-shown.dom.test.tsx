// @vitest-environment happy-dom
// The firm's remuneration where the adviser decides (#148): PAR-31's « Rémunération de votre
// cabinet » with the retrocession beside the entry fee (D2 PAR-31, nominal), and PAR-21's
// « Rémunération perçue sur ce client » for the firm head (D2 PAR-21 · États, state 4).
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
const { ClientRemuneration, statementsSentence } = await import('./client-remuneration')
const { retroNote } = await import('./journey-forms')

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
const text = () => (document.body.textContent ?? '').replace(/\s/g, ' ')
type Rule = {
  feeBp: number
  unit: 'pct_of_fee' | 'pct_of_nav'
  maxBp: number
  isMaximum: boolean
  base: 'nav_share' | 'subscriptions_net' | 'min_subscriptions_nav' | 'nav_pro_rata_subscriptions'
  pureRegisteredBp: number | null
  validUntil: string | null
}
// The seed's three clauses (`seed/remuneration.ts`): VCE 3, QFC, VFO 3 part A.
const RULE: Rule = {
  feeBp: 180,
  unit: 'pct_of_fee',
  maxBp: 5000,
  isMaximum: true,
  base: 'nav_share',
  pureRegisteredBp: null,
  validUntil: null,
}
const QFC: Rule = {
  ...RULE,
  feeBp: 250,
  maxBp: 4000,
  base: 'subscriptions_net',
  pureRegisteredBp: 3600,
  validUntil: '2027-12-31',
}
const VFO: Rule = {
  ...QFC,
  isMaximum: false,
  base: 'min_subscriptions_nav',
  validUntil: '2030-12-31',
}
const amountStep = (retro: { bp: number; rule: Rule | null } | null) =>
  render(
    <AmountForm
      action={async () => null}
      steps={[]}
      railTitle="Souscription de Camille Vasseur"
      id="s1"
      initial={{ amount: '20 000', fee: '3,00', method: 'direct_debit', tax: false }}
      threshold={5_000_000}
      classLine="VCE 3, part A"
      subscriber="Camille Vasseur"
      cap={null}
      code="A"
      female
      retro={retro}
      locale="fr"
    />,
  )

describe('PAR-31 « Ce que perçoit votre cabinet » (D2 v211 PAR-31-revue state 6)', () => {
  it('gives the fee and the retrocession as a share of the management fee, at no cost more', () => {
    amountStep({ bp: 81, rule: RULE })
    const box = document.querySelector('[aria-labelledby="remuneration"]')?.textContent ?? ''
    const said = box.replace(/\s/g, ' ')
    expect(said).toContain('Ce que perçoit votre cabinet')
    expect(said).toContain('600,00 €, une foisla totalité des frais d’entrée payés par la cliente')
    expect(said).toContain(
      '162,00 € par an45 % des frais de gestion, tant que la cliente garde ses parts',
    )
    expect(said).toContain(
      'La rétrocession ne coûte rien de plus à la cliente : c’est une part des frais de gestion qu’elle paie dans tous les cas. Le règlement du fonds en permet 50 % au plus. Montant à la valeur d’aujourd’hui. La cliente voit ces deux lignes avant de signer.',
    )
    const client = document.querySelector('[aria-labelledby="recap"]')?.textContent ?? ''
    expect(client.replace(/\s/g, ' ')).toContain('600,00 €en plus du montant, une fois')
  })

  it('says the management fee on the client’s side and the centralisation aimed at', () => {
    render(
      <AmountForm
        action={async () => null}
        steps={[]}
        railTitle="Souscription de Camille Vasseur"
        id="s1"
        initial={{ amount: '20 000', fee: '3,00', method: 'direct_debit', tax: false }}
        threshold={5_000_000}
        classLine="VCE 3, part A"
        subscriber="Camille Vasseur"
        cap={null}
        code="A"
        retro={{ bp: 81, rule: RULE }}
        managementFeeBp={180}
        cutOff="2026-12-03T11:00:00Z"
        locale="fr"
      />,
    )
    const client = (document.querySelector('[aria-labelledby="recap"]')?.textContent ?? '').replace(
      /\s/g,
      ' ',
    )
    expect(client).toContain('Ce que paie le client')
    expect(client).toContain(
      'Frais de gestion du fonds1,80 % par anpris dans le fonds, déjà compris dans la valeur de la part',
    )
    expect(client).toContain('Centralisation viséeJeudi 03/12/2026, 12 h')
  })

  it('says the rule of each clause (D2 v203 b, c, d), its last day only when given', () => {
    const fr = (bp: number, rule: Rule, female = false) =>
      retroNote({ bp, rule }, 'A', female, 'fr').replace(/\s/g, ' ')
    expect(fr(80, QFC)).toBe(
      'La rétrocession est de 32 % des frais de gestion de la part A (2,50 % par an du montant souscrit) ; pour des parts au nominatif pur, le règlement du fonds en permet 36 % au plus, jusqu’au 31/12/2027. Montant calculé sur le montant investi, hors frais d’entrée. Le client voit ces deux lignes avant de signer.',
    )
    expect(fr(90, VFO)).toBe(
      'La rétrocession est de 36 % des frais de gestion de la part A (2,50 % par an du montant souscrit) : c’est le taux que le règlement du fonds fixe pour des parts au nominatif pur, jusqu’au 31/12/2030. Montant calculé sur le montant investi, hors frais d’entrée. Le client voit ces deux lignes avant de signer.',
    )
    expect(fr(90, { ...VFO, pureRegisteredBp: null, validUntil: null })).toContain(
      '(2,50 % par an du montant souscrit) ; le règlement du fonds fixe ce taux. Montant calculé',
    )
    const nav: Rule = { ...RULE, unit: 'pct_of_nav', maxBp: 100 }
    expect(fr(81, nav, true)).toBe(
      'La rétrocession est de 0,81 % par an de la valeur des parts ; le règlement du fonds en permet 1,00 % au plus. Montant à la valeur d’aujourd’hui. La cliente voit ces deux lignes avant de signer.',
    )
    expect(fr(81, { ...nav, isMaximum: false })).toContain(
      'de la valeur des parts : c’est le taux que le règlement du fonds fixe. Montant à la valeur',
    )
    expect(fr(81, { ...nav, isMaximum: false })).not.toContain('frais de gestion')
  })

  it('gives the rate of the units’ value or of the amount invested where no fee share is set', () => {
    amountStep({ bp: 80, rule: { ...QFC, unit: 'pct_of_nav' } })
    expect(text()).toContain('0,80 % du montant investi')
    amountStep({ bp: 81, rule: { ...RULE, unit: 'pct_of_nav', maxBp: 100 } })
    expect(text()).toContain('0,81 % de la valeur des parts')
  })

  it('has no retrocession line when the agreement sets none, and no rule note without a rule', () => {
    amountStep(null)
    expect(text()).not.toContain('par an')
    amountStep({ bp: 81, rule: null })
    expect(text()).toContain('162,00 € par an')
    expect(text()).not.toContain('frais de gestion de la part')
    expect(text()).toContain('La cliente voit ces deux lignes avant de signer.')
  })
})

describe('PAR-21 « Rémunération perçue sur ce client » (D2 PAR-21 · États, state 4)', () => {
  it('says the year’s amounts, the statements, what is pending and a fee to come', () => {
    render(
      <ClientRemuneration
        pay={{
          year: 2026,
          entryFees: 0,
          retrocessions: 70_184,
          pending: 25_049,
          quarters: [1, 2, 3],
          feeToCome: true,
          since: null,
        }}
        name="Camille Vasseur"
        female
        locale="fr"
      />,
    )
    expect(document.querySelector('h2')?.textContent).toBe('Rémunération perçue sur ce client')
    expect(text()).toContain('2026')
    expect(text()).toContain('Frais d’entrée0,00 €')
    expect(text()).toContain('Rétrocessions701,84 €')
    expect(text()).toContain(
      'Relevés des trois premiers trimestres, dont 250,49 € en attente de paiement. Les frais d’entrée de la souscription en cours compteront à l’émission des parts. Ce montant sert au relevé annuel des frais que le cabinet remet à la cliente.',
    )
  })

  it('leaves out what does not apply: nothing pending, no order in progress', () => {
    render(
      <ClientRemuneration
        pay={{
          year: 2026,
          entryFees: 60_000,
          retrocessions: 45_135,
          pending: 0,
          quarters: [1, 2],
          feeToCome: false,
          since: null,
        }}
        name="Antoine Mercadier"
        female={false}
        locale="fr"
      />,
    )
    expect(text()).toContain(
      'Relevés des 1er et 2e trimestres. Ce montant sert au relevé annuel des frais que le cabinet remet au client.',
    )
    expect(text()).not.toContain('en attente')
  })

  it('names the quarters in order, the first three together as today (D2 v203 4 d)', () => {
    const say = (quarters: number[]) =>
      statementsSentence(
        {
          year: 2026,
          entryFees: 0,
          retrocessions: 100,
          pending: 0,
          quarters,
          feeToCome: false,
          since: null,
        },
        { name: 'X', female: true },
        'fr',
      )
    expect(say([3])).toBe('Relevé du 3e trimestre.')
    expect(say([2, 3])).toBe('Relevés des 2e et 3e trimestres.')
    expect(say([1, 3])).toBe('Relevés des 1er et 3e trimestres.')
    expect(say([1, 2, 4])).toBe('Relevés des 1er, 2e et 4e trimestres.')
    expect(say([1, 2, 3])).toBe('Relevés des trois premiers trimestres.')
    expect(say([1, 2, 3, 4])).toBe('Relevés des quatre trimestres.')
  })

  it('says a single statement all pending, and the day the client came (D2 v203 4 c)', () => {
    render(
      <ClientRemuneration
        pay={{
          year: 2026,
          entryFees: 0,
          retrocessions: 3_231,
          pending: 3_231,
          quarters: [3],
          feeToCome: false,
          since: { on: '2026-08-16', by: 'arrival' },
        }}
        name="Antoine Mercadier"
        female={false}
        locale="fr"
      />,
    )
    expect(text()).toContain(
      'Relevé du 3e trimestre, en attente de paiement. Antoine Mercadier est au cabinet depuis le 16/08/2026. Ce montant sert au relevé annuel des frais que le cabinet remet au client.',
    )
  })

  it('says no statement yet, and from which quarter units issued this year count (4 b)', () => {
    const pay = {
      year: 2026,
      entryFees: 118_605,
      retrocessions: 0,
      pending: 0,
      quarters: [],
      feeToCome: false,
      since: { on: '2026-10-16', by: 'subscription' as const },
    }
    render(<ClientRemuneration pay={pay} name="Maëlle Quintrel" female locale="fr" />)
    expect(text()).toContain(
      'Aucun relevé de 2026 ne porte encore sur cette cliente : ses parts, émises le 16/10/2026, comptent à partir du relevé du 4e trimestre. Ce montant sert',
    )
    expect(statementsSentence({ ...pay, since: null }, { name: 'X', female: false }, 'fr')).toBe(
      'Aucun relevé de 2026 ne porte encore sur ce client.',
    )
  })
})
