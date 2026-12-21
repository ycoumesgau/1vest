import { describe, expect, it } from 'vitest'
import { blockChanges, extractGaps, scrub, sectionBefore, versionAt } from './company-before'

const day = (d: string) => new Date(`${d}T10:00:00Z`)

describe('#1247 « Avant »: what a section held before it came back', () => {
  it('names each top-level value that differs, whatever the order of keys', () => {
    expect(
      blockChanges(
        'wealth_and_source_of_funds',
        { sourceOfFunds: ['asset_sale'], sourceOfFundsDetail: 'Vente', extra: { a: 1, b: 2 } },
        { extra: { b: 2, a: 1 }, sourceOfFunds: ['asset_sale', 'operating_cash'], more: 'x' },
      ),
    ).toEqual([
      {
        kind: 'wealth_and_source_of_funds',
        field: 'sourceOfFunds',
        before: ['asset_sale'],
        after: ['asset_sale', 'operating_cash'],
      },
      { kind: 'wealth_and_source_of_funds', field: 'more', before: null, after: 'x' },
      {
        kind: 'wealth_and_source_of_funds',
        field: 'sourceOfFundsDetail',
        before: 'Vente',
        after: null,
      },
    ])
  })

  it('takes the version current at a moment: saved by then, not superseded yet', () => {
    const v = [
      { n: 1, createdAt: day('2026-11-01'), supersededAt: day('2026-11-28') },
      { n: 2, createdAt: day('2026-11-28'), supersededAt: day('2026-12-16') },
      { n: 3, createdAt: day('2026-12-16'), supersededAt: null },
    ]
    expect(versionAt(v, day('2026-12-15'))?.n).toBe(2)
    expect(versionAt(v, day('2026-11-28'))?.n).toBe(2)
    expect(versionAt(v, day('2026-12-17'))?.n).toBe(3)
    expect(versionAt(v, day('2026-10-01'))).toBeNull()
  })

  it('says who saved the version before, and nothing when no block of the section changed', () => {
    const versions = [
      {
        id: 'a',
        kind: 'wealth_and_source_of_funds',
        data: { sourceOfFunds: ['asset_sale'] },
        createdAt: day('2026-11-28'),
        supersededAt: day('2026-12-16'),
        enteredBy: 'julien',
      },
      {
        id: 'b',
        kind: 'wealth_and_source_of_funds',
        data: { sourceOfFunds: ['asset_sale', 'operating_cash'] },
        createdAt: day('2026-12-16'),
        supersededAt: null,
        enteredBy: 'julien',
      },
      {
        id: 'c',
        kind: 'tax_residence',
        data: { country: 'FR' },
        createdAt: day('2026-11-28'),
        supersededAt: null,
        enteredBy: 'julien',
      },
    ]
    const name = (id: string | null) => ({ userId: id, name: 'Julien Abadie' })
    const before = sectionBefore(versions, 'funds_and_account', day('2026-12-15'), name, false)
    expect(before?.by?.userId).toBe('julien')
    expect(before?.at).toEqual(day('2026-11-28'))
    expect(before?.changes.map((c) => c.field)).toEqual(['sourceOfFunds'])
    expect(sectionBefore(versions, 'tax', day('2026-12-15'), name, false)).toBeNull()
    // Saved after the moment, the funds block has nothing « Avant » to compare at its creation.
    expect(sectionBefore(versions, 'funds_and_account', day('2026-12-17'), name, false)).toBeNull()
  })
})

describe('what « Avant » lets the representative read', () => {
  it('drops an account id under « by » or « …By », at every depth, and keeps the rest', () => {
    const id = '0b8f6f5e-2c1d-4a3b-9e8f-7a6b5c4d3e2f'
    expect(
      blockChanges(
        'identity',
        { registryExtract: { on: '2023-09-12' } },
        {
          registryExtract: { on: '2026-12-01', compared: { state: 'same', by: id }, enteredBy: id },
        },
      ),
    ).toEqual([
      {
        kind: 'identity',
        field: 'registryExtract',
        before: { on: '2023-09-12' },
        after: { on: '2026-12-01', compared: { state: 'same' } },
      },
    ])
    // A name is no id: it stays.
    expect(scrub({ by: 'Julien Abadie' })).toEqual({ by: 'Julien Abadie' })
  })
})

describe('where an extract differs from the national register (D1 (suite) v70 4 a)', () => {
  const at = new Date('2026-12-15T09:00:00Z')
  it('names each field that differs, then those that agree', () => {
    expect(
      extractGaps(
        [
          { kind: 'register_differs', field: 'legalName', read: 'A SAS', register: 'B SAS' },
          { kind: 'file_differs', field: 'president', read: 'X', file: 'Y', since: null },
        ],
        at,
        ['legalName', 'president'],
      ),
    ).toEqual({
      consultedAt: at,
      fields: [{ field: 'legalName', read: 'A SAS', register: 'B SAS' }],
      agree: ['president'],
    })
    // A president the register left empty (a company presides) was never compared: no « concorde ».
    expect(
      extractGaps(
        [{ kind: 'register_differs', field: 'legalName', read: 'A SAS', register: 'B SAS' }],
        at,
        ['legalName'],
      )?.agree,
    ).toEqual([])
  })

  it('says nothing when the register did not answer, or nothing differs from it', () => {
    expect(
      extractGaps(
        [
          { kind: 'register_differs', field: 'legalName', read: 'A', register: 'B' },
          { kind: 'register_unavailable' },
        ],
        at,
      ),
    ).toBeNull()
    expect(extractGaps([{ kind: 'file_differs', field: 'president' }], at)).toBeNull()
    expect(extractGaps(null, at)).toBeNull()
  })
})
