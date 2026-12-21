import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { callCore } from './core'
import { authRoutes, dayOf, localPath, PERSONAL_COOKIES, portalsOf, refusedQuery } from './routes'

// The portal's routes against a `core` that answers what each test says: the calls it received
// are kept, so a test sees what the portal sent and what it answered the browser.
type Call = { url: string; method: string; headers: Headers; body: string }
let calls: Call[] = []
let answer: (url: string) => { status: number; body?: unknown } = () => ({ status: 200, body: {} })

beforeEach(() => {
  calls = []
  vi.stubEnv('CORE_URL', 'http://core.test')
  vi.stubEnv('PORTAL_KEY', 'k'.repeat(40))
  vi.stubEnv('INVESTOR_URL', 'https://investor.test')
  vi.stubEnv('PARTNER_URL', 'https://partner.test')
  vi.stubEnv('BACKOFFICE_URL', 'https://backoffice.test')
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({
      url,
      method: init.method ?? 'GET',
      headers: new Headers(init.headers),
      body: typeof init.body === 'string' ? init.body : '',
    })
    const { status, body } = answer(url)
    return new Response(body === undefined ? null : JSON.stringify(body), { status })
  })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  answer = () => ({ status: 200, body: {} })
})

const PORTAL = 'https://investor.test'
const post = (
  path: string,
  fields: Record<string, string> = {},
  { origin = PORTAL as string | null, cookie = '' } = {},
) => {
  const headers = new Headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1', 'user-agent': 'UA' })
  if (origin !== null) headers.set('origin', origin)
  if (cookie) headers.set('cookie', cookie)
  return new Request(`${PORTAL}${path}`, {
    method: 'POST',
    headers,
    body: new URLSearchParams(fields),
  })
}
const where = (response: Response) => {
  const location = response.headers.get('location')
  return location ? new URL(location).pathname + new URL(location).search : null
}
const setCookie = (response: Response) => response.headers.getSetCookie().join('\n')

const routes = authRoutes('investor')
const opened = { token: 's'.repeat(43), expiresAt: new Date(Date.now() + 3_600_000).toISOString() }

