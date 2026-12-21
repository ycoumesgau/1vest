import { describe, expect, it, vi } from 'vitest'

vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
const { cardOf, shown, openToYou } = await import('./catalogue')
const { texts } = await import('./text')

import type { Fund } from './core'

const x = texts('fr')
const retail = { id: 'c-a', code: 'A', currency: 'EUR', minimumAmount: 2_000_000 }
const fund = (over: Partial<Fund> = {}) =>
  ({
    id: 'f-vce',
    code: 'onevest-capital-europe-3',
    name: '1vest Capital Europe 3',
    shortName: 'VCE 3',
    legalForm: 'FCPR fiscal',
    status: 'open',
    fundType: 'evergreen',
    isEltif: false,
    eltifSince: null,
    riskIndicator: null,
    horizonYears: null,
    dealingCalendar: {
      subscriptionEnd: null,
      rule: { weekday: 4, time: '12:00', timeZone: 'Europe/Paris' },
    },
    openForSubscription: true,
    simulated: false,
    shareClasses: [retail],
    reservedClasses: 0,
    ...over,
  }) as unknown as Fund

describe('INV-30, a fund card as core publishes it', () => {
  it('names the form, the minimum and the weekly day, and offers « Souscrire »', () => {
    const card = cardOf(fund({ assetClass: 'private_equity' }), x, true)
    expect(card.line).toBe('Private Equity · FCPR evergreen')
    expect(card.badge).toEqual({ tone: 'success', label: 'Ouvert' })
    expect(card.facts.map((f) => [f.label, f.value])).toEqual([['Minimum', '20\u00a0000\u00a0€']])
    expect(card.asOf).toBe('Souscription en continu, ordres pris en compte chaque jeudi')
    expect(card.action).toEqual({ label: 'Souscrire', primary: true })
    expect(card.href).toBe('/souscrire/fonds/f-vce')
  })

  it('gives a closed-ended fund its lock-up and the last day of its period', () => {
    const card = cardOf(
      fund({
        fundType: 'closed_ended',
        lockUpYears: 10,
        riskIndicator: 6,
        dealingCalendar: { subscriptionEnd: '2027-04-30' },
      }),
      x,
      true,
    )
    // Open, it reads « FCPR » as D1 `Catalogue` writes VFC 3; closed, its published form.
    expect(card.line).toBe('FCPR')
    expect(
      cardOf(
        fund({ fundType: 'closed_ended', status: 'closed', openForSubscription: false }),
        x,
        true,
      ).line,
    ).toBe('FCPR fiscal')
    expect(card.facts.map((f) => f.label)).toEqual(['Minimum', 'Durée de blocage', 'Risque'])
    expect(card.facts[2]?.risk).toBe(6)
    expect(card.asOf).toBe('Souscription jusqu’au 30/04/2027')
    const undated = cardOf(fund({ fundType: 'closed_ended', dealingCalendar: null }), x, true)
    expect(undated.asOf).toBe(undefined)
  })

  it('says a fund is subscribed through an adviser only, and offers to see it', () => {
    const card = cardOf(fund({ adviserOnly: true }), x, true)
    expect(card.group).toBe('open')
    expect(card.badge).toEqual({ tone: 'info', label: 'Par votre conseiller' })
    expect(card.why).toBe('Ce fonds se souscrit uniquement avec un conseiller.')
    expect(card.action).toEqual({ label: 'Voir le fonds', primary: false })
    expect(cardOf(fund({ adviserOnly: true }), x, false).badge.label).toBe('Avec un conseiller')
  })

  it('writes a published legal form in the short words of D1', () => {
    const card = cardOf(
      fund({ legalForm: 'SLP', fundType: 'closed_ended', assetClass: 'growth', shareClasses: [] }),
      x,
      false,
    )
    expect(card.line).toBe('Capital-croissance\u00a0· FPS')
  })

  it('writes an FCPR approved as an ELTIF « FCPR · ELTIF », open or closed (D1 v254)', () => {
    const vfc3 = fund({
      fundType: 'closed_ended',
      assetClass: 'private_equity',
      isEltif: true,
      eltifSince: '2025-04-10',
    })
    expect(cardOf(vfc3, x, false).line).toBe('Private Equity\u00a0· FCPR\u00a0· ELTIF')
    expect(cardOf(vfc3, x, false).forms).toEqual(['FCPR', 'ELTIF'])
    // Qorval Founders Club, closed: the same, not its published « FCPR fiscal ».
    const qfc = fund({ ...vfc3, openForSubscription: false, status: 'closed' } as Partial<Fund>)
    expect(cardOf(qfc, x, false).line).toBe('Private Equity\u00a0· FCPR\u00a0· ELTIF')
    // VYC, an ELTIF with no French form, is unchanged.
    const vyc = fund({
      legalForm: 'FIA étranger (Lux)',
      isEltif: true,
      assetClass: 'private_debt',
    })
    expect(cardOf(vyc, x, false).line).toBe('Dette privée\u00a0· ELTIF')
    expect(cardOf(vyc, x, false).forms).toEqual(['ELTIF'])
  })

  it('tells a closed fund from one reserved to other investors', () => {
    const closed = cardOf(fund({ openForSubscription: false, status: 'closed' }), x, false)
    expect(closed.group).toBe('closed')
    expect(closed.why).toBe('La période de souscription est terminée.')
    expect(closed.asOf).toBe(undefined)
    const reserved = cardOf(fund({ shareClasses: [], reservedClasses: 2 }), x, false)
    expect(openToYou(fund({ shareClasses: [] }))).toBe(false)
    expect(reserved.why).toBe('Ce fonds est réservé aux investisseurs professionnels.')
    expect(reserved.action.primary).toBe(false)
  })
})

