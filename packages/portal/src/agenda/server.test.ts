import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { callCore } from '../core'
import { codeOf, deviceOf, googleOf, httpsOf, outlookOf, webcalOf } from './addresses'
import { agendaCalls, agendaRoutes } from './server'

// « Ajouter à mon agenda » (lot 7, #439 step 1c; calendar feed ADR): the two addresses a portal
// serves without a session, the window's calls with one, and the addresses the window builds.

const jar = vi.hoisted(() => ({ token: 'session-token' as string | undefined }))
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => (jar.token ? { value: jar.token } : undefined) }),
  headers: async () => new Headers({ 'x-forwarded-for': '203.0.113.9', 'user-agent': 'Mac OS X' }),
}))

const TOKEN = `${'a'.repeat(22)}.${'b'.repeat(43)}`
const LINK = 'e'.repeat(43)
const ENV = {
  CORE_URL: 'https://core.test',
  PORTAL_KEY: 'k'.repeat(40),
  INVESTOR_URL: 'https://investisseur.test',
  PARTNER_URL: 'https://conseiller.test/',
}

let fetch: ReturnType<typeof vi.fn>
beforeEach(() => {
  fetch = vi.fn(async () => new Response('BEGIN:VCALENDAR', { status: 200 }))
  vi.stubGlobal('fetch', fetch)
  for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v)
  jar.token = 'session-token'
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const asked = (i = 0) => {
  const [url, init] = fetch.mock.calls[i] as unknown as [string, RequestInit]
  return { url, init, headers: init.headers as Record<string, string> }
}
const request = (ip = '198.51.100.7') =>
  new Request('https://investisseur.test/x', { headers: { 'x-forwarded-for': ip } })
const params = <T>(value: T) => ({ params: Promise.resolve(value) })
/** Never cached, indexed, or sent on in a `Referer`. */
const expectPrivate = (answer: Response) => {
  expect(answer.headers.get('cache-control')).toBe('private, no-store')
  expect(answer.headers.get('x-robots-tag')).toBe('noindex')
  expect(answer.headers.get('referrer-policy')).toBe('no-referrer')
}

describe('the calendar file, /flux-agenda/{token}.ics', () => {
  it('asks core with the token in a header, never in the path, and the visitor’s address', async () => {
    fetch.mockResolvedValueOnce(
      new Response('BEGIN:VCALENDAR', { headers: { 'x-feed-audience': 'investor' } }),
    )
    const answer = await agendaRoutes('investor', ENV).file(
      request(),
      params({ file: `${TOKEN}.ics` }),
    )
    const { url, headers } = asked()
    expect(url).toBe('https://core.test/v1/calendar-feed')
    expect(url.includes(TOKEN)).toBe(false)
    expect(headers['x-feed-token']).toBe(TOKEN)
    expect(headers['x-feed-audience']).toBe('investor')
    expect(headers['x-portal-key']).toBe(ENV.PORTAL_KEY)
    expect(headers['x-client-ip']).toBe('198.51.100.7')
    expect(answer.status).toBe(200)
    expect(answer.headers.get('content-type')).toBe('text/calendar; charset=utf-8')
    expectPrivate(answer)
    expect(await answer.text()).toBe('BEGIN:VCALENDAR')
  })

  it('a token of the wrong shape never reaches core', async () => {
    for (const file of [
      'abc.ics',
      `${TOKEN}x.ics`,
      `${'a'.repeat(22)}/${'b'.repeat(43)}.ics`,
      `${TOKEN.replace('a', '%')}.ics`,
      // The token alone, without its `.ics`: one address per feed.
      TOKEN,
      `${TOKEN}.ics.ics`,
    ]) {
      const answer = await agendaRoutes('investor', ENV).file(request(), params({ file }))
      expect(answer.status).toBe(404)
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('a feed of the other audience, or any refusal of core, is a 404', async () => {
    fetch.mockResolvedValueOnce(
      new Response('BEGIN:VCALENDAR', { headers: { 'x-feed-audience': 'partner' } }),
    )
    expect(
      (await agendaRoutes('investor', ENV).file(request(), params({ file: `${TOKEN}.ics` })))
        .status,
    ).toBe(404)
    fetch.mockResolvedValueOnce(new Response('BEGIN:VCALENDAR', { status: 200 }))
    expect(
      (await agendaRoutes('investor', ENV).file(request(), params({ file: `${TOKEN}.ics` })))
        .status,
    ).toBe(404)
    fetch.mockResolvedValueOnce(Response.json({ error: 'not_found' }, { status: 404 }))
    const refused = await agendaRoutes('partner', ENV).file(
      request(),
      params({ file: `${TOKEN}.ics` }),
    )
    expect(refused.status).toBe(404)
    expectPrivate(refused)
  })

  it('core out of reach, or no core configured: a private 404, and the code’s page', async () => {
    fetch.mockRejectedValueOnce(new TypeError('fetch failed'))
    const file = await agendaRoutes('investor', ENV).file(
      request(),
      params({ file: `${TOKEN}.ics` }),
    )
    expect(file.status).toBe(404)
    expectPrivate(file)
    const unset = { ...ENV, CORE_URL: undefined }
    const code = await agendaRoutes('investor', unset).code(request(), params({ token: LINK }))
    expect([code.status, code.headers.get('location')]).toEqual([303, '/flux-agenda/code'])
    expectPrivate(code)
  })

  it('a HEAD neither reads the feed nor spends a code: 405, core never asked', () => {
    const answer = agendaRoutes('investor', ENV).head()
    expect(answer.status).toBe(405)
    expect(answer.headers.get('allow')).toBe('GET')
    expectPrivate(answer)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('core’s limit passes on as a 429 to retry in an hour', async () => {
    fetch.mockResolvedValueOnce(Response.json({ error: 'rate_limited' }, { status: 429 }))
    const answer = await agendaRoutes('investor', ENV).file(
      request(),
      params({ file: `${TOKEN}.ics` }),
    )
    expect(answer.status).toBe(429)
    expect(answer.headers.get('retry-after')).toBe('3600')
  })
})

describe('the QR code’s address, /flux-agenda/code/{token}', () => {
  it('spends the link and sends the phone to webcal://, on the audience’s configured address', async () => {
    fetch.mockResolvedValueOnce(Response.json({ token: TOKEN, audience: 'partner' }))
    const answer = await agendaRoutes('investor', ENV).code(request(), params({ token: LINK }))
    const { url, init, headers } = asked()
    expect(url).toBe('https://core.test/v1/calendar-feed/link')
    expect(init.method).toBe('POST')
    expect(headers['x-feed-token']).toBe(LINK)
    expect(answer.status).toBe(302)
    expect(answer.headers.get('location')).toBe(`webcal://conseiller.test/flux-agenda/${TOKEN}.ics`)
    expectPrivate(answer)
  })

  it('a link used, unknown or answered oddly: the page that says so, the token left behind', async () => {
    const goneTo = (answer: Response) => {
      expect([answer.status, answer.headers.get('location')]).toEqual([303, '/flux-agenda/code'])
      expectPrivate(answer)
    }
    // A token of the wrong shape, or a right one with more around it (a line break that would
    // break the header), never reaches core.
    for (const token of ['x', `${LINK}%0D%0Ax`, `${LINK}\r\nx`, `x${LINK}`, `${LINK}e`])
      goneTo(await agendaRoutes('investor', ENV).code(request(), params({ token })))
    expect(fetch).not.toHaveBeenCalled()
    fetch.mockResolvedValueOnce(Response.json({ error: 'not_found' }, { status: 404 }))
    goneTo(await agendaRoutes('investor', ENV).code(request(), params({ token: LINK })))
    // A refusal that still carries a token is a refusal.
    fetch.mockResolvedValueOnce(
      Response.json({ token: TOKEN, audience: 'investor' }, { status: 403 }),
    )
    goneTo(await agendaRoutes('investor', ENV).code(request(), params({ token: LINK })))
    for (const body of [
      { token: TOKEN, audience: 'backoffice' },
      { token: 'javascript:alert(1)', audience: 'investor' },
      {},
    ]) {
      fetch.mockResolvedValueOnce(Response.json(body))
      goneTo(await agendaRoutes('investor', ENV).code(request(), params({ token: LINK })))
    }
  })
})

describe('the window’s calls, with the session', () => {
  it('open, renew and link post to the audience’s feed with the session, and keep valid tokens only', async () => {
    const calls = agendaCalls('partner')
    fetch.mockResolvedValueOnce(Response.json({ token: TOKEN, createdAt: 'x', readAt: null }))
    expect(await calls.open()).toEqual({ token: TOKEN })
    const first = asked()
    expect(first.url).toBe('https://core.test/v1/partner/calendar/feed')
    expect(first.init.method).toBe('POST')
    expect(first.headers.authorization).toBe('Bearer session-token')
    fetch.mockResolvedValueOnce(Response.json({ token: TOKEN }, { status: 201 }))
    expect(await calls.renew()).toEqual({ token: TOKEN })
    expect(asked(1).url).toBe('https://core.test/v1/partner/calendar/feed/renew')
    const END = '2026-12-02T10:10:00.000Z'
    fetch.mockResolvedValueOnce(
      Response.json({ id: 'l-1', token: LINK, expiresAt: END }, { status: 201 }),
    )
    expect(await calls.link()).toEqual({ id: 'l-1', token: LINK, expiresAt: END })
    expect(asked(2).url).toBe('https://core.test/v1/partner/calendar/feed/links')
    // A link without its end is no link: the window could not say it ran out.
    fetch.mockResolvedValueOnce(Response.json({ id: 'l-1', token: LINK }, { status: 201 }))
    expect(await calls.link()).toBeNull()
    fetch.mockResolvedValueOnce(Response.json({ token: 'not-a-token' }))
    expect(await calls.open()).toBeNull()
    fetch.mockResolvedValueOnce(Response.json({ error: 'forbidden' }, { status: 403 }))
    expect(await calls.renew()).toBeNull()
  })

  it('the preview asks the page’s language; anything else is French', async () => {
    const calls = agendaCalls('investor')
    fetch.mockResolvedValue(Response.json({ entries: [], more: [] }))
    expect(await calls.preview('en')).toEqual({ entries: [], more: [] })
    expect(asked().url).toBe('https://core.test/v1/investor/calendar/feed/preview?locale=en')
    await calls.preview('../x' as 'fr')
    expect(asked(1).url).toBe('https://core.test/v1/investor/calendar/feed/preview?locale=fr')
  })

  it('a link’s state: an id the browser altered never reaches core', async () => {
    const calls = agendaCalls('investor')
    fetch.mockResolvedValueOnce(Response.json({ state: 'used', expiresAt: 'x' }))
    expect(await calls.linkState('l-1')).toBe('used')
    expect(asked().url).toBe('https://core.test/v1/investor/calendar/feed/links/l-1')
    for (const id of ['../renew', 'a/b', '', 'x?y', 42])
      expect(await calls.linkState(id)).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})

describe('the addresses the window builds', () => {
  it('from the configured address, the feed by https, webcal, Google’s and Outlook’s pages, the code', () => {
    const base = 'https://investisseur.test/'
    expect(httpsOf(base, TOKEN)).toBe(`https://investisseur.test/flux-agenda/${TOKEN}.ics`)
    expect(webcalOf(base, TOKEN)).toBe(`webcal://investisseur.test/flux-agenda/${TOKEN}.ics`)
    expect(googleOf(base, TOKEN)).toBe(
      `https://calendar.google.com/calendar/render?cid=webcal%3A%2F%2Finvestisseur.test%2Fflux-agenda%2F${TOKEN}.ics`,
    )
    expect(outlookOf(base, TOKEN, '1vest : vos échéances')).toBe(
      `https://outlook.live.com/calendar/0/addfromweb?url=https%3A%2F%2Finvestisseur.test%2Fflux-agenda%2F${TOKEN}.ics&name=1vest%20%3A%20vos%20%C3%A9ch%C3%A9ances`,
    )
    expect(codeOf(base, LINK)).toBe(`https://investisseur.test/flux-agenda/code/${LINK}`)
  })

  it('the device, from its user agent', () => {
    expect(
      deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15'),
    ).toBe('iphone')
    expect(deviceOf('Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)')).toBe('ipad')
    expect(deviceOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 15_1) Safari/605.1.15')).toBe('mac')
    expect(deviceOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140')).toBe('pc')
    expect(deviceOf('Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/140 Mobile')).toBe('android')
    expect(deviceOf('Mozilla/5.0 (X11; Linux x86_64)')).toBe('other')
    expect(deviceOf(null)).toBe('other')
  })
})

describe('a call’s own headers', () => {
  it('never replace the portal’s key, the session or the visitor’s address', async () => {
    await callCore(
      'calendar-feed',
      {
        token: 'session-token',
        ip: '198.51.100.7',
        headers: {
          'x-feed-token': TOKEN,
          'x-portal-key': 'forged',
          'X-Portal-Key': 'forged too',
          authorization: 'Bearer forged',
          Authorization: 'Bearer forged too',
          'x-client-ip': '10.0.0.1',
          cookie: 'session=forged',
        },
      },
      ENV,
    )
    const { headers } = asked()
    expect(headers['x-feed-token']).toBe(TOKEN)
    expect('cookie' in headers).toBe(false)
    expect(headers['x-portal-key']).toBe(ENV.PORTAL_KEY)
    expect(headers.authorization).toBe('Bearer session-token')
    expect(headers['x-client-ip']).toBe('198.51.100.7')
    expect(Object.keys(headers).some((name) => name !== name.toLowerCase())).toBe(false)
  })

  it('never name them either when the call has no session, no address and no key', async () => {
    await callCore(
      'calendar-feed',
      {
        token: null,
        ip: null,
        headers: {
          'x-feed-token': TOKEN,
          'X-Portal-Key': 'forged',
          Authorization: 'Bearer forged',
          'X-Client-Ip': '10.0.0.1',
          'User-Agent': 'forged',
          Cookie: 'session=forged',
          Accept: 'text/html',
          'Content-Type': 'text/html',
        },
      },
      { ...ENV, PORTAL_KEY: undefined },
    )
    const { headers } = asked()
    expect(headers['x-feed-token']).toBe(TOKEN)
    expect(
      ['x-portal-key', 'authorization', 'x-client-ip', 'user-agent', 'cookie', 'content-type'].some(
        (name) => name in headers,
      ),
    ).toBe(false)
    expect(headers.accept).toBe('application/json')
  })
})
