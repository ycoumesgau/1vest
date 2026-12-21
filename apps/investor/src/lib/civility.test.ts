import { describe, expect, it } from 'vitest'
import { fullName } from './civility'
import { texts } from './text'

describe('a holder’s name on her order (INV-55)', () => {
  it('says « Monsieur » for « M. », as core writes it, and « Madame » for « Mme »', () => {
    const x = texts('fr')
    expect([
      fullName(x, { civility: 'M.', firstNames: 'Romain', lastName: 'Kerbastard' }),
      fullName(x, { civility: 'Mme', firstNames: 'Ondine', lastName: 'Carvallec' }),
      fullName(x, { civility: null, firstNames: 'Camille', lastName: 'Vasseur' }),
    ]).toEqual(['Monsieur Romain KERBASTARD', 'Madame Ondine CARVALLEC', 'Camille VASSEUR'])
  })
})
