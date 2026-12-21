import { describe, expect, it, vi } from 'vitest'

vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
const {
  accessOf,
  docLinesOf,
  essentialsOf,
  feeNoteOf,
  feeRowsOf,
  formText,
  headLineOf,
  historyOf,
  keyFactsOf,
  closedEssentialsOf,
  closedRowsOf,
  closedYearOf,
  reservedFactsOf,
  keyRowsOf,
  classRowsOf,
  maximumReached,
  nextDealing,
  pointsOf,
  reservedLine,
  simulatedNoteOf,
  videoOf,
  weightOf,
} = await import('./fund-page')
const { texts } = await import('./text')

import type { Fund, ShareClass } from './core'

const x = texts('fr')
const classA = {
  id: 'c-a',
  code: 'A',
  isin: 'FR1V63091634',
  currency: 'EUR',
  minimumAmount: 2_000_000,
  entryFeeCapBp: 400,
  entryFeeDirectBp: 400,
  ongoingCostsBp: null,
  unitDecimals: 3,
  nav: { value: '158.51', date: '2026-11-13' },
  feeDocumentId: 'd-kid',
  fees: [
    { kind: 'entry', rateBp: 400, basis: 'amount_subscribed' },
    { kind: 'management', rateBp: 180, basis: 'net_assets', perYear: true },
    { kind: 'performance', rateBp: 1000, basis: 'net_asset_increase' },
    { kind: 'operating', rateBp: 30, basis: 'net_assets', perYear: true, example: true },
  ],
} as ShareClass
const fund = (over: Partial<Fund> = {}) =>
  ({
    id: 'f-vce',
    name: '1vest Capital Europe 3',
    shortName: 'VCE 3',
    legalForm: 'FCPR fiscal',
    status: 'open',
    fundType: 'evergreen',
    isEltif: false,
    eltifSince: null,
    riskIndicator: 3,
    horizonYears: 8,
    sfdrArticle: 8,
    liquidity: { redemption: 'monthly' },
    dealingCalendar: { rule: { weekday: 4, time: '12:00', timeZone: 'Europe/Paris' } },
    dealing: {
      cutOff: '2026-11-26T11:00:00Z',
      dealingDate: '2026-11-26T11:00:00Z',
      rule: { weekday: 4, time: '12:00', timeZone: 'Europe/Paris' },
    },
    openForSubscription: true,
    simulated: false,
    shareClasses: [classA],
    reservedClasses: 3,
    documents: [
      {
        id: 'd-kid',
        category: 'kid',
        title: 'DIC A',
        mimeType: 'application/pdf',
        sizeBytes: 1,
        publishedAt: '2026-02-10',
        shareClassId: 'c-a',
      },
      {
        id: 'd-kid-c',
        category: 'kid',
        title: 'DIC C',
        mimeType: 'application/pdf',
        sizeBytes: 1,
        publishedAt: '2026-02-11',
        shareClassId: 'c-c',
      },
      {
        id: 'd-rules',
        category: 'regulation',
        title: 'Règlement',
        mimeType: 'application/pdf',
        sizeBytes: 1,
        publishedAt: '2026-10-20',
      },
      {
        id: 'd-ar',
        category: 'annual_report',
        title: 'RapGen__2026',
        mimeType: 'application/pdf',
        sizeBytes: 1,
        publishedAt: '2026-10-01',
        periodEnd: '2026-06-30',
      },
    ],
    ...over,
  }) as unknown as Fund

describe('INV-31, who may start the fund', () => {
  it('tells a fund to subscribe from one through an adviser, reserved or closed', () => {
    expect(accessOf(fund())).toBe('subscribe')
    expect(accessOf(fund({ adviserOnly: true }))).toBe('adviser')
    expect(accessOf(fund({ shareClasses: [] }))).toBe('reserved')
    expect(accessOf(fund({ openForSubscription: false, status: 'closed' }))).toBe('closed')
  })
})

