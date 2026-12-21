// #345: the words that say where an account 1vest entered comes from, the same on INV-101,
// INV-50 and INV-106 (D1 v234: « the same words in the mark of INV-50 and in the meta of INV-106 »).

import { describe, expect, it, vi } from 'vitest'

vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
const {
  channelOf,
  checkingMark,
  enteredMark,
  enteredMeta,
  enteredValue,
  inChecking,
  paymentSentence,
  replacedEnd,
} = await import('./entered')
const { texts } = await import('./text')

const x = texts('fr')
const POST = {
  data: { iban: 'FR5100000000000000000000741' },
  source: 'backoffice_from_post',
  createdAt: '2026-12-01T09:00:00Z',
  replacesIban: 'FR76 0000 0DEM O000 0000 0000 233',
}

describe('an account 1vest entered', () => {
  it('reads the channel from the source, a letter or an e-mail', () => {
    expect(channelOf({ source: 'backoffice_from_post' })).toBe('post')
    expect(channelOf({ source: 'backoffice_from_email' })).toBe('email')
  })

  it('names the account it replaces by its last four digits, or not at all', () => {
    expect(replacedEnd(POST)).toBe('0233')
    expect(replacedEnd({ replacesIban: undefined })).toBe(null)
    expect(replacedEnd({ replacesIban: '  ' })).toBe(null)
  })

  it('marks the IBAN as D1 v233 draws it, by post or by e-mail', () => {
    expect(enteredMark(POST, x)).toBe(
      'Saisi par 1vest le 01/12/2026, d’après le RIB reçu par courrier · il remplace le compte se terminant par 0233',
    )
    expect(
      enteredMark({ ...POST, source: 'backoffice_from_email', replacesIban: undefined }, x),
    ).toBe('Saisi par 1vest le 01/12/2026, d’après le RIB reçu par e-mail')
  })

  it('says the same on INV-106, in its sentence (D1 v234 `MiseAJourCompteSaisi`)', () => {
    expect(enteredMeta(POST, x)).toBe(
      'Nouveau compte (fictif) FR51 0000 0000 0000 0000 0000 741, saisi par 1vest le 01/12/2026 d’après le RIB reçu par courrier. Il remplace le compte se terminant par 0233.',
    )
    expect(enteredMeta({ ...POST, source: 'backoffice_from_email', replacesIban: null }, x)).toBe(
      'Nouveau compte (fictif) FR51 0000 0000 0000 0000 0000 741, saisi par 1vest le 01/12/2026 d’après le RIB reçu par e-mail.',
    )
  })

  it('labels it « (fictif) » though it passes mod 97, as D1 v233 draws it on INV-50', () => {
    expect(enteredValue(POST, x)).toBe(
      'Nouveau compte, IBAN (fictif) FR51 0000 0000 0000 0000 0000 741',
    )
  })

  it('ends INV-50’s banner by how the order is paid (D1 v233, v235)', () => {
    expect(paymentSentence('transfer', x).includes('elle se règle par virement')).toBe(true)
    expect(
      paymentSentence('direct_debit', x).startsWith('Votre souscription se règle par prélèvement'),
    ).toBe(true)
  })

  it('back on INV-50, an account she confirmed is « en cours de contrôle » (v235)', () => {
    const bank = {
      kind: 'bank_details',
      status: 'pending_validation',
      confirmedByHolderAt: '2026-12-01T10:00:00Z',
      awaitsCode: false,
    }
    expect(inChecking(bank)).toBe(true)
    expect(inChecking({ ...bank, awaitsCode: true })).toBe(false)
    expect(inChecking({ ...bank, confirmedByHolderAt: null })).toBe(false)
    expect(inChecking({ ...bank, status: 'validated' })).toBe(false)
    expect(inChecking({ ...bank, kind: 'contact' })).toBe(false)
    expect(checkingMark(bank, x)).toBe('Confirmé par vous le 01/12/2026, en cours de contrôle')
  })
})
