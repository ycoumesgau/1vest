import { describe, expect, it } from 'vitest'
import { checkForm, checkMandate, conform, type FormRead, sameName } from './paper-checks'

const expected = {
  subscriber: 'Thibault Lescure',
  fund: ['1vest Capital Europe 3', 'VCE 3'],
  shareClass: 'A',
  amount: 3_500_000,
  entryFeeBp: 300,
  attestedOn: '2026-11-28',
  today: '2026-11-30',
}
const read: FormRead = {
  subscriber: 'LESCURE Thibault',
  fund: '1vest Capital Europe 3',
  shareClass: 'a',
  amount: 3_500_000,
  entryFeeBp: 300,
  signed: true,
  signedOn: '2026-11-29',
  receivedOn: '2026-11-30',
}

describe('the checks of a paper form against the order (#243)', () => {
  it('passes a form that is the order, signed after the attestation', () => {
    const checks = checkForm(read, expected)
    expect(checks).toEqual({
      subscriber: 'conform',
      fundAndClass: 'conform',
      amountAndFees: 'conform',
      signature: 'conform',
    })
    expect(conform(checks)).toBe(true)
  })

  it('blocks a form that differs, or where the reading found nothing', () => {
    expect(checkForm({ ...read, subscriber: 'Florent Vételay' }, expected).subscriber).toBe(
      'differs',
    )
    expect(checkForm({ ...read, subscriber: null }, expected).subscriber).toBe('missing')
    expect(checkForm({ ...read, shareClass: 'B' }, expected).fundAndClass).toBe('differs')
    expect(checkForm({ ...read, fund: 'VCE 3' }, expected).fundAndClass).toBe('conform')
    expect(checkForm({ ...read, fund: 'VCE 2' }, expected).fundAndClass).toBe('differs')
    expect(checkForm({ ...read, fund: null }, expected).fundAndClass).toBe('missing')
    expect(checkForm({ ...read, amount: 3_000_000 }, expected).amountAndFees).toBe('differs')
    expect(checkForm({ ...read, entryFeeBp: 200 }, expected).amountAndFees).toBe('differs')
    expect(checkForm({ ...read, entryFeeBp: null }, expected).amountAndFees).toBe('missing')
    // Unsigned, undated, or signed before the attestation.
    expect(checkForm({ ...read, signed: false }, expected).signature).toBe('differs')
    expect(checkForm({ ...read, signed: null }, expected).signature).toBe('missing')
    expect(checkForm({ ...read, signedOn: null }, expected).signature).toBe('missing')
    expect(checkForm({ ...read, signedOn: '2026-11-27' }, expected).signature).toBe('differs')
    expect(checkForm({ ...read, signedOn: '2026-11-28' }, expected).signature).toBe('conform')
    // A day to come is not a signature's.
    expect(checkForm({ ...read, signedOn: '2026-11-30' }, expected).signature).toBe('conform')
    expect(checkForm({ ...read, signedOn: '2099-01-01' }, expected).signature).toBe('differs')
    // Not signed after the day in the box of page 4; without it, up to today.
    expect(
      checkForm({ ...read, signedOn: '2026-11-30', receivedOn: '2026-11-29' }, expected).signature,
    ).toBe('differs')
    expect(
      checkForm({ ...read, signedOn: '2026-11-30', receivedOn: null }, expected).signature,
    ).toBe('conform')
    // A box misread (a day no form of this order arrived on) bounds nothing.
    expect(
      checkForm({ ...read, signedOn: '2026-11-30', receivedOn: '2020-01-02' }, expected).signature,
    ).toBe('conform')
    expect(conform(checkForm({ ...read, amount: 1 }, expected))).toBe(false)
  })

  it('checks the paper mandate: holder, the account of the file, signature', () => {
    const mandate = {
      holder: 'Thibault LESCURE',
      iban: 'fr76 3000 4000 0312 3456 7890 143',
      signed: true,
    }
    const account = { holder: 'Thibault Lescure', iban: 'FR7630004000031234567890143' }
    expect(checkMandate(mandate, account)).toEqual({
      holder: 'conform',
      account: 'conform',
      signature: 'conform',
    })
    expect(checkMandate({ ...mandate, iban: 'FR7630004000031234567890999' }, account).account).toBe(
      'differs',
    )
    expect(checkMandate({ ...mandate, signed: null }, account).signature).toBe('missing')
    expect(checkMandate({ ...mandate, holder: 'Camille Vasseur' }, account).holder).toBe('differs')
  })

  it('compares names without case, accents, punctuation or word order', () => {
    expect(sameName('Inès Kervella', 'KERVELLA, Ines')).toBe(true)
    expect(sameName('Inès Kervella', 'Inès Kervel')).toBe(false)
    expect(sameName('', '')).toBe(false)
  })
})
