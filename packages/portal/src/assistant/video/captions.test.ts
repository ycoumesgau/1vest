import { describe, expect, it } from 'vitest'
import { CAPTION_CHARACTERS, captionCharacters, captionPiece } from './captions'

describe('the captions’ piece', () => {
  it('shows the sentence being said, not the ones before it', () => {
    expect(captionPiece('Votre portefeuille vaut 184 000 €. Quatre fonds sont en gain')).toBe(
      'Quatre fonds sont en gain',
    )
    expect(captionPiece('C’est noté. ')).toBe('C’est noté.')
  })

  it('cuts a long sentence into pieces of two lines, the last as the voice reaches it', () => {
    const long =
      'À travers vos fonds, vous êtes investie dans plusieurs dizaines d’entreprises européennes, parmi lesquelles Feniolume, Pryocland Games ou encore Vorinyx'
    const piece = captionPiece(long)
    expect(piece.length <= CAPTION_CHARACTERS).toBe(true)
    expect(long.endsWith(piece)).toBe(true)
    expect(piece.length > 0).toBe(true)
    // The first piece stays as it was while the voice is still in it.
    const start = long.slice(0, 60)
    expect(captionPiece(start)).toBe(start)
  })

  it('cuts a sentence at its mark and a space, never inside a figure', () => {
    expect(captionPiece('The fund returned 8.5% last year')).toBe(
      'The fund returned 8.5% last year',
    )
    expect(captionPiece('It is worth €1,234.50. Four funds are up')).toBe('Four funds are up')
    expect(captionPiece('« C’est noté. » Quatre fonds sont en gain')).toBe(
      'Quatre fonds sont en gain',
    )
    expect(captionPiece('Elle a dit « c’est noté. »')).toBe('Elle a dit « c’est noté. »')
  })

  it('fits two lines of the frame: fewer characters on a phone than beside a view', () => {
    // Before a width is known, the most.
    expect(captionCharacters(0)).toBe(CAPTION_CHARACTERS)
    // A phone's call, 358 px wide: about 31 characters a line.
    expect(captionCharacters(358)).toBe(52)
    // From 464 px, the box's 26 em: the same width however wide the frame.
    expect(captionCharacters(1000)).toBe(captionCharacters(500))
    expect(captionCharacters(1000) < CAPTION_CHARACTERS).toBe(true)
    // Never a piece of a few letters.
    expect(captionCharacters(80)).toBe(24)
  })

  it('is empty with no words', () => {
    expect(captionPiece('')).toBe('')
  })
})
