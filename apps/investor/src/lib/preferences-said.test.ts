// #1110 (D1 (suite) v37, B1 and B5): her preferences in one sentence on the card of her file.

import { describe, expect, it } from 'vitest'
import { preferencesSaid } from './dossier'
import { texts } from './text'

const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ')

describe('« Préférences en matière de durabilité » on her file', () => {
  it('says « Aucune préférence » without preferences', () => {
    expect(preferencesSaid(null, texts('fr'))).toBe('Aucune préférence')
  })

  it('says each criterion in the frame’s order, the topics joined', () => {
    expect(plain(preferencesSaid({ sfdr: 10, pai: ['climate'] }, texts('fr')))).toBe(
      'Au moins 10 % d’investissements durables (règlement SFDR). Prise en compte des principales incidences négatives : climat et environnement.',
    )
  })
})
