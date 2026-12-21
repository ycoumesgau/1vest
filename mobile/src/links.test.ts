import { describe, expect, it } from 'vitest'
import { atSignIn, decide, decideFrame, linkedPath, portalPath } from './links'

const PORTAL = 'https://investor.1vest.app'

describe('where an address goes', () => {
  it('loads the portal, shares a signed document, opens the rest in the browser', () => {
    expect(decide(`${PORTAL}/souscriptions`, PORTAL)).toBe('load')
    expect(decide('about:blank', PORTAL)).toBe('load')
    expect(
      decide(
        'https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/sign/a.pdf?token=t',
        PORTAL,
      ),
    ).toBe('share')
    expect(decide('https://www.amf-france.org/', PORTAL)).toBe('browser')
    expect(decide('mailto:demo@1vest.app', PORTAL)).toBe('browser')
  })

  it('hands a calendar subscription to the phone, and no other webcal address', () => {
    const token = `${'Ab3_-x'.repeat(3)}Ab3_.${'Cd4-_y'.repeat(7)}Z`
    const feed = (host: string, rest = `${token}.ics`) => `webcal://${host}/flux-agenda/${rest}`
    expect(decide(feed('investor.1vest.app'), PORTAL)).toBe('browser')
    expect(decide(feed('investor.1vest.app'), PORTAL)).toBe('browser')
    expect(decide(feed('attacker.example'), PORTAL)).toBe('refuse')
    expect(decide(feed('investor.1vest.app.attacker.example'), PORTAL)).toBe('refuse')
    expect(decide(feed('investor.1vest.app:8443'), PORTAL)).toBe('refuse')
    expect(decide(feed('investor.1vest.app', `${'a'.repeat(42)}.ics`), PORTAL)).toBe('refuse')
    expect(decide(feed('investor.1vest.app', token), PORTAL)).toBe('refuse')
    expect(decide(feed('investor.1vest.app', `code/${'a'.repeat(43)}`), PORTAL)).toBe('refuse')
    expect(decide(`${feed('investor.1vest.app')}?x=1`, PORTAL)).toBe('refuse')
    expect(decide(`${feed('investor.1vest.app')}#x`, PORTAL)).toBe('refuse')
    expect(decide(feed(`${['u', 'p'].join(':')}@investor.1vest.app`), PORTAL)).toBe('refuse')
    expect(decide(feed('investor.1vest.app').replace('webcal:', 'webcals:'), PORTAL)).toBe('refuse')
  })

  it('refuses what is not https, or carries a password, or a look-alike of the portal', () => {
    expect(decide('http://investor.1vest.app/', PORTAL)).toBe('refuse')
    expect(decide('javascript:alert(1)', PORTAL)).toBe('refuse')
    expect(decide('data:text/html,<b>x</b>', PORTAL)).toBe('refuse')
    expect(decide('file:///etc/hosts', PORTAL)).toBe('refuse')
    expect(decide(`https://${['u', 'p'].join(':')}@investor.1vest.app/`, PORTAL)).toBe('refuse')
    expect(decide('https://investor.1vest.app.evil.com/', PORTAL)).toBe('browser')
    expect(decide('not a url', PORTAL)).toBe('refuse')
  })

  it('shares only a signed address of the storage, not the same path on another host', () => {
    expect(decide('https://evil.example/storage/v1/object/sign/x.pdf', PORTAL)).toBe('browser')
    expect(
      decide(
        'https://abcdefghijklmnopqrst.supabase.co.evil.example/storage/v1/object/sign/x',
        PORTAL,
      ),
    ).toBe('browser')
    expect(
      decide('https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/public/x.pdf', PORTAL),
    ).toBe('browser')
  })
})

describe('what a frame inside the page loads', () => {
  it('loads the portal and the video player, refuses the rest', () => {
    expect(decideFrame(`${PORTAL}/x`, PORTAL)).toBe('load')
    expect(decideFrame('https://player.vimeo.com/video/1', PORTAL)).toBe('load')
    expect(decideFrame('about:blank', PORTAL)).toBe('load')
    expect(decideFrame('https://evil.example/', PORTAL)).toBe('refuse')
    expect(decideFrame('http://player.vimeo.com/video/1', PORTAL)).toBe('refuse')
    expect(decideFrame('onevest://open?path=/', PORTAL)).toBe('refuse')
  })
})

describe('the path a link names', () => {
  it('reads a path of the portal only', () => {
    expect(portalPath('/souscriptions/abc?x=1#y')).toBe('/souscriptions/abc?x=1#y')
    expect(portalPath('//evil.com/x')).toBeNull()
    expect(portalPath('/\\evil.com')).toBeNull()
    expect(portalPath('https://evil.com/')).toBeNull()
    expect(portalPath('souscriptions')).toBeNull()
    expect(portalPath(42)).toBeNull()
    expect(portalPath('/\t/evil.com')).toBeNull()
    expect(portalPath('/\n/evil.com')).toBeNull()
  })

  it('reads the app’s scheme and the portal’s own addresses', () => {
    expect(linkedPath('onevest://open?path=%2Fsouscriptions%2F1', PORTAL)).toBe('/souscriptions/1')
    expect(linkedPath(`${PORTAL}/documents?d=2`, PORTAL)).toBe('/documents?d=2')
    expect(linkedPath('onevest://open?path=https://evil.com', PORTAL)).toBeNull()
    expect(linkedPath('https://evil.com/souscriptions', PORTAL)).toBeNull()
    expect(linkedPath(null, PORTAL)).toBeNull()
  })
})

describe('the sign-in page', () => {
  it('is the portal’s /connexion only', () => {
    expect(atSignIn(`${PORTAL}/connexion`, PORTAL)).toBe(true)
    expect(atSignIn(`${PORTAL}/connexion/code?e=1`, PORTAL)).toBe(true)
    expect(atSignIn(`${PORTAL}/connexions`, PORTAL)).toBe(false)
    expect(atSignIn(`${PORTAL}/souscriptions`, PORTAL)).toBe(false)
    expect(atSignIn('https://evil.example/connexion', PORTAL)).toBe(false)
    expect(atSignIn(undefined, PORTAL)).toBe(false)
  })
})
