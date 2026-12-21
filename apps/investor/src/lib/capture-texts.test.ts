import { describe, expect, it } from 'vitest'
import { askedKind, captureTexts } from './capture-texts'
import { texts } from './text'

describe('the phone page’s words for the document asked (MOB-06)', () => {
  it('names each piece of the file, any other as « votre document », and a card’s other side', () => {
    const x = texts('fr')
    expect(captureTexts(x, 'identity_document').title).toBe("Photographiez votre pièce d'identité")
    expect(captureTexts(x, 'identity_document').another).toBe("Photographier l'autre face")
    expect(captureTexts(x, 'proof_of_address').title).toBe(
      'Photographiez votre justificatif de domicile',
    )
    // One page per drop zone (the owner, 1 December 2026): no other photo but a card's.
    expect(captureTexts(x, 'proof_of_address').another).toBeUndefined()
    expect(captureTexts(x, 'tax_notice').title).toBe('Photographiez votre document')
    expect(captureTexts(texts('en'), 'bank_statement_header').shown).toBe(
      'Your bank details show on your computer.',
    )
  })
  it('names a request’s proof (INV-56) by its requirement’s kind', () => {
    expect(askedKind({ category: 'proof', step: 'proof_of_address' })).toBe('proof_of_address')
    expect(askedKind({ category: 'proof', step: null })).toBe('proof')
    expect(askedKind({ category: 'identity_document', step: 'identity' })).toBe('identity_document')
    expect(askedKind(null)).toBe('')
  })
})
