import { describe, expect, it } from 'vitest'
import type { Reading } from './enter-reading'
import { askOther, bothSides, onOtherSide, sideMissing } from './enter-sides'
import { formatsOf } from './formats'

const none = {
  type: null,
  number: null,
  issuedOn: null,
  expiresOn: null,
  issuingCountry: null,
  civility: null,
  lastName: null,
  firstNames: null,
  birthDate: null,
  birthPlace: null,
  birthCountry: null,
  nationality: null,
}
const read = (identity: Partial<NonNullable<Reading['identity']>> | null): Reading =>
  ({
    documentId: 'd1',
    sentOn: null,
    address: null,
    read: 1,
    identity: identity && { ...none, ...identity },
  }) as Reading

describe('a card or a permit received on one side (D3 v137 `BO-21-saisir-identite-recto`)', () => {
  it('misses the other side of a card or a permit, never of a passport or both sides', () => {
    expect(
      [
        { type: 'identity_card', sides: 'front' },
        { type: 'identity_card', sides: 'back' },
        { type: 'residence_permit', sides: 'front' },
        { type: 'identity_card', sides: 'both' },
        { type: 'identity_card', sides: null },
        { type: 'passport', sides: 'front' },
        { type: null, sides: 'front' },
      ].map(sideMissing),
    ).toEqual(['back', 'front', 'back', null, null, null, null])
    expect(sideMissing(null)).toBe(null)
  })

  it('says the piece’s fields the side read left empty, while a side is missing', () => {
    const front = read({
      type: 'identity_card',
      number: 'X4',
      expiresOn: '2036-10-20',
      sides: 'front',
    })
    expect(onOtherSide(front.identity)).toEqual(['issuedOn'])
    expect(
      onOtherSide(read({ type: 'identity_card', number: 'X4', sides: 'both' }).identity),
    ).toEqual([])
    expect(onOtherSide(read({ type: 'passport', sides: 'front' }).identity)).toEqual([])
  })

  it('reads both sides as one: the first stands, the second adds what it missed', () => {
    const { reading: merged, added } = bothSides(
      read({ type: 'identity_card', number: 'X4', lastName: 'Aubrac', sides: 'front' }),
      read({ type: 'identity_card', number: 'ZZ', issuedOn: '2026-10-21', sides: 'back' }),
    )
    expect(merged.documentId).toBe('d1')
    expect(merged.identity).toEqual({
      ...none,
      type: 'identity_card',
      number: 'X4',
      lastName: 'Aubrac',
      issuedOn: '2026-10-21',
      sides: 'both',
    })
    // The back added one value, its issue date: the number it read too is the front's.
    expect(added).toBe(1)
    const first = read({ type: 'identity_card', sides: 'front' })
    expect(bothSides(first, read(null)).reading).toBe(first)
    expect(bothSides(first, read(null)).added).toBe(0)
  })
})

describe('the texts of a card received on one side (D3 v137 `BO-21-saisir-identite-recto`)', () => {
  it('says the card missing its back word for word as D3 draws it, the others derived from it', () => {
    const fr = formatsOf('fr').say
    const name = { name: 'Mathilde Aubrac' }
    expect([
      fr('bo.enter.file.side.front'),
      fr('bo.enter.side.missing.back.identity_card'),
      fr('bo.enter.side.text.back.identity_card', name) +
        fr('bo.enter.side.ask') +
        fr('bo.sub.request') +
        fr('bo.enter.side.stop'),
      fr('bo.enter.side.drop.back'),
      fr('bo.enter.side.hint'),
      fr('bo.enter.read.title.front'),
      fr('bo.enter.read.id.other.back.issuedOn'),
      fr('bo.enter.side.pending.back'),
      fr('bo.enter.side.why.back.identity_card'),
    ]).toEqual([
      'Recto seulement',
      'Le verso de la carte manque',
      'Le dossier garde les deux faces de la carte. Déposez le verso s’il est arrivé à part, ou demandez-le à Mathilde Aubrac : Ouvrir une demande.',
      'Déposez le verso ici',
      'PDF, JPEG, PNG ou HEIC, 10 Mo au plus. Il rejoint la même pièce.',
      'Lu sur le recto',
      'Date de délivrance : au verso',
      'Au verso, pas encore reçu.',
      'Il manque le verso de la carte : déposez-le pour enregistrer la saisie.',
    ])
    // Derived: the front missing, and a residence permit.
    expect([
      fr('bo.enter.file.side.back'),
      fr('bo.enter.side.missing.front.identity_card'),
      fr('bo.enter.side.drop.front'),
      fr('bo.enter.read.title.back'),
      fr('bo.enter.side.pending.front'),
      fr('bo.enter.side.missing.back.residence_permit'),
      fr('bo.enter.side.why.front.residence_permit'),
    ]).toEqual([
      'Verso seulement',
      'Le recto de la carte manque',
      'Déposez le recto ici',
      'Lu sur le verso',
      'Au recto, pas encore reçu.',
      'Le verso du titre de séjour manque',
      'Il manque le recto du titre de séjour : déposez-le pour enregistrer la saisie.',
    ])
    const en = formatsOf('en').say
    expect([
      en('bo.enter.side.missing.back.identity_card'),
      en('bo.enter.side.drop.back'),
      en('bo.enter.side.drop.front'),
      en('bo.enter.side.pending.back'),
      en('bo.enter.read.id.other.front.number'),
    ]).toEqual([
      'The back of the card is missing',
      'Drop the back here',
      'Drop the front here',
      'On the back, not received yet.',
      'Number: on the front',
    ])
  })
})

describe('« Ouvrir une demande » beside the side missing', () => {
  it('links the request to one who may open it, never to another', () => {
    expect([
      askOther({ id: 's1', actions: ['enter', 'request_info'] }),
      askOther({ id: 's1', actions: ['enter'] }),
    ]).toEqual(['/souscriptions/s1/demande', null])
  })
})
