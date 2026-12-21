// PAR-41 « Fiche fonds » (D2 v136; lot 3, #301): only what `core` publishes, as D2 writes it.
import { describe, expect, it } from 'vitest'
import type { FundDetail, FundDocument } from './core'
import {
  calendarOf,
  datesText,
  docsOf,
  factsOf,
  feeNoteOf,
  feeRowsOf,
  firstClass,
  formText,
  kindsOf,
  periodsOf,
  subLineOf,
  subscribable,
  subscriptionEnded,
  termsOf,
  videoOf,
} from './fund'
import { clientsTableOf, firmLinesOf } from './fund-firm'

/** The formats' narrow no-break spaces, read as spaces. */
const n = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null).replace(/[\u00a0\u202f]/g, ' '))

type Klass = FundDetail['shareClasses'][number]
const klass = (over: Partial<Klass> = {}): Klass => ({
  id: 'a',
  code: 'A',
  isin: 'FR1V63091634',
  currency: 'EUR',
  minimumAmount: 2_000_000,
  entryFeeCapBp: 400,
  subscriberKinds: ['natural_person', 'legal_person'],
  retailJourneys: true,
  openToFirm: true,
  unitDecimals: 3,
  nav: { date: '2026-11-13', value: '158.51' },
  fees: [
    {
      kind: 'entry',
      rateBp: 400,
      basis: 'amount_subscribed',
      hurdleBp: null,
      perYear: false,
      example: false,
      documentId: null,
    },
    {
      kind: 'management',
      rateBp: 180,
      basis: 'net_assets',
      hurdleBp: null,
      perYear: true,
      example: false,
      documentId: null,
    },
    {
      kind: 'performance',
      rateBp: 1000,
      basis: 'net_asset_increase',
      hurdleBp: null,
      // As VCE 3's is published: a yearly share of the rise, written « 10 % » (D2 v122).
      perYear: true,
      example: false,
      documentId: null,
    },
  ],
  navHistory: [],
  ...over,
})
const doc = (over: Partial<FundDocument>): FundDocument => ({
  id: 'd',
  title: 'x',
  category: 'regulation',
  mimeType: 'application/pdf',
  publishedAt: null,
  periodEnd: null,
  shareClassId: null,
  ...over,
})
const fund = (over: Partial<FundDetail> = {}): FundDetail => ({
  id: 'f',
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
  texts: null,
  sfdrArticle: null,
  riskIndicator: 3,
  horizonYears: 8,
  lockUpYears: null,
  liquidity: { redemption: 'monthly', capBp: null, from: null },
  valuationFrequency: null,
  dealingCalendar: null,
  dealing: {
    cutOff: '2026-12-03T11:00:00Z',
    dealingDate: '2026-12-03T11:00:00Z',
    rule: { weekday: 4, time: '12:00', timeZone: 'Europe/Paris' },
  },
  video: null,
  managementCompany: { id: 'm', legalName: '1vest Asset Management' },
  shareClasses: [klass(), klass({ id: 'd', code: 'D', isin: 'FR1V42159833', minimumAmount: null })],
  documents: [],
  ...over,
})

