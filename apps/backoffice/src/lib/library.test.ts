import { describe, expect, it } from 'vitest'
import { formatsOf } from './formats'
import {
  categoryLabel,
  dayOfPeriod,
  filtersSaid,
  type LibraryProposal,
  ofName,
  periodLabel,
  readingSaid,
  visibleBy,
} from './library'

// BO-70 « Documents » (D3 v160): the words the list and the panel build from `core`'s data.
const fr = formatsOf('fr').say
const en = formatsOf('en').say
const flat = (s: string) => s.replace(/[  ]/g, ' ')

describe('a period, as the library says it and as it is typed', () => {
  it('says a year, a half-year, a quarter, a month or a day by the category (D3 v160)', () => {
    expect(periodLabel('annual_report', '2025-12-31', fr)).toBe('Exercice 2025')
    expect(periodLabel('periodic_report', '2026-06-30', fr)).toBe('1er semestre 2026')
    expect(periodLabel('periodic_report', '2026-12-31', fr)).toBe('2e semestre 2026')
    expect(periodLabel('periodic_report', '2026-09-30', fr)).toBe('3e trimestre 2026')
    expect(periodLabel('statement', '2026-09-30', fr)).toBe('3e trimestre 2026')
    expect(periodLabel('statement', '2026-06-30', fr)).toBe('2e trimestre 2026')
    expect(periodLabel('tax', '2025-12-31', fr)).toBe('2025')
    expect(periodLabel('kid', '2026-02-16', fr)).toBe('02/2026')
    expect(periodLabel('regulation', '2026-10-20', fr)).toBe('20/10/2026')
    expect(periodLabel('transaction_confirmation', '2026-11-06', fr)).toBe('06/11/2026')
    // A report at a day that ends no period is dated.
    expect(periodLabel('annual_report', '2025-06-15', fr)).toBe('15/06/2025')
    expect(periodLabel('statement', null, fr)).toBe('')
    expect(periodLabel('periodic_report', '2026-06-30', en)).toBe('H1 2026')
  })

  it('names a periodic report half-yearly or quarterly when its day says so', () => {
    expect(categoryLabel('periodic_report', '2026-06-30', fr)).toBe('Rapport semestriel')
    expect(categoryLabel('periodic_report', '2026-09-30', fr)).toBe('Rapport trimestriel')
    expect(categoryLabel('periodic_report', null, fr)).toBe('Rapport semestriel ou trimestriel')
    expect(categoryLabel('transaction_confirmation', null, fr)).toBe('Avis d’opéré')
  })

  it('reads back every form it says, and the usual ones typed', () => {
    for (const [category, day] of [
      ['annual_report', '2025-12-31'],
      ['periodic_report', '2026-06-30'],
      ['periodic_report', '2026-12-31'],
      ['statement', '2026-09-30'],
      ['tax', '2025-12-31'],
      ['kid', '2026-02-28'],
      ['regulation', '2026-10-20'],
    ] as const) {
      expect(dayOfPeriod(flat(periodLabel(category, day, fr)))).toBe(day)
      expect(dayOfPeriod(periodLabel(category, day, en))).toBe(day)
    }
    expect(dayOfPeriod('2024-02-29')).toBe('2024-02-29')
    expect(dayOfPeriod('02/2024')).toBe('2024-02-29')
    expect(dayOfPeriod('  Q4   2026 ')).toBe('2026-12-31')
    expect(dayOfPeriod('premier semestre 2026')).toBe('2026-06-30')
    expect(dayOfPeriod('')).toBe(null)
  })

  it('refuses what is no period, rather than guess', () => {
    for (const typed of [
      '31/02/2026',
      '13/2026',
      '2026-13-01',
      '3e semestre 2026',
      'Q5 2026',
      'fin 2025',
      '25',
    ]) {
      expect(dayOfPeriod(typed)).toBe(undefined)
    }
  })
})

describe('the list’s words', () => {
  it('elides « de » before a vowel', () => {
    expect(ofName('1vest Capital Europe 3', fr)).toBe('de 1vest Capital Europe 3')
    expect(ofName('Mercure Croissance', fr)).toBe('de Mercure Croissance')
    expect(ofName('1vest Capital Europe 3', en)).toBe('of 1vest Capital Europe 3')
  })

  it('says who sees a line by its visibility, and a direct client’s without a firm', () => {
    expect(flat(visibleBy({ visibility: 'catalogue', firm: null }, fr))).toBe(
      'Catalogue : qui voit le fonds',
    )
    expect(visibleBy({ visibility: 'fund_holders', firm: null }, fr)).toBe(
      'Porteurs du fonds, leurs conseillers',
    )
    expect(visibleBy({ visibility: 'holder', firm: null }, fr)).toBe('Le porteur')
    expect(visibleBy({ visibility: 'holder', firm: 'Hélianthe Patrimoine' }, fr)).toBe(
      'Le porteur, son cabinet en lecture seule',
    )
  })

  it('says the filters that found nothing, in the canvas’s words (state 1)', () => {
    const f = {
      classe: 'personal',
      categorie: 'tax',
      fonds: '',
      porteur: 'Lemarié',
      publie: '',
    } as const
    expect(flat(filtersSaid(f, null, fr))).toBe(
      'Personnels, « Attestation fiscale », porteur « Lemarié ».',
    )
    expect(filtersSaid({ ...f, classe: '', categorie: '', porteur: '' }, null, fr)).toBe('')
  })
})

const at = <T>(value: T, page: number | null = 1) => ({
  value,
  page,
  confidence: 'clear' as const,
})
const none: LibraryProposal = {
  class: null,
  category: null,
  title: null,
  fundId: null,
  shareClassId: null,
  holderId: null,
  subscriptionId: null,
  periodEnd: null,
  language: null,
  holderPartial: null,
  pageCount: 3,
  holder: null,
}

describe('the reading’s box', () => {
  it('counts a fund’s fields, says their page, and that no class is named (D3 v160)', () => {
    const said = readingSaid(
      {
        ...none,
        class: at('generic' as const),
        category: at('annual_report' as const),
        title: at('Rapport annuel 2025'),
        fundId: at('f1'),
        periodEnd: at('2025-12-31'),
        language: at('fr' as const),
      },
      fr,
    )
    expect(flat(said?.title ?? '')).toBe('Lecture automatique : 6 champs remplis')
    expect(flat(said?.text ?? '')).toBe(
      'Classe, catégorie, fonds, titre, période et langue viennent de la page 1. La part n’y figure pas : le document vaut pour toutes les parts.',
    )
  })

  it('names a holder’s fields, their pages, and the order found by its reference', () => {
    const said = readingSaid(
      {
        ...none,
        class: at('personal' as const),
        category: at('transaction_confirmation' as const),
        holderId: at('h1'),
        subscriptionId: at('s1', 2),
        periodEnd: at('2026-11-17'),
        language: at('fr' as const, null),
      },
      fr,
    )
    expect(said?.count).toBe(6)
    expect(flat(said?.text ?? '')).toBe(
      'Classe, catégorie, porteur, souscription, date et langue viennent des pages 1 et 2. La souscription est reconnue à sa référence.',
    )
  })

  it('says one field in the singular, and nothing when nothing was read', () => {
    const one = readingSaid({ ...none, language: at('en' as const, 4) }, fr)
    expect(flat(one?.title ?? '')).toBe('Lecture automatique : 1 champ rempli')
    expect(one?.text).toBe('Langue vient de la page 4.')
    expect(readingSaid(none, fr)).toBe(null)
  })
})
