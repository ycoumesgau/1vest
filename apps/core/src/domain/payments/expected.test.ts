import { describe, expect, it } from 'vitest'
import { CREDITOR_ID, dedicatedIbanOf, passesIbanCheck } from './expected'

/**
 * References as the service writes them: `SOUS-` and eight characters of the order's id, spread
 * over the eight positions so that a character lost at either end makes two of them alike.
 */
const references = Array.from(
  { length: 5_000 },
  (_, i) => `SOUS-${(i * 859_003).toString(16).toUpperCase().padStart(8, '0')}`,
)

describe('the check of an IBAN', () => {
  it('passes an IBAN whose check digits are the ones its account asks', () => {
    // The check digits of an account of zeros at a bank of zeros, computed as ISO 13616 says.
    const bban = '00000000000000000000000'
    const rest = BigInt(`${bban}152700`) % 97n
    const valid = `FR${String(98n - rest).padStart(2, '0')}${bban}`
    expect(passesIbanCheck(valid)).toBe(true)
    expect(passesIbanCheck(`FR00${bban}`)).toBe(false)
    // Read as it is written on a screen, in groups and in any case; never an error.
    expect(passesIbanCheck(valid.toLowerCase().replace(/(.{4})(?=.)/g, '$1 '))).toBe(true)
    expect(passesIbanCheck('')).toBe(false)
  })
})

describe('the IBAN dedicated to a subscription', () => {
  it('is a French IBAN of zeros whose two last groups of four read as the reference', () => {
    expect(dedicatedIbanOf('SOUS-3F9A1C2E')).toBe('FR00 0000 0000 0000 3F9A 1C2E 000')
  })

  it('is the same for one subscription and another for each other one', () => {
    expect(dedicatedIbanOf('SOUS-3F9A1C2E')).toBe(dedicatedIbanOf('SOUS-3F9A1C2E'))
    expect(new Set(references.map(dedicatedIbanOf)).size).toBe(references.length)
  })

  it('never passes the check of a real IBAN, whatever the reference', () => {
    const ibans = references.map(dedicatedIbanOf)
    expect(ibans.filter(passesIbanCheck)).toEqual([])
    expect(ibans.every((iban) => /^FR00 0000 0000 0000 .{4} .{4} 00[01]$/.test(iban))).toBe(true)
    // Some accounts would pass with the key 00: they take another key, and the test saw them.
    expect(ibans.some((iban) => iban.endsWith('1'))).toBe(true)
  })
})

describe('the creditor identifier on a direct debit mandate', () => {
  it('is visibly fictitious: the shape of a French one, with check digits none can have', () => {
    // A SEPA creditor identifier: country, two check digits, a business code, a national
    // identifier. Its check digits run from 02 to 98, as an IBAN's do: 00 names no creditor.
    expect(/^FR00ZZZ[0-9A-Z]{6}$/.test(CREDITOR_ID), CREDITOR_ID).toBe(true)
    expect(CREDITOR_ID.includes('DEMO'), CREDITOR_ID).toBe(true)
  })
})
