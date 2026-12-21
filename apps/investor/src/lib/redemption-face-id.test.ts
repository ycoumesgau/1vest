// INV-26's sign sheet in the app (D1 v256 `MRachatFaceId`, `MRachatConfirmerFaceId`, #641), as the
// page's server writes it: the rows after the request's figures, and where the code goes.
import { describe, expect, it } from 'vitest'
import { redemptionFaceId } from './redemption-face-id'
import { texts } from './text'

const x = texts('fr')
const DATES = {
  lastDay: '2026-12-30',
  centralisation: '2026-12-31T16:00:00Z',
  cutOffAt: '2026-12-31T16:00:00Z',
}
const ACCOUNT = { iban: 'FR76 3000 6000 0112 3456 7890 017', ibanEnd: '017' }
const plain = (s: string) => s.replace(/[  ]/g, ' ')

describe('the rows around the request’s figures', () => {
  it('the centralisation, then the account credited, after what the page gives', () => {
    const before = [{ label: 'Fonds et part', value: 'VCE 3, part A' }]
    const sheet = redemptionFaceId(x, 'f', DATES, ACCOUNT, before, 'c•••••@exemple.fr')
    expect(sheet.before).toBe(before)
    expect(sheet.after.map((r) => [r.label, plain(String(r.value))])).toEqual([
      ['Centralisation', 'Jeudi 31/12/2026 à 17 h'],
      ['Compte crédité', 'FR76 •••• 017 (fictif), à votre nom'],
    ])
  })

  it('without an account, no row for it', () => {
    const sheet = redemptionFaceId(x, 'f', DATES, null, [], null)
    expect(sheet.after.map((r) => r.label)).toEqual(['Centralisation'])
  })
})

describe('the sheet’s words', () => {
  it('where the code goes, masked, or the line alone; her civility in Face ID’s failure', () => {
    expect(redemptionFaceId(x, 'f', DATES, ACCOUNT, [], 'c•••••@exemple.fr').texts.sending).toBe(
      'Envoi du code à c•••••@exemple.fr…',
    )
    expect(redemptionFaceId(x, 'f', DATES, ACCOUNT, [], null).texts.sending).toBe('Envoi du code…')
    const her = redemptionFaceId(x, 'f', DATES, ACCOUNT, [], null).texts.failed.faceid
    const him = redemptionFaceId(x, 'm', DATES, ACCOUNT, [], null).texts.failed.faceid
    expect(her.includes('reconnue') && !him.includes('reconnue')).toBe(true)
  })

  it('the done line keeps the date and time for the phone’s moment, with the day she may cancel', () => {
    const done = redemptionFaceId(x, 'f', DATES, ACCOUNT, [], null).texts.done.faceid
    expect(done.includes('{{date}}') && done.includes('{{time}}')).toBe(true)
    expect(plain(done).includes('31/12/2026')).toBe(true)
  })
})
