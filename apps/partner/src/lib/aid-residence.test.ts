// The residence drawer's state as the browser or a draft gives it, and what its button sends
// `core` (D2 v184 `PAR-26-aide` 19 a to 19 c).
import { describe, expect, it } from 'vitest'
import { type AidResidenceState, residenceProofOf, residenceStateOf } from './aid-residence'

const DOC = '00000000-0000-4000-8000-00000000c001'
const READ = { type: 'lease', country: 'BE', name: 'Albane Ravier', date: '2026-11-14' }
const state = (over: Partial<AidResidenceState> = {}): AidResidenceState => ({
  proof: { documentId: DOC, name: 'bail.pdf', read: true },
  source: 'meeting',
  receivedOn: '02/12/2026',
  fields: { type: 'lease', country: 'BE', name: 'Albane Ravier', date: '14/11/2026' },
  read: READ,
  ...over,
})

describe('residenceStateOf', () => {
  it('keeps each value checked and bounded, and drops the rest', () => {
    const got = residenceStateOf(
      JSON.stringify({
        proof: { documentId: DOC, name: 'bail.pdf', read: true, pages: 3, extra: 1 },
        source: 'fax',
        receivedOn: '02/12/2026',
        fields: { type: 'energy_bill', country: 'BEL', name: 'x'.repeat(201), date: '14/11/2026' },
        read: { type: 'lease', country: 'BE', name: null, date: 7 },
        other: true,
      }),
    )
    expect(got).toEqual({
      proof: { documentId: DOC, name: 'bail.pdf', read: true, pages: 3 },
      source: '',
      receivedOn: '02/12/2026',
      fields: { type: '', country: '', name: '', date: '14/11/2026' },
      read: { type: 'lease', country: 'BE', name: null, date: null },
    })
  })

  it('holds no proof that is not a document’s id, and nothing that is not a state', () => {
    // A proof named that does not hold refuses the whole state: never read as « no proof ».
    expect(residenceStateOf({ proof: { documentId: '../x', name: 'a.pdf' } })).toBe(null)
    expect(residenceStateOf({ proof: { documentId: DOC, name: 'x'.repeat(257) } })).toBe(null)
    expect(residenceStateOf({ proof: null, source: 'email' })?.proof).toBe(null)
    expect(
      residenceStateOf({ proof: { documentId: DOC, name: 'a.pdf', pages: 0 } })?.proof,
    ).toEqual({ documentId: DOC, name: 'a.pdf', read: false })
    expect(residenceStateOf('{')).toBe(null)
    expect(residenceStateOf('x'.repeat(16_001))).toBe(null)
    expect(residenceStateOf([])).toBe(null)
  })
})

describe('residenceProofOf', () => {
  it('sends each field as core takes it, with how it came: read, corrected or typed', () => {
    expect(
      residenceProofOf(
        state({
          fields: { type: 'lease', country: 'BE', name: ' Albane M. Ravier ', date: '14/11/2026' },
          read: { ...READ, date: null },
        }),
      ),
    ).toEqual({
      documentId: DOC,
      source: 'meeting',
      receivedOn: '2026-12-02',
      fields: { type: 'lease', country: 'BE', name: 'Albane M. Ravier', date: '2026-11-14' },
      marks: { type: 'read', country: 'read', name: 'corrected', date: 'typed' },
      read: { ...READ, date: null },
    })
  })

  it('sends nothing with a field missing, a day not a day, no origin or no proof', () => {
    expect(residenceProofOf(state({ proof: null }))).toBe(null)
    expect(residenceProofOf(state({ source: '' }))).toBe(null)
    expect(residenceProofOf(state({ receivedOn: '31/02/2026' }))).toBe(null)
    expect(residenceProofOf(state({ fields: { ...state().fields, name: '  ' } }))).toBe(null)
    expect(residenceProofOf(state({ fields: { ...state().fields, date: '2026-11-14' } }))).toBe(
      null,
    )
  })
})
