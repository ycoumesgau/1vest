import { describe, expect, it } from 'vitest'
import config from '../next.config'

describe('1vest.app, the demonstration home', () => {
  it('rewrites / and /en on that host alone', async () => {
    const rewrites = await config.rewrites?.()
    const before = Array.isArray(rewrites) ? [] : (rewrites?.beforeFiles ?? [])
    expect(before.map((r) => [r.source, r.destination])).toEqual([
      ['/', '/demo'],
      ['/en', '/demo/en'],
    ])
    for (const r of before) expect(r.has).toEqual([{ type: 'host', value: '1vest\\.app' }])

    // The value is a pattern Vercel matches against the whole host: the apex, never a subdomain.
    const host = new RegExp(`^${String(before[0]?.has?.[0]?.value)}$`)
    expect(host.test('1vest.app')).toBe(true)
    expect(host.test('investor.1vest.app')).toBe(false)
  })

  it('sends every other address of that host to the investor', async () => {
    const redirects = (await config.redirects?.()) ?? []
    const home = redirects.find((r) => r.has?.[0]?.type === 'host')
    expect(home?.has).toEqual([{ type: 'host', value: '1vest\\.app' }])
    expect(home?.permanent).toBe(false)
    expect(home?.destination).toMatch(/^https:\/\/[^/]+\/:path$/)
    // What stays on the host: the assets, the favicon, the language route, /en, the guide's
    // routes and pages (its mailbox, the video seen, « Ce que j'ai vu »); the rest goes.
    const group = /:path\((.+)\)$/.exec(home?.source ?? '')?.[1] ?? ''
    const goes = (path: string) => new RegExp(`^(?:${group})$`).test(path)
    const stays = [
      '_next/static/a.js',
      'auth/langue',
      'en',
      'favicon.ico',
      'robots.txt',
      'confidentialite',
    ]
    expect([...stays, 'parcours/boite', 'parcours/video', 'parcours/vu'].filter(goes)).toEqual([])
    const elsewhere = [
      'connexion',
      'auth/profil',
      'mentions-legales',
      'confidentialite/x',
      'confidentialite.pdf',
      'favicon.png',
      'favicon.ico.map',
      'faviconxico',
      'english',
      'auth/langue/x',
      'parcours',
      'parcoursx/boite',
      'xrobots.txt',
      'robots.txt/x',
    ]
    expect(elsewhere.filter(goes)).toEqual(elsewhere)
  })
})
