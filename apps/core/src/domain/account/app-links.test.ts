import { describe, expect, it } from 'vitest'
import { closed, closedField } from '../../cms/access'
import { AppLinks, linkRule } from '../../cms/collections/AppLinks'
import { appLinksFrom, validAppLink } from './app-links'

/** #1107: the store links a phone is sent to, as the CMS holds them. */
describe('a store link of the app', () => {
  it('is an https address on its own store', () => {
    expect(validAppLink('ios', 'https://testflight.apple.com/join/AbCd1234')).toBe(true)
    expect(validAppLink('ios', 'https://apps.apple.com/fr/app/id1234567890')).toBe(true)
    expect(validAppLink('android', 'https://play.google.com/apps/testing/app.onevest.demo')).toBe(
      true,
    )
  })

  it('refuses another store, another host, http, credentials, a port or a long text', () => {
    for (const [platform, url] of [
      ['android', 'https://testflight.apple.com/join/AbCd1234'],
      ['ios', 'https://play.google.com/apps/testing/app.onevest.demo'],
      ['ios', 'https://testflight.apple.com.example.com/join/x'],
      ['ios', 'http://testflight.apple.com/join/x'],
      ['ios', 'https://user:pw@testflight.apple.com/join/x'],
      ['ios', 'https://testflight.apple.com:8443/join/x'],
      ['ios', `https://testflight.apple.com/join/${'x'.repeat(500)}`],
      ['ios', 'https://testflight.apple.com/join/x\nabc'],
      ['ios', 'https://testflight.apple.com/join/x\tabc'],
      ['ios', ' https://testflight.apple.com/join/x'],
      ['ios', 'https://testflight.apple.com/join/x€'],
      ['ios', 'javascript:alert(1)'],
      ['ios', ''],
      ['ios', 42],
    ] as const) {
      expect(validAppLink(platform, url), `${platform} ${String(url)}`).toBe(false)
    }
  })

  it('reads a missing, empty or invalid row as no link', () => {
    const ios = 'https://testflight.apple.com/join/AbCd1234'
    expect(appLinksFrom([])).toEqual({ ios: null, android: null, linkedin: null, website: null })
    expect(
      appLinksFrom([
        { platform: 'ios', url: ios },
        { platform: 'android', url: 'https://example.com/app' },
      ]),
    ).toEqual({ ios, android: null, linkedin: null, website: null })
    expect(appLinksFrom([{ platform: 'android', url: null }])).toEqual({
      ios: null,
      android: null,
      linkedin: null,
      website: null,
    })
  })
})

describe('the builder’s signature links', () => {
  it('takes a LinkedIn page on its host and a personal site on any https host', () => {
    expect(validAppLink('linkedin', 'https://www.linkedin.com/in/ycoumesgau/')).toBe(true)
    expect(validAppLink('linkedin', 'https://example.com/in/x')).toBe(false)
    expect(validAppLink('website', 'https://yoann.coumes-gauchet.fr')).toBe(true)
    expect(validAppLink('website', 'http://yoann.coumes-gauchet.fr')).toBe(false)
    expect(validAppLink('website', 'https://u:p@example.com')).toBe(false)
    expect(
      appLinksFrom([
        { platform: 'linkedin', url: 'https://www.linkedin.com/in/x/' },
        { platform: 'website', url: 'javascript:alert(1)' },
      ]),
    ).toEqual({
      ios: null,
      android: null,
      linkedin: 'https://www.linkedin.com/in/x/',
      website: null,
    })
  })
})

describe('the CMS entry of a store link', () => {
  it('takes an address on its platform’s store, or nothing', () => {
    expect(linkRule('https://testflight.apple.com/join/x', 'ios')).toBe(true)
    expect(linkRule('', 'android')).toBe(true)
    expect(linkRule(null, 'android')).toBe(true)
    expect(typeof linkRule('https://testflight.apple.com/join/x', 'android')).toBe('string')
    expect(typeof linkRule('https://example.com', 'ios')).toBe('string')
  })

  it('lets no one change its platform, create or delete an entry', () => {
    const platform = AppLinks.fields.find((f) => 'name' in f && f.name === 'platform') as {
      access?: { update?: unknown }
    }
    expect(platform.access?.update).toBe(closedField)
    expect(AppLinks.access?.create).toBe(closed)
    expect(AppLinks.access?.delete).toBe(closed)
  })
})
