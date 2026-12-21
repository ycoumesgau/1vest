import { describe, expect, it } from 'vitest'
import { noticeText } from './notice'
import { texts } from './text'

describe('INV-11 lines (#561)', () => {
  it('says a notice by its code and subject first, then by its code, then generically', () => {
    const fr = texts('fr')
    expect(noticeText({ code: 'N1', subjectType: 'redemption_request' }, fr)).toBe(
      'Une demande de rachat a été préparée pour vous : elle attend votre confirmation.',
    )
    expect(noticeText({ code: 'N1', subjectType: 'subscription' }, fr)).toBe(
      fr.say('portal.notif.N1'),
    )
    expect(noticeText({ code: 'N1' }, fr)).toBe(fr.say('portal.notif.N1'))
    expect(noticeText({ code: 'N99', subjectType: 'redemption_request' }, fr)).toBe(
      fr.say('portal.notif.other'),
    )
    expect(noticeText({ code: 'N1', subjectType: 'redemption_request' }, texts('en'))).toBe(
      'A redemption request was prepared for you: it awaits your confirmation.',
    )
  })

  it('names who answered a company report (D1 (suite) v70 3 a), else the line without a name', () => {
    const fr = texts('fr')
    expect(
      noticeText({ code: 'COMPANY_FILE_ANSWERED', params: { adviser: 'Julien Abadie' } }, fr),
    ).toBe('Julien Abadie a répondu à votre signalement')
    expect(noticeText({ code: 'COMPANY_FILE_ANSWERED', params: {} }, fr)).toBe(
      fr.say('portal.notif.COMPANY_FILE_ANSWERED'),
    )
  })
})
