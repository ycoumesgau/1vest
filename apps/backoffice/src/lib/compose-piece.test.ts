import { describe, expect, it } from 'vitest'
import { pieceKindOf } from './compose'

// BO-24 on a file (#969): the subject chosen among the pieces names the item `core` opens.
describe('the piece a file request asks', () => {
  const pieces = JSON.stringify({
    'Justificatif de domicile': 'proof_of_address',
    Autre: 'not_a_piece',
  })

  it('is the kind of the label chosen', () => {
    expect(pieceKindOf('Justificatif de domicile', pieces)).toBe('proof_of_address')
  })

  it('is none for a free subject, an unknown kind or a broken list', () => {
    expect(pieceKindOf('Une question', pieces)).toBe(null)
    expect(pieceKindOf('Autre', pieces)).toBe(null)
    expect(pieceKindOf('Justificatif de domicile', '{')).toBe(null)
    expect(pieceKindOf('Justificatif de domicile', '')).toBe(null)
  })
})
