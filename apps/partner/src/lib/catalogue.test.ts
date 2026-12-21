// PAR-40 « Fonds » (D2 v137; lot 3, #301): the catalogue as the firm's agreement opens it.
import { describe, expect, it } from 'vitest'
import { cardOf, catalogueOf, closedCount, folded, openCount } from './catalogue'
import type { CatalogueFund, FundClass } from './core'

/** The formats' narrow no-break spaces, read as spaces. */
const n = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null).replace(/[  ]/g, ' '))

const klass = (over: Partial<FundClass> = {}): FundClass => ({
  id: 'a',
  code: 'A',
  isin: 'FR1V63091634',
  currency: 'EUR',
  minimumAmount: 2_000_000,
  entryFeeCapBp: 400,
  subscriberKinds: ['natural_person', 'legal_person'],
  retailJourneys: true,
  unitDecimals: 3,
  nav: { date: '2026-11-13', value: '158.51' },
  fees: [],
  openToFirm: true,
  ...over,
})
const fund = (over: Partial<CatalogueFund> = {}): CatalogueFund => ({
  id: 'vce3',
  code: 'onevest-capital-europe-3',
  name: '1vest Capital Europe 3',
  shortName: 'VCE 3',
  status: 'open',
  openForSubscription: true,
  legalForm: 'FCPR fiscal',
  fundType: 'evergreen',
  isEltif: false,
  eltifSince: null,
  assetClass: 'private_equity',
  texts: { card: { fr: 'Capital-investissement européen.', en: 'European private equity.' } },
  sfdrArticle: null,
  riskIndicator: 3,
  horizonYears: 8,
  lockUpYears: null,
  liquidity: { redemption: 'monthly', capBp: null, from: null },
  valuationFrequency: 'weekly',
  dealingCalendar: null,
  dealing: {
    cutOff: '2026-12-03T11:00:00Z',
    dealingDate: '2026-12-03T11:00:00Z',
    rule: { weekday: 4, time: '12:00', timeZone: 'Europe/Paris' },
  },
  shareClasses: [klass(), klass({ id: 'd', code: 'D', minimumAmount: null })],
  heldByClients: false,
  ...over,
})
const vyc = fund({
  id: 'vyc',
  name: '1vest Yield Credit',
  shortName: 'VYC',
  legalForm: 'FIA étranger (Lux)',
  isEltif: true,
  eltifSince: null,
  assetClass: 'private_debt',
  horizonYears: null,
  riskIndicator: 4,
  liquidity: { redemption: 'quarterly', capBp: 500, from: null },
  valuationFrequency: 'monthly',
  dealing: null,
  shareClasses: [klass({ id: 'a1', code: 'A1', minimumAmount: 1_000_000, entryFeeCapBp: 200 })],
})
const vyo = fund({
  id: 'vyo',
  name: '1vest Yield Opportunities',
  shortName: 'VYO',
  legalForm: 'FIA étranger (Lux)',
  assetClass: 'secondaries',
  dealing: null,
  shareClasses: [klass({ id: 's', code: 'A1', openToFirm: false })],
})
const closed = (id: string, held: boolean, status = 'closed') =>
  fund({ id, name: id, status, openForSubscription: false, dealing: null, heldByClients: held })

