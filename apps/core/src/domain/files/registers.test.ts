import { describe, expect, it } from 'vitest'
import { compare, formKey, nameKey } from './registers'

/** BO-42 « 3. Registres »: what « Identique » and « Écart » mean, element by element. */
describe('the comparison of a declaration with the registers', () => {
  it('reads one name whatever its case, accents and the form it ends with', () => {
    expect(nameKey('Corbélie Participations SAS')).toBe(nameKey('CORBÉLIE PARTICIPATIONS'))
    expect(nameKey('Corbélie Participations')).not.toBe(nameKey('Corbélie Patrimoine'))
    // A name that is a form alone keeps it.
    expect(nameKey('SAS')).toBe('sas')
  })

  it('reads a form short or in full alike', () => {
    expect(formKey('SAS')).toBe(formKey('Société par actions simplifiée'))
    expect(formKey('S.A.R.L.')).toBe(formKey('Société à responsabilité limitée'))
    expect(formKey('SAS')).not.toBe(formKey('SA'))
  })

  it('says each element same or a gap, a value on one side alone a gap', () => {
    const hugues = { personId: 'h', name: 'Hugues Montclar' }
    const aurelie = { personId: 'a', name: 'Aurélie Montclar' }
    expect([
      compare('seat', { city: 'Lyon', country: 'FR' }, { city: 'LYON', country: 'fr' }),
      compare('seat', { city: 'Lyon', country: 'FR' }, { city: 'Paris', country: 'FR' }),
      compare('share_capital', 200_000_000, 200_000_000),
      compare('share_capital', 200_000_000, null),
      compare(
        'officers',
        [
          { ...hugues, role: 'president' },
          { ...aurelie, role: 'chief_executive' },
        ],
        [
          { ...aurelie, role: 'chief_executive' },
          { ...hugues, role: 'president' },
        ],
      ),
      compare('officers', [{ ...hugues, role: 'president' }], [{ ...hugues, role: 'manager' }]),
      compare('beneficial_owners', [hugues, aurelie], [hugues]),
      compare('beneficial_owners', [hugues], [{ ...hugues, name: 'H. Montclar' }]),
      compare('beneficial_owners', null, [hugues]),
      compare('legal_name', null, null),
      compare('beneficial_owners', [], [hugues]),
      compare('beneficial_owners', [], null),
      compare('officers', [], null),
    ]).toEqual([
      'same',
      'gap',
      'same',
      'gap',
      'same',
      'gap',
      'gap',
      'same',
      'gap',
      'same',
      'gap',
      'same',
      'same',
    ])
  })
})
