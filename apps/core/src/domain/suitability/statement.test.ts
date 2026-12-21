import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { renderPdf } from '../documents/pdf'
import {
  addressOf,
  band,
  consentName,
  reasonLines,
  renderStatement,
  type StatementFacts,
  statementDocument,
} from './statement'

/**
 * The suitability statement against the D1 artboards `DocAdequation` and `DocAdequationEN`: the
 * drawn cases' sentences word for word, the blocks each result carries, and the pages.
 */
const SUITABLE: StatementFacts = {
  locale: 'fr',
  issuedAt: new Date('2026-11-25T10:08:00Z'),
  testedAt: new Date('2026-11-25T10:08:00Z'),
  validUntil: '2028-11-25',
  suitable: true,
  answers: {
    K1: 'b',
    K2: 'c',
    K3: 'a',
    K4: 'b',
    K5: 'c',
    E1: ['shares', 'funds'],
    E2: '1_2',
    E3: '5k_20k',
    E4: 'no',
    O1: 'yes',
    O2: 'significant',
    O3: 'long_term_growth',
  },
  investor: {
    civility: 'Mme',
    firstNames: 'Inès, Marie',
    lastName: 'Kervella',
    birthDate: '1991-07-22',
    address: {
      line1: '12 allée des Tilleuls',
      postalCode: '29000',
      city: 'Quimper',
      country: 'FR',
    },
  },
  fund: {
    name: 'Fonds fermé de démonstration 3',
    shareClass: 'A',
    profile: 'closed_ended',
    years: 10,
    distributes: false,
    unitMatching: false,
  },
  financial: { income: '50k_to_100k', wealth: '150k_to_300k', assets: '100k_to_150k' },
  consent: null,
  sustainability: null,
}
const NOT_SUITABLE: StatementFacts = {
  ...SUITABLE,
  suitable: false,
  answers: { ...SUITABLE.answers, E1: ['none'], E2: '0', O2: 'none' },
  consent: { name: 'Inès Kervella', at: new Date('2026-11-25T10:21:00Z') },
}
const en = (f: StatementFacts): StatementFacts => ({ ...f, locale: 'en' })
/** Spaces as the artboards print them: the formatters' narrow and plain no-break spaces. */
const plain = (s: string) => s.replace(/[  ]/g, ' ')
const texts = (f: StatementFacts) => reasonLines(f).map((r) => [plain(r.text), r.matches])