describe('PAR-41, the head', () => {
  it('writes the form as D2 does, evergreen or as published', () => {
    expect(n(formText(fund(), 'fr'))).toBe('FCPR evergreen')
    expect(n(formText(fund({ fundType: 'closed_ended' }), 'fr'))).toBe('FCPR fiscal')
    expect(n(formText(fund({ isEltif: true, legalForm: 'ELTIF lux' }), 'fr'))).toBe('ELTIF')
  })

  it('writes an FCPR approved as an ELTIF « FCPR · ELTIF », dated under « Forme » (D2 v169)', () => {
    const vfc3 = fund({
      isEltif: true,
      eltifSince: '2025-04-10',
      fundType: 'closed_ended',
      liquidity: { redemption: null, capBp: null, from: null },
    })
    expect(n(formText(vfc3, 'fr'))).toBe('FCPR · ELTIF')
    expect(kindsOf(vfc3)).toEqual(['FCPR', 'ELTIF'])
    // Its legal nature stays an FCPR in the line under the title.
    expect(n(subLineOf(vfc3, 'fr'))).toMatch(/^Fonds commun de placement à risques géré par/)
    const form = factsOf(vfc3, 'fr').find((f) => f.label === 'Forme')
    expect(n(form?.value ?? '')).toBe('FCPR · ELTIF')
    expect(n(form?.sub ?? '')).toBe(
      'Fonds commun de placement à risques, agréé par l’AMF comme ELTIF (fonds européen d’investissement à long terme) depuis le 10/04/2025',
    )
    // The same on a closed fund (Qorval Founders Club), and no mark without a date.
    const closed = { ...vfc3, status: 'closed', eltifSince: '2020-06-02' }
    expect(n(factsOf(closed, 'fr').find((f) => f.label === 'Forme')?.sub ?? '')).toMatch(
      /depuis le 02\/06\/2020$/,
    )
    const undated = factsOf({ ...vfc3, eltifSince: null }, 'fr').find((f) => f.label === 'Forme')
    expect(undated?.sub === undefined).toBe(true)
    // An ELTIF with no French form (VYC) is « ELTIF », under that type only, with no mark.
    const vyc = fund({ isEltif: true, eltifSince: '2024-01-01', legalForm: 'FIA étranger (Lux)' })
    expect(kindsOf(vyc)).toEqual(['ELTIF'])
    expect(factsOf(vyc, 'fr').find((f) => f.label === 'Forme')?.sub === undefined).toBe(true)
  })

  it('names the form in full, the company and the first class', () => {
    expect(n(subLineOf(fund(), 'fr'))).toBe(
      'Fonds commun de placement à risques géré par 1vest Asset Management. Part A, code ISIN FR1V63091634.',
    )
    expect(
      n(subLineOf(fund({ managementCompany: null, legalForm: 'SLP', shareClasses: [] }), 'fr')),
    ).toBe('SLP.')
  })

  it('speaks of a class the firm may sell, never of an insurers’ class it sees as held', () => {
    const f = fund({
      shareClasses: [
        klass({ id: 'c', code: 'C', subscriberKinds: ['insurer'], retailJourneys: false }),
        klass(),
      ],
    })
    expect(n(firstClass(f)?.code)).toBe('A')
    expect(n(termsOf(f, 'fr')[0]?.value)).toBe('Part A · FR1V63091634')
  })

  it('counts a class without the agreement’s word as not open to the firm', () => {
    const f = fund({ shareClasses: [klass({ openToFirm: undefined })] })
    expect(subscribable(f)).toBe(false)
  })

  it('offers « Nouvelle souscription » only for a fund open with a class for the firm', () => {
    expect(n(subscribable(fund()))).toBe(true)
    expect(n(subscribable(fund({ openForSubscription: false })))).toBe(false)
    expect(
      n(
        subscribable(
          fund({ shareClasses: [klass({ subscriberKinds: ['insurer'], retailJourneys: false })] }),
        ),
      ),
    ).toBe(false)
  })
})

describe('PAR-41, the terms for the firm', () => {
  it('lists the next three dealing dates a week apart, the year once', () => {
    expect(n(datesText(['2026-11-26', '2026-12-03', '2026-12-10'], 'fr'))).toBe(
      '26/11, 03/12 et 10/12/2026',
    )
    expect(n(datesText(['2026-12-24', '2026-12-31', '2027-01-07'], 'fr'))).toBe(
      '24/12/2026, 31/12/2026 et 07/01/2027',
    )
    expect(n(calendarOf(fund(), 'fr'))).toBe(
      'Centralisation chaque jeudi à 12 h, heure de Paris. Prochaines dates : 03/12, 10/12 et 17/12/2026',
    )
  })

  it('writes the classes, the fee set by the adviser, payment and units', () => {
    expect(n(termsOf(fund(), 'fr').map((t) => [t.label, t.value]))).toEqual([
      ['Parts ouvertes au cabinet', 'Part A · FR1V63091634\nPart D · FR1V42159833'],
      ['Frais d’entrée', 'Fixés par vous, de 0 % à 4 % au plus'],
      [
        'Calendrier',
        'Centralisation chaque jeudi à 12 h, heure de Paris. Prochaines dates : 03/12, 10/12 et 17/12/2026',
      ],
      ['Modes de règlement', 'Virement ; prélèvement SEPA'],
      ['Nombre de parts', 'Connu à la valeur liquidative de la centralisation'],
    ])
  })

  it('leaves out payment and units when the fund takes no order', () => {
    const keys = termsOf(fund({ openForSubscription: false, dealing: null }), 'fr').map(
      (t) => t.key,
    )
    expect(n(keys.includes('payment') || keys.includes('units'))).toBe(false)
  })

  it('writes no terms, nor a centralisation, for a closed fund', () => {
    const shut = fund({ status: 'closed', openForSubscription: false })
    expect(termsOf(shut, 'fr')).toEqual([])
    expect(factsOf(shut, 'fr').some((f) => f.label === 'Centralisation')).toBe(false)
  })
})