describe('INV-31, what the page says (D1 v185 `Fonds`)', () => {
  it('gives the four essentials, and a lock-up where no redemption is offered', () => {
    const facts = essentialsOf(fund(), x)
    expect(facts.map((f) => [f.label, f.value, f.sub])).toEqual([
      ['Indicateur de risque', '', undefined],
      ['Souscription minimale', '20 000 €', 'part A'],
      ['Durée de placement recommandée', '8 ans', 'selon le règlement du fonds'],
      ['Liquidité', 'Rachat chaque mois', 'Un rachat n’est jamais garanti à la date prévue.'],
    ])
    expect(facts[0]?.risk).toBe(3)
    const annual = essentialsOf(fund({ liquidity: { redemption: 'annual' } }), x)
    expect(annual.map((f) => f.label).includes('Liquidité')).toBe(false)
    const locked = essentialsOf(
      fund({ horizonYears: null, liquidity: null, lockUpYears: 10, riskIndicator: null }),
      x,
    )
    expect(locked.map((f) => [f.label, f.value])).toEqual([
      ['Souscription minimale', '20 000 €'],
      ['Blocage des parts', '10 ans'],
    ])
  })

  it('writes the key information as rows, and leaves out what core does not publish', () => {
    expect(keyRowsOf(fund(), x).map((f) => [f.label, f.value, f.sub])).toEqual([
      ['Valeur de la part', '158,51 €', 'au 13/11/2026'],
      ['Frais d’entrée', '4 % au plus', undefined],
      ['Date de prise en compte', 'Chaque jeudi', 'à 12 h, heure de Paris'],
      ['Forme', 'FCPR evergreen', undefined],
      ['Code ISIN', 'FR1V63091634', undefined],
      ['Durabilité (SFDR)', 'Article 8', undefined],
    ])
    const bare = fund({
      sfdrArticle: null,
      dealingCalendar: null,
      shareClasses: [{ ...classA, nav: null, isin: null }],
    })
    expect(keyRowsOf(bare, x).map((f) => f.label)).toEqual(['Frais d’entrée', 'Forme'])
  })

  it('writes the read-only grid of a fund through an adviser (D1 `FondsConseiller`)', () => {
    const vyo = fund({
      legalForm: 'SCSp SICAV-RAIF',
      adviserOnly: true,
      riskIndicator: 4,
      dealingCalendar: null,
      valuationFrequency: 'monthly',
      shareClasses: [
        { ...classA, code: 'A1', isin: 'LU1V79064445', minimumAmount: 1_000_000, nav: null },
      ],
    })
    expect(formText(vyo, x)).toBe('Fonds evergreen')
    expect(keyFactsOf(vyo, x).map((f) => [f.label, f.value, f.sub])).toEqual([
      ['Souscription minimale', '10 000 €', undefined],
      ['Date de prise en compte', 'Chaque mois', undefined],
      ['Forme', 'Fonds evergreen', undefined],
      ['Indicateur de risque', '', undefined],
      ['Code ISIN', 'LU1V79064445', 'part A1'],
      ['Durabilité (SFDR)', 'Article 8', undefined],
    ])
  })

  it('says of a closed fund its risk, life, value, form, ISIN and year, never an order (D1 `FondsFerme`)', () => {
    const closed = fund({
      openForSubscription: false,
      status: 'closed',
      sfdrArticle: 6,
      riskIndicator: 4,
      legalForm: 'FCPR fiscal',
      fundType: 'closed_ended',
      dealingCalendar: { subscriptionEnd: '2024-06-30' },
      // Valued each month and with an entry fee, yet it takes no order: neither is said.
      valuationFrequency: 'monthly',
      assetClass: 'secondaries',
    })
    expect(headLineOf(closed, x)).toBe('Secondaire · FCPR fiscal')
    expect(headLineOf(fund({ assetClass: 'secondaries' }), x)).toBe('Secondaire · FCPR evergreen')
    expect(closedEssentialsOf(closed, x).map((f) => [f.label, f.value])).toEqual([
      ['Indicateur de risque', ''],
      ['Durée de vie du fonds', '8 ans'],
    ])
    expect(closedRowsOf(closed, x).map((f) => [f.label, f.value, f.sub])).toEqual([
      ['Valeur de la part', '158,51 €', 'au 13/11/2026'],
      ['Forme', 'FCPR fiscal', undefined],
      ['Code ISIN', 'FR1V63091634', 'part A'],
      ['Durabilité (SFDR)', 'Article 6', undefined],
    ])
    // An FCPR approved as an ELTIF (D1 v254 `FondsFormeEtats`): both forms, the date under them.
    const qfc = {
      ...closed,
      isEltif: true,
      eltifSince: '2020-06-02',
      assetClass: 'private_equity' as const,
    }
    expect(headLineOf(qfc, x)).toBe('Private Equity\u00a0· FCPR\u00a0· ELTIF')
    expect(closedRowsOf(qfc, x)[1]).toEqual({
      label: 'Forme',
      value: 'FCPR\u00a0· ELTIF',
      sub: 'Fonds commun de placement à risques, agréé par l’AMF comme ELTIF (fonds européen d’investissement à long terme) depuis le 02/06/2020.',
    })
    // Founders Club 2: no date read, no mark.
    expect(closedRowsOf({ ...qfc, eltifSince: null }, x)[1]).toEqual({
      label: 'Forme',
      value: 'FCPR\u00a0· ELTIF',
    })
    const vfc3 = fund({ isEltif: true, eltifSince: '2025-04-10', fundType: 'closed_ended' })
    expect(keyRowsOf(vfc3, x).find((f) => f.label === 'Forme')?.sub).toMatch(
      /depuis le 10\/04\/2025\.$/,
    )
    expect(formText(fund({ isEltif: true, legalForm: 'FIA étranger (Lux)' }), x)).toBe('ELTIF')
    // The mark is an FCPR's sentence: none for an ELTIF with no French form (VYC), nor an FCPI.
    const vyc = fund({ isEltif: true, eltifSince: '2024-01-01', legalForm: 'FIA étranger (Lux)' })
    expect(keyRowsOf(vyc, x).find((f) => f.label === 'Forme')?.sub).toBe(undefined)
    const fcpi = fund({ isEltif: true, eltifSince: '2024-01-01', legalForm: 'FCPI' })
    expect(keyRowsOf(fcpi, x).find((f) => f.label === 'Forme')).toEqual({
      label: 'Forme',
      value: 'FCPI\u00a0· ELTIF',
    })
    expect(closedYearOf(closed)).toBe('2024')
    expect(closedYearOf(fund({ dealingCalendar: null }))).toBe(null)
  })

  it('says of a reserved fund only what the register publishes (D1 `FondsReserve`)', () => {
    const g4 = fund({
      legalForm: 'SLP',
      fundType: 'closed_ended',
      assetClass: 'growth',
      shareClasses: [],
      managementCompany: { id: 'm', legalName: '1vest Asset Management' },
    })
    expect(headLineOf(g4, x)).toBe('Capital-croissance · FPS')
    expect(reservedFactsOf(g4, x).map((f) => [f.label, f.value])).toEqual([
      ['Forme', 'Fonds professionnel spécialisé'],
      ['Stratégie', 'Capital-croissance'],
      ['Société de gestion', '1vest Asset Management'],
      ['Pour qui', 'Investisseurs professionnels'],
    ])
    const bare = fund({ legalForm: 'SCSp SICAV-RAIF', fundType: 'closed_ended', shareClasses: [] })
    expect(reservedFactsOf(bare, x).map((f) => [f.label, f.value])).toEqual([
      ['Forme', 'SCSp luxembourgeoise'],
      ['Pour qui', 'Investisseurs professionnels'],
    ])
  })

  it('shows the published fees only, dated by their key information document', () => {
    expect(feeRowsOf(classA, x)).toEqual([
      {
        name: 'Frais d’entrée',
        rate: '4 % au plus',
        base: 'Du montant souscrit, à la souscription',
      },
      { name: 'Frais de gestion', rate: '1,80 % par an', base: 'De l’actif net' },
      {
        name: 'Commission de performance',
        rate: '10 %',
        base: 'De la hausse annuelle de l’actif net',
      },
    ])
    expect(feeNoteOf(fund(), classA, x)).toBe(
      'Taux maximums, tels que publiés dans le document d’informations clés de février 2026 et le règlement du fonds.',
    )
    const hurdle = feeRowsOf(
      {
        ...classA,
        fees: [
          { kind: 'performance', rateBp: 2000, basis: 'performance_above_hurdle', hurdleBp: 500 },
          { kind: 'exit', rateBp: 0, basis: 'amount_redeemed' },
        ],
      },
      x,
    )
    expect(hurdle.map((f) => [f.rate, f.base])).toEqual([
      ['20 %', 'De la performance au-delà de 5 % par an'],
      ['Aucun', 'Du montant racheté, au rachat'],
    ])
    // A kind or a base the page has no words for is left out, never shown half empty.
    const unknown = feeRowsOf(
      {
        ...classA,
        fees: [
          { kind: 'carried_interest', rateBp: 2000, basis: 'net_asset_increase' },
          { kind: 'management', rateBp: 180, basis: 'committed_capital', perYear: true },
          { kind: 'entry', rateBp: 400, basis: 'amount_subscribed' },
        ],
      },
      x,
    )
    expect(unknown.map((f) => f.name)).toEqual(['Frais d’entrée'])
    expect(feeRowsOf({ ...classA, fees: undefined }, x).map((f) => f.name)).toEqual([
      'Frais d’entrée',
    ])
  })

  it('names the classes reserved to others by their codes, else counts them', () => {
    expect(reservedLine(fund({ reservedClassCodes: ['C', 'E', 'L'] }), x)).toBe(
      'Les parts C, E et L sont réservées à d’autres investisseurs ou à d’autres canaux.',
    )
    expect(reservedLine(fund({ reservedClassCodes: ['C'] }), x)).toBe(
      'La part C est réservée à d’autres investisseurs ou à d’autres canaux.',
    )
    expect(reservedLine(fund(), x)).toBe(
      '3 autres parts sont réservées à d’autres investisseurs ou à d’autres canaux.',
    )
    expect(reservedLine(fund({ reservedClasses: 0 }), x)).toBe(undefined)
  })

  it('lists the documents of the classes open to the session, each by its own words', () => {
    expect(docLinesOf(fund(), x).map((d) => [d.title, d.meta])).toEqual([
      ['Document d’informations clés, part A', 'Février 2026'],
      ['Règlement du fonds', '20/10/2026'],
      ['Rapport annuel 2026', 'Exercice clos le 30/06/2026'],
    ])
    // D1 `FondsFerme`: the management report of its month, before the prospectus.
    const closed = fund({
      documents: [
        { id: 'p', category: 'prospectus', title: 'p', publishedAt: '2025-01-10' },
        {
          id: 'r',
          category: 'periodic_report',
          title: 'r',
          publishedAt: '2026-09-15',
          periodEnd: '2026-08-31',
        },
      ],
    } as Partial<Fund>)
    expect(docLinesOf(closed, x).map((d) => [d.title, d.meta])).toEqual([
      ['Rapport de gestion', 'Août 2026'],
      ['Prospectus du fonds', '10/01/2025'],
    ])
  })

  it('says the next dealing as the side box writes it', () => {
    expect(nextDealing(fund(), x)).toBe('Jeudi 26/11/2026, à 12 h')
    expect(nextDealing(fund({ dealing: undefined }), x)).toBe(undefined)
  })

  it('cuts the unit values by period, from the latest one', () => {
    const history = [
      { value: '131.80', date: '2023-11-01' },
      { value: '137.00', date: '2024-01-15' },
      { value: '140.00', date: '2025-06-30' },
      { value: '150.00', date: '2025-12-31' },
      { value: '158.51', date: '2026-11-13' },
    ]
    expect(pointsOf(history, '1y').map((n) => n.date)).toEqual(['2025-12-31', '2026-11-13'])
    expect(pointsOf(history, '3y').map((n) => n.date)[0]).toBe('2024-01-15')
    expect(pointsOf(history, 'all').length).toBe(5)
    expect(weightOf(2560, x)).toBe('26 %')
  })
})