describe("the portals' sign-in routes", () => {
  it("refuse a form posted from another site's page, before calling core", async () => {
    for (const route of [routes.code, routes.session, routes.profile, routes.signOut]) {
      const response = await route(
        post('/auth/x', { email: 'a@b.test' }, { origin: 'https://evil.test' }),
      )
      expect(response.status).toBe(403)
    }
    const opaque = await routes.session(post('/auth/session', { token: 't' }, { origin: 'null' }))
    expect([opaque.status, calls.length]).toEqual([403, 0])
  })

  it("take a demo profile from another portal's picker, and nothing else from another site", async () => {
    answer = () => ({ status: 201, body: opened })
    const fromPartner = await routes.profile(
      post('/auth/profil', { profile: 'client-1' }, { origin: 'https://partner.test' }),
    )
    expect([fromPartner.status, where(fromPartner)]).toEqual([303, '/'])
    const code = await routes.code(
      post('/auth/code', { email: 'a@b.test' }, { origin: 'https://partner.test' }),
    )
    expect(code.status).toBe(403)
  })

  it('send the address to core with the key and the visitor, and keep it in a cookie, not the address bar', async () => {
    answer = () => ({ status: 202, body: { status: 'sent' } })
    const response = await routes.code(post('/auth/code', { email: ' camille@example.test ' }))
    expect([response.status, where(response)]).toEqual([303, '/connexion/code'])
    const [call] = calls
    expect(call?.url).toBe('http://core.test/v1/auth/investor/code')
    expect(JSON.parse(call?.body ?? '')).toEqual({ email: 'camille@example.test' })
    expect(call?.headers.get('x-portal-key')).toBe('k'.repeat(40))
    expect(call?.headers.get('x-client-ip')).toBe('203.0.113.7')
    expect(setCookie(response)).toMatch(/^iv_signin=camille%40example\.test;.*HttpOnly/i)
    expect(where(response)?.includes('camille')).toBe(false)
  })

  it('resend the code to the address of the cookie, and say it was sent', async () => {
    answer = () => ({ status: 202, body: { status: 'sent' } })
    const response = await routes.code(
      post('/auth/code', { resend: '1' }, { cookie: 'iv_signin=camille%40example.test' }),
    )
    expect(where(response)).toBe('/connexion/code?envoye=1')
    expect(JSON.parse(calls[0]?.body ?? '')).toEqual({ email: 'camille@example.test' })
  })

  it('send a refused address, too many codes or core not answering back, each with its words', async () => {
    answer = () => ({ status: 400, body: { error: 'invalid' } })
    expect(where(await routes.code(post('/auth/code', { email: 'x' })))).toBe(
      '/connexion?erreur=email',
    )
    answer = () => ({ status: 429, body: {} })
    expect(where(await routes.code(post('/auth/code', { email: 'a@b.test' })))).toBe(
      '/connexion?erreur=codes',
    )
    answer = () => ({ status: 500, body: {} })
    expect(where(await routes.code(post('/auth/code', { email: 'a@b.test' })))).toBe(
      '/connexion?erreur=indisponible',
    )
    expect(where(await routes.code(post('/auth/code', {})))).toBe('/connexion?erreur=email')
  })

  it('open the session with the code: the token in an HttpOnly cookie until core ends it, the address forgotten', async () => {
    answer = () => ({ status: 201, body: opened })
    const response = await routes.session(
      post('/auth/session', { code: '123456' }, { cookie: 'iv_signin=camille%40example.test' }),
    )
    expect(where(response)).toBe('/')
    expect(JSON.parse(calls[0]?.body ?? '')).toEqual({
      email: 'camille@example.test',
      code: '123456',
    })
    const cookies = setCookie(response)
    expect(cookies).toMatch(new RegExp(`iv_session=${opened.token};[^\\n]*HttpOnly`, 'i'))
    expect(cookies).toMatch(/iv_session=[^\n]*Secure/i)
    expect(cookies).toMatch(/iv_session=[^\n]*SameSite=lax/i)
    expect(cookies).toMatch(/iv_signin=;/)
    // The theme is the account's: the last person's on this browser does not follow (INV-103).
    expect(cookies).toMatch(/iv_appearance=;/)
    const age = Number(/iv_session=[^\n]*Max-Age=(\d+)/i.exec(cookies)?.[1])
    expect(age > 3500 && age <= 3600).toBe(true)
  })

  it('send a refused code or link back with what to show, never the address', async () => {
    const cases: [unknown, Record<string, string>, string][] = [
      [
        { error: 'invalid_code', attemptsLeft: 2 },
        { code: '1' },
        '/connexion/code?erreur=code&essais=2',
      ],
      [{ error: 'invalid_code', attemptsLeft: 0 }, { code: '1' }, '/connexion/code?erreur=essais'],
      [{ error: 'expired' }, { code: '1' }, '/connexion/code?erreur=expire'],
      [{ error: 'expired' }, { token: 't' }, '/connexion?erreur=lien'],
    ]
    for (const [body, fields, expected] of cases) {
      answer = () => ({ status: 400, body })
      const response = await routes.session(
        post('/auth/session', fields, { cookie: 'iv_signin=camille%40example.test' }),
      )
      expect(where(response)).toBe(expected)
    }
    expect(where(await routes.session(post('/auth/session', { code: '1' })))).toBe('/connexion')
  })

  it('consume the e-mail link by its token, posted, not read from the address', async () => {
    answer = () => ({ status: 201, body: opened })
    const response = await routes.session(post('/auth/session', { token: 'abc' }))
    expect(where(response)).toBe('/')
    expect(JSON.parse(calls[0]?.body ?? '')).toEqual({ token: 'abc' })
  })

  it('keep a guided journey across a sign-in only where its step waits for the client here', async () => {
    const MARK = '0b6f8a4e-3c1d-4f2a-9e7b-5d4c3b2a1f00'
    const RUN = '7d1e2f3a-4b5c-4d6e-8f70-112233445566'
    const signIn = async (step: { app: string; profile: string }) => {
      answer = (url) =>
        url.includes(`demo/runs/${RUN}`)
          ? { status: 200, body: { run: { id: RUN, state: 'started', step: 1 }, steps: [step] } }
          : { status: 201, body: opened }
      const response = await routes.session(
        post(
          '/auth/session',
          { token: 'abc' },
          { cookie: `iv_visitor=${MARK}; iv_journey_run=${RUN}` },
        ),
      )
      return /iv_journey_run=;[^\n]*Max-Age=0/i.test(setCookie(response))
    }
    expect([
      // The file's client, by the mailbox's e-mail: the journey goes on.
      await signIn({ app: 'investor', profile: 'run-client' }),
      // Anyone else, or the client's step in another application: a free visit.
      await signIn({ app: 'investor', profile: 'adviser' }),
      await signIn({ app: 'partner', profile: 'run-client' }),
    ]).toEqual([false, true, true])
  })

  it('open a demo profile, or send a refused one back to the sign-in page', async () => {
    answer = () => ({ status: 201, body: opened })
    const response = await routes.profile(post('/auth/profil', { profile: 'client-1' }))
    expect(calls[0]?.url).toBe('http://core.test/v1/auth/investor/profiles')
    expect(setCookie(response)).toMatch(/iv_session=s+;/)
    // A person chosen in a picker explores freely: the guide's run on this host is forgotten.
    expect(/iv_journey_run=;[^\n]*Max-Age=0/i.test(setCookie(response))).toBe(true)
    answer = () => ({ status: 400, body: { error: 'unknown_profile' } })
    const refused = await routes.profile(post('/auth/profil', { profile: 'staff-admin' }))
    expect([where(refused), setCookie(refused).includes('iv_session=s')]).toEqual([
      '/connexion?erreur=profil',
      false,
    ])
  })

  it('send a profile picked on another portal to that portal', () => {
    expect(portalsOf().partner).toBe('https://partner.test/auth/profil')
  })

  it('sign out: the session closed in core with its token, then the cookie', async () => {
    const response = await routes.signOut(
      post('/auth/deconnexion', {}, { cookie: 'iv_session=tok' }),
    )
    expect([calls[0]?.method, calls[0]?.headers.get('authorization')]).toEqual([
      'DELETE',
      'Bearer tok',
    ])
    expect([where(response), /iv_session=;/.test(setCookie(response))]).toEqual([
      '/connexion',
      true,
    ])
    // Nothing of an invitation or a sign-up waits for the next person on this browser.
    expect(setCookie(response)).toMatch(/iv_invitation=;/)
    expect(/iv_journey_run=;[^\n]*Max-Age=0/i.test(setCookie(response))).toBe(true)
    expect(setCookie(response)).toMatch(/iv_signup=;/)
    // Nor the theme or the language this person chose (INV-103).
    for (const name of PERSONAL_COOKIES) expect(setCookie(response)).toMatch(`${name}=;`)
    expect(PERSONAL_COOKIES).toStrictEqual(['iv_appearance', 'iv_locale'])
  })

  it('erase the account in core, then forget it on this browser; a refusal keeps all (#1105)', async () => {
    answer = () => ({ status: 200, body: { erasedAt: '2026-12-14T10:00:00Z' } })
    const response = await routes.accountErase(
      post('/auth/suppression', {}, { cookie: 'iv_session=tok' }),
    )
    expect([calls[0]?.url, calls[0]?.method, calls[0]?.headers.get('authorization')]).toEqual([
      'http://core.test/v1/investor/me/erase',
      'POST',
      'Bearer tok',
    ])
    expect(await response.json()).toEqual({ ok: true, next: '/connexion?supprime=1' })
    expect(setCookie(response)).toMatch(/iv_session=;/)
    expect(setCookie(response)).toMatch(/iv_signup=;/)
    expect(/iv_journey_run=;[^\n]*Max-Age=0/i.test(setCookie(response))).toBe(true)
    answer = () => ({ status: 409, body: { error: 'wrong_status', status: 'linked_account' } })
    const refused = await routes.accountErase(
      post('/auth/suppression', {}, { cookie: 'iv_session=tok' }),
    )
    expect([refused.status, /iv_session=;/.test(setCookie(refused))]).toEqual([502, false])
    const elsewhere = await routes.accountErase(
      post('/auth/suppression', {}, { cookie: 'iv_session=tok', origin: 'https://evil.test' }),
    )
    expect(elsewhere.status).toBe(403)
    const partner = await authRoutes('partner').accountErase(
      post('/auth/suppression', {}, { cookie: 'iv_session=tok' }),
    )
    expect(partner.status).toBe(403)
  })

  it('choose the language, and go back only to a path of this portal', async () => {
    const back = (value: string) =>
      routes.language(post('/auth/langue', { locale: 'en', back: value })).then(where)
    expect(await back('/connexion?erreur=email')).toBe('/connexion?erreur=email')
    expect(await back('//evil.test/x')).toBe('/')
    expect(await back('https://evil.test')).toBe('/')
    expect(await back('/\\evil.test')).toBe('/')
    expect(await back('/\t/evil.test')).toBe('/')
    const response = await routes.language(post('/auth/langue', { locale: 'de' }))
    expect(setCookie(response)).toMatch(/^iv_locale=fr;/)
  })

  it("send a visitor past the door's limit back with what to show, and close the profile it replaces", async () => {
    answer = () => ({ status: 429, body: { error: 'too_many_requests' } })
    expect(where(await routes.profile(post('/auth/profil', { profile: 'client-1' })))).toBe(
      '/connexion?erreur=limite',
    )
    calls = []
    answer = (url) => (url.endsWith('/profiles') ? { status: 201, body: opened } : { status: 204 })
    const response = await routes.profile(
      post('/auth/profil', { profile: 'adviser' }, { cookie: 'iv_session=old' }),
    )
    expect(calls.map((c) => [c.method, c.headers.get('authorization')])).toEqual([
      ['POST', null],
      ['DELETE', 'Bearer old'],
    ])
    expect(setCookie(response)).toMatch(/iv_session=s+;/)
    // The profile it opens shows its own theme, not the one it replaces.
    expect(setCookie(response)).toMatch(/iv_appearance=;/)
  })

  it('read a malformed cookie as no cookie, never as a failure', async () => {
    const response = await routes.code(
      post('/auth/code', { resend: '1' }, { cookie: 'iv_signin=%E0%A4%A' }),
    )
    expect([response.status, where(response), calls.length]).toEqual([
      303,
      '/connexion?erreur=email',
      0,
    ])
  })

  it('mark read only what the panel sends: from this portal, signed in, a hundred ids at most', async () => {
    const mark = (body: unknown, options: { origin?: string; cookie?: string } = {}) => {
      const headers = new Headers({ 'content-type': 'application/json' })
      headers.set('origin', options.origin ?? PORTAL)
      if (options.cookie !== '') headers.set('cookie', options.cookie ?? 'iv_session=tok')
      return routes.markRead(
        new Request(`${PORTAL}/auth/notifications`, {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
        }),
      )
    }
    expect((await mark({ ids: ['a'] }, { origin: 'https://evil.test' })).status).toBe(403)
    expect((await mark({ ids: ['a'] }, { cookie: '' })).status).toBe(401)
    expect(calls.length).toBe(0)
    const ids = Array.from({ length: 150 }, (_, i) => `n-${i}`)
    expect((await mark({ ids: [...ids, 7, null] })).status).toBe(204)
    expect(JSON.parse(calls[0]?.body ?? '').ids).toEqual(ids.slice(0, 100))
  })

  it('open a notification: marked read, then its screen of this portal, or the list', async () => {
    const items = [
      { id: 'n-1', target: '/documents', readAt: null },
      { id: 'n-2', target: 'https://evil.test/x', readAt: null },
      { id: 'n-3', target: '/portefeuille', readAt: '2026-11-29T08:00:00Z' },
    ]
    answer = (url) =>
      url.includes('/notifications?') ? { status: 200, body: { items } } : { status: 200, body: {} }
    const visit = async (id: string, cookie = 'iv_session=tok') => {
      calls = []
      const response = await routes.openNotification(
        new Request(`${PORTAL}/notifications/${id}`, { headers: { cookie } }),
        { params: Promise.resolve({ id }) },
      )
      return {
        to: where(response),
        marked: calls.filter((c) => c.method === 'POST').map((c) => JSON.parse(c.body).ids),
      }
    }
    expect(await visit('n-1')).toEqual({ to: '/documents', marked: [['n-1']] })
    expect(await visit('n-2')).toEqual({ to: '/notifications', marked: [['n-2']] })
    expect(await visit('n-3')).toEqual({ to: '/portefeuille', marked: [] })
    expect(await visit('n-9')).toEqual({ to: '/notifications', marked: [] })
    expect((await visit('n-1', '')).to).toBe('/connexion')
  })
})