describe('PAR-41, the key figures', () => {
  it('says the eight facts of D2, the liquidity without its cap when none is published', () => {
    const facts = factsOf(fund(), 'fr')
    expect(n(facts.map((f) => f.label))).toEqual([
      'Valeur liquidative',
      'Souscription minimale',
      'Frais d’entrée',
      'Centralisation',
      'Forme',
      'Liquidité',
      'Durée de placement recommandée',
      'Indicateur de risque',
    ])
    expect(n(facts[0])).toMatchObject({ value: '158,51 €', sub: 'au 13/11/2026' })
    expect(n(facts[1])).toMatchObject({ value: '20 000 €', sub: 'part A' })
    expect(n(facts[5])).toMatchObject({ value: 'Rachat chaque mois', sub: 'sans garantie' })
  })

  it('writes the published cap, and leaves out a line with no published value', () => {
    const capped = fund({ liquidity: { redemption: 'monthly', capBp: 500, from: null } })
    expect(n(factsOf(capped, 'fr')[5]?.sub)).toBe(
      'dans la limite de 5 % de l’actif net par trimestre, sans garantie',
    )
    const bare = fund({
      riskIndicator: null,
      horizonYears: null,
      liquidity: { redemption: null, capBp: null, from: null },
      shareClasses: [klass({ nav: null, minimumAmount: null })],
    })
    expect(n(factsOf(bare, 'fr').map((f) => f.label))).toEqual([
      'Frais d’entrée',
      'Centralisation',
      'Forme',
    ])
  })
})

describe('PAR-41, the fees', () => {
  it('writes the published fees, never an example one', () => {
    const rows = feeRowsOf(
      klass({
        fees: [
          ...klass().fees,
          {
            kind: 'exit',
            rateBp: 100,
            basis: 'amount_redeemed',
            hurdleBp: null,
            perYear: false,
            example: true,
            documentId: null,
          },
        ],
      }),
      'fr',
    )
    expect(n(rows.map((r) => [r.name, r.rate, r.base]))).toEqual([
      ['Frais d’entrée', '4 % au plus', 'Du montant souscrit, à la souscription'],
      ['Frais de gestion', '1,80 % par an', 'De l’actif net'],
      ['Commission de performance', '10 %', 'De la hausse annuelle de l’actif net'],
    ])
    expect(n(feeRowsOf(klass({ fees: [], entryFeeCapBp: null }), 'fr'))).toEqual([])
  })

  it('dates its caption by the key information document, or says none', () => {
    const kid = doc({
      id: 'k',
      category: 'kid',
      shareClassId: 'a',
      publishedAt: '2026-02-10T00:00:00Z',
    })
    expect(n(feeNoteOf(fund({ documents: [kid] }), klass(), 'fr'))).toBe(
      'Taux maximums, tels que publiés dans le document d’informations clés de février 2026 et le règlement du fonds.',
    )
    // VCE 3's fees come from its rules: the caption is not dated by them.
    const rules = doc({ id: 'r', category: 'regulation', publishedAt: '2026-10-20T10:00:00Z' })
    const fromRules = klass({ fees: klass().fees.map((f) => ({ ...f, documentId: 'r' })) })
    expect(n(feeNoteOf(fund({ documents: [rules] }), fromRules, 'fr'))).toContain(
      'document d’informations clés et le règlement',
    )
    expect(n(feeNoteOf(fund(), klass(), 'fr'))).toContain(
      'document d’informations clés et le règlement',
    )
  })
})