describe('INV-31, a class’s maximum reached (D1 v278 `MinimumBaseEtats`, #1272)', () => {
  const eso = {
    ...classA,
    code: 'A',
    minimumAmount: 1_000_000,
    minimumBasis: 'cumulated',
    maximumAmount: 24_999_900,
  } as ShareClass
  it('is reached by what she subscribed in the fund in all, signed or issued', () => {
    expect(maximumReached(eso, 24_999_900)).toBe(true)
    expect(maximumReached(eso, 5_000_000)).toBe(false)
    expect(maximumReached(eso, null)).toBe(false)
  })
  it('counts only on the « au total dans le fonds » basis, and never without a maximum', () => {
    expect(maximumReached({ ...eso, minimumBasis: 'initial' }, 30_000_000)).toBe(false)
    expect(maximumReached({ ...eso, maximumAmount: null }, 30_000_000)).toBe(false)
  })
  it('puts « Maximum atteint » in place of « Ouverte » on that class only', () => {
    const rows = classRowsOf(
      fund({
        shareClasses: [eso, { ...classA, id: 'c-c', code: 'C' }],
        subscribedInFund: 24_999_900,
      }),
      x,
    )
    expect(rows.map((r) => [r.part, r.full])).toEqual([
      ['Part A', true],
      ['Part C', false],
    ])
  })
})