describe('BO-11 « Recherche »', () => {
  it('asks core with the session, for the back office alone, and keeps nothing', async () => {
    answer = () => ({ status: 200, body: { q: 'hél', groups: [] } })
    const office = authRoutes('backoffice')
    const ask = (q: string, cookie = 'iv_session=tok') =>
      office.search(
        new Request(`https://backoffice.test/auth/recherche?q=${encodeURIComponent(q)}`, {
          headers: cookie ? { cookie } : {},
        }),
      )
    const found = await ask('hél')
    expect(found.status).toBe(200)
    expect(found.headers.get('cache-control')).toBe('no-store')
    expect(await found.json()).toEqual({ q: 'hél', groups: [] })
    expect(calls[0]?.url).toBe('http://core.test/v1/backoffice/search?q=h%C3%A9l')
    expect(calls[0]?.headers.get('authorization')).toBe('Bearer tok')
    calls = []
    expect((await ask('hél', '')).status).toBe(401)
    expect((await routes.search(new Request(`${PORTAL}/auth/recherche?q=ab`))).status).toBe(404)
    expect(calls.length).toBe(0)
  })
})

describe('INV-05, a sign-up’s first session', () => {
  it('opens on INV-04 « Bienvenue », then forgets that it was a sign-up', async () => {
    answer = () => ({ status: 201, body: opened })
    const response = await routes.session(
      post(
        '/auth/session',
        { code: '123456' },
        { cookie: 'iv_signin=ines%40example.test; iv_signup=1' },
      ),
    )
    expect(where(response)).toBe('/bienvenue')
    expect(setCookie(response)).toMatch(/iv_signup=;/)
  })

  it('opens on INV-04 by the e-mail’s link too, and keeps its mark on a new code', async () => {
    answer = () => ({ status: 201, body: opened })
    const linked = await routes.session(
      post('/auth/session', { token: 'abc' }, { cookie: 'iv_signup=1' }),
    )
    expect(where(linked)).toBe('/bienvenue')
    answer = () => ({ status: 202, body: { status: 'sent' } })
    const again = await routes.code(
      post('/auth/code', { resend: '1' }, { cookie: 'iv_signin=ines%40example.test; iv_signup=1' }),
    )
    expect(setCookie(again)).toMatch(/iv_signup=1;/)
    const signIn = await routes.code(
      post('/auth/code', { resend: '1' }, { cookie: 'iv_signin=camille%40example.test' }),
    )
    expect(setCookie(signIn)).not.toMatch(/iv_signup=/)
  })
})

