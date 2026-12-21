import { afterEach, describe, expect, it, vi } from 'vitest'
import { isBelow, minimumAppVersion, shellVersion } from './app-version'

/** #403: the lowest version of the shell, read by the portal's server from `core`. */
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the lowest version of the app', () => {
  it('is read from core with the portals’ key, and refused when it is not a version', async () => {
    const fetch = vi.fn(async () => Response.json({ minimumVersion: '1.2.0' }))
    vi.stubGlobal('fetch', fetch)
    const env = { CORE_URL: 'https://core.test', PORTAL_KEY: 'k'.repeat(40) }
    expect(await minimumAppVersion(env)).toBe('1.2.0')
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://core.test/v1/app-version')
    expect((init.headers as Record<string, string>)['x-portal-key']).toBe('k'.repeat(40))
    expect(init.signal).toBeInstanceOf(AbortSignal)
    fetch.mockResolvedValueOnce(Response.json({ minimumVersion: '1.2' }))
    await expect(minimumAppVersion(env)).rejects.toThrow('app-version: invalid')
    fetch.mockResolvedValueOnce(Response.json({ error: 'not_found' }, { status: 404 }))
    await expect(minimumAppVersion(env)).rejects.toThrow('app-version: 404')
  })

  it('is compared with the shell’s, read from its user agent', () => {
    const ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) OnevestDemoApp/0.9.12'
    expect(shellVersion(ua)).toBe('0.9.12')
    expect(shellVersion('Mozilla/5.0 Safari/605.1.15')).toBe(null)
    expect(shellVersion('OnevestDemoApp/1.2')).toBe(null)
    expect(isBelow('0.9.12', '0.10.0')).toBe(true)
    expect(isBelow('0.10.0', '0.10.0')).toBe(false)
    expect(isBelow('1.0.0', '0.10.3')).toBe(false)
    expect(isBelow('1.0.0', '1.0.1')).toBe(true)
  })
})
