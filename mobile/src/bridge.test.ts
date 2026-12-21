import { describe, expect, it } from 'vitest'
import { fromPortal, goTo, received, sessionTheme, signOut, toPage } from './bridge'
import { BRIDGE_TAG, SHELL_EVENT, wire } from './generated/grammar'

const PORTAL = 'https://investor.1vest.app'

describe('the shell’s side of the bridge', () => {
  it('reads a message only from a page of the portal', () => {
    const data = wire({ type: 'haptic', kind: 'success' })
    expect(received({ data, url: `${PORTAL}/souscriptions` }, PORTAL, false)).toEqual({
      type: 'haptic',
      kind: 'success',
    })
    expect(received({ data, url: 'https://player.vimeo.com/video/1' }, PORTAL, false)).toBeNull()
    expect(received({ data, url: 'http://investor.1vest.app/' }, PORTAL, false)).toBeNull()
    expect(received({ data, url: `${PORTAL}.evil.example/` }, PORTAL, false)).toBeNull()
    expect(received({ data }, PORTAL, false)).toBeNull()
    expect(fromPortal('not a url', PORTAL)).toBe(false)
  })

  it('drops what the grammar does not know, even from the portal', () => {
    expect(
      received(
        { data: JSON.stringify({ tag: BRIDGE_TAG, type: 'eval' }), url: PORTAL },
        PORTAL,
        false,
      ),
    ).toBeNull()
  })

  it('reads nothing while the lock, a question or a scan covers the page', () => {
    const data = wire({ type: 'settings', faceId: false })
    expect(received({ data, url: `${PORTAL}/profil` }, PORTAL, true)).toBeNull()
    expect(received({ data, url: `${PORTAL}/profil` }, PORTAL, false)).toEqual({
      type: 'settings',
      faceId: false,
    })
  })

  it('reads the page’s theme even under the lock, from the portal only, nothing else (D0 v112)', () => {
    const url = `${PORTAL}/`
    const dark = wire({ type: 'session', signedIn: true, theme: 'dark' })
    expect([
      sessionTheme({ data: dark, url }, PORTAL),
      sessionTheme({ data: wire({ type: 'session', signedIn: true }), url }, PORTAL),
      sessionTheme({ data: dark, url: `${PORTAL}.evil.example/` }, PORTAL),
      sessionTheme({ data: wire({ type: 'settings', faceId: false }), url }, PORTAL),
    ]).toEqual(['dark', 'light', null, null])
    // The same session is still dropped as a message while covered.
    expect(received({ data: dark, url }, PORTAL, true)).toBeNull()
  })

  it('hands a message to the page as data, a quote in it never closing the string', () => {
    const label = `a'b"c\\d</script>e\u2028f\u2029g\n');alert(1);//`
    const message = {
      type: 'device',
      version: '0.1.0',
      platform: 'ios',
      label,
      faceId: 'on',
      notifications: 'off',
      pushToken: null,
    } as const
    const script = toPage(message, PORTAL)
    let seen: unknown = null
    const window = {
      location: { origin: PORTAL },
      dispatchEvent: (event: { type: string; detail: unknown }) => {
        expect(event.type).toBe(SHELL_EVENT)
        seen = event.detail
      },
    }
    class CustomEvent {
      type: string
      detail: unknown
      constructor(type: string, init: { detail: unknown }) {
        this.type = type
        this.detail = init.detail
      }
    }
    new Function('window', 'CustomEvent', script)(window, CustomEvent)
    expect(JSON.parse(seen as string)).toEqual({ tag: BRIDGE_TAG, ...message })
    // Never into another origin's page, which Android may load when its decision is slow.
    seen = null
    new Function('window', 'CustomEvent', script)(
      { ...window, location: { origin: 'https://evil.example' } },
      CustomEvent,
    )
    expect(seen).toBe(null)
  })

  it('escapes a path it sends the page to', () => {
    const script = goTo(PORTAL, "/a');alert(1);('")
    let to = ''
    new Function('window', script)({ location: { assign: (url: string) => (to = url) } })
    expect(to).toBe(`${PORTAL}/a');alert(1);('`)
  })

  it('signs out only through the portal’s own page', () => {
    const submitted: string[] = []
    const document = {
      createElement: () => ({
        method: '',
        action: '',
        submit() {
          submitted.push(`${this.method} ${this.action}`)
        },
      }),
      body: { appendChild: () => undefined },
    }
    const run = (origin: string) =>
      new Function('window', 'document', signOut(PORTAL))({ location: { origin } }, document)
    run('https://evil.example')
    expect(submitted).toEqual([])
    run(PORTAL)
    expect(submitted).toEqual(['post /auth/deconnexion'])
  })
})