describe('the suitability statement', () => {
  it('words the drawn reasons as the artboards do, in French and in English', () => {
    expect(texts(SUITABLE)).toEqual([
      [
        'Vos réponses montrent que vous savez comment fonctionne un fonds fermé : le capital n’est pas garanti, on ne peut pas en sortir avant la fin, les frais réduisent le rendement.',
        true,
      ],
      [
        'Vous avez détenu des actions et des fonds ces cinq dernières années, et réalisé 1 ou 2 investissements non cotés.',
        true,
      ],
      [
        'Revenus annuels du foyer : de 50 000 € à 100 000 €. Patrimoine net : de 150 000 € à 300 000 €, dont 100 000 € à 150 000 € de placements financiers. Vous avez indiqué pouvoir supporter une perte importante sur ce placement.',
        true,
      ],
      [
        'Vous cherchez d’abord à faire croître votre épargne à long terme. Vous avez indiqué pouvoir laisser cet argent investi jusqu’à la fin du fonds, soit environ 10 ans, sans possibilité de sortie.',
        true,
      ],
    ])
    expect(texts(NOT_SUITABLE).slice(1, 3)).toEqual([
      [
        'Vous n’avez détenu aucun placement financier ces cinq dernières années et n’avez réalisé aucun investissement non coté.',
        false,
      ],
      [
        'Revenus annuels du foyer : de 50 000 € à 100 000 €. Patrimoine net : de 150 000 € à 300 000 €, dont 100 000 € à 150 000 € de placements financiers. Vous avez indiqué ne pouvoir supporter aucune perte sur ce placement, alors que le capital investi dans ce fonds n’est pas garanti.',
        false,
      ],
    ])
    expect(texts(en(SUITABLE)).map(([s]) => s)).toEqual([
      'Your answers show that you know how a closed-ended fund works: the capital is not guaranteed, you cannot exit before the end, and fees reduce the return.',
      'You have held shares and funds over the last five years, and made 1 or 2 unlisted investments.',
      'Annual household income: €50,000 to €100,000. Net wealth: €150,000 to €300,000, of which €100,000 to €150,000 in financial investments. You stated that you could bear a significant loss on this investment.',
      'Your first aim is to grow your savings over the long term. You stated that you can leave this money invested until the end of the fund, about 10 years, with no possibility of exit.',
    ])
  })

  it('marks the four parts the result rule reads, and names the knowledge missed, never a score', () => {
    const low = reasonLines({
      ...SUITABLE,
      suitable: false,
      answers: { ...SUITABLE.answers, K2: 'dont_know', K4: 'a', O1: 'no' },
    })
    expect(low.map((r) => r.matches)).toEqual([false, true, true, false])
    expect(plain(low[0]?.text ?? '')).toBe(
      'Vos réponses montrent que certains points du fonctionnement d’un fonds fermé vous sont encore peu familiers : la garantie du capital et l’effet des frais sur le rendement.',
    )
    expect(/\d/.test(low[0]?.text ?? '')).toBe(false)
    expect(low[3]?.text.includes('ne pas pouvoir laisser cet argent investi')).toBe(true)
  })

  it('reads the bands of INV-43 from their codes, and leaves out a code it cannot read', () => {
    expect(
      ['50k_to_100k', 'under_50k', 'over_1m', '10k_50k', 'lots'].map((c) =>
        plain(band(c, 'fr') ?? '-'),
      ),
    ).toEqual([
      'de 50 000 € à 100 000 €',
      'moins de 50 000 €',
      'plus de 1 M€',
      'de 10 000 € à 50 000 €',
      '-',
    ])
    expect([band('1m_to_3m', 'en'), plain(band('1.5m_to_3m', 'fr') ?? '')]).toEqual([
      '€1m to €3m',
      'de 1,5 M€ à 3 M€',
    ])
    const none = reasonLines({ ...SUITABLE, financial: {} })[2]?.text
    expect(none).toBe('Vous avez indiqué pouvoir supporter une perte importante sur ce placement.')
  })

  it('carries the result, the 30(2) alert past ten years, and the consent only once given', () => {
    const kinds = (f: StatementFacts) =>
      statementDocument(f).blocks.map((b) =>
        b.kind === 'banner' ? `${b.tone}:${plain(b.text)}` : b.kind === 'box' ? 'box' : b.kind,
      )
    expect(kinds(SUITABLE)).toContain('success:Résultat valable jusqu’au 25/11/2028.')
    expect(kinds(SUITABLE)).not.toContain('box')
    expect(kinds(NOT_SUITABLE)).toContain(
      'warning:Deux de vos réponses ne correspondent pas à ce fonds. Elles sont signalées ci-dessous.',
    )
    // One box: the consent. Without it, none.
    expect(kinds(NOT_SUITABLE).filter((k) => k === 'box')).toHaveLength(1)
    expect(kinds({ ...NOT_SUITABLE, consent: null })).not.toContain('box')
    // A life above ten years adds the written alert of 30(2), after the result.
    const long = kinds({ ...SUITABLE, fund: { ...SUITABLE.fund, years: 12 } })
    expect(long.indexOf('box')).toBe(long.findIndex((k) => k.startsWith('success:')) + 1)
    // An evergreen fund has no term; a fund whose rules allow matching adds the second alert.
    const texts = (f: StatementFacts) =>
      statementDocument(f).blocks.flatMap((b) =>
        b.kind === 'box'
          ? [
              plain(
                b.paragraphs
                  .flat()
                  .map((r) => r.text)
                  .join(''),
              ),
            ]
          : [],
      )
    const life = 'La durée de vie de ce fonds dépasse dix ans.'
    const matching = 'Le règlement du fonds prévoit la possibilité de rapprocher'
    const boxes = [
      texts({ ...SUITABLE, fund: { ...SUITABLE.fund, profile: 'evergreen', years: 5 } }),
      texts({ ...SUITABLE, fund: { ...SUITABLE.fund, unitMatching: true } }),
      texts({ ...SUITABLE, fund: { ...SUITABLE.fund, years: 12, unitMatching: true } }),
    ].map((b) =>
      b.map((t) => (t.startsWith(life) ? 'life' : t.startsWith(matching) ? 'matching' : t)),
    )
    expect(boxes).toEqual([['life'], ['matching'], ['life', 'matching']])
    const doc = statementDocument(NOT_SUITABLE)
    expect([plain(doc.header.first), plain(doc.header.next)]).toEqual([
      'Établie le 25/11/2026 à 11:08, complétée à 11:21',
      'Déclaration d’adéquation · Madame Inès, Marie KERVELLA · Fonds fermé de démonstration 3',
    ])
    expect(statementDocument(en(SUITABLE)).header.first).toBe('Issued on 25/11/2026 at 11:08')
    // D1 6.1, point 7: no line starts with « · », nor breaks a name or a fund from its number.
    expect(doc.header.next).toBe(
      'Déclaration d’adéquation\u00a0· Madame\u00a0Inès,\u00a0Marie\u00a0KERVELLA\u00a0· Fonds fermé de démonstration\u00a03',
    )
  })

  it('fits the suitable case on one page and puts the consent on a second, in both languages', async () => {
    const pages = async (f: StatementFacts) => {
      const doc = statementDocument(f)
      const { bytes, pages, placement } = await renderPdf(doc)
      const pdf = await PDFDocument.load(bytes)
      expect([Buffer.from(bytes.slice(0, 5)).toString(), pdf.getPageCount()]).toEqual([
        '%PDF-',
        pages,
      ])
      // Where the reasons and the consent fall: the consent opens the second page.
      const at = (match: (b: (typeof doc.blocks)[number]) => boolean) =>
        placement[doc.blocks.findIndex(match)]
      const consent = f.locale === 'fr' ? 'Votre consentement' : 'Your consent'
      return [
        pages,
        at((b) => b.kind === 'reasons'),
        at((b) => b.kind === 'heading' && b.text === consent),
      ]
    }
    expect([
      await pages(SUITABLE),
      await pages(en(SUITABLE)),
      await pages(NOT_SUITABLE),
      await pages(en(NOT_SUITABLE)),
    ]).toEqual([
      [1, 1, undefined],
      [1, 1, undefined],
      [2, 1, 2],
      [2, 1, 2],
    ])
  })

  it('names the consent by the first first name, and an evergreen fund by its duration', () => {
    expect(consentName({ firstNames: 'Inès, Marie', lastName: 'Kervella' })).toBe(
      'Inès\u00a0Kervella',
    )
    // The fund's row of « Investisseur et fonds », as the reader sees it.
    const fundRow = (years: number | null) => {
      const doc = statementDocument({
        ...SUITABLE,
        fund: { ...SUITABLE.fund, profile: 'evergreen', years },
      })
      const rows = doc.blocks.flatMap((b) => (b.kind === 'pairs' ? b.rows : []))
      const row = rows.find((r) => r.label === 'Fonds')
      return plain((row?.value ?? []).map((r) => r.text).join(''))
    }
    expect([fundRow(8).includes('au moins 8 ans'), fundRow(null).includes('au moins')]).toEqual([
      true,
      false,
    ])
  })

  it('keeps a declared address only when whole, and never fails on a country it cannot name', () => {
    const good = SUITABLE.investor.address
    expect([
      addressOf(good),
      addressOf({ ...good, country: 'France' }),
      addressOf({ ...good, country: '' }),
      addressOf({ ...good, city: undefined }),
      addressOf({ ...good, line2: 4 }),
      addressOf('12 allée des Tilleuls'),
    ]).toEqual([good, null, null, null, null, null])
    const odd = {
      ...SUITABLE,
      investor: { ...SUITABLE.investor, address: { ...good, country: 'France' } },
    } as StatementFacts
    expect(() => statementDocument(odd)).not.toThrow()
  })
})