describe('PAR-40, a fund open to the firm', () => {
  it('writes the facts D2 draws, from published values only', () => {
    const card = n(cardOf(fund(), 'fr'))
    expect(card.line).toBe('Private Equity · FCPR evergreen')
    expect(card.badge).toEqual({ label: 'Ouvert à votre cabinet', tone: 'success' })
    expect(card.facts.map((f) => [f.label, f.value])).toEqual([
      ['Parts ouvertes', 'A, D'],
      ['Minimum', '20 000 €'],
      ['Frais d’entrée', '4 % au plus'],
      ['Souscription', 'Chaque jeudi, 12 h'],
      ['Durée recommandée', '8 ans'],
      ['Risque', ''],
    ])
    expect(card.asOf).toEqual([
      'Prochaine centralisation le jeudi 03/12/2026 à 12 h.',
      'Part A : 158,51 € au 13/11/2026.',
    ])
    expect(card.action).toEqual({
      label: 'Nouvelle souscription',
      href: '/souscriptions/nouvelle?part=a',
      primary: true,
    })
  })

  it('says an evergreen fund’s redemption with its cap, and a closed-ended fund’s period', () => {
    const card = n(cardOf(vyc, 'fr'))
    expect(card.line).toBe('Dette privée · ELTIF')
    expect(card.facts.slice(3).map((f) => [f.label, f.value])).toEqual([
      ['Souscription', 'Chaque mois'],
      ['Rachat', 'Chaque trimestre, jusqu’à 5 %'],
      ['Risque', ''],
    ])
    expect(cardOf(vyc, 'fr').kinds).toEqual(['ELTIF'])
    const eec = n(cardOf(fund({ fundType: 'closed_ended', lockUpYears: 10, dealing: null }), 'fr'))
    expect(eec.facts.slice(3, 5).map((f) => [f.label, f.value])).toEqual([
      ['Souscription', 'Période ouverte'],
      ['Blocage', '10 ans'],
    ])
  })

  it('writes an FCPR approved as an ELTIF « FCPR · ELTIF », under both types (D2 v169)', () => {
    const vfc3 = fund({ fundType: 'closed_ended', isEltif: true, eltifSince: '2025-04-10' })
    const card = n(cardOf(vfc3, 'fr'))
    expect(card.line).toBe('Private Equity · FCPR · ELTIF')
    expect(card.kinds).toEqual(['FCPR', 'ELTIF'])
    // A closed one too (Qorval Founders Club), in place of its published « FCPR fiscal ».
    expect(n(cardOf({ ...vfc3, status: 'closed' }, 'fr')).line).toBe(
      'Private Equity · FCPR · ELTIF',
    )
  })
})

describe('PAR-40, a fund the firm cannot sell', () => {
  it('says why, opens its page, and offers no order', () => {
    const card = n(cardOf(vyo, 'fr'))
    expect(card.line).toBe('Secondaire · evergreen')
    expect(card.badge).toEqual({ label: 'Non ouvert à votre cabinet', tone: 'plain' })
    expect(card.facts[0]).toEqual({ label: 'Parts ouvertes', value: 'Aucune' })
    expect(card.why?.icon).toBe('lock')
    expect(card.asOf).toEqual([])
    expect(card.action).toEqual({ label: 'Voir le fonds', href: '/fonds/vyo', primary: false })
  })

  it('shows a closed fund’s last value and its state, and the clients who hold it', () => {
    const card = n(cardOf(closed('cip10', true, 'pre_liquidation'), 'fr'))
    expect(card.badge).toEqual({ label: 'En préliquidation', tone: 'plain' })
    expect(card.facts.map((f) => [f.label, f.value])).toEqual([
      ['Valeur de la part A', '158,51 €'],
      ['Datée du', '13/11/2026'],
      ['Risque', ''],
    ])
    expect(card.why).toEqual({ text: 'Détenu par vos clients.', icon: 'person' })
    expect(n(cardOf(closed('x', false), 'fr')).badge.label).toBe('Souscription fermée')
  })
})

describe('PAR-40, the lists', () => {
  it('puts the firm’s open funds first, the closed ones its clients hold first', () => {
    const institutional = fund({ id: 'growth', shareClasses: [] })
    // « Souscription ouverte » as published, though `core` takes no order on it (Midcap Feeder V).
    const feeder = fund({
      id: 'feeder',
      openForSubscription: false,
      shareClasses: [klass({ id: 'f', openToFirm: false })],
    })
    const { open, closed: shut } = catalogueOf(
      [vyo, fund(), vyc, closed('c1', false), closed('c2', true), institutional, feeder],
      'fr',
    )
    expect(open.map((c) => c.id)).toEqual(['vce3', 'vyc', 'vyo', 'feeder'])
    expect(open[3]?.action.label).toBe('Voir le fonds')
    open.pop()
    expect(shut.map((c) => c.id)).toEqual(['c2', 'c1'])
    expect(n(openCount(open, 'fr'))).toBe('3 fonds, dont 2 ouverts à votre cabinet')
    expect(n(closedCount(shut, 'first', 'fr'))).toBe(
      '2 fonds, dont 1 détenu par vos clients, présenté en premier.',
    )
    expect(n(openCount([open[2] as never], 'fr'))).toBe('1 fonds, aucun ouvert à votre cabinet')
  })

  it('searches without accents or case', () => {
    expect(cardOf(fund(), 'fr').search.includes(folded('CAPITAL europe'))).toBe(true)
    expect(cardOf(fund({ name: 'Fonds Éléa' }), 'fr').search.includes(folded('elea'))).toBe(true)
    expect(folded('Énergie ')).toBe('energie')
  })
})
