import { catalogue } from '@1vest/i18n'
import { describe, expect, it } from 'vitest'
import { pathOf, pushText } from './push'
import { invalidQuietHours, isQuiet, QUIET_HOURS_DEFAULT, quietEnd } from './push-parameters'

/** #392: the words, the target and the hours of a push. */
const paris = (iso: string) => new Date(iso)

describe('a push', () => {
  it('waits in the quiet hours, Paris time, until the hour they end', () => {
    // 1 December: Paris is UTC+1.
    expect(isQuiet(paris('2026-12-01T19:59:00Z'), QUIET_HOURS_DEFAULT)).toBe(false)
    expect(isQuiet(paris('2026-12-01T20:00:00Z'), QUIET_HOURS_DEFAULT)).toBe(true)
    expect(isQuiet(paris('2026-12-02T06:59:00Z'), QUIET_HOURS_DEFAULT)).toBe(true)
    expect(isQuiet(paris('2026-12-02T07:00:00Z'), QUIET_HOURS_DEFAULT)).toBe(false)
    expect(quietEnd(paris('2026-12-01T21:17:30Z'), QUIET_HOURS_DEFAULT).toISOString()).toBe(
      '2026-12-02T07:00:00.000Z',
    )
    // The night the clocks go back (25 October 2026): 8 h in Paris is 07:00 UTC, not 06:00.
    expect(quietEnd(paris('2026-10-24T22:30:00Z'), QUIET_HOURS_DEFAULT).toISOString()).toBe(
      '2026-10-25T07:00:00.000Z',
    )
    // Hours that do not span midnight.
    expect(isQuiet(paris('2026-12-01T12:30:00Z'), { from: 12, to: 14 })).toBe(true)
    expect(isQuiet(paris('2026-12-01T10:30:00Z'), { from: 12, to: 14 })).toBe(false)
  })

  it('takes quiet hours as two different whole hours of the day', () => {
    expect(invalidQuietHours({ from: 21, to: 8 })).toBe(null)
    for (const v of [
      { from: 8, to: 8 },
      { from: 24, to: 8 },
      { from: 21.5, to: 8 },
      { from: 21 },
      21,
      null,
    ]) {
      expect(invalidQuietHours(v), JSON.stringify(v)).toEqual({ value: 'hours_from_to' })
    }
  })

  it('opens a path of the portal, never an address', () => {
    expect(pathOf('/souscriptions/abc')).toBe('/souscriptions/abc')
    for (const v of [
      'https://evil.example/x',
      '//evil.example',
      '/\\evil',
      'souscriptions',
      '/a b',
      3,
      null,
    ]) {
      expect(pathOf(v), String(v)).toBe('/')
    }
  })

  it('says its notice’s in-app line, or how many reminders it groups', () => {
    expect(pushText('N2', 'fr', 1)).toEqual({
      title: '1vest Démo',
      body: catalogue('fr')['portal.notif.N2'],
    })
    expect(pushText('N2', 'en', 1).body).toBe(catalogue('en')['portal.notif.N2'])
    expect(pushText('N99', 'fr', 1).body).toBe(catalogue('fr')['portal.notif.other'])
    // By its code and subject first (#561), then by its code.
    expect(pushText('N1', 'fr', 1, 'redemption_request').body).toBe(
      catalogue('fr')['portal.notif.N1.redemption_request'],
    )
    expect(pushText('N1', 'en', 1, 'subscription').body).toBe(catalogue('en')['portal.notif.N1'])
    expect(pushText('N99', 'fr', 1, 'redemption_request').body).toBe(
      catalogue('fr')['portal.notif.other'],
    )
    expect(pushText('N12', 'fr', 3).body).toBe('3 actions vous attendent.')
    expect(pushText('N12', 'en', 3).body).toBe('3 actions are waiting for you.')
  })

  it('holds no placeholder, so never an amount, a fund or a document name (rule 9)', () => {
    for (const locale of ['fr', 'en'] as const) {
      const lines = Object.entries(catalogue(locale)).filter(([k]) => k.startsWith('portal.notif.'))
      expect(lines.length > 10).toBe(true)
      for (const [key, line] of lines) {
        // The brand's own name holds a digit.
        expect(/[{}]|\d/.test(line.replaceAll('1vest', '')), `${locale} ${key}`).toBe(false)
      }
    }
  })
})