describe('a simulated fund (foundations 14)', () => {
  it('says its data is partly simulated, and a published fund says nothing', () => {
    expect(simulatedNoteOf(fund({ simulated: true, name: '1vest Scale-up IV' }), x)).toBe(
      'Exemple de démonstration\u00a0: les données de 1vest Scale-up IV sont en partie simulées.',
    )
    expect(simulatedNoteOf(fund({ simulated: false }), x)).toBeNull()
  })
})

describe('the video of a fund page (D1 `Fonds`, #248)', () => {
  const video = {
    provider: 'vimeo' as const,
    id: '76979871',
    url: 'https://vimeo.com/76979871',
    embedUrl: 'https://player.vimeo.com/video/76979871?dnt=1',
  }
  it('plays the published video behind our poster, VCE 3’s own, and none without a video', () => {
    const vce = { ...fund(), code: 'onevest-capital-europe-3', video }
    expect(videoOf(vce)).toEqual({
      src: video.embedUrl,
      hostHref: video.url,
      poster: '/fonds/affiche-video-vce3.jpg',
    })
    expect(videoOf({ ...fund(), code: 'onevest-founders-club-3', video })?.poster).toBe(
      '/fonds/affiche-video-variante.jpg',
    )
    expect(videoOf({ ...fund(), video: null })).toBe(null)
  })
})

describe('historyOf', () => {
  const at = (value: string, date: string) => ({ value, date })
  it('draws the curve from two published values, one value alone, or nothing (D1 v204)', () => {
    const two = [at('100', '2026-10-31'), at('100.86', '2026-11-24')]
    expect(historyOf({ nav: two[1] ?? null, navHistory: two }).kind).toBe('curve')
    expect(historyOf({ nav: at('100.86', '2026-11-24'), navHistory: [] })).toEqual({
      kind: 'one',
      nav: at('100.86', '2026-11-24'),
    })
    expect(historyOf({ nav: null, navHistory: [at('100', '2026-11-24')] })).toEqual({
      kind: 'one',
      nav: at('100', '2026-11-24'),
    })
    expect(historyOf({ nav: null, navHistory: [] })).toEqual({ kind: 'none' })
    expect(historyOf(null)).toEqual({ kind: 'none' })
  })
})
