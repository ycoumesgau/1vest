import { createServer, type Server } from 'node:http'
import type { AddressInfo, LookupFunction } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { requestable, siteAddress } from '../domain/firm/site'
import {
  brandLike,
  fetchPublic,
  firstChoice,
  guardedLookup,
  hexOf,
  liveSiteReader,
  mistralChooser,
  publicAddress,
  publicLookup,
  readPage,
} from './site'

describe('the addresses a reading reaches', () => {
  it('refuses this host, private networks, link-local and mapped addresses', () => {
    for (const a of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      '::',
      'fd00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '64:ff9b::7f00:1',
      'not an address',
    ])
      expect(publicAddress(a), a).toBe(false)
    for (const a of ['93.184.215.14', '2606:4700::6810:84e5'])
      expect(publicAddress(a), a).toBe(true)
  })

  it('takes http and https on the default ports, a host name with a dot, no credentials', () => {
    expect(siteAddress('helianthe.fr')?.toString()).toBe('https://helianthe.fr/')
    expect(siteAddress(' http://www.cabinet.fr/accueil ')?.toString()).toBe(
      'http://www.cabinet.fr/accueil',
    )
    for (const raw of [
      'ftp://cabinet.fr',
      'file:///etc/passwd',
      'https://127.0.0.1',
      'https://[::1]/',
      'https://localhost',
      'https://2130706433',
      'https://cabinet.fr:8443',
      'cabinet fr',
      '',
    ])
      expect(siteAddress(raw), raw).toBe(null)
    // An address that carries a user and a password (built, so that no credential is written).
    const withUser = new URL('https://cabinet.fr/')
    withUser.username = 'someone'
    withUser.password = 'something'
    expect(siteAddress(withUser.toString())).toBe(null)
    expect(requestable('http://site.test:8080/', [8080])).not.toBe(null)
  })
})

describe('what a page offers', () => {
  const base = new URL('https://www.cabinet.test/')

  it('reads colours as six figures, and keeps only those a brand could be', () => {
    expect(hexOf('#ABC')).toBe('#aabbcc')
    expect(hexOf('rgb(10, 20, 30)')).toBe('#0a141e')
    expect(hexOf('rgba(10,20,30,0.5)')).toBe(null)
    expect(brandLike('#2f80ed')).toBe(true)
    for (const grey of ['#ffffff', '#000000', '#777777', '#f4f3f1'])
      expect(brandLike(grey)).toBe(false)
  })

  it('lists the images named like a logo, an inline SVG, the icons, then the colours by weight', () => {
    const page = readPage(
      `<html><head><title>Cabinet Test &amp; Associés</title>
      <meta name="theme-color" content="#7A3E12">
      <link rel="icon" href="/favicon.ico"><link rel="apple-touch-icon" href="/touch.png">
      <link rel="stylesheet" href="/site.css">
      <style>:root{--brand-primary:#2f80ed} a{color:#2f80ed} body{color:#222;background:#fff}</style>
      </head><body><header><a class="navbar-brand" href="/"><img src="/img/photo.jpg" alt="Accueil"></a>
      <img class="partner" src="/badge.png" alt="Label ORIAS">
      <img src="/assets/logo-cabinet.svg" alt="Cabinet Test"></header>
      <div class="logo"><svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg></div></body></html>`,
      base,
    )
    expect(page.title).toBe('Cabinet Test & Associés')
    expect(page.logos.map((l) => l.kind)).toEqual(['img', 'img', 'svg', 'touch-icon'])
    expect(page.logos[1]?.url).toBe('https://www.cabinet.test/assets/logo-cabinet.svg')
    expect(page.logos.some((l) => l.url?.endsWith('.ico'))).toBe(false)
    expect(page.colors.map((c) => c.color)).toEqual(['#7a3e12', '#2f80ed'])
    expect(page.css).toEqual(['https://www.cabinet.test/site.css'])
  })
})

describe('a page made to be slow to read', () => {
  it('reads a megabyte of openers with no end in well under a second', () => {
    const base = new URL('https://www.cabinet.test/')
    for (const piece of ['<img ', '<svg>', '<link ', '<style>', '<meta ', '<base ']) {
      const started = Date.now()
      readPage(piece.repeat(Math.ceil(1_000_000 / piece.length)), base)
      expect(Date.now() - started, piece).toBeLessThan(1000)
    }
  })
})

