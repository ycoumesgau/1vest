// PAR-41 on a fund in liquidation (D2 v139; lot 3, #301): the report's values, as D2 writes them.
import { describe, expect, it } from 'vitest'
import type { FundClientLine, FundDetail, FundLiquidation } from './core'
import {
  liquidationStage,
  receivedCell,
  receivedFoot,
  receivedLine,
  receivedNote,
  sinceOf,
  whereLines,
} from './fund-liquidation'

/** The formats' narrow no-break spaces, read as spaces. */
const n = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null).replace(/[  ]/g, ' '))

// Qorval Patrimoine 2015's half-year report at 30/06/2026, page 1.
const QP2015: FundLiquidation = {
  asOf: '2026-06-30',
  since: '2024-11-27',
  regulatorApprovedOn: '2024-11-20',
  companiesLeft: 31,
  estimatedValue: 1_950_000_000,
  paidPerUnit: 3_500,
  paidGross: true,
  payments: 2,
  netAssets: 2_007_227_874,
  returnSinceOriginBp: 750,
}
const line = (name: string, unitsScaled: number): FundClientLine => ({
  holderId: name,
  name,
  shareClassId: 'a',
  code: 'A',
  unitsScaled,
  unitDecimals: 3,
  currency: 'EUR',
  nav: { date: '2026-06-30', value: '72.55' },
  value: Math.round(unitsScaled * 72.55) / 10,
})
const fund = (over: Partial<FundDetail> = {}): FundDetail =>
  ({
    id: 'f',
    code: 'qorval-patrimoine-2015',
    name: 'Qorval Patrimoine 2015',
    shortName: 'Qorval Patrimoine 2015',
    status: 'liquidation',
    openForSubscription: false,
    legalForm: 'FCPI',
    fundType: 'closed_ended',
    isEltif: false,
    valuationFrequency: 'half_yearly',
    riskIndicator: 7,
    shareClasses: [
      {
        id: 'a',
        code: 'A',
        isin: 'FR1V29528976',
        currency: 'EUR',
        minimumAmount: null,
        entryFeeCapBp: null,
        subscriberKinds: ['natural_person', 'legal_person'],
        retailJourneys: true,
        unitDecimals: 3,
        nominal: 10_000,
        nav: { date: '2026-06-30', value: '72.550000' },
        fees: [],
        navHistory: [],
      },
    ],
    documents: [],
    liquidation: QP2015,
    clients: { lines: [], otherAdvisers: [] },
    ...over,
  }) as FundDetail

describe('the page a fund status chooses (D2 v139, rule for the build)', () => {
  it('liquidation, liquidated, or the other pages', () => {
    expect(liquidationStage({ status: 'liquidation' })).toBe('liquidation')
    expect(liquidationStage({ status: 'liquidated' })).toBe('done')
    expect(liquidationStage({ status: 'pre_liquidation' })).toBeNull()
    expect(liquidationStage({ status: 'closed' })).toBeNull()
  })
})

