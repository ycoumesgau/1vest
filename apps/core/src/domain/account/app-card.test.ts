import { describe, expect, it } from 'vitest'
import {
  appCardFor,
  appCardFrom,
  APP_CARD_INSTALL_PARAMETER as INSTALL,
  invalidInstall,
  invalidReshow,
  APP_CARD_RESHOW_PARAMETER as RESHOW,
} from './app-card'

describe('the app card parameters (BO-94, #603)', () => {
  it('reads the defaults without rows', () => {
    expect(appCardFrom([])).toEqual({ reshowDays: 30, installUrl: null })
  })

  it('reads the rows', () => {
    const rows = [
      { key: RESHOW, value: 7 },
      { key: INSTALL, value: 'https://example.test/invite' },
    ]
    expect(appCardFrom(rows)).toEqual({ reshowDays: 7, installUrl: 'https://example.test/invite' })
  })

  it('reads an empty link as none, and an invalid row as its default', () => {
    expect(appCardFrom([{ key: INSTALL, value: '' }]).installUrl).toBeNull()
    expect(appCardFrom([{ key: INSTALL, value: 'http://example.test' }]).installUrl).toBeNull()
    expect(appCardFrom([{ key: RESHOW, value: 0 }]).reshowDays).toBe(30)
  })

  it('accepts 1 to 365 days only', () => {
    expect(invalidReshow(1)).toBeNull()
    expect(invalidReshow(365)).toBeNull()
    for (const v of [0, 366, 1.5, '30', null]) expect(invalidReshow(v)).not.toBeNull()
  })

  it('accepts an https address or empty only', () => {
    expect(invalidInstall('')).toBeNull()
    expect(invalidInstall('https://testflight.apple.com/join/abc')).toBeNull()
    for (const v of [
      'http://example.test',
      'javascript:alert(1)',
      'https://user:pw@example.test',
      'https://user@example.test',
      'not a url',
      `https://example.test/${'a'.repeat(500)}`,
      null,
      3,
    ])
      expect(invalidInstall(v)).not.toBeNull()
  })

  it('answers the investor audience only', async () => {
    const load = async () => ({ reshowDays: 30, installUrl: null })
    expect(await appCardFor('investor', load)).toEqual({ reshowDays: 30, installUrl: null })
    for (const audience of ['partner', 'backoffice', null])
      expect(await appCardFor(audience, load)).toBeNull()
  })
})
