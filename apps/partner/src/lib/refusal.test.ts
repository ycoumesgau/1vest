// PAR-31 step 1: a class `core` refuses is said on the class field, never silently dropped.
import { describe, expect, it } from 'vitest'
import { classError, startFields } from './refusal'

describe('PAR-31, a refused class', () => {
  it('moves core’s shareClassId to the form’s shareClass field', () => {
    expect(startFields({ shareClassId: 'not_in_agreement' })).toEqual({
      shareClass: 'not_in_agreement',
    })
    expect(startFields({ holderId: 'unknown' })).toEqual({ holderId: 'unknown' })
  })

  it('says why: none chosen, outside the agreement, or refused', () => {
    expect(classError(undefined, 'fr')).toBe(undefined)
    expect(classError('required', 'fr')).toBe('Choisissez un fonds et une part.')
    expect(classError('not_in_agreement', 'fr')).toBe(
      'La convention du cabinet de ce client n’ouvre pas cette part.',
    )
    expect(classError('not_open', 'fr')).toBe(
      'Cette part ne peut pas être souscrite pour ce client.',
    )
  })
})