/** #35, D1 (suite) v35 states 5 a and 5 b: the fifth line of « Motifs », sustainability. */
describe('the sustainability line of the statement', () => {
  const NOTHING = { taxonomy: null, sfdr: null, pai: null, publishedOn: null }
  const none: StatementFacts = {
    ...SUITABLE,
    sustainability: { preferences: null, gaps: [], commitments: NOTHING, adaptedAt: null },
  }
  const adapted: StatementFacts = {
    ...SUITABLE,
    sustainability: {
      preferences: { sfdr: 10 },
      gaps: ['sfdr'],
      commitments: NOTHING,
      adaptedAt: new Date('2026-11-25T10:19:00Z'),
    },
  }
  const fifth = (f: StatementFacts) => {
    const line = reasonLines(f)[4]
    return line && [line.label, plain(line.text), line.matches]
  }

  it('words no preference, and a preference adapted for the order, as the frame does', () => {
    expect(fifth(none)).toEqual([
      'statement.reasons.sustainability',
      'Vous n’avez pas exprimé de préférence en matière de durabilité : ce critère ne limite pas le choix du fonds.',
      true,
    ])
    expect(fifth(adapted)).toEqual([
      'statement.reasons.sustainability',
      'Vous souhaitez au moins 10 % d’investissements durables au sens du règlement SFDR. Ce fonds ne publie pas encore d’engagement sur ce point. Vous avez adapté vos préférences pour cette souscription le 25/11/2026 à 11:19.',
      false,
    ])
    expect(fifth(en(adapted))?.[1]).toBe(
      'You want at least 10 % sustainable investments within the meaning of SFDR. This fund does not yet publish a commitment on this point. You adapted your preferences for this subscription on 25/11/2026 at 11:19.',
    )
    // A test from before the question has four lines.
    expect(reasonLines(SUITABLE)).toHaveLength(4)
  })

  it('says what a fund publishes, criterion by criterion, when it meets them', () => {
    const met: StatementFacts = {
      ...SUITABLE,
      sustainability: {
        preferences: { taxonomy: 5, sfdr: 10, pai: ['climate'] },
        gaps: [],
        commitments: { taxonomy: 5, sfdr: 20, pai: true, publishedOn: '2026-03-31' },
        adaptedAt: null,
      },
    }
    expect(fifth(met)).toEqual([
      'statement.reasons.sustainability',
      'Vous souhaitez au moins 5 % d’activités durables sur le plan environnemental (taxonomie européenne). Ce fonds s’engage à en détenir au moins 5 %. Vous souhaitez au moins 10 % d’investissements durables au sens du règlement SFDR. Ce fonds s’engage à en détenir au moins 20 % (informations précontractuelles du 31/03/2026). Vous souhaitez que le fonds prenne en compte ses principales incidences négatives (climat et environnement). Ce fonds les prend en compte (informations précontractuelles du 31/03/2026).',
      true,
    ])
  })

  it('never counts a gap among the answers that do not match, and completes the header', () => {
    const banner = (f: StatementFacts) =>
      statementDocument(f).blocks.find((b) => b.kind === 'banner')
    const off = { ...NOT_SUITABLE, sustainability: adapted.sustainability }
    const b = banner(off)
    expect(b?.kind === 'banner' && plain(b.text)).toBe(
      'Deux de vos réponses ne correspondent pas à ce fonds. Elles sont signalées ci-dessous.',
    )
    expect(plain(statementDocument(adapted).header.first)).toBe(
      'Établie le 25/11/2026 à 11:08, complétée à 11:19',
    )
    // Not adapted yet: issued only.
    const owed = {
      ...adapted,
      sustainability: { ...(adapted.sustainability as object), adaptedAt: null },
    } as StatementFacts
    expect(plain(statementDocument(owed).header.first)).toBe('Établie le 25/11/2026 à 11:08')
  })

  it('runs a suitable statement with the line to two pages, « À retenir » on the second', async () => {
    for (const f of [none, adapted, en(adapted)]) {
      const doc = statementDocument(f)
      const { pages, placement } = await renderPdf(doc)
      const note = doc.blocks.findIndex(
        (b) => b.kind === 'heading' && (b.text === 'À retenir' || b.text === 'Please note'),
      )
      expect([
        pages,
        placement[doc.blocks.findIndex((b) => b.kind === 'reasons')],
        placement[note],
      ]).toEqual([2, 1, 2])
    }
  })

  it('keeps every long case to two pages: an alert box, several criteria, a consent', async () => {
    const wants = (preferences: Record<string, unknown>, gaps: string[]) =>
      ({
        preferences,
        gaps,
        commitments: NOTHING,
        adaptedAt: new Date('2026-11-25T10:19:00Z'),
      }) as StatementFacts['sustainability']
    const one = wants({ sfdr: 10 }, ['sfdr'])
    const all = wants({ taxonomy: 5, sfdr: 10, pai: ['climate', 'social', 'anti_corruption'] }, [
      'taxonomy',
      'sfdr',
      'pai',
    ])
    const two = wants({ taxonomy: 5, pai: ['climate', 'social'] }, ['taxonomy', 'pai'])
    const evergreen = { ...SUITABLE.fund, profile: 'evergreen' as const, years: null }
    const cases: StatementFacts[] = [
      { ...SUITABLE, fund: evergreen, sustainability: one },
      { ...SUITABLE, sustainability: all },
      { ...SUITABLE, fund: evergreen, sustainability: all },
      { ...NOT_SUITABLE, fund: evergreen, sustainability: one },
      { ...NOT_SUITABLE, sustainability: two },
      { ...NOT_SUITABLE, sustainability: all },
      { ...NOT_SUITABLE, fund: evergreen, sustainability: all },
    ]
    for (const f of [...cases, ...cases.map(en)]) {
      const { doc, pages } = await renderStatement(f)
      const consent = doc.blocks.some(
        (b) => b.kind === 'heading' && /^(Votre consentement|Your consent)$/.test(b.text),
      )
      expect([pages, consent]).toEqual([2, !f.suitable])
    }
    // The drawn break holds where it fits: « À retenir » opens page 2.
    const { doc, placement } = await renderStatement({ ...SUITABLE, sustainability: one })
    const note = doc.blocks.findIndex((b) => b.kind === 'heading' && b.text === 'À retenir')
    expect(placement[note]).toBe(2)
  })
})
