import { describe, expect, it } from 'vitest'
import { oneLinePerLabel } from './tools'

describe('one line per label in a breakdown (D1 suite v25)', () => {
  it('adds what the reports name in several ways, under one name, to the euro', () => {
    expect(
      oneLinePerLabel([
        ['USA', 100.4],
        ['États-Unis', 200.3],
        ['Etats-Unis', 0.6],
        ['Soins de Santé', 10],
        ['Santé', 5.5],
        ['Health care', 1],
        ['Industrial products', 2],
        ['Industrials', 3],
        ['France', 7.49],
        ['Produits Industriels', 1],
        ['Industrie', 1],
        ['Produits financiers', 2],
        ['Finance', 2],
        ['Financial products', 3],
        ['Financials', 3],
      ]),
    ).toEqual([
      { label: 'États-Unis', value: 301 },
      { label: 'Santé', value: 16 },
      { label: 'Health care', value: 1 },
      { label: 'Industrials', value: 5 },
      { label: 'France', value: 7 },
      { label: 'Industrie', value: 2 },
      { label: 'Finance', value: 4 },
      { label: 'Financials', value: 6 },
    ])
  })
})
