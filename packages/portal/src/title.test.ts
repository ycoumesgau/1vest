import { describe, expect, it } from 'vitest'
import { titleOf } from './title'

describe("the top bar's title for a path outside the menu", () => {
  const titles = {
    '/': 'Tableau de bord',
    '/souscriptions': 'Souscriptions',
    '/cabinet': 'Cabinet',
    '/cabinet/equipe': 'Équipe',
  }

  it('takes the menu entry of the path itself', () => {
    expect(titleOf(titles, '/')).toBe('Tableau de bord')
    expect(titleOf(titles, '/cabinet')).toBe('Cabinet')
  })

  it('takes the longest menu entry the path is under', () => {
    expect(titleOf(titles, '/souscriptions/s1/attestation')).toBe('Souscriptions')
    expect(titleOf(titles, '/cabinet/equipe/u1')).toBe('Équipe')
  })

  it('takes the home title for a path under no entry, never a prefix that is not a segment', () => {
    expect(titleOf(titles, '/clients/c1')).toBe('Tableau de bord')
    expect(titleOf(titles, '/souscriptionsx')).toBe('Tableau de bord')
  })
})
