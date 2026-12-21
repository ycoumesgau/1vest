import { describe, expect, it } from 'vitest'
import { comparedExtract } from '../files/registry-check'
import { sameName, samePerson } from '../files/registry-reading'
import { extractOf, parseExtract, withExtract } from './company-extract'

const ID = '0b8f5c1e-1d2a-4c3b-9e8f-7a6b5c4d3e2f'
const OTHER = '1c9a6d2f-2e3b-4d4c-8f9a-8b7c6d5e4f3a'
const TODAY = '2026-12-02'

describe('a register extract entered (D2 v184 20 a)', () => {
  it('keeps its piece, its day, the SIREN spaced and what was kept as read', () => {
    expect(
      parseExtract(
        {
          documentId: ID.toUpperCase(),
          on: '2026-12-01',
          legalName: ' Santerre Participations ',
          registrationNumber: '000000081',
          president: 'Olivier Santerre',
          readFields: ['date', 'legalName', 'date'],
          source: 'email',
          receivedOn: '2026-12-02',
        },
        TODAY,
      ),
    ).toEqual({
      extract: {
        documentId: ID,
        on: '2026-12-01',
        legalName: 'Santerre Participations',
        registrationNumber: '000 000 081',
        president: 'Olivier Santerre',
        readFields: ['date', 'legalName'],
        source: 'email',
        receivedOn: '2026-12-02',
      },
    })
  })

  it('refuses a day to come, a number of eight digits, an origin it does not know, another key', () => {
    expect(
      parseExtract(
        {
          documentId: ID,
          on: '2026-12-03',
          registrationNumber: '12345678',
          source: 'fax',
          receivedOn: '2026-12-03',
          readFields: ['iban'],
          siren: '000000081',
        },
        TODAY,
      ),
    ).toEqual({
      refused: {
        'registryExtract.on': 'future',
        'registryExtract.registrationNumber': 'invalid',
        'registryExtract.source': 'unknown_choice',
        'registryExtract.receivedOn': 'future',
        'registryExtract.readFields': 'invalid',
        'registryExtract.siren': 'unknown',
      },
    })
    expect(parseExtract({ on: '2026-12-01' }, TODAY)).toEqual({
      refused: { 'registryExtract.documentId': 'required' },
    })
  })

  it('names the extract it replaces, and keeps it when the same piece is saved again', () => {
    const first = parseExtract({ documentId: ID, on: '2026-12-01' }, TODAY)
    if (!('extract' in first)) throw new Error('refused')
    const seeded = { legalName: 'Santerre Participations', registryExtract: { on: '2023-09-12' } }
    const once = withExtract(seeded, first.extract)
    expect(once).toMatchObject({
      legalName: 'Santerre Participations',
      registryExtract: { documentId: ID, replaces: { documentId: null, on: '2023-09-12' } },
    })
    expect(extractOf(withExtract(once, first.extract))?.replaces).toEqual({
      documentId: null,
      on: '2023-09-12',
    })
    const next = parseExtract({ documentId: OTHER, on: '2026-12-02' }, TODAY)
    if (!('extract' in next)) throw new Error('refused')
    expect(extractOf(withExtract(once, next.extract))?.replaces).toEqual({
      documentId: ID,
      on: '2026-12-01',
    })
    expect(extractOf(withExtract({}, first.extract))?.replaces).toBeUndefined()
  })
})

describe('the comparison with the register and the file', () => {
  it('reads a name without case, accents or the company form, a person in any order', () => {
    expect(sameName('SANTERRE PARTICIPATIONS', 'Santerre Participations SAS')).toBe(true)
    expect(sameName('SANTERRE PARTICIPATIONS S.A.S.', 'Santerre Participations')).toBe(true)
    expect(sameName('Santerre Participations', 'Alcyon Invest')).toBe(false)
    expect(samePerson('SANTERRE Olivier', 'Olivier Santerre')).toBe(true)
    expect(samePerson('Anne Santerre', 'Olivier Santerre')).toBe(false)
    // A civility, or the given names a Kbis lists in full, do not make another person.
    expect(samePerson('M. Olivier Santerre', 'Olivier Santerre')).toBe(true)
    expect(samePerson('Olivier Jean Santerre', 'Olivier Santerre')).toBe(true)
    expect(samePerson('Santerre', 'Olivier Santerre')).toBe(false)
    expect(samePerson('Santerre', 'SANTERRE')).toBe(true)
    expect(samePerson('M.', 'Mme')).toBe(false)
  })

  it('marks an extract saved while the register is silent, to compare it again (3)', () => {
    const e = parseExtract({ documentId: OTHER, on: '2026-12-01' }, TODAY)
    if (!('extract' in e)) throw new Error('refused')
    const silent = comparedExtract(
      e.extract,
      {
        state: 'none',
        lines: [{ kind: 'register_unavailable' }],
        compared: [],
        register: null,
        presidency: null,
      },
      '2026-12-02',
      'u-nadia',
    )
    expect(silent.compared).toEqual({ on: '2026-12-02', state: 'unavailable', by: 'u-nadia' })
    const said = comparedExtract(
      e.extract,
      { state: 'match', lines: [], compared: ['legalName'], register: null, presidency: null },
      '2026-12-02',
      'u-nadia',
    )
    expect(said.compared?.state).toBe('match')
  })

  it("takes the extract's name only when told to, and keeps the name it replaces", () => {
    const e = parseExtract(
      { documentId: OTHER, on: '2026-12-01', legalName: 'Santerre Holding SAS' },
      TODAY,
    )
    if (!('extract' in e)) throw new Error('refused')
    const previous = {
      legalName: 'Santerre Participations',
      registryExtract: { documentId: ID, on: '2023-09-12' },
    }
    expect(withExtract(previous, e.extract)).toMatchObject({ legalName: 'Santerre Participations' })
    expect(withExtract(previous, e.extract, true)).toMatchObject({
      legalName: 'Santerre Holding SAS',
      registryExtract: {
        documentId: OTHER,
        replaces: { documentId: ID, on: '2023-09-12', legalName: 'Santerre Participations' },
      },
    })
  })
})