describe('INV-03, the code asked from an invitation', () => {
  const token = 't'.repeat(43)

  it('sends the token alone, never an address, and keeps it in its own cookie for the code', async () => {
    answer = () => ({ status: 202, body: { status: 'sent' } })
    const response = await routes.invitationCode(post('/auth/invitation/code', { token }))
    expect(where(response)).toBe('/invitation/code')
    expect(calls[0]?.url).toBe('http://core.test/v1/auth/investor/code')
    expect(JSON.parse(calls[0]?.body ?? '')).toEqual({ invitation: token })
    expect(setCookie(response)).toMatch(new RegExp(`iv_invitation=${token};[^\\n]*HttpOnly`, 'i'))
    // An hour, beyond the code's ten minutes: the landing's key, never longer.
    expect(setCookie(response)).toMatch(/iv_invitation=[^\n]*Max-Age=3600/i)
  })

  it('resends to the invitation of the cookie, and says it was sent', async () => {
    answer = () => ({ status: 202, body: { status: 'sent' } })
    const response = await routes.invitationCode(
      post('/auth/invitation/code', { resend: '1' }, { cookie: `iv_invitation=${token}` }),
    )
    expect(where(response)).toBe('/invitation/code?envoye=1')
    expect(JSON.parse(calls[0]?.body ?? '')).toEqual({ invitation: token })
    // Past the cookie's hour, the person opens the e-mail's link again (D1 v197).
    const lost = await routes.invitationCode(post('/auth/invitation/code', { resend: '1' }))
    expect(where(lost)).toBe('/invitation?reprendre=1')
    expect(calls.length).toBe(1)
  })

  it('sends a malformed token nowhere, and a refusal back to the landing with its words', async () => {
    const bad = await routes.invitationCode(post('/auth/invitation/code', { token: 'x/../y' }))
    expect(where(bad)).toBe('/invitation')
    expect(calls.length).toBe(0)
    const refusals: [number, unknown, string][] = [
      [429, { error: 'too_many_requests' }, 'codes'],
      [503, {}, 'indisponible'],
    ]
    for (const [status, body, error] of refusals) {
      answer = () => ({ status, body })
      const response = await routes.invitationCode(post('/auth/invitation/code', { token }))
      expect(where(response)).toBe(`/invitation?erreur=${error}`)
      // The landing, with no token in its address, reads the invitation from this cookie.
      expect(setCookie(response)).toMatch(new RegExp(`iv_invitation=${token};`))
    }
  })

  it('opens the session on the token and the code, takes the invitation, then INV-04', async () => {
    answer = (url) =>
      url.endsWith('/auth/investor/session')
        ? { status: 201, body: opened }
        : { status: 200, body: { invitationId: 'i-1', handedOverTo: null } }
    const response = await routes.invitationSession(
      post('/auth/invitation/session', { code: '123456' }, { cookie: `iv_invitation=${token}` }),
    )
    expect(where(response)).toBe('/bienvenue')
    expect(JSON.parse(calls[0]?.body ?? '')).toEqual({ invitation: token, code: '123456' })
    expect(calls[1]?.url).toBe('http://core.test/v1/investor/invitations/accept')
    expect(calls[1]?.headers.get('authorization')).toBe(`Bearer ${opened.token}`)
    expect(JSON.parse(calls[1]?.body ?? '')).toEqual({ token })
    const cookies = setCookie(response)
    expect(cookies).toMatch(new RegExp(`iv_session=${opened.token};[^\\n]*HttpOnly`, 'i'))
    expect(cookies).toMatch(/iv_invitation=;/)
    expect(cookies).toMatch(/iv_appearance=;/)
  })

  it('leads a signatory invited with the tax form to it through « Bienvenue », never off the portal (#1152)', async () => {
    const form = '/engagement/00000000-0000-4000-8000-000000000001/dossier/fiscalite/signer'
    for (const [next, expected] of [
      [form, `/bienvenue?suite=${encodeURIComponent(form)}`],
      ['//evil.test/x', '/bienvenue'],
      ['https://evil.test/x', '/bienvenue'],
    ] as const) {
      answer = (url) =>
        url.endsWith('/auth/investor/session')
          ? { status: 201, body: opened }
          : { status: 200, body: { invitationId: 'i-1', handedOverTo: null, next } }
      const response = await routes.invitationSession(
        post('/auth/invitation/session', { code: '123456' }, { cookie: `iv_invitation=${token}` }),
      )
      expect([next, where(response)]).toEqual([next, expected])
    }
  })

  it('leaves a person whose taking failed signed in, on INV-04 that says so', async () => {
    answer = (url) =>
      url.endsWith('/auth/investor/session')
        ? { status: 201, body: opened }
        : { status: 409, body: { error: 'wrong_status' } }
    const response = await routes.invitationSession(
      post('/auth/invitation/session', { code: '123456' }, { cookie: `iv_invitation=${token}` }),
    )
    expect(where(response)).toBe('/bienvenue?invitation=echec')
    expect(setCookie(response)).toMatch(/iv_session=s/)
    // Core not answering the taking: signed in all the same, and told.
    answer = (url) => {
      if (url.endsWith('/auth/investor/session')) return { status: 201, body: opened }
      throw new TypeError('fetch failed')
    }
    const lost = await routes.invitationSession(
      post('/auth/invitation/session', { code: '123456' }, { cookie: `iv_invitation=${token}` }),
    )
    expect(where(lost)).toBe('/bienvenue?invitation=echec')
    expect(setCookie(lost)).toMatch(/iv_session=s/)
    // The token stays, for the landing to try again.
    expect(setCookie(response)).not.toMatch(/iv_invitation=;/)
  })

  it('sends a refused code back to the code with what to show, and no invitation to the landing', async () => {
    answer = () => ({ status: 400, body: { error: 'invalid_code', attemptsLeft: 2 } })
    const cookie = `iv_invitation=${token}`
    const wrong = await routes.invitationSession(
      post('/auth/invitation/session', { code: '000000' }, { cookie }),
    )
    expect(where(wrong)).toBe('/invitation/code?erreur=code&essais=2')
    answer = () => ({ status: 400, body: { error: 'invalid_code', attemptsLeft: 0 } })
    const locked = await routes.invitationSession(
      post('/auth/invitation/session', { code: '000000' }, { cookie }),
    )
    expect(where(locked)).toBe('/invitation/code?erreur=essais')
    answer = () => ({ status: 400, body: { error: 'code_expired' } })
    const late = await routes.invitationSession(
      post('/auth/invitation/session', { code: '000000' }, { cookie }),
    )
    expect(where(late)).toBe('/invitation/code?erreur=expire')
    const none = await routes.invitationSession(post('/auth/invitation/session', { code: '1' }))
    expect(where(none)).toBe('/invitation?reprendre=1')
    const before = calls.length
    const bad = await routes.invitationSession(
      post('/auth/invitation/session', { code: '1' }, { cookie: 'iv_invitation=x%2F..%2Fy' }),
    )
    expect(where(bad)).toBe('/invitation')
    expect(calls.length).toBe(before)
  })

  it('takes the invitation when the code’s e-mail link opens the session', async () => {
    answer = (url) =>
      url.endsWith('/auth/investor/session')
        ? { status: 201, body: opened }
        : { status: 200, body: { invitationId: 'i-1', handedOverTo: null } }
    const response = await routes.session(
      post('/auth/session', { token: 'abc' }, { cookie: `iv_invitation=${token}` }),
    )
    expect(calls.map((c) => c.url)).toEqual([
      'http://core.test/v1/auth/investor/session',
      'http://core.test/v1/investor/invitations/accept',
    ])
    expect(where(response)).toBe('/bienvenue')
    expect(setCookie(response)).toMatch(/iv_invitation=;/)
  })

  it('says core did not answer the code’s request, and keeps the invitation', async () => {
    answer = () => {
      throw new TypeError('fetch failed')
    }
    const response = await routes.invitationCode(post('/auth/invitation/code', { token }))
    expect(where(response)).toBe('/invitation?erreur=indisponible')
    expect(setCookie(response)).toMatch(new RegExp(`iv_invitation=${token};`))
  })

  it('refuses a form posted from another site, before calling core', async () => {
    const other = { origin: 'https://evil.test' }
    expect(
      (await routes.invitationCode(post('/auth/invitation/code', { token }, other))).status,
    ).toBe(403)
    expect(
      (await routes.invitationSession(post('/auth/invitation/session', { code: '1' }, other)))
        .status,
    ).toBe(403)
    expect(calls.length).toBe(0)
  })
})