describe('the model’s choice', () => {
  const page = {
    title: 'T',
    logos: [{ kind: 'img' as const, url: 'https://c.test/logo.svg', hints: 'logo' }],
    colors: [
      { color: '#2f80ed', weight: 10, from: 'style' },
      { color: '#1d6b4f', weight: 1, from: 'style' },
    ],
    css: [],
  }
  const answering = (content: string) =>
    (async () =>
      new Response(
        JSON.stringify({
          id: 'x',
          object: 'chat.completion',
          created: 0,
          model: 'm',
          choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        }),
        { headers: { 'content-type': 'application/json' } },
      )) as unknown as typeof fetch

  it('takes an index and a colour of the lists only', async () => {
    expect(
      await mistralChooser({ apiKey: 'k', fetch: answering('{"logo":0,"color":"#1D6B4F"}') })(page),
    ).toEqual({ logo: 0, color: '#1d6b4f' })
    expect(
      await mistralChooser({ apiKey: 'k', fetch: answering('{"logo":7,"color":"#123456"}') })(page),
    ).toEqual({ logo: null, color: null })
  })

  it('falls back to the page’s order when the model fails', async () => {
    const failing = (async () => {
      throw new Error('down')
    }) as unknown as typeof fetch
    expect(await mistralChooser({ apiKey: 'k', fetch: failing })(page)).toEqual({
      logo: 0,
      color: '#2f80ed',
    })
  })
})

