// The page told by the app (D0 v107, #483): the bottom safe area and the keyboard;
// only on the portal's origin. The scripts are run against a stand-in of the page.
import { describe, expect, it, vi } from 'vitest'

const phone = { OS: 'ios' }
vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return phone.OS
    },
  },
}))
vi.mock('./config', () => ({ ANDROID_PUSH: false }))

const { keyboardTo, pageEdges } = await import('./bridge')
const { pageSafeBottom } = await import('./platform')

const PORTAL = 'https://investor.1vest.app'

/** Runs a page script on a stand-in root, at an origin. */
const run = (script: string, origin: string) => {
  const attributes = new Map<string, string>()
  const style = new Map<string, string>()
  const documentElement = {
    setAttribute: (k: string, v: string) => attributes.set(k, v),
    removeAttribute: (k: string) => attributes.delete(k),
    style: { setProperty: (k: string, v: string) => style.set(k, v) },
  }
  new Function('window', 'document', script)({ location: { origin } }, { documentElement })
  return { attributes: Object.fromEntries(attributes), style: Object.fromEntries(style) }
}

describe('the page’s edges', () => {
  it('gives the bottom safe area, on the portal only, and nothing else', () => {
    expect(run(pageEdges(PORTAL, 34), PORTAL)).toEqual({
      attributes: {},
      style: { '--iv-safe-bottom': '34px' },
    })
    expect(run(pageEdges(PORTAL, 34), 'https://player.vimeo.com')).toEqual({
      attributes: {},
      style: {},
    })
  })

  it('says Android’s three buttons, on the portal only (D0 v109)', () => {
    expect(run(pageEdges(PORTAL, 48, 'buttons'), PORTAL).attributes).toEqual({
      'data-nav': 'buttons',
    })
    expect(run(pageEdges(PORTAL, 24, null), PORTAL).attributes).toEqual({})
    expect(run(pageEdges(PORTAL, 48, 'buttons'), 'https://player.vimeo.com').attributes).toEqual({})
  })

  it('opens and closes the keyboard, on the portal only', () => {
    expect(run(keyboardTo(PORTAL, true), PORTAL).attributes).toEqual({ 'data-keyboard': 'open' })
    expect(run(keyboardTo(PORTAL, false), PORTAL).attributes).toEqual({})
    expect(run(keyboardTo(PORTAL, true), `${PORTAL}.evil.example`).attributes).toEqual({})
  })

  it('takes the system’s bottom on both systems, nothing when it gave none', () => {
    expect([pageSafeBottom(34.4), pageSafeBottom(48), pageSafeBottom(-1)]).toEqual([34, 48, 0])
    expect(pageSafeBottom(undefined)).toBe(null)
    // Above Android's buttons the web view stops at the shell's band: no inset left for the page.
    expect([pageSafeBottom(48, 'buttons'), pageSafeBottom(undefined, 'buttons')]).toEqual([0, 0])
    // Unknown: the page keeps `env(safe-area-inset-bottom)`.
    expect(run(pageEdges(PORTAL, null), PORTAL)).toEqual({
      attributes: {},
      style: {},
    })
  })
})
