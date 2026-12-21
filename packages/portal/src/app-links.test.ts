import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  anyLink,
  appLinks,
  builderLinks,
  forgetBuilderLinks,
  platformOf,
  storeFor,
} from './app-links'

/** #1107: the store links, read by the portal's server from `core`, and the phone's platform. */
afterEach(() => {
  vi.unstubAllGlobals()
})

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1'
const ANDROID =
  'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36'
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Safari/605.1.15'
const WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36'

const links = {
  ios: 'https://testflight.apple.com/join/AbCd1234',
  android: 'https://play.google.com/apps/testing/app.onevest.demo',
}

describe('the app’s store links', () => {
  it('are read from core with the portals’ key, a link of another shape read as none', async () => {
    const fetch = vi.fn(async () => Response.json(links))
    vi.stubGlobal('fetch', fetch)
    const env = { CORE_URL: 'https://core.test', PORTAL_KEY: 'k'.repeat(40) }
    expect(await appLinks(env)).toEqual(links)
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://core.test/v1/app-links')
    expect((init.headers as Record<string, string>)['x-portal-key']).toBe('k'.repeat(40))
    fetch.mockResolvedValueOnce(Response.json({ ios: 'javascript:alert(1)', android: null }))
    expect(await appLinks(env)).toEqual({ ios: null, android: null })
    const broken = 'https://testflight.apple.com/join/x\nlocation: https://x.test'
    fetch.mockResolvedValueOnce(
      Response.json({ ios: broken, android: 'https://play.google.com/a b' }),
    )
    expect(await appLinks(env)).toEqual({ ios: null, android: null })
    fetch.mockResolvedValueOnce(Response.json({ error: 'not_found' }, { status: 404 }))
    await expect(appLinks(env)).rejects.toThrow('app-links: 404')
  })

  it('send an iPhone to TestFlight, an Android phone to Google Play, and nothing else anywhere', () => {
    expect(platformOf(IPHONE)).toBe('ios')
    expect(platformOf(ANDROID)).toBe('android')
    expect(platformOf(MAC)).toBe(null)
    expect(platformOf(WINDOWS)).toBe(null)
    expect(platformOf(null)).toBe(null)
    expect(storeFor(links, IPHONE)).toBe(links.ios)
    expect(storeFor(links, ANDROID)).toBe(links.android)
    expect(storeFor(links, WINDOWS)).toBe(null)
    expect(storeFor({ ...links, android: null }, ANDROID)).toBe(null)
  })

  it('are there as soon as one is', () => {
    expect(anyLink(links)).toBe(true)
    expect(anyLink({ ...links, ios: null })).toBe(true)
    expect(anyLink({ ...links, android: null })).toBe(true)
    expect(anyLink({ ios: null, android: null })).toBe(false)
    expect(anyLink(null)).toBe(false)
  })
})

describe('the builder’s signature links (D0 v167)', () => {
  const env = { CORE_URL: 'https://core.test', PORTAL_KEY: 'k'.repeat(40) }
  afterEach(forgetBuilderLinks)

  it('are read once a minute, a link of another shape read as none', async () => {
    const fetch = vi.fn(async () =>
      Response.json({ linkedin: 'https://www.linkedin.com/in/x/', website: 'javascript:alert(1)' }),
    )
    vi.stubGlobal('fetch', fetch)
    const answer = { linkedin: 'https://www.linkedin.com/in/x/', website: null }
    expect(await builderLinks(env, 1_000)).toEqual(answer)
    expect(await builderLinks(env, 30_000)).toEqual(answer)
    expect(fetch).toHaveBeenCalledTimes(1)
    await builderLinks(env, 70_000)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('never fails a page: a failed read is no link', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('down')
      }),
    )
    expect(await builderLinks(env, 1_000)).toEqual({ linkedin: null, website: null })
  })

  it('keeps a failure for five seconds, so a slow core is not awaited by every page', async () => {
    const fetch = vi.fn(async () => {
      throw new Error('down')
    })
    vi.stubGlobal('fetch', fetch)
    await builderLinks(env, 1_000)
    await builderLinks(env, 2_000)
    expect(fetch).toHaveBeenCalledTimes(1)
    await builderLinks(env, 7_000)
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})
