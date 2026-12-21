import { type MessageKey, t } from '@1vest/i18n'
import { describe, expect, it } from 'vitest'
import { pieceTitle, pieceWords, proposedTitle } from './enter-piece'

const names = ['Mathilde Aubrac', 'Aubrac', 'Mathilde']

describe('« Titre dans ses documents » (D3 v136 `BO-21-saisir-piece`)', () => {
  it('proposes the name’s words without hers, and the day it carries', () => {
    expect(
      [
        'lettre-aubrac-10-11-2026.pdf',
        'Courrier_Mathilde_AUBRAC_2026-11-10.PDF',
        'avis d’imposition 2025.jpg',
        'scan-0042.png',
        'lettre-31-02-2026.pdf',
        'aubrac.pdf',
        '10-11-2026.pdf',
        'Lettre-Aubrác.pdf',
      ].map((n) => proposedTitle(n, names)),
    ).toEqual([
      { words: 'Lettre', day: '10/11/2026' },
      { words: 'Courrier', day: '10/11/2026' },
      { words: 'Avis d’imposition 2025', day: null },
      { words: 'Scan 0042', day: null },
      // No such day: its numbers stay words.
      { words: 'Lettre 31 02 2026', day: null },
      // Nothing but her name, or a day: the name as it is.
      { words: 'Aubrac', day: null },
      { words: '10-11-2026', day: null },
      // Her name whatever its accents and case.
      { words: 'Lettre', day: null },
    ])
  })

  it('keeps a particle of her name among the words (« Anne de La Tour »)', () => {
    const hers = ['Anne de La Tour', 'de La Tour', 'Anne']
    expect([
      proposedTitle('lettre-de-la-banque-10-11-2026.pdf', hers),
      proposedTitle('courrier-anne-de-la-tour.pdf', hers),
      proposedTitle('lettre-de-tour-2026-11-10.pdf', hers),
    ]).toEqual([
      { words: 'Lettre de la banque', day: '10/11/2026' },
      { words: 'Courrier', day: null },
      { words: 'Lettre', day: '10/11/2026' },
    ])
    // A particle of three letters alone, a name of three letters, a name with no extension.
    expect([
      proposedTitle('releve-des-comptes-10-11-2026.pdf', ['Jean des Forts', 'des Forts', 'Jean']),
      proposedTitle('lettre-les-impots.pdf', ['SCI Les Tilleuls']),
      proposedTitle('lettre-roy.pdf', ['Léa Roy', 'Roy', 'Léa']),
      proposedTitle('lettre 10.11.2026', names),
    ]).toEqual([
      { words: 'Releve des comptes', day: '10/11/2026' },
      { words: 'Lettre les impots', day: null },
      { words: 'Lettre', day: null },
      { words: 'Lettre', day: '10/11/2026' },
    ])
  })

  it('takes a title trimmed, and refuses none or one past 200 characters', () => {
    expect([
      pieceTitle(' Lettre '),
      pieceTitle('  '),
      pieceTitle(undefined),
      pieceTitle(` ${'a'.repeat(200)} `),
      pieceTitle('a'.repeat(201)),
    ]).toEqual([
      { title: 'Lettre' },
      { error: 'invalid.title.required' },
      { error: 'invalid.title.required' },
      { title: 'a'.repeat(200) },
      { error: 'invalid.title.too_long' },
    ])
  })
})

describe('the entry’s words (D3 v136 `-piece`)', () => {
  const say = (key: string, values: Record<string, string | number> = {}) =>
    t(key as MessageKey, 'fr').replace(/\{\{(\w+)\}\}/g, (all, k: string) =>
      k in values ? String(values[k]) : all,
    )
  const person = { lastName: 'Aubrac', firstNames: 'Mathilde' }

  it('says each note in its place, by her gender, and leaves her names out of the title', () => {
    const her = pieceWords(say, 'f', 'Mathilde Aubrac', person)
    expect(her).toEqual({
      hint: 'La pièce rejoint ses documents dès que vous la classez : Mathilde Aubrac la voit dans son espace et en est avertie. Rien n’est à confirmer, aucun champ du dossier ne change.',
      note: 'L’ordre est déjà envoyé : la souscription garde son statut. La cliente voit la pièce et son titre, jamais le motif.',
      piece: {
        names: ['Mathilde Aubrac', 'Aubrac', 'Mathilde'],
        label: 'Titre dans ses documents',
        help: 'Ce qu’elle lit dans son espace. Proposé d’après le nom du fichier, à corriger s’il le faut. Catégorie : « Correspondance ».',
        titled: '{{words}} du {{date}}',
        submit: 'Classer la pièce',
        filed: { one: '1 page. Déposé par vous', many: '{{n}} pages. Déposé par vous' },
      },
    })
    const him = pieceWords(say, 'm', 'Paul Ravel', { lastName: 'Ravel', firstNames: 'Paul' })
    expect([
      him.hint.includes('en est averti.'),
      him.note.includes('Le client voit'),
      him.piece.help.startsWith('Ce qu’il lit'),
    ]).toEqual([true, true, true])
    // An entity's name alone.
    expect(pieceWords(say, 'm', 'SCI Les Tilleuls', null).piece.names).toEqual(['SCI Les Tilleuls'])
  })
})