describe('« Où en est la liquidation » (PAR-41-liquidation)', () => {
  it('writes the report’s values as D2 does', () => {
    expect(n(sinceOf(QP2015, 'fr'))).toBe(
      'Le fonds est en liquidation depuis le 27/11/2024 ; l’AMF a donné son accord le 20/11/2024. Il vend ses dernières participations et verse aux porteurs les sommes reçues, au fil des ventes. Ses parts ne se souscrivent plus et ne se rachètent plus.',
    )
    expect(n(whereLines(fund(), 'fr'))).toEqual([
      { label: 'Reste à vendre', value: '31 sociétés, 19,5 millions d’euros en valeur estimée' },
      {
        label: 'Déjà versé aux porteurs',
        value: '35,00 € brut par part, en deux versements, soit 35 % de la valeur d’origine',
      },
      { label: 'Valeur d’origine de la part', value: '100,00 €' },
      { label: 'Actif net du fonds', value: '20 072 278,74 €' },
    ])
  })

  it('leads with the unit’s value on a phone (state 3)', () => {
    expect(n(whereLines(fund(), 'fr', true)[0])).toEqual({
      label: 'Valeur de la part A',
      value: '72,55 € au 30/06/2026, soit +7,5 % depuis l’origine, versements compris',
    })
  })

  it('says only what the report prints: no « brut » when it does not, no share without a nominal', () => {
    const net = fund({ liquidation: { ...QP2015, paidGross: false, payments: 3 } })
    expect(n(whereLines(net, 'fr')[1]?.value)).toBe(
      '35,00 € par part, en trois versements, soit 35 % de la valeur d’origine',
    )
    const cls = fund().shareClasses[0] as FundDetail['shareClasses'][number]
    const bare = fund({ shareClasses: [{ ...cls, nominal: null }] })
    expect(n(whereLines(bare, 'fr').map((l) => l.label))).toEqual([
      'Reste à vendre',
      'Déjà versé aux porteurs',
      'Actif net du fonds',
    ])
    expect(n(whereLines(bare, 'fr')[1]?.value)).toBe('35,00 € brut par part, en deux versements')
    expect(whereLines(fund({ liquidation: null }), 'fr')).toEqual([])
    // A share that is not a whole percentage keeps its decimal.
    const part = fund({ liquidation: { ...QP2015, paidPerUnit: 1_250 } })
    expect(n(whereLines(part, 'fr')[1]?.value)).toBe(
      '12,50 € brut par part, en deux versements, soit 12,5 % de la valeur d’origine',
    )
  })

  it('dates a liquidation the AMF approved after it began, in the same order (D2 v143)', () => {
    // Qorval Patrimoine n°6: in liquidation since 13/05/2025, approved on 16/05/2025.
    const ip6 = { ...QP2015, since: '2025-05-13', regulatorApprovedOn: '2025-05-16' }
    expect(n(sinceOf(ip6, 'fr'))).toMatch(
      /^Le fonds est en liquidation depuis le 13\/05\/2025 ; l’AMF a donné son accord le 16\/05\/2025\. Il vend/,
    )
  })

  it('says no date where the report prints none', () => {
    // Qorval Patrimoine n°5 dates its « dissolution », not a liquidation (D2 v143).
    expect(n(sinceOf({ ...QP2015, since: null, regulatorApprovedOn: null }, 'fr'))).toMatch(
      /^Il vend ses dernières participations/,
    )
  })
})

describe('what the firm’s clients already received (state 1)', () => {
  const held = fund({
    clients: {
      lines: [line('Thibault Lescure', 120_000), line('Corentin Mercadier', 80_000)],
      otherAdvisers: [],
    },
  })

  it('units × the amount paid per unit, gross', () => {
    expect(n(receivedLine(held, 'fr'))).toEqual({ label: 'Déjà reçu', value: '7 000,00 € brut' })
    const [first] = held.clients?.lines ?? []
    expect(n(receivedCell(first as FundClientLine, held, 'fr'))).toBe('4 200,00 €')
    expect(n(receivedNote(held, 'Parts émises.', 'fr'))).toBe(
      'Parts A, valorisées à 72,55 € la part, valeur publiée le 30/06/2026. « Déjà reçu » : 35,00 € brut par part.',
    )
    expect(
      n(receivedFoot('Les clients de Nadia Ferrand n’y figurent pas.', false, true, 'fr')),
    ).toBe(
      'Les clients de Nadia Ferrand n’y figurent pas. Les montants versés sont bruts, avant prélèvements sociaux, et arrivent directement chez vos clients.',
    )
    expect(n(receivedFoot('', true, true, 'fr'))).toMatch(/^Vos clients seulement\. Un nom ouvre/)
    // Qorval Patrimoine n°5 prints no « brut »: neither does the footnote.
    expect(n(receivedFoot('', true, false, 'fr'))).toBe(
      'Vos clients seulement. Un nom ouvre la fiche du client. Les montants versés arrivent directement chez vos clients.',
    )
    expect(receivedLine(fund(), 'fr')).toBeNull()
    // A fraction of a unit: 12,345 × 35,00 € = 432,075 €, rounded to the cent.
    expect(n(receivedCell(line('Albane Ravier', 12_345), held, 'fr'))).toBe('432,08 €')
  })
})
