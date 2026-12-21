import { describe, expect, it } from 'vitest'
import { elisions, restoreElisions } from './elision.js'

describe('the apostrophes the model dropped', () => {
  it('puts back the French elisions the third live call heard spelled', () => {
    expect(
      restoreElisions(
        'Les données sont regroupées d abord par fonds. C est normal, l exposition n apparaît pas qu à moitié aujourd hui.',
        'fr',
      ),
    ).toBe(
      'Les données sont regroupées d’abord par fonds. C’est normal, l’exposition n’apparaît pas qu’à moitié aujourd’hui.',
    )
    expect(restoreElisions('S il le faut, jusqu au 30 juin, l histoire.', 'fr')).toBe(
      'S’il le faut, jusqu’au 30 juin, l’histoire.',
    )
    expect(restoreElisions('Vous l avez. « C est simple. » (D après le rapport.)', 'fr')).toBe(
      'Vous l’avez. « C’est simple. » (D’après le rapport.)',
    )
  })

  it('leaves right text, a letter before a consonant, and a hyphenated « t » as they are', () => {
    for (const right of [
      'D’après le rapport, c’est l’industrie.',
      'Il y a deux fonds, à Paris.',
      'Le plan d de la page, la note c bis.',
      'Pourquoi a-t-il baissé ?',
      'Vous avez un an.',
      'Les parts C et D sont ouvertes, la classe S est réservée, plan B ou plan C ou D.',
      'Monsieur L a dit que la section J ou K suffit.',
      'Le seuil est de 100 m et plus, il reste 5 s au plus.',
      'Pourquoi a t il baissé ?',
    ])
      expect(restoreElisions(right, 'fr')).toBe(right)
  })

  it('puts back only the common contractions in English', () => {
    expect(restoreElisions('It s fine, I m sure you re right and we don t wait.', 'en')).toBe(
      'It’s fine, I’m sure you’re right and we don’t wait.',
    )
    expect(restoreElisions('A fund s value, a plan d of the page.', 'en')).toBe(
      'A fund s value, a plan d of the page.',
    )
  })

  it('repairs an elision cut between two pieces, and sends any other piece whole', () => {
    const spoken = elisions('fr')
    const out = [
      spoken.push('Les données sont regroupées d'),
      spoken.push(' abord par fonds. C'),
      spoken.push(' est normal. '),
      spoken.push('Votre souscription '),
      spoken.push('attend votre signature.'),
      spoken.flush(),
    ]
    expect(out.join('')).toBe(
      'Les données sont regroupées d’abord par fonds. C’est normal. Votre souscription attend votre signature.',
    )
    expect(out[3]).toBe('Votre souscription ')
    expect(out[4]).toBe('attend votre signature.')
    expect(out.join('').includes('d abord')).toBe(false)
  })

  it('holds a lone « d » even when its space came with it', () => {
    const spoken = elisions('fr')
    expect(spoken.push('Regroupées d ')).toBe('Regroupées ')
    expect(spoken.push('abord par fonds.')).toBe('d’abord par fonds.')
  })

  it('holds a lone « d » after an opening quote too', () => {
    const spoken = elisions('fr')
    expect(spoken.push('Il dit «d ')).toBe('Il dit ')
    expect(spoken.push('abord »')).toBe('«d’abord »')
  })

  it('holds a word cut inside, and gives it back on flush', () => {
    const spoken = elisions('fr')
    expect(spoken.push('Votre exposi')).toBe('Votre ')
    expect(spoken.push('tion est')).toBe('exposition ')
    expect(spoken.flush()).toBe('est')
  })
})