describe('PAR-41, the documents', () => {
  const docs = [
    doc({ id: 'ann', category: 'annual_report', periodEnd: '2026-06-30' }),
    doc({ id: 'kid-a', category: 'kid', shareClassId: 'a', publishedAt: '2026-02-10T00:00:00Z' }),
    doc({ id: 'kid-c', category: 'kid', shareClassId: 'c', publishedAt: '2026-02-10T00:00:00Z' }),
    doc({ id: 'per', category: 'periodic_report', periodEnd: '2026-06-30' }),
    doc({ id: 'reg', category: 'regulation', publishedAt: '2026-10-20T10:00:00Z' }),
    doc({ id: 'bro', category: 'brochure' }),
  ]

  it('puts the regulation, the reports and the rest in D2’s order, the kit apart', () => {
    const { regulatory, kit } = docsOf(fund({ documents: docs }), 'fr')
    expect(n(regulatory.map((d) => [d.title, d.meta]))).toEqual([
      ['Règlement du fonds', '20/10/2026'],
      ['Rapport de gestion', 'Au 30/06/2026'],
      ['Rapport annuel 2026', 'Exercice clos le 30/06/2026'],
    ])
    expect(n(kit.map((d) => [d.title, d.meta]))).toEqual([
      ['Plaquette du fonds', 'Document commercial'],
      ['Document d’informations clés, part A', 'Février 2026'],
    ])
  })

  it('dates the regulation and the key information document by version on PAR-50', () => {
    const { regulatory, kit } = docsOf(fund({ documents: docs }), 'fr', 'list')
    expect(n(regulatory[0]?.meta)).toBe('Version du 20/10/2026')
    expect(n(kit[1]?.meta)).toBe('Version 02/2026')
    expect(n(regulatory[1]?.meta)).toBe('Au 30/06/2026')
    // PAR-50's « Nouveau » reads the day each line carries.
    expect(n(regulatory[0]?.publishedAt)).toBe('2026-10-20T10:00:00Z')
  })

  it('keeps no sales kit for a fund in liquidation', () => {
    const { kit, regulatory } = docsOf(
      fund({ status: 'liquidation', documents: docs }),
      'fr',
      'list',
    )
    expect(n(kit.map((d) => d.id))).toEqual(['bro'])
    expect(n(regulatory.some((d) => d.id === 'kid-a'))).toBe(true)
  })

  it('leaves out the documents of a class the firm cannot sell', () => {
    const { kit } = docsOf(fund({ documents: docs }), 'fr')
    expect(n(kit.some((d) => d.id === 'kid-c'))).toBe(false)
  })
})

describe('PAR-41, the curve and the video', () => {
  const history = [
    { date: '2023-12-01', value: '131.80' },
    { date: '2025-11-30', value: '154.70' },
    { date: '2026-11-13', value: '158.51' },
  ]

  it('keeps the periods with two values at least, and says each one', () => {
    const periods = periodsOf(history, 'EUR', 'fr')
    expect(n(periods.map((p) => [p.value, p.points.length]))).toEqual([
      ['1y', 2],
      ['3y', 3],
      ['all', 3],
    ])
    expect(n(periods[0]?.summary)).toBe(
      'La valeur de la part passe de 154,70 € le 30/11/2025 à 158,51 € le 13/11/2026.',
    )
    expect(n(periodsOf(history.slice(0, 1), 'EUR', 'fr'))).toEqual([])
  })

  it('plays the published video behind our poster, and shows the poster alone without one', () => {
    expect(n(videoOf(fund()))).toEqual({ poster: '/affiches/video-vce3.jpg' })
    const video = {
      provider: 'vimeo' as const,
      id: '1',
      url: 'https://vimeo.com/1',
      embedUrl: 'https://player.vimeo.com/video/1',
    }
    expect(n(videoOf(fund({ code: 'other', video })))).toEqual({
      src: video.embedUrl,
      hostHref: video.url,
      poster: '/affiches/video-variante.jpg',
    })
  })
})