describe("the portals' client of core", () => {
  it('sends a binary body as it is, with its type, and never follows a redirection with the key', async () => {
    const audio = new Uint8Array([1, 2, 3])
    let init: RequestInit | undefined
    vi.stubGlobal('fetch', async (_url: string, given: RequestInit) => {
      init = given
      return new Response(null, { status: 204 })
    })
    await callCore('investor/dictation', { token: 't', body: audio, contentType: 'audio/webm' })
    expect([init?.body, new Headers(init?.headers).get('content-type'), init?.redirect]).toEqual([
      audio,
      'audio/webm',
      'manual',
    ])
  })
})

describe('a path of this portal', () => {
  it('keeps a path, refuses what leaves the portal', () => {
    expect(localPath('/documents?x=1#a')).toBe('/documents?x=1#a')
    for (const value of [
      '//evil.test',
      '/\\evil.test',
      '/\t/evil.test',
      '/.//evil.test',
      '/a/..//evil.test',
      '/%2e//evil.test',
      'https://evil.test',
      'documents',
    ])
      expect([value, localPath(value)]).toEqual([value, null])
  })
})

describe('PAR-60, an adviser invited by the head of the firm', () => {
  const token = 't'.repeat(43)
  const partner = authRoutes('partner')
  const PARTNER = 'https://partner.test'
  const at = (path: string, fields: Record<string, string>, cookie = '') => {
    const headers = new Headers({ origin: PARTNER })
    if (cookie) headers.set('cookie', cookie)
    return new Request(`${PARTNER}${path}`, {
      method: 'POST',
      headers,
      body: new URLSearchParams(fields),
    })
  }

  it('keeps the link’s token in its cookie and opens the sign-in, with no session and no call', async () => {
    const response = await partner.invitation(
      new Request(`${PARTNER}/auth/invitation?token=${token}`),
    )
    expect(where(response)).toBe('/connexion')
    expect(setCookie(response)).toMatch(new RegExp(`iv_invitation=${token};[^\\n]*HttpOnly`, 'i'))
    expect(setCookie(response)).not.toMatch(/iv_session=/)
    const bad = await partner.invitation(new Request(`${PARTNER}/auth/invitation?token=x/../y`))
    expect(setCookie(bad)).not.toMatch(/iv_invitation=/)
    // The investor's portal has its own landing: this route sets nothing there.
    const investor = await routes.invitation(
      new Request(`${PORTAL}/auth/invitation?token=${token}`),
    )
    expect(setCookie(investor)).not.toMatch(/iv_invitation=/)
    expect(calls.length).toBe(0)
  })

  it('asks the code with the token, so that the account is born at it', async () => {
    answer = () => ({ status: 202, body: { status: 'sent' } })
    await partner.code(at('/auth/code', { email: 'a@b.test' }, `iv_invitation=${token}`))
    expect(JSON.parse(calls[0]?.body ?? '')).toEqual({ email: 'a@b.test', invitation: token })
    await partner.code(at('/auth/code', { email: 'a@b.test' }))
    expect(JSON.parse(calls[1]?.body ?? '')).toEqual({ email: 'a@b.test' })
    await partner.code(at('/auth/code', { email: 'a@b.test' }, 'iv_invitation=x%2F..%2Fy'))
    expect(JSON.parse(calls[2]?.body ?? '')).toEqual({ email: 'a@b.test' })
  })

  it('joins the firm with the first session, then its home, the token spent', async () => {
    answer = (url) =>
      url.endsWith('/auth/partner/session')
        ? { status: 201, body: opened }
        : { status: 409, body: { error: 'already_member' } }
    const response = await partner.session(
      at('/auth/session', { token: 'abc' }, `iv_invitation=${token}`),
    )
    expect(calls.map((c) => c.url)).toEqual([
      'http://core.test/v1/auth/partner/session',
      'http://core.test/v1/partner/invitations/accept',
    ])
    expect(JSON.parse(calls[1]?.body ?? '')).toEqual({ token })
    expect(calls[1]?.headers.get('authorization')).toBe(`Bearer ${opened.token}`)
    expect(where(response)).toBe('/')
    expect(setCookie(response)).toMatch(/iv_session=s/)
    expect(setCookie(response)).toMatch(/iv_invitation=;/)
  })
})

