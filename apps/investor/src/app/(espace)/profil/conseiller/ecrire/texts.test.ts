import { describe, expect, it } from 'vitest'
import { texts } from '@/lib/text'
import { elided, subjectOf, textsOf } from './texts'

describe('« Écrire à mon conseiller »’s texts (D1 suite v66, #1258)', () => {
  it('takes only the form’s subjects on arrival', () => {
    expect(subjectOf('subscription')).toBe('subscription')
    expect(subjectOf('investor_file')).toBe('investor_file')
    expect(subjectOf('space_access')).toBe(undefined)
    expect(subjectOf(['other'])).toBe(undefined)
  })

  it('names the adviser and the firm, elided before a vowel or a mute h', () => {
    expect(elided('Hélianthe Patrimoine')).toBe(true)
    expect(elided('Cabinet Morel')).toBe(false)
    const x = texts('fr')
    const t = textsOf(x, { name: 'Julien Abadie', firm: 'Hélianthe Patrimoine' }, '15/12/2026')
    expect(t.lead).toBe(
      'Votre message va à Julien Abadie, d’Hélianthe Patrimoine, qui le lit dans son espace et vous répond par téléphone ou par e-mail.',
    )
    expect(t.subjects.map((s) => s.label)).toEqual([
      'Mon dossier investisseur',
      'Une souscription',
      'Autre chose',
    ])
    expect(t.sendTo).toBe('Envoyer à {{name}}')
    expect(t.goneTitle).toBe('Julien Abadie ne vous suit plus')
    expect(t.goneBody?.includes('depuis le 15/12/2026')).toBe(true)
    expect(t.goneAction).toEqual({
      label: 'Écrire à 1vest avec ce message',
      href: '/profil/aide',
    })
    // The new name is the form's to fill.
    expect(t.changedTitle).toBe('{{name}} suit désormais votre dossier')
    expect(textsOf(x, { name: 'A', firm: 'Cabinet Morel' }, 'd').lead.includes('de Cabinet')).toBe(
      true,
    )
  })

  it('names the entity when it is the only one (D1 v66 3 c, v280), else the one chosen', () => {
    const x = texts('fr')
    const firm = { name: 'Julien Abadie', firm: 'Hélianthe Patrimoine', team: true }
    expect(textsOf(x, { ...firm, only: 'Corbélie Participations SAS' }, '15/12/2026').lead).toBe(
      'Votre message va à Julien Abadie, d’Hélianthe Patrimoine, qui conseille Corbélie Participations SAS. Vos collègues de l’équipe le voient.',
    )
    expect(textsOf(x, firm, '15/12/2026').lead).toBe(
      'Votre message va à Julien Abadie, d’Hélianthe Patrimoine, qui conseille l’entité choisie. Vos collègues de l’équipe le voient.',
    )
  })
})
