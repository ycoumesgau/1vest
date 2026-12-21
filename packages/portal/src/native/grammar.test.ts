import { describe, expect, it } from 'vitest'
import {
  BRIDGE_TAG,
  challengeAct,
  httpsUrl,
  MAX_MESSAGE_CHARS,
  MAX_PAGE_CHARS,
  MAX_SCAN_PAGES,
  MAX_WEB_MESSAGE_CHARS,
  readShellMessage,
  readWebMessage,
  type ShellMessage,
  shellVersion,
  wire,
} from './grammar'

const tagged = (message: Record<string, unknown>) => ({ tag: BRIDGE_TAG, ...message })

const ORDER = '6f1c2a3b-4d5e-4f60-8a71-92b3c4d5e6f7'
const CHALLENGE = `${'A'.repeat(42)}w`
/** A challenge's message as `core` gives it. */
const message = (act = 'sign', subject = ORDER, challenge = CHALLENGE) =>
  `1vest:face-id:v1:${act}:${subject}:${challenge}`
/** A redemption's subject: the keyed digest of its act, 32 bytes in base64url (`core`). */
const ACT = `${'r_-'.repeat(14)}g`
const PROOF = `${'x'.repeat(42)}Q`
const KEY = `${'k'.repeat(42)}A`

describe('the bridge, from the portal to the shell', () => {
  it('reads each message of the list, from its JSON as from an object', () => {
    const list = [
      { type: 'session', signedIn: true },
      { type: 'session', signedIn: true, theme: 'dark' },
      { type: 'session', signedIn: true, theme: 'light' },
      { type: 'scan.request', id: 'identity-1', pages: 2, step: 'Identité' },
      { type: 'biometric.request', id: 'sign-1', message: message('sign') },
      { type: 'biometric.request', id: 'sign-2', message: message('mandate') },
      { type: 'biometric.request', id: 'file-1', message: message('file') },
      { type: 'biometric.request', id: 'rach-1', message: message('redemption', ACT) },
      { type: 'push.ask' },
      { type: 'device.ask' },
      { type: 'settings', faceId: false },
      { type: 'settings', notifications: true },
      { type: 'link.open', url: 'https://www.amf-france.org/' },
      { type: 'haptic', kind: 'signature' },
      { type: 'settings.open' },
    ] as const
    for (const message of list) {
      expect(readWebMessage(wire(message))).toEqual(message)
      expect(readWebMessage(tagged(message))).toEqual(message)
    }
  })

  it('keeps a session whose theme is not on the list, without the theme', () => {
    for (const theme of ['contrast', null, 1]) {
      expect(readWebMessage(tagged({ type: 'session', signedIn: true, theme }))).toEqual({
        type: 'session',
        signedIn: true,
      })
    }
  })

  it('drops a message without the tag, of another type, or not JSON', () => {
    expect(readWebMessage({ type: 'session', signedIn: true })).toBeNull()
    expect(readWebMessage(tagged({ type: 'eval', code: 'alert(1)' }))).toBeNull()
    expect(readWebMessage('{not json')).toBeNull()
    expect(readWebMessage(null)).toBeNull()
    expect(readWebMessage([BRIDGE_TAG])).toBeNull()
  })

  it('drops a message whose fields are not as the list says', () => {
    const bad = [
      { type: 'session', signedIn: 'yes' },
      { type: 'scan.request', id: 'a', pages: 1 },
      { type: 'scan.request', id: 'a', pages: 1, step: ' ' },
      { type: 'scan.request', id: 'a', pages: 1, step: 'x'.repeat(61) },
      { type: 'scan.request', id: 'a', pages: 0, step: 'Identité' },
      { type: 'scan.request', id: 'a', pages: MAX_SCAN_PAGES + 1, step: 'Identité' },
      { type: 'scan.request', id: 'a', pages: 1.5, step: 'Identité' },
      { type: 'scan.request', id: 'a b', pages: 1, step: 'Identité' },
      { type: 'scan.request', id: 'x'.repeat(65), pages: 1, step: 'Identité' },
      { type: 'biometric.request', id: 'a', act: 'sign' },
      { type: 'biometric.request', id: 'a', message: message('transfer') },
      { type: 'biometric.request', id: 'a', message: message('sign', 'not-an-id') },
      // A redemption names the digest of its act, never an order; an order is never a digest.
      { type: 'biometric.request', id: 'a', message: message('redemption', ORDER) },
      { type: 'biometric.request', id: 'a', message: message('sign', ACT) },
      { type: 'biometric.request', id: 'a', message: message('redemption', ACT.slice(1)) },
      { type: 'biometric.request', id: 'a', message: message('redemption', `${ACT}A`) },
      { type: 'biometric.request', id: 'a', message: message('sign', ORDER, 'short') },
      { type: 'biometric.request', id: 'a', message: `${message()} ` },
      { type: 'biometric.request', id: 'a', message: `x${message()}` },
      { type: 'settings', faceId: 'on' },
      { type: 'link.open', url: 'http://example.com/' },
      { type: 'link.open', url: 'javascript:alert(1)' },
      { type: 'link.open', url: `https://${['user', 'pass'].join(':')}@example.com/` },
      { type: 'link.open', url: '/souscriptions' },
      { type: 'haptic', kind: 'heavy' },
    ]
    for (const message of bad) expect(readWebMessage(tagged(message)), message.type).toBeNull()
  })

  it('keeps only the fields of the list', () => {
    expect(readWebMessage(tagged({ type: 'push.ask', extra: 'dropped' }))).toEqual({
      type: 'push.ask',
    })
    expect(readWebMessage(tagged({ type: 'settings', faceId: true, other: 1 }))).toEqual({
      type: 'settings',
      faceId: true,
    })
    // Opening the settings carries nothing: no address the page could slip in.
    expect(readWebMessage(tagged({ type: 'settings.open', url: 'app-settings:x' }))).toEqual({
      type: 'settings.open',
    })
    expect(readShellMessage(tagged({ type: 'app.active', at: 1 }))).toEqual({ type: 'app.active' })
  })
})

