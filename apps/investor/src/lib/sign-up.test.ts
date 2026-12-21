import { describe, expect, it } from 'vitest'
import { checkSignUp, phoneOf } from './sign-up'

const form = (fields: Record<string, string>) => {
  const data = new FormData()
  for (const [k, v] of Object.entries(fields)) data.set(k, v)
  return data
}
const valid = {
  email: 'ines.kervella@exemple.fr',
  firstNames: ' Inès ',
  lastName: 'Kervella',
  phone: '+33 6 00 00 00 42',
  consent: 'on',
}

describe('INV-05, the sign-up checked before core', () => {
  it('sends the four details and the consent, the phone as core takes it', () => {
    const checked = checkSignUp(form(valid))
    expect(checked.ok && checked.values.phone).toBe('+33 6 00 00 00 42')
    expect(checked).toMatchObject({
      ok: true,
      value: {
        email: 'ines.kervella@exemple.fr',
        firstNames: 'Inès',
        lastName: 'Kervella',
        phone: '+33600000042',
        consent: true,
      },
    })
  })

  it('names each field to fix, and keeps what was typed', () => {
    const checked = checkSignUp(form({ email: 'pas une adresse', phone: '06 12 34 56' }))
    expect(checked.ok).toBe(false)
    if (checked.ok) return
    expect(checked.errors).toEqual({
      email: 'portal.signin.error.email',
      firstNames: 'inv.signup.error.first',
      lastName: 'inv.signup.error.last',
      phone: 'inv.signup.error.phone',
      consent: 'inv.signup.error.consent',
    })
    expect(checked.values.email).toBe('pas une adresse')
    expect(checked.values.phone).toBe('06 12 34 56')
  })

  it('refuses an address outside the plain form, as D1 v182 writes it', () => {
    const checked = checkSignUp(form({ ...valid, email: 'inès.kervella@exemple.fr' }))
    expect(checked.ok ? null : checked.errors).toEqual({ email: 'inv.signup.error.plain' })
  })

  it('reads what the field posts, its hidden number, and what a visitor typed with no field', () => {
    // The field posts « + », the code, the digits without the national 0.
    expect(phoneOf('+33612345678')).toBe('+33612345678')
    expect(phoneOf('+32475123456')).toBe('+32475123456')
    // Typed text, France by default: the national 0, « 0033 », « (0) » and « +33 06 » all give +33.
    expect(phoneOf('0033 6.12-34(56)78')).toBe('+33612345678')
    expect(phoneOf('06 12 34 56 78')).toBe('+33612345678')
    expect(phoneOf('07.12.34.56.78')).toBe('+33712345678')
    expect(phoneOf('+33 (0)6 12 34 56 78')).toBe('+33612345678')
    expect(phoneOf('+32 475 12 34 56')).toBe('+32475123456')
    expect(phoneOf('+33 06 12 34 56 78')).toBe('+33612345678')
    expect(phoneOf('0033 06 12 34 56 78')).toBe('+33612345678')
  })

  it('refuses what is no mobile of its country: a landline, an overseas mobile under France', () => {
    for (const phone of ['01 23 45 67 89', '0692 12 34 56', '06 12 34 56', '475 12 34 56', '']) {
      const checked = checkSignUp(form({ ...valid, phone }))
      expect(checked.ok, phone).toBe(false)
      expect(checked.ok ? null : checked.errors, phone).toEqual({
        phone: 'inv.signup.error.phone',
      })
    }
    // A Belgian mobile posted by the field, then the same without the code, which is France's.
    expect(checkSignUp(form({ ...valid, phone: '+32475123456' })).ok).toBe(true)
    expect(checkSignUp(form({ ...valid, phone: '475 12 34 56' })).ok).toBe(false)
  })

  it('takes the demo’s invented persona numbers (06 39 98 xx xx)', () => {
    expect(checkSignUp(form({ ...valid, phone: '06 39 98 00 01' }))).toMatchObject({
      ok: true,
      value: { phone: '+33639980001' },
    })
  })

  it('sends a French mobile typed nationally to core as +33, as a visitor types it', () => {
    const checked = checkSignUp(form({ ...valid, phone: '06 00 00 00 42' }))
    expect(checked).toMatchObject({ ok: true, value: { phone: '+33600000042' } })
    // What is shown again after a refusal stays as it was typed.
    expect(checked.ok && checked.values.phone).toBe('06 00 00 00 42')
  })
})