describe('INV-03 on an LP start link, the answer carried to the code (#573)', () => {
  const token = 'l'.repeat(43)
  const handOver = {
    token,
    choix: 'hand_over',
    nom: 'Camille Contact',
    fonction: 'Directrice financière',
    invite_nom: 'Paul Collègue',
    invite_email: 'demo+paul@example.test',
    message: 'Peux-tu préparer le dossier ?',
  }
  const stored = {
    choice: 'hand_over',
    name: 'Camille Contact',
    position: 'Directrice financière',
    handover: {
      name: 'Paul Collègue',
      email: 'demo+paul@example.test',
      outside: false,
      endsOn: null,
      message: 'Peux-tu préparer le dossier ?',
    },
  }
  const both = `iv_invitation=${token}; iv_invitation_answer=${encodeURIComponent(JSON.stringify(stored))}`
  const cookieValue = (response: Response, name: string) => {
    const line = response.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))
    return line ? decodeURIComponent(line.slice(name.length + 1).split(';')[0] ?? '') : undefined
  }

  it('keeps the answer beside the token, as the token is kept, and never the token in it', async () => {
    answer = () => ({ status: 202, body: { status: 'sent' } })
    const response = await routes.invitationCode(post('/auth/invitation/code', handOver))
    expect(where(response)).toBe('/invitation/code')
    // The code is asked with the token alone: the answer waits for the session.
    expect(JSON.parse(calls[0]?.body ?? '')).toEqual({ invitation: token })
    const kept = cookieValue(response, 'iv_invitation_answer') ?? ''
    expect(JSON.parse(kept)).toEqual(stored)
    expect(kept.includes(token)).toBe(false)
    const line = response.headers
      .getSetCookie()
      .find((c) => c.startsWith('iv_invitation_answer=')) as string
    expect(line).toMatch(/HttpOnly/i)
    expect(line).toMatch(/Secure/i)
    expect(line).toMatch(/SameSite=Lax/i)
    expect(line).toMatch(/Path=\//)
    expect(line).toMatch(/Max-Age=3600/i)
  })

  it('keeps an outside adviser and the last day of their access, as core reads a day (#723)', async () => {
    answer = () => ({ status: 202, body: { status: 'sent' } })
    const response = await routes.invitationCode(
      post('/auth/invitation/code', { ...handOver, externe: '1', invite_fin: '31/03/2027' }),
    )
    const kept = JSON.parse(cookieValue(response, 'iv_invitation_answer') ?? '')
    expect(kept.handover).toMatchObject({ outside: true, endsOn: '2027-03-31' })
    // A colleague of the group has no last day, whatever the hidden field held.
    const inside = await routes.invitationCode(
      post('/auth/invitation/code', { ...handOver, externe: '0', invite_fin: '31/03/2027' }),
    )
    expect(JSON.parse(cookieValue(inside, 'iv_invitation_answer') ?? '').handover.endsOn).toBe(null)
  })

  it('sends a message too long for a cookie back to its field, never cut, before any code', async () => {
    const response = await routes.invitationCode(
      post('/auth/invitation/code', { ...handOver, message: 'é'.repeat(1200) }),
    )
    expect(where(response)).toBe('/invitation?erreur=reponse&champs=handover.message%3Acarry')
    expect(calls.length).toBe(0)
    expect(cookieValue(response, 'iv_invitation')).toBe(token)
    // No earlier answer stays beside the token in its place.
    expect(setCookie(response)).toMatch(/iv_invitation_answer=;/)
  })

  it('keeps the answer given when the code is sent again, for the token’s hour', async () => {
    answer = () => ({ status: 202, body: { status: 'sent' } })
    const response = await routes.invitationCode(
      post('/auth/invitation/code', { resend: '1' }, { cookie: both }),
    )
    expect(where(response)).toBe('/invitation/code?envoye=1')
    expect(JSON.parse(cookieValue(response, 'iv_invitation_answer') ?? '')).toEqual(stored)
    const line = response.headers
      .getSetCookie()
      .find((c) => c.startsWith('iv_invitation_answer=')) as string
    expect(line).toMatch(/Max-Age=3600/i)
  })

  it('drops an earlier answer when a new link is opened without one', async () => {
    answer = () => ({ status: 202, body: { status: 'sent' } })
    const fresh = 'n'.repeat(43)
    const response = await routes.invitationCode(
      post('/auth/invitation/code', { token: fresh }, { cookie: both }),
    )
    expect(where(response)).toBe('/invitation/code')
    expect(cookieValue(response, 'iv_invitation')).toBe(fresh)
    expect(setCookie(response)).toMatch(/iv_invitation_answer=;/)
  })

  it('sends a refusal with no answer to INV-04, the token kept to try again', async () => {
    answer = (url) =>
      url.endsWith('/auth/investor/session')
        ? { status: 201, body: opened }
        : { status: 400, body: { error: 'invalid', fields: { choice: 'required' } } }
    const response = await routes.invitationSession(
      post('/auth/invitation/session', { code: '123456' }, { cookie: `iv_invitation=${token}` }),
    )
    expect(where(response)).toBe('/bienvenue?invitation=echec')
    expect(setCookie(response)).not.toMatch(/iv_invitation=;/)
  })

  it('gives core the answer with the session, then the page after it; both cookies go', async () => {
    answer = (url) =>
      url.endsWith('/auth/investor/session')
        ? { status: 201, body: opened }
        : { status: 200, body: { invitationId: 'i-1', handedOverTo: 'i-2', subscriptionId: 's-1' } }
    const response = await routes.invitationSession(
      post('/auth/invitation/session', { code: '123456' }, { cookie: both }),
    )
    expect(JSON.parse(calls[1]?.body ?? '')).toEqual({ ...stored, token })
    expect(where(response)).toBe(
      '/invitation/reponse?choix=hand_over&souscription=s-1&a=Paul+Coll%C3%A8gue',
    )
    expect(setCookie(response)).toMatch(/iv_invitation=;/)
    expect(setCookie(response)).toMatch(/iv_invitation_answer=;/)
  })

  it('returns a refused answer to its field, signed in, with both cookies kept', async () => {
    answer = (url) =>
      url.endsWith('/auth/investor/session')
        ? { status: 201, body: opened }
        : { status: 400, body: { error: 'invalid', fields: { 'handover.email': 'same_person' } } }
    const response = await routes.invitationSession(
      post('/auth/invitation/session', { code: '123456' }, { cookie: both }),
    )
    expect(where(response)).toBe('/invitation?erreur=reponse&champs=handover.email%3Asame_person')
    expect(setCookie(response)).toMatch(/iv_session=s/)
    expect(setCookie(response)).not.toMatch(/iv_invitation=;/)
    expect(setCookie(response)).not.toMatch(/iv_invitation_answer=;/)
  })

  it('lets no answer outlive another failure: both cookies go', async () => {
    answer = (url) =>
      url.endsWith('/auth/investor/session')
        ? { status: 201, body: opened }
        : { status: 409, body: { error: 'taken' } }
    const response = await routes.invitationSession(
      post('/auth/invitation/session', { code: '123456' }, { cookie: both }),
    )
    expect(where(response)).toBe('/bienvenue?invitation=echec')
    expect(setCookie(response)).toMatch(/iv_invitation=;/)
    expect(setCookie(response)).toMatch(/iv_invitation_answer=;/)
  })

  it('ignores an answer cookie with no token cookie beside it', async () => {
    answer = () => ({ status: 201, body: opened })
    const response = await routes.session(
      post(
        '/auth/session',
        { token: 'abc' },
        { cookie: `iv_invitation_answer=${encodeURIComponent(JSON.stringify(stored))}` },
      ),
    )
    expect(where(response)).toBe('/')
    expect(calls.map((c) => c.url)).toEqual(['http://core.test/v1/auth/investor/session'])
  })

  it('forgets the answer with the token on « Se déconnecter »', async () => {
    const response = await routes.signOut(post('/auth/deconnexion', {}, { cookie: both }))
    expect(setCookie(response)).toMatch(/iv_invitation_answer=;/)
  })
})

describe('INV-03: the last day typed, and the refusals carried back (#723)', () => {
  it('reads JJ/MM/AAAA as a day, keeps anything else as typed, and empty as none', () => {
    expect(dayOf('31/03/2027')).toBe('2027-03-31')
    expect(dayOf(' 1/4/2027 ')).toBe('2027-04-01')
    expect(dayOf('31/02/2027')).toBe('31/02/2027')
    expect(dayOf('2027-03-31')).toBe('2027-03-31')
    expect(dayOf('demain')).toBe('demain')
    expect(dayOf('  ')).toBe(null)
  })
  it('carries every refused field with its reason, and nothing it cannot read', () => {
    expect(refusedQuery({ name: 'required', 'handover.message': 'too_long' })).toBe(
      'name:required,handover.message:too_long',
    )
    expect(refusedQuery({ 'x,y:z': 'required', name: 'BAD,' })).toBe('choice:required')
    expect(refusedQuery(undefined)).toBe('choice:required')
  })
})