describe('a live reading', () => {
  let server: Server
  let port = 0
  const served: string[] = []
  const LOGO =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>'
  const WHITE_LOGO =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect fill="#fff" width="10" height="10"/></svg>'
  beforeAll(async () => {
    server = createServer((req, res) => {
      served.push(req.url ?? '')
      if (req.url === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        return res.end(
          '<title>T</title><link rel="stylesheet" href="/s.css"><img src="/logo.svg" alt="logo">',
        )
      }
      if (req.url === '/s.css') {
        res.writeHead(200, { 'content-type': 'text/css' })
        return res.end(':root{--primary:#1d6b4f}')
      }
      if (req.url === '/logo.svg') {
        res.writeHead(200, { 'content-type': 'image/svg+xml' })
        return res.end(LOGO)
      }
      // D2 v211 PAR-61-logo-clair: a white logo first, its dark version after; a site with
      // only a white one.
      if (req.url === '/white') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        return res.end(
          '<img src="/logo-white.svg" alt="logo"><img src="/logo-dark.svg" alt="logo">',
        )
      }
      if (req.url === '/only-white') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        return res.end('<img src="/logo-white.svg" alt="logo">')
      }
      if (req.url === '/logo-white.svg' || req.url === '/logo-dark.svg') {
        res.writeHead(200, { 'content-type': 'image/svg+xml' })
        return res.end(req.url === '/logo-white.svg' ? WHITE_LOGO : LOGO)
      }
      if (req.url === '/away') {
        res.writeHead(302, { location: `http://127.0.0.1:${port}/` })
        return res.end()
      }
      if (req.url === '/loop') {
        res.writeHead(302, { location: '/loop' })
        return res.end()
      }
      if (req.url === '/json') {
        res.writeHead(200, { 'content-type': 'application/json' })
        return res.end('{}')
      }
      if (req.url === '/drip') {
        res.writeHead(200, { 'content-type': 'text/html' })
        let n = 0
        const drip = setInterval(() => {
          if (res.destroyed || ++n > 20) {
            clearInterval(drip)
            return res.end()
          }
          res.write('x')
        }, 100)
        return
      }
      if (req.url === '/big') {
        res.writeHead(200, { 'content-type': 'text/html' })
        return res.end('x'.repeat(5000))
      }
      res.writeHead(404)
      res.end()
    })
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    port = (server.address() as AddressInfo).port
  })
  afterAll(() => new Promise<void>((r) => server.close(() => r())))

  // The test's site: a name with a dot, served from this host on its port.
  const options = () => ({
    ports: [port],
    lookup: ((_h, o, cb) =>
      (o as { all?: boolean }).all
        ? (cb as never as (e: null, l: { address: string; family: number }[]) => void)(null, [
            { address: '127.0.0.1', family: 4 },
          ])
        : cb(null, '127.0.0.1', 4)) as LookupFunction,
  })

  it('reads the page, its style sheet and the logo chosen', async () => {
    const read = liveSiteReader(firstChoice, options())
    const found = await read(new URL(`http://site.test:${port}/`))
    expect(found?.color).toBe('#1d6b4f')
    expect(found?.logo?.mimeType).toBe('image/svg+xml')
    expect(found?.logo?.bytes.toString()).toBe(LOGO)
    expect(found?.logo?.name).toBe('logo.svg')
  })

  it('passes over a logo too light for white for its dark version, or keeps none', async () => {
    const read = liveSiteReader(firstChoice, options())
    const darker = await read(new URL(`http://site.test:${port}/white`))
    expect(darker?.logo?.name).toBe('logo-dark.svg')
    expect(darker?.light).toBe('logo-white.svg')
    const none = await read(new URL(`http://site.test:${port}/only-white`))
    expect(none?.logo).toBe(null)
    expect(none?.light).toBe('logo-white.svg')
    const plain = await read(new URL(`http://site.test:${port}/`))
    expect(plain?.light).toBe(null)
  })

  it('does not follow a redirect to an address in figures, nor read past the size', async () => {
    expect(
      await fetchPublic(
        new URL(`http://site.test:${port}/away`),
        'text/html',
        () => true,
        1e6,
        options(),
      ),
    ).toBe(null)
    expect(
      await fetchPublic(
        new URL(`http://site.test:${port}/big`),
        'text/html',
        () => true,
        1000,
        options(),
      ),
    ).toBe(null)
    expect(
      await fetchPublic(
        new URL(`http://site.test:${port}/big`),
        'text/html',
        () => true,
        1e6,
        options(),
      ),
    ).not.toBe(null)
  })

  it('refuses in the socket a name that resolves to a private address', async () => {
    // The page is served here: only the check in the lookup stands between the request and it.
    const page = await fetchPublic(
      new URL(`http://site.test:${port}/`),
      'text/html',
      () => true,
      1e6,
      {
        ports: [port],
        lookup: ((_h, o, cb) => publicLookup('localhost', o, cb as never)) as LookupFunction,
      },
    )
    expect(page).toBe(null)
  })

  it('refuses a name of which one address is public and another private', async () => {
    const page = await fetchPublic(
      new URL(`http://site.test:${port}/`),
      'text/html',
      () => true,
      1e6,
      {
        ports: [port],
        // This host first: the request would reach it if one public address were enough.
        lookup: guardedLookup((_h, _o, cb) =>
          cb(null, [
            { address: '127.0.0.1', family: 4 },
            { address: '93.184.215.14', family: 4 },
          ]),
        ),
      },
    )
    expect(page).toBe(null)
  })

  it('stops after three redirects, at a type not asked for, and at the clock’s deadline', async () => {
    expect(
      await fetchPublic(
        new URL(`http://site.test:${port}/loop`),
        'text/html',
        () => true,
        1e6,
        options(),
      ),
    ).toBe(null)
    expect(
      await fetchPublic(
        new URL(`http://site.test:${port}/json`),
        'text/html',
        (type) => type === 'text/html',
        1e6,
        options(),
      ),
    ).toBe(null)
    // A byte every 100 ms keeps the socket busy: only the deadline cuts it.
    const started = Date.now()
    expect(
      await fetchPublic(new URL(`http://site.test:${port}/drip`), 'text/html', () => true, 1e6, {
        ...options(),
        timeoutMs: 500,
      }),
    ).toBe(null)
    expect(Date.now() - started).toBeLessThan(1500)
    expect(served.filter((u) => u === '/loop').length).toBe(4)
  })

  it('answers null for a site that cannot be read', async () => {
    const read = liveSiteReader(firstChoice, options())
    expect(await read(new URL(`http://site.test:${port}/nothing`))).toBe(null)
  })
})