describe('INV-30, the view, the type and the search', () => {
  const cards = [
    cardOf(fund(), x, false),
    cardOf(
      fund({
        id: 'f-amb',
        name: '1vest Momentum Europe 2026',
        shortName: 'Ambition',
        legalForm: 'FCPI',
      }),
      x,
      false,
    ),
    cardOf(fund({ id: 'f-old', name: 'Qorval Patrimoine', openForSubscription: false }), x, false),
  ]
  it('keeps the funds open to the session, then every fund', () => {
    expect(shown(cards, 'open', '', '').map((c) => c.id)).toEqual(['f-vce', 'f-amb'])
    expect(shown(cards, 'all', '', '').length).toBe(3)
  })
  it('narrows by form and finds a name without its accents or its case', () => {
    expect(shown(cards, 'open', 'FCPI', '').map((c) => c.id)).toEqual(['f-amb'])
    expect(shown(cards, 'all', '', 'QÖRVAL').map((c) => c.id)).toEqual(['f-old'])
    expect(shown(cards, 'open', '', 'vce 3').map((c) => c.id)).toEqual(['f-vce'])
  })
  it('finds an FCPR approved as an ELTIF under « FCPR » and under « ELTIF », once in all', () => {
    const vfc3 = cardOf(
      fund({
        id: 'f-vfc3',
        name: '1vest Founders Club 3',
        fundType: 'closed_ended',
        isEltif: true,
      }),
      x,
      false,
    )
    const vyc = cardOf(
      fund({ id: 'f-vyc', name: 'VYC', legalForm: 'FIA étranger (Lux)', isEltif: true }),
      x,
      false,
    )
    const all = [...cards, vfc3, vyc]
    expect(shown(all, 'open', 'FCPR', '').map((c) => c.id)).toEqual(['f-vce', 'f-vfc3'])
    expect(shown(all, 'open', 'ELTIF', '').map((c) => c.id)).toEqual(['f-vfc3', 'f-vyc'])
    expect(shown(all, 'open', '', '').map((c) => c.id)).toEqual([
      'f-vce',
      'f-amb',
      'f-vfc3',
      'f-vyc',
    ])
  })

  it('only offers to see a fund open to her while her file is restricted (D1 v228)', () => {
    const card = cardOf(fund(), x, false, true)
    expect(card.group).toBe('open')
    expect(card.action).toEqual({ label: 'Voir le fonds', primary: false, secondary: true })
    expect(cardOf(fund(), x, false).action.primary).toBe(true)
  })
})