describe('PAR-41 on a fund closed to subscription (D2 v138)', () => {
  const line = (
    over: Partial<NonNullable<FundDetail['clients']>['lines'][number]>,
  ): NonNullable<FundDetail['clients']>['lines'][number] => ({
    holderId: 'h1',
    name: 'Camille Vasseur',
    shareClassId: 'a',
    code: 'A',
    unitsScaled: 319_000,
    unitDecimals: 3,
    currency: 'EUR',
    nav: { date: '2026-10-30', value: '128.200000' },
    value: 4_089_580,
    ...over,
  })
  const vfo3 = (over: Partial<FundDetail> = {}) =>
    fund({
      status: 'closed',
      openForSubscription: false,
      fundType: 'closed_ended',
      riskIndicator: 4,
      valuationFrequency: 'fortnightly',
      lockUpYears: 8,
      shareClasses: [
        klass({ retrocessionBp: 90, nav: { date: '2026-10-30', value: '128.200000' } }),
      ],
      clients: {
        lines: [
          line({}),
          line({ holderId: 'h2', name: 'Léonie Barthès', unitsScaled: 700_000, value: 8_974_000 }),
        ],
        otherAdvisers: ['Nadia Ferrand'],
      },
      ...over,
    })

  it('gives four facts: the value, the form, the valuation and the risk', () => {
    expect(n(factsOf(vfo3(), 'fr').map((f) => [f.label, f.value]))).toEqual([
      ['Valeur liquidative', '128,20 €'],
      ['Forme', 'FCPR fiscal'],
      ['Valorisation', 'Deux fois par mois'],
      ['Indicateur de risque', ''],
    ])
  })

  it('tells the firm its clients, the value of their units and its retrocession', () => {
    expect(n(firmLinesOf(vfo3(), 'fr'))).toEqual([
      { label: 'Vos clients', value: '2 clients, 1 019 parts A' },
      { label: 'Valeur de leurs parts', value: '130 635,80 € au 30/10/2026' },
      {
        label: 'Votre rétrocession',
        value: '0,90 % par an, sur les souscriptions nettes de frais',
      },
    ])
    expect(firmLinesOf(vfo3({ clients: { lines: [], otherAdvisers: [] } }), 'fr')).toEqual([])
    // No rate set by the agreement: no line.
    const noRate = vfo3({ shareClasses: [klass({ retrocessionBp: null })] })
    expect(firmLinesOf(noRate, 'fr').map((l) => l.label)).not.toContain('Votre rétrocession')
  })

  it('names the table’s class, its total, and the firm’s other advisers', () => {
    const table = n(clientsTableOf(vfo3(), 'fr'))
    expect([table.note, table.unitsHeader, table.totalUnits, table.totalValue]).toEqual([
      'Parts A émises, valorisées à 128,20 € la part, valeur publiée le 30/10/2026.',
      'Parts A',
      '1 019',
      '130 635,80 €',
    ])
    expect(table.footnote).toBe(
      'Vos clients seulement : les clients de Nadia Ferrand dans ce fonds n’y figurent pas. Un nom ouvre la fiche du client.',
    )
    const two = vfo3({
      clients: { lines: [line({})], otherAdvisers: ['Ana Roy', 'Nadia Ferrand', 'Paul Ink'] },
    })
    expect(n(clientsTableOf(two, 'fr').footnote)).toContain(
      'les clients de Ana Roy, Nadia Ferrand et Paul Ink dans',
    )
  })
})

describe('PAR-41, which page a fund that takes no order gets (D2 v138)', () => {
  it('draws the closed page for a closed fund or one in pre-liquidation, not a liquidated one', () => {
    expect(
      ['open', 'closed', 'pre_liquidation', 'liquidation', 'liquidated'].map((status) =>
        subscriptionEnded({ status }),
      ),
    ).toEqual([false, true, true, false, false])
  })

  it('lists the key information document among the regulatory documents of a closed fund', () => {
    const kid = doc({ id: 'k', category: 'kid', shareClassId: 'a', publishedAt: '2024-01-02' })
    const closed = docsOf(fund({ status: 'closed', documents: [kid] }), 'fr')
    expect([closed.regulatory.length, closed.kit.length]).toEqual([1, 0])
    const open = docsOf(fund({ documents: [kid] }), 'fr')
    expect([open.regulatory.length, open.kit.length]).toEqual([0, 1])
  })
})
