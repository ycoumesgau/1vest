import { describe, expect, it } from 'vitest'
import { accountIn, compactIban, mandateFingerprint } from './mandate'

/** The mandate of a direct debit (foundations 9): the account it names and what its signature covers. */
const MANDATE = {
  reference: 'DEMO-MANDAT-SUB-2026-000001',
  creditorId: 'FR00ZZZDEMO00',
  holderId: '00000000-0000-4000-8000-000000000001',
  accountIban: 'FR00 0000 0000 0000 0000 0000 000',
  accountHolder: 'Titulaire Démo',
}

describe('the account a bank details block names', () => {
  it('is its IBAN and its holder, trimmed; none without an IBAN', () => {
    expect(accountIn({ iban: ' FR00 0000 ', accountHolder: ' Titulaire Démo ' })).toEqual({
      iban: 'FR00 0000',
      holder: 'Titulaire Démo',
    })
    expect(accountIn({ iban: 'FR00 0000' })).toEqual({ iban: 'FR00 0000', holder: '' })
    for (const data of [undefined, {}, { iban: '  ' }, { iban: 12 }, { accountHolder: 'Seul' }]) {
      expect(accountIn(data as Record<string, unknown> | undefined)).toBeNull()
    }
  })

  it('is compared with no spaces and in upper case', () => {
    expect(compactIban(' fr00 0000\t0000 ')).toBe('FR0000000000')
  })
})

describe('what the signature of a mandate covers', () => {
  it('is its reference, its creditor, its holder and its account, each of them', () => {
    const signed = mandateFingerprint(MANDATE)
    expect(signed).toMatch(/^[0-9a-f]{64}$/)
    for (const other of [
      { reference: `${MANDATE.reference}-2` },
      { creditorId: 'FR00ZZZDEMO01' },
      { holderId: '00000000-0000-4000-8000-000000000002' },
      { accountIban: 'FR00 0000 0000 0000 0000 0001 234' },
      { accountHolder: 'Autre Titulaire' },
    ]) {
      expect(mandateFingerprint({ ...MANDATE, ...other }) === signed).toBe(false)
    }
  })

  it('reads the same account written another way as the same', () => {
    expect(
      mandateFingerprint({ ...MANDATE, accountIban: 'fr0000000000000000000000000' }) ===
        mandateFingerprint(MANDATE),
    ).toBe(true)
  })
})