describe('the bridge, from the shell to the portal', () => {
  const device = {
    type: 'device',
    version: '1.0.0',
    platform: 'ios',
    label: 'iPhone 15',
    faceId: 'on',
    notifications: 'on',
    pushToken: 'ExponentPushToken[abc-DEF_123]',
  } as const

  it('reads each message of the list', () => {
    const list: ShellMessage[] = [
      device,
      { ...device, label: null, pushToken: null, faceId: 'unavailable', notifications: 'denied' },
      { type: 'scan.result', id: 's1', pages: [{ mimeType: 'image/jpeg', base64: 'AAEC/w==' }] },
      { type: 'scan.cancelled', id: 's1' },
      { ...device, signingKey: KEY },
      { type: 'biometric.result', id: 'b1', ok: true, proof: PROOF },
      { type: 'biometric.result', id: 'b1', ok: false, reason: 'cancelled' },
      { type: 'app.active' },
    ]
    for (const message of list) expect(readShellMessage(wire(message))).toEqual(message)
  })

  it('reads the phone of either platform', () => {
    const android = { ...device, platform: 'android' as const, label: 'Pixel 9' }
    expect(readShellMessage(wire(android))).toEqual(android)
  })

  it('drops what is not on the list', () => {
    const bad = [
      { ...device, platform: 'windows' },
      { ...device, version: 'latest' },
      { ...device, pushToken: 'abc' },
      { ...device, faceId: 'maybe' },
      { ...device, label: 'x'.repeat(81) },
      { type: 'scan.result', id: 's1', pages: [] },
      { type: 'scan.result', id: 's1', pages: [{ mimeType: 'image/png', base64: 'AAEC' }] },
      { type: 'scan.result', id: 's1', pages: [{ mimeType: 'image/jpeg', base64: '<svg>' }] },
      {
        type: 'scan.result',
        id: 's1',
        pages: Array.from({ length: MAX_SCAN_PAGES + 1 }, () => ({
          mimeType: 'image/jpeg',
          base64: 'AAEC',
        })),
      },
      { ...device, signingKey: KEY, faceId: 'off' },
      { ...device, signingKey: `${KEY}=` },
      { ...device, signingKey: 'k'.repeat(42) },
      { ...device, signingKey: 42 },
      { type: 'biometric.result', id: 'b1', ok: true },
      { type: 'biometric.result', id: 'b1', ok: true, proof: 'short' },
      { type: 'biometric.result', id: 'b1', ok: true, proof: PROOF, reason: 'failed' },
      { type: 'biometric.result', id: 'b1', ok: false, reason: 'failed', proof: PROOF },
      { type: 'biometric.result', id: 'b1', ok: false },
      { type: 'biometric.result', id: 'b1', ok: 'true' },
      { type: 'session', signedIn: true },
    ]
    for (const message of bad) expect(readShellMessage(tagged(message)), message.type).toBeNull()
  })
})

describe('a challenge’s message', () => {
  it('names its act, and only as core composes it', () => {
    expect(challengeAct(message('sign'))).toBe('sign')
    expect(challengeAct(message('mandate'))).toBe('mandate')
    expect(challengeAct(message('file'))).toBe('file')
    expect(challengeAct(message('redemption', ACT))).toBe('redemption')
    expect(challengeAct(message('redemption', `${ACT}=`))).toBeNull()
    expect(challengeAct(message('redemption', `${ACT}A`))).toBeNull()
    expect(challengeAct(message('redemption', ORDER))).toBeNull()
    expect(challengeAct(message('file', ACT))).toBeNull()
    expect(challengeAct(message('sign', ORDER.toUpperCase()))).toBeNull()
    expect(challengeAct(message().replace('v1', 'v2'))).toBeNull()
    expect(challengeAct(42)).toBeNull()
  })
})

describe('the bridge’s size caps', () => {
  it('drops a page over its cap, and keeps one at it', () => {
    const page = (n: number) => ({ mimeType: 'image/jpeg', base64: 'A'.repeat(n) })
    const result = (n: number) => tagged({ type: 'scan.result', id: 's1', pages: [page(n)] })
    expect(readShellMessage(result(MAX_PAGE_CHARS))).not.toBeNull()
    expect(readShellMessage(result(MAX_PAGE_CHARS + 1))).toBeNull()
  })

  it('drops a page whose base64 cannot be decoded (its length not a multiple of four)', () => {
    const result = (base64: string) =>
      tagged({ type: 'scan.result', id: 's1', pages: [{ mimeType: 'image/jpeg', base64 }] })
    expect(readShellMessage(result('AAAA'))).not.toBeNull()
    expect(readShellMessage(result('AAAAA'))).toBeNull()
    expect(readShellMessage(result('A'))).toBeNull()
  })

  it('does not parse a message longer than its cap', () => {
    const cancelled = { type: 'scan.cancelled', id: 'a' } as const
    const padded = (n: number) => `${wire(cancelled).slice(0, -1)},"x":"${'A'.repeat(n)}"}`
    expect(readShellMessage(padded(1_000))).toEqual(cancelled)
    expect(readShellMessage(padded(MAX_MESSAGE_CHARS))).toBeNull()
  })

  it('reads a message of the page only when short, since none carries an image', () => {
    const padded = (n: number) =>
      `${wire({ type: 'push.ask' }).slice(0, -1)},"x":"${'A'.repeat(n)}"}`
    const fits = padded(MAX_WEB_MESSAGE_CHARS - 100)
    expect(fits.length <= MAX_WEB_MESSAGE_CHARS).toBe(true)
    expect(readWebMessage(fits)).toEqual({ type: 'push.ask' })
    expect(readWebMessage(padded(MAX_WEB_MESSAGE_CHARS))).toBeNull()
  })
})

describe('the bridge’s helpers', () => {
  it('reads the shell’s version from the user agent, and nothing from a browser', () => {
    expect(shellVersion('Mozilla/5.0 (iPhone) Mobile/15E148 OnevestDemoApp/1.2.3')).toBe('1.2.3')
    expect(shellVersion('Mozilla/5.0 (iPhone) Safari/604.1')).toBeNull()
    expect(shellVersion(null)).toBeNull()
  })

  it('accepts an https address only', () => {
    expect(httpsUrl('https://example.com/a?b=1')).toBe('https://example.com/a?b=1')
    expect(httpsUrl('ftp://example.com/')).toBeNull()
    expect(httpsUrl(42)).toBeNull()
  })
})
